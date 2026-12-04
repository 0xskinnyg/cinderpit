import { describe, expect, it } from "vitest";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import {
  CONFIG_DISCRIMINATOR,
  CONFIG_SIZE,
  DISCRIMINATORS,
  MATCH_DISCRIMINATOR,
  MATCH_SIZE,
  configAddress,
  createMatchIx,
  decodeConfig,
  decodeMatch,
  initializeConfigIx,
  joinMatchIx,
  leaveMatchIx,
  lockMatchIx,
  matchAddressFromId,
  refundIx,
  settleIx,
} from "../src/index";
import fx from "./fixtures/chain.json";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const unhex = (s: string) => new Uint8Array(Buffer.from(s, "hex"));
const pk = (s: string) => new PublicKey(s);
const program = pk(fx.programId);
const keys = (ix: { keys: { pubkey: PublicKey; isSigner: boolean; isWritable: boolean }[] }) =>
  ix.keys.map((k) => ({ pubkey: k.pubkey.toBase58(), isSigner: k.isSigner, isWritable: k.isWritable }));

describe("fixtures", () => {
  it("agree with the exported constants and PDAs", () => {
    expect(hex(CONFIG_DISCRIMINATOR)).toBe(fx.discriminators.config);
    expect(hex(MATCH_DISCRIMINATOR)).toBe(fx.discriminators.match);
    expect(CONFIG_SIZE).toBe(fx.sizes.config);
    expect(MATCH_SIZE).toBe(fx.sizes.match);
    expect(configAddress(program).toBase58()).toBe(fx.configPda);
    expect(matchAddressFromId(program, unhex(fx.instructions.createMatch.matchId)).toBase58()).toBe(fx.matchPda);
    expect(hex(DISCRIMINATORS.initializeConfig)).toBe(fx.instructions.initializeConfig.data.slice(0, 16));
    expect(hex(DISCRIMINATORS.createMatch)).toBe(fx.instructions.createMatch.data.slice(0, 16));
    expect(hex(DISCRIMINATORS.joinMatch)).toBe(fx.instructions.joinMatch.data);
    expect(hex(DISCRIMINATORS.lockMatch)).toBe(fx.instructions.lockMatch.data);
    expect(hex(DISCRIMINATORS.leaveMatch)).toBe(fx.instructions.leaveMatch.data);
    expect(hex(DISCRIMINATORS.refund)).toBe(fx.instructions.refund.data);
    expect(hex(DISCRIMINATORS.settle)).toBe(fx.instructions.settle.data.slice(0, 16));
  });
});

describe("instruction builders match the program byte for byte", () => {
  it("initializeConfig", () => {
    const f = fx.instructions.initializeConfig;
    const ix = initializeConfigIx(program, { payer: pk(f.payer), authority: pk(f.authority), treasury: pk(f.treasury), feeBps: f.feeBps });
    expect(ix.programId.toBase58()).toBe(fx.programId);
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("createMatch", () => {
    const f = fx.instructions.createMatch;
    const ix = createMatchIx(program, {
      creator: pk(f.creator),
      matchId: unhex(f.matchId),
      stake: BigInt(f.stake),
      maxPlayers: f.maxPlayers,
      settleDeadline: BigInt(f.settleDeadline),
    });
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("joinMatch", () => {
    const f = fx.instructions.joinMatch;
    const ix = joinMatchIx(program, { player: pk(f.player), matchId: unhex(f.matchId) });
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
    expect(ix.keys[2]?.pubkey.equals(SystemProgram.programId)).toBe(true);
  });
  it("lockMatch", () => {
    const f = fx.instructions.lockMatch;
    const ix = lockMatchIx(program, { authority: pk(f.authority), matchId: unhex(f.matchId) });
    expect(ix.programId.toBase58()).toBe(fx.programId);
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("leaveMatch", () => {
    const f = fx.instructions.leaveMatch;
    const ix = leaveMatchIx(program, { player: pk(f.player), matchId: unhex(f.matchId) });
    expect(ix.programId.toBase58()).toBe(fx.programId);
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("refund", () => {
    const f = fx.instructions.refund;
    const ix = refundIx(program, { matchId: unhex(f.matchId), creator: pk(f.creator), players: f.players.map(pk) });
    expect(ix.programId.toBase58()).toBe(fx.programId);
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("refund keeps the player order it is given", () => {
    const f = fx.instructions.refund;
    const players = f.players.map(pk).reverse();
    const ix = refundIx(program, { matchId: unhex(f.matchId), creator: pk(f.creator), players });
    expect(ix.keys.slice(2).map((k) => k.pubkey.toBase58())).toEqual([...f.players].reverse());
  });
  it("settle", () => {
    const f = fx.instructions.settle;
    const ix = settleIx(program, {
      authority: pk(f.authority),
      matchId: unhex(f.matchId),
      winner: pk(f.winner),
      treasury: pk(f.treasury),
      creator: pk(f.creator),
      resultHash: unhex(f.resultHash),
    });
    expect(ix.programId.toBase58()).toBe(fx.programId);
    expect(hex(ix.data)).toBe(f.data);
    expect(keys(ix)).toEqual(f.keys);
  });
  it("rejects a matchId that is not 16 bytes", () => {
    const k = pk(fx.instructions.settle.authority);
    for (const length of [15, 17]) {
      const matchId = new Uint8Array(length);
      expect(() => lockMatchIx(program, { authority: k, matchId })).toThrow(RangeError);
      expect(() => leaveMatchIx(program, { player: k, matchId })).toThrow(RangeError);
      expect(() => refundIx(program, { matchId, creator: k, players: [] })).toThrow(RangeError);
      const a = { authority: k, matchId, winner: k, treasury: k, creator: k, resultHash: new Uint8Array(32) };
      expect(() => settleIx(program, a)).toThrow(RangeError);
    }
  });
  it("rejects a resultHash that is not 32 bytes", () => {
    const k = pk(fx.instructions.settle.authority);
    const base = { authority: k, matchId: new Uint8Array(16), winner: k, treasury: k, creator: k };
    for (const length of [0, 31, 33]) {
      expect(() => settleIx(program, { ...base, resultHash: new Uint8Array(length) })).toThrow("resultHash");
    }
  });
  it("rejects out-of-range arguments", () => {
    const creator = pk(fx.instructions.createMatch.creator);
    const base = { creator, matchId: new Uint8Array(16), stake: 1n, maxPlayers: 2, settleDeadline: 0n };
    expect(() => createMatchIx(program, { ...base, matchId: new Uint8Array(8) })).toThrow(RangeError);
    expect(() => createMatchIx(program, { ...base, stake: -1n })).toThrow(RangeError);
    expect(() => createMatchIx(program, { ...base, stake: 1n << 64n })).toThrow(RangeError);
    expect(() => createMatchIx(program, { ...base, maxPlayers: 256 })).toThrow(RangeError);
    expect(() => createMatchIx(program, { ...base, maxPlayers: 1.5 })).toThrow(RangeError);
    expect(() => createMatchIx(program, { ...base, settleDeadline: 1n << 63n })).toThrow(RangeError);
    const c = pk(fx.instructions.initializeConfig.authority);
    expect(() => initializeConfigIx(program, { payer: c, authority: c, treasury: c, feeBps: 65536 })).toThrow(RangeError);
    expect(() => joinMatchIx(program, { player: c, matchId: new Uint8Array(15) })).toThrow(RangeError);
  });
});

describe("decodeConfig", () => {
  const f = fx.accounts.config;
  it("round-trips the fixture", () => {
    const r = decodeConfig(unhex(f.data));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.authority.toBase58()).toBe(f.authority);
    expect(r.value.treasury.toBase58()).toBe(f.treasury);
    expect(r.value.feeBps).toBe(f.feeBps);
    expect(r.value.bump).toBe(f.bump);
  });
  it("accepts a view with a non-zero byteOffset", () => {
    const raw = unhex(f.data);
    const buf = new Uint8Array(raw.length + 3);
    buf.set(raw, 3);
    expect(decodeConfig(buf.subarray(3)).ok).toBe(true);
  });
  it("rejects a wrong discriminator", () => {
    const b = unhex(f.data);
    b[0] = (b[0] as number) ^ 1;
    expect(decodeConfig(b)).toEqual({ ok: false, error: { kind: "bad_discriminator" } });
    expect(decodeConfig(unhex(fx.accounts.matchOpen.data.slice(0, f.data.length)))).toMatchObject({ ok: false });
  });
  it("rejects truncated input and trailing bytes", () => {
    const b = unhex(f.data);
    expect(decodeConfig(b.slice(0, b.length - 1))).toEqual({ ok: false, error: { kind: "bad_length", expected: 75, actual: 74 } });
    expect(decodeConfig(new Uint8Array(0))).toMatchObject({ ok: false, error: { kind: "bad_length" } });
    expect(decodeConfig(Uint8Array.of(...b, 0))).toMatchObject({ ok: false, error: { kind: "bad_length" } });
  });
});

describe("decodeMatch", () => {
  type Fx = Omit<(typeof fx.accounts)["matchOpen"], "players"> & { players: string[] };
  const check = (f: Fx) => {
    const r = decodeMatch(unhex(f.data));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const v = r.value;
    expect(hex(v.matchId)).toBe(f.matchId);
    expect(v.creator.toBase58()).toBe(f.creator);
    expect(v.stake.toString()).toBe(f.stake);
    expect(v.maxPlayers).toBe(f.maxPlayers);
    expect(v.players.map((p) => p.toBase58())).toEqual(f.players);
    expect(v.state).toBe(["Open", "Locked", "Settled", "Cancelled"][f.state]);
    expect(v.settleDeadline.toString()).toBe(f.settleDeadline);
    expect(hex(v.resultHash)).toBe(f.resultHash);
    expect(v.bump).toBe(f.bump);
  };
  it("round-trips an open match with no players", () => check(fx.accounts.matchOpen));
  it("round-trips a match with two players", () => check(fx.accounts.matchJoined));
  it("round-trips a settled match with a result hash", () => check(fx.accounts.matchSettled));
  it("rejects a wrong discriminator", () => {
    const b = unhex(fx.accounts.matchOpen.data);
    b[7] = (b[7] as number) ^ 1;
    expect(decodeMatch(b)).toEqual({ ok: false, error: { kind: "bad_discriminator" } });
  });
  it("rejects truncated input and trailing bytes", () => {
    const b = unhex(fx.accounts.matchJoined.data);
    expect(decodeMatch(b.slice(0, b.length - 1))).toMatchObject({ ok: false, error: { kind: "bad_length" } });
    expect(decodeMatch(new Uint8Array(0))).toMatchObject({ ok: false, error: { kind: "bad_length" } });
    expect(decodeMatch(Uint8Array.of(...b, 0))).toMatchObject({ ok: false, error: { kind: "bad_length" } });
  });
  it("rejects a player count above the maximum and an unknown state", () => {
    const b = unhex(fx.accounts.matchOpen.data);
    const tooMany = b.slice();
    new DataView(tooMany.buffer).setUint32(8 + 16 + 32 + 8 + 1, 7, true);
    expect(decodeMatch(tooMany)).toEqual({ ok: false, error: { kind: "invalid_field", field: "players" } });
    const badState = b.slice();
    badState[8 + 16 + 32 + 8 + 1 + 4] = 9; // no players, so state follows the length
    expect(decodeMatch(badState)).toEqual({ ok: false, error: { kind: "invalid_field", field: "state" } });
  });
});
