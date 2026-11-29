import nacl from "tweetnacl";
import { describe, expect, it } from "vitest";
import type { Cluster } from "@cinderpit/chain";
import { base58Encode, createDevWallet, DEV_WALLET_STORAGE_KEY, DevWalletClusterError, type KeyValueStorage } from "../src/devWallet";

function fakeStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}
const counting = (fill: number) => (n: number) => new Uint8Array(n).fill(fill);

describe("createDevWallet", () => {
  it.each(["localnet", "devnet", "testnet"] as const)("exists on %s", (cluster) => {
    expect(createDevWallet({ cluster, storage: fakeStorage(), randomBytes: counting(1) }).cluster).toBe(cluster);
  });
  it.each(["mainnet-beta", "mainnet", "garbage"])("refuses to exist on %s", (c) => {
    const storage = fakeStorage();
    expect(() => createDevWallet({ cluster: c as Cluster, storage, randomBytes: counting(1) })).toThrow(DevWalletClusterError);
    expect(storage.data).toEqual({});
  });
  it("persists the keypair across reloads", () => {
    const storage = fakeStorage();
    const a = createDevWallet({ cluster: "devnet", storage, randomBytes: counting(7) });
    const b = createDevWallet({ cluster: "devnet", storage, randomBytes: counting(9) });
    expect(b.address).toBe(a.address);
    expect(b.publicKey).toEqual(a.publicKey);
  });
  it.each(["", "zz", "xyz".repeat(30), "AB".repeat(32), "ab".repeat(31)])("regenerates corrupt data %j", (bad) => {
    const storage = fakeStorage({ [DEV_WALLET_STORAGE_KEY]: bad });
    const w = createDevWallet({ cluster: "localnet", storage, randomBytes: counting(3) });
    expect(storage.data[DEV_WALLET_STORAGE_KEY]).toBe("03".repeat(32));
    expect(w.publicKey).toEqual(nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(3)).publicKey);
  });
  it("rejects a randomBytes source of the wrong length", () => {
    expect(() => createDevWallet({ cluster: "localnet", storage: fakeStorage(), randomBytes: () => new Uint8Array(5) })).toThrow(RangeError);
  });
  it("signs messages that verify", () => {
    const w = createDevWallet({ cluster: "localnet", storage: fakeStorage(), randomBytes: counting(5) });
    const msg = new TextEncoder().encode("hello");
    const sig = w.signMessage(msg);
    expect(nacl.sign.detached.verify(msg, sig, w.publicKey)).toBe(true);
    expect(nacl.sign.detached.verify(new TextEncoder().encode("other"), sig, w.publicKey)).toBe(false);
  });
  it("builds an airdrop request without sending it", () => {
    const w = createDevWallet({ cluster: "devnet", storage: fakeStorage(), randomBytes: counting(5) });
    expect(w.airdropRequest(1000)).toEqual({ jsonrpc: "2.0", id: 1, method: "requestAirdrop", params: [w.address, 1000] });
  });
  it.each([0, -1, 1.5, NaN, Infinity])("rejects airdrop amount %s", (n) => {
    const w = createDevWallet({ cluster: "devnet", storage: fakeStorage(), randomBytes: counting(5) });
    expect(() => w.airdropRequest(n)).toThrow(RangeError);
  });
});

describe("base58Encode", () => {
  it("encodes known vectors", () => {
    expect(base58Encode(new Uint8Array([]))).toBe("");
    expect(base58Encode(new Uint8Array([0, 0, 1]))).toBe("112");
    expect(base58Encode(new TextEncoder().encode("hello"))).toBe("Cn8eVZg");
    expect(base58Encode(new Uint8Array(32))).toBe("1".repeat(32));
  });
});
