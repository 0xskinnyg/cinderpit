import { describe, expect, it } from "vitest";
import { Keypair, PublicKey, type TransactionInstruction } from "@solana/web3.js";
import {
  CONFIG_DISCRIMINATOR,
  CONFIG_SIZE,
  DISCRIMINATORS,
  MATCH_DISCRIMINATOR,
  MATCH_SIZE,
  configAddress,
  matchAddressFromId,
} from "@cinderpit/chain";
import { Web3Settler, onChainMatchId, parseResultHash, type ChainClient } from "../src/web3Settler.js";

const programId = Keypair.generate().publicKey;
const authority = Keypair.generate().publicKey;
const treasury = Keypair.generate().publicKey;
const creator = authority;
const A = Keypair.generate().publicKey;
const B = Keypair.generate().publicKey;
const HASH = "ab".repeat(32);

function configBytes(): Uint8Array {
  const b = Buffer.alloc(CONFIG_SIZE);
  b.set(CONFIG_DISCRIMINATOR, 0);
  b.set(authority.toBytes(), 8);
  b.set(treasury.toBytes(), 40);
  b.writeUInt16LE(250, 72);
  return b;
}

function matchBytes(matchId: Uint8Array, state: number, players: PublicKey[]): Uint8Array {
  const b = Buffer.alloc(MATCH_SIZE);
  let o = 0;
  b.set(MATCH_DISCRIMINATOR, o); o += 8;
  b.set(matchId, o); o += 16;
  b.set(creator.toBytes(), o); o += 32;
  b.writeBigUInt64LE(100n, o); o += 8;
  b[o++] = 2;
  b.writeUInt32LE(players.length, o); o += 4;
  players.forEach((p, i) => b.set(p.toBytes(), o + i * 32));
  o += 32 * players.length;
  b[o++] = state;
  b.writeBigInt64LE(5000n, o); o += 8;
  return b;
}

class FakeClient implements ChainClient {
  sent: TransactionInstruction[][] = [];
  accounts = new Map<string, Uint8Array>();
  fail = false;
  async sendAsAuthority(ixs: TransactionInstruction[]) {
    if (this.fail) throw new Error("rpc down");
    this.sent.push(ixs);
  }
  async getAccountData(a: PublicKey) {
    return this.accounts.get(a.toBase58()) ?? null;
  }
}

function make(state = 1, players = [A, B]) {
  const client = new FakeClient();
  const settler = new Web3Settler({ client, programId, authority, nowSec: () => 1000, settleWindowSec: 600 });
  const id = onChainMatchId("m1");
  client.accounts.set(configAddress(programId).toBase58(), configBytes());
  client.accounts.set(matchAddressFromId(programId, id).toBase58(), matchBytes(id, state, players));
  return { client, settler, id };
}

const disc = (ix: TransactionInstruction) => [...ix.data.subarray(0, 8)];

describe("Web3Settler", () => {
  it("openMatch sends create_match from the authority with the deadline from the injected clock", async () => {
    const { client, settler } = make();
    await settler.openMatch("m1", 100, ["x", "y"]);
    const ix = client.sent[0]![0]!;
    expect(disc(ix)).toEqual([...DISCRIMINATORS.createMatch]);
    expect(ix.data.readBigInt64LE(8 + 16 + 8 + 1)).toBe(1600n);
    expect(ix.data[8 + 16 + 8]).toBe(2);
  });

  it("openMatch rejects a bad stake without sending", async () => {
    const { client, settler } = make();
    await expect(settler.openMatch("m1", 0, ["x", "y"])).rejects.toThrow(/stake/);
    expect(client.sent).toHaveLength(0);
  });

  it("confirmDeposits lists the players on chain, and none when the account is missing", async () => {
    const { settler } = make(0, [A]);
    expect(await settler.confirmDeposits("m1")).toEqual([A.toBase58()]);
    expect(await settler.confirmDeposits("nope")).toEqual([]);
  });

  it("settle locks an Open match and settles in one transaction, paying the treasury from config", async () => {
    const { client, settler } = make(0);
    await settler.settle("m1", B.toBase58(), HASH);
    const ixs = client.sent[0]!;
    expect(ixs.map(disc)).toEqual([[...DISCRIMINATORS.lockMatch], [...DISCRIMINATORS.settle]]);
    const keys = ixs[1]!.keys.map((k) => k.pubkey.toBase58());
    expect(keys.slice(3)).toEqual([B.toBase58(), treasury.toBase58(), creator.toBase58()]);
  });

  it("settle of a Locked match sends only settle", async () => {
    const { client, settler } = make(1);
    await settler.settle("m1", A.toBase58(), HASH);
    expect(client.sent[0]!.map(disc)).toEqual([[...DISCRIMINATORS.settle]]);
  });

  it("settle refuses an already finished match, a bad hash, a missing match and a missing config", async () => {
    const done = make(2);
    await expect(done.settler.settle("m1", A.toBase58(), HASH)).rejects.toThrow(/Settled/);
    const bad = make(1);
    await expect(bad.settler.settle("m1", A.toBase58(), "zz")).rejects.toThrow(/hex/);
    await expect(bad.settler.settle("other", A.toBase58(), HASH)).rejects.toThrow(/not found/);
    bad.client.accounts.delete(configAddress(programId).toBase58());
    await expect(bad.settler.settle("m1", A.toBase58(), HASH)).rejects.toThrow(/config/);
    expect(bad.client.sent).toHaveLength(0);
  });

  it("refund passes the players in on-chain order", async () => {
    const { client, settler } = make(0, [B, A]);
    await settler.refund("m1");
    const ix = client.sent[0]!;
    expect(disc(ix[0]!)).toEqual([...DISCRIMINATORS.refund]);
    expect(ix[0]!.keys.slice(2).map((k) => k.pubkey.toBase58())).toEqual([B.toBase58(), A.toBase58()]);
  });

  it("refund of a missing match fails, and a chain failure propagates", async () => {
    const { client, settler } = make();
    await expect(settler.refund("nope")).rejects.toThrow(/not found/);
    client.fail = true;
    await expect(settler.settle("m1", A.toBase58(), HASH)).rejects.toThrow(/rpc down/);
  });

  it("match ids are 16 bytes and stable; hashes must be 32 bytes of hex", () => {
    expect(onChainMatchId("m1")).toHaveLength(16);
    expect(onChainMatchId("m1")).toEqual(onChainMatchId("m1"));
    expect(onChainMatchId("m1")).not.toEqual(onChainMatchId("m2"));
    expect(parseResultHash(HASH)).toHaveLength(32);
    expect(() => parseResultHash("ab")).toThrow();
  });
});
