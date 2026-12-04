import { describe, expect, it } from "vitest";
import { BET_PRESET_LAMPORTS, BET_PRESETS_SOL, decode, encode, MAX_MESSAGE_BYTES, MAX_BET_MS, type Message } from "../src/index";

const players = [{ id: 1, name: "a" }, { id: 2, name: "b", bot: true }];
const samples: Message[] = [
  { type: "hello", name: "ann" },
  { type: "hello", name: "ann", token: "tok" },
  { type: "create" },
  { type: "join", code: "ABCD" },
  { type: "quickplay" },
  { type: "ready" },
  { type: "setBots", count: 0 },
  { type: "setBots", count: 3 },
  { type: "input", seq: 3 },
  { type: "input", seq: 4, move: { x: 1, y: -1 }, cast: { spell: "fireball", x: 5, y: 6 } },
  { type: "input", seq: 5, cast: { spell: "scourge", x: 0, y: 0 } },
  { type: "ping", t: 12.5 },
  { type: "bet", amountLamports: "500000000" },
  { type: "bets", entries: [{ playerId: 1, color: 0, amountLamports: "500000000", shareBps: 10000 }], poolLamports: "500000000" },
  { type: "welcome", id: 7, token: "tok" },
  { type: "lobby", code: "ABCD", players, host: 1, bots: 0 },
  { type: "start", seed: 42, cfg: { dt: 0.05, maxHp: 100 }, players },
  {
    type: "start", seed: 42, players,
    cfg: { pillarCount: 3, pillarRadius: 0.8, iceCount: 2, iceRadius: 2.5, platformCount: 2, platformRadius: 2 },
  },
  {
    type: "snap", tick: 9, ack: 3,
    warlocks: [{ id: 1, x: 1, y: 2, vx: 0, vy: 0, hp: 100, alive: true, cd: { fireball: 0.5 } }],
    missiles: [{ id: 1, kind: "fireball", owner: 1, x: 0, y: 0, vx: 1, vy: 1, r: 0.5 }],
    zones: [{ id: 1, kind: "meteor", owner: 1, x: 0, y: 0, r: 2, t: 0, dur: 1 }],
    arena: { radius: 20 },
  },
  { type: "events", tick: 9, events: [{ type: "cast", spell: "blink", by: 1, x: 1, y: 1 }, { type: "death", id: 2, by: 1, lava: false }] },
  { type: "buy", item: "boots" },
  { type: "mode", spell: "lightning", mode: "b" },
  { type: "shop", gold: 3, items: ["armour", "ring"], secondsLeft: 27.5 },
  { type: "end", winner: 1 },
  { type: "pong", t: 12.5 },
  { type: "error", code: "bad", message: "nope" },
  { type: "authStart", pubkey: "11111111111111111111111111111112" },
  { type: "authProve", pubkey: "11111111111111111111111111111112", signature: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==" },
  { type: "authNonce", nonce: "abc123", expiresAt: 61000 },
  { type: "authOk", pubkey: "11111111111111111111111111111112" },
];

describe("protocol codec", () => {
  it.each(samples.map((m) => [m.type, m] as const))("round trips %s", (_t, msg) => {
    const enc = encode(msg);
    expect(enc.ok).toBe(true);
    if (!enc.ok) return;
    const dec = decode(enc.text);
    expect(dec).toEqual({ ok: true, msg });
  });

  it("rejects an unknown spell id in input.cast", () => {
    expect(decode(JSON.stringify({ type: "input", seq: 1, cast: { spell: "doom", x: 0, y: 0 } })).ok).toBe(false);
  });

  it("rejects unknown types", () => {
    const r = decode(JSON.stringify({ type: "nuke" }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("invalid");
  });

  it("rejects missing fields and extra fields", () => {
    expect(decode('{"type":"join"}').ok).toBe(false);
    expect(decode('{"type":"ready","x":1}').ok).toBe(false);
  });

  it("rejects bad numbers on decode", () => {
    expect(decode('{"type":"ping","t":NaN}').ok).toBe(false);
    expect(decode('{"type":"ping","t":1e999}').ok).toBe(false);
    expect(decode('{"type":"ping","t":"1"}').ok).toBe(false);
    expect(decode('{"type":"input","seq":1.5}').ok).toBe(false);
  });

  it("rejects bad setBots counts", () => {
    for (const c of ["-1", "4", "1.5", "null", '"2"']) expect(decode(`{"type":"setBots","count":${c}}`).ok).toBe(false);
    expect(decode('{"type":"setBots"}').ok).toBe(false);
    expect(decode('{"type":"setBots","count":1,"x":1}').ok).toBe(false);
    expect(decode('{"type":"lobby","code":"A","players":[],"host":1,"bots":4}').ok).toBe(false);
    expect(decode('{"type":"lobby","code":"A","players":[],"host":1}').ok).toBe(false);
  });

  it("accepts a lobby betMs from 0 to the maximum and rejects anything else", () => {
    const lobby = (betMs: string) => decode(`{"type":"lobby","code":"A","players":[],"host":1,"bots":0,"betMs":${betMs}}`).ok;
    for (const ok of ["0", "10000", String(MAX_BET_MS)]) expect(lobby(ok)).toBe(true);
    for (const bad of ["-1", "1.5", String(MAX_BET_MS + 1), "null", '"5"']) expect(lobby(bad)).toBe(false);
  });

  it("rejects bad mode messages", () => {
    expect(decode('{"type":"mode","spell":"nuke","mode":"a"}').ok).toBe(false);
    expect(decode('{"type":"mode","spell":"lightning","mode":"c"}').ok).toBe(false);
    expect(decode('{"type":"mode","spell":"lightning"}').ok).toBe(false);
    expect(decode('{"type":"mode","mode":"a"}').ok).toBe(false);
    expect(decode('{"type":"mode","spell":"lightning","mode":"a","extra":1}').ok).toBe(false);
    const big = JSON.stringify({ type: "mode", spell: "lightning", mode: "a", pad: "x".repeat(MAX_MESSAGE_BYTES) });
    expect(decode(big).ok).toBe(false);
  });

  it("rejects bad buy and shop messages", () => {
    expect(decode('{"type":"buy","item":"sword"}').ok).toBe(false);
    expect(decode('{"type":"buy"}').ok).toBe(false);
    expect(decode('{"type":"shop","gold":NaN,"items":[],"secondsLeft":1}').ok).toBe(false);
    expect(decode('{"type":"shop","gold":-1,"items":[],"secondsLeft":1}').ok).toBe(false);
    expect(decode('{"type":"shop","gold":1,"items":[],"secondsLeft":-1}').ok).toBe(false);
    expect(decode('{"type":"shop","gold":1,"items":["sword"],"secondsLeft":1}').ok).toBe(false);
    expect(encode({ type: "shop", gold: NaN, items: [], secondsLeft: 1 }).ok).toBe(false);
    expect(encode({ type: "shop", gold: 1, items: [], secondsLeft: -1 }).ok).toBe(false);
  });

  it("rejects bad numbers on encode", () => {
    expect(encode({ type: "ping", t: NaN }).ok).toBe(false);
    expect(encode({ type: "ping", t: Infinity }).ok).toBe(false);
    expect(encode({ type: "ping", t: -Infinity }).ok).toBe(false);
  });

  it("rejects non-finite terrain numbers in the start cfg", () => {
    const players = [{ id: 1, name: "a", color: 0 }];
    for (const k of ["pillarRadius", "iceCount", "iceRadius", "platformCount", "platformRadius"]) {
      expect(decode(`{"type":"start","seed":1,"cfg":{"${k}":NaN},"players":[]}`).ok).toBe(false);
      expect(encode({ type: "start", seed: 1, cfg: { [k]: Infinity }, players }).ok).toBe(false);
      expect(encode({ type: "start", seed: 1, cfg: { [k]: -Infinity }, players }).ok).toBe(false);
      expect(encode({ type: "start", seed: 1, cfg: { [k]: 2 }, players }).ok).toBe(true);
    }
  });

  it("rejects oversize input by bytes, not characters", () => {
    const big = JSON.stringify({ type: "ping", t: 1, pad: "x".repeat(MAX_MESSAGE_BYTES) });
    const r = decode(big);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("too_large");
    const multi = `{"type":"hello","name":"${"€".repeat(1400)}"}`;
    expect(multi.length).toBeLessThan(MAX_MESSAGE_BYTES);
    const m = decode(multi);
    expect(m.ok).toBe(false);
    if (!m.ok) expect(m.error.code).toBe("too_large");
  });

  it("rejects oversize on encode", () => {
    const warlocks = Array.from({ length: 16 }, (_, i) => ({
      id: i, x: 123.456789012345, y: 123.456789012345, vx: 1.23456789012345, vy: 1.23456789012345, hp: 99.123456789, alive: true,
      cd: { fireball: 1.123456789, lightning: 1.123456789, meteor: 1.123456789, blink: 1.123456789 },
    }));
    const r = encode({ type: "snap", tick: 1, ack: 1, warlocks, missiles: Array.from({ length: 64 }, (_, i) => ({ id: i, kind: "fireball" as const, owner: 1, x: 1.123456789, y: 1.123456789, vx: 1.123456789, vy: 1.123456789, r: 0.5 })), zones: [], arena: { radius: 1 } });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("too_large");
  });

  it("accepts exactly 4096 bytes and rejects 4097", () => {
    const base = '{"type":"ping","t":1}';
    const at = base + " ".repeat(MAX_MESSAGE_BYTES - base.length);
    expect(at.length).toBe(MAX_MESSAGE_BYTES);
    expect(decode(at).ok).toBe(true);
    const over = decode(at + " ");
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.error.code).toBe("too_large");
  });

  it("counts 4-byte characters by UTF-8 size", () => {
    const text = `{"type":"hello","name":"${"😀".repeat(1100)}"}`;
    expect(text.length).toBeLessThan(MAX_MESSAGE_BYTES);
    expect(text.length + 1100 * 2).toBeGreaterThan(MAX_MESSAGE_BYTES); // each 😀: 2 UTF-16 units, 4 UTF-8 bytes
    const r = decode(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("too_large");
  });

  it("rejects non-JSON input without throwing", () => {
    for (const s of ["", "hello", "{", "undefined", "{'type':'ping'}"]) {
      const r = decode(s);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.code).toBe("not_json");
    }
    expect(decode("null").ok).toBe(false);
    expect(decode("[]").ok).toBe(false);
    expect(decode(123 as unknown as string).ok).toBe(false);
  });

  it("rejects malformed wallet auth fields", () => {
    expect(decode('{"type":"authStart","pubkey":"0OIl"}').ok).toBe(false);
    expect(decode('{"type":"authStart","pubkey":"11111111111111111111111111111112xyyyyyyyyyyyyyyyyyyyy"}').ok).toBe(false);
    expect(decode('{"type":"authProve","pubkey":"11111111111111111111111111111112","signature":"AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"}').ok).toBe(false);
    const huge = JSON.stringify({ type: "authProve", pubkey: "11111111111111111111111111111112", signature: "A".repeat(5000) });
    expect(decode(huge)).toMatchObject({ ok: false, error: { code: "too_large" } });
  });
});

describe("bet messages", () => {
  const bet = (a: unknown) => decode(JSON.stringify({ type: "bet", amountLamports: a })).ok;
  it("accepts every preset", () => {
    for (const v of BET_PRESET_LAMPORTS) expect(bet(v)).toBe(true);
    expect(BET_PRESET_LAMPORTS.length).toBe(BET_PRESETS_SOL.length);
  });
  it("rejects non-preset, negative, non-numeric and non-string amounts", () => {
    for (const v of ["123", "-100000000", "abc", "1e9", "0.5", "", 500000000, null]) expect(bet(v)).toBe(false);
  });
  it("rejects malformed bets broadcasts", () => {
    const e = { playerId: 1, color: 0, amountLamports: "1", shareBps: 10000 };
    const t = (m: unknown) => decode(JSON.stringify(m)).ok;
    expect(t({ type: "bets", entries: [e], poolLamports: "1" })).toBe(true);
    expect(t({ type: "bets", entries: [{ ...e, amountLamports: "-1" }], poolLamports: "1" })).toBe(false);
    expect(t({ type: "bets", entries: [{ ...e, shareBps: 10001 }], poolLamports: "1" })).toBe(false);
    expect(t({ type: "bets", entries: [e], poolLamports: "x" })).toBe(false);
  });
  it("enforces the 4 KB limit on bets", () => {
    const r = decode(JSON.stringify({ type: "bet", amountLamports: "100000000", pad: "x".repeat(MAX_MESSAGE_BYTES) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.code).toBe("too_large");
  });
});
