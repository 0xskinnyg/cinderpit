import { describe, expect, it } from "vitest";
import { explorerUrl, resolveCluster } from "../src/solanaCluster";

describe("resolveCluster", () => {
  it("defaults to localnet when unset or empty", () => {
    expect(resolveCluster(undefined)).toEqual({ ok: true, cluster: "localnet" });
    expect(resolveCluster("")).toEqual({ ok: true, cluster: "localnet" });
  });
  it.each(["localnet", "devnet", "testnet"] as const)("accepts %s", (c) => {
    expect(resolveCluster(c)).toEqual({ ok: true, cluster: c });
  });
  it.each(["mainnet-beta", "mainnet", "Devnet", " devnet", "garbage"])("rejects %j", (c) => {
    expect(resolveCluster(c)).toEqual({ ok: false, error: { kind: "unsupported_cluster", input: c } });
  });
});

describe("explorerUrl", () => {
  it("adds ?cluster= for devnet and testnet", () => {
    expect(explorerUrl("devnet", "tx", "SIG")).toBe("https://explorer.solana.com/tx/SIG?cluster=devnet");
    expect(explorerUrl("testnet", "address", "ADDR")).toBe("https://explorer.solana.com/address/ADDR?cluster=testnet");
  });
  it("uses the custom-URL variant on localnet", () => {
    expect(explorerUrl("localnet", "tx", "SIG")).toBe(
      "https://explorer.solana.com/tx/SIG?cluster=custom&customUrl=http%3A%2F%2F127.0.0.1%3A8899",
    );
  });
  it("honours a custom localnet RPC url", () => {
    expect(explorerUrl("localnet", "address", "A", "http://127.0.0.1:9000")).toContain("customUrl=http%3A%2F%2F127.0.0.1%3A9000");
  });
});
