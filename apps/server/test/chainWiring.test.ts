import { describe, expect, it } from "vitest";
import { Keypair, SystemProgram } from "@solana/web3.js";
import type { Transaction } from "@solana/web3.js";
import { createChainClient, parseAuthorityKey, settlerFromConfig } from "../src/chainWiring.js";
import type { ChainIo } from "../src/chainWiring.js";
import { parseConfig } from "../src/config.js";
import { buildServer } from "../src/main.js";
import { Web3Settler } from "../src/web3Settler.js";

const kp = Keypair.generate();
const keyJson = JSON.stringify([...kp.secretKey]);

function fakeIo(): ChainIo & { sent: Transaction[]; urls: string[] } {
  return { sent: [], urls: [], send: async function (tx) { this.sent.push(tx); }, getAccountData: async () => null };
}

describe("parseAuthorityKey", () => {
  it("reads a 64 byte JSON array", () => {
    expect(parseAuthorityKey(keyJson).publicKey.equals(kp.publicKey)).toBe(true);
  });
  it("rejects bad input without echoing it", () => {
    for (const bad of ["nope", "[1,2,3]", JSON.stringify(new Array(64).fill(300)), "{}"]) {
      expect(() => parseAuthorityKey(bad)).toThrow(/AUTHORITY_KEY/);
      try { parseAuthorityKey(bad); } catch (e) { expect(String(e)).not.toContain(bad); }
    }
  });
  it("rejects a 64 byte array that is not a keypair", () => {
    expect(() => parseAuthorityKey(JSON.stringify(new Array(64).fill(1)))).toThrow(/not a valid keypair/);
  });
});

describe("settlerFromConfig", () => {
  it("builds a Web3Settler when the pair is set, using the rpc url", () => {
    const io = fakeIo();
    const cfg = parseConfig({ SOLANA_RPC_URL: "http://127.0.0.1:8899", AUTHORITY_KEY: keyJson });
    const s = settlerFromConfig(cfg.chain, { nowSec: () => 1, io: (u) => { io.urls.push(u); return io; } });
    expect(s).toBeInstanceOf(Web3Settler);
    expect(io.urls).toEqual(["http://127.0.0.1:8899"]);
  });
  it("builds nothing when neither is set", () => {
    expect(settlerFromConfig(parseConfig({}).chain, { nowSec: () => 1, io: () => { throw new Error("no io"); } })).toBeUndefined();
  });
  it("sends the authority-signed transaction through the io", async () => {
    const io = fakeIo();
    await createChainClient(io, kp).sendAsAuthority([
      SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: kp.publicKey, lamports: 1 }),
    ]);
    expect(io.sent).toHaveLength(1);
  });
});

describe("buildServer settler", () => {
  const base = { config: parseConfig({ PORT: "0" }), distDir: "", logger: { log: () => {} } };
  it("exposes the settler only when one is given", () => {
    const settler = settlerFromConfig(parseConfig({ SOLANA_RPC_URL: "http://x", AUTHORITY_KEY: keyJson }).chain, { nowSec: () => 1, io: () => fakeIo() });
    const withS = buildServer({ ...base, settler });
    const without = buildServer(base);
    expect(withS.settler).toBe(settler);
    expect(without.settler).toBeUndefined();
    withS.stop(); without.stop();
  });
});
