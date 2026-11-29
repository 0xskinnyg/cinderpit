import { describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { matchAddress, parseCluster, potAndFee } from "../src/index";

describe("parseCluster", () => {
  for (const c of ["localnet", "devnet", "testnet"]) {
    it(`accepts ${c}`, () => expect(parseCluster(c)).toEqual({ ok: true, cluster: c }));
  }
  for (const c of ["mainnet-beta", "mainnet", "", "Devnet", "DEVNET", " devnet", "devnet ", "devnet\n", "localhost"]) {
    it(`rejects ${JSON.stringify(c)}`, () => {
      const r = parseCluster(c);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.kind).toBe("unsupported_cluster");
    });
  }
});

describe("potAndFee", () => {
  const ok = (s: bigint, p: number, f: bigint) => {
    const r = potAndFee(s, p, f);
    if (!r.ok) throw new Error("expected ok");
    return r;
  };
  it("computes a simple case", () => {
    expect(ok(1000n, 4, 250n)).toMatchObject({ pot: 4000n, fee: 100n, payout: 3900n });
  });
  it("rounds the fee down", () => {
    expect(ok(1n, 3, 500n)).toMatchObject({ pot: 3n, fee: 0n, payout: 3n });
    expect(ok(7n, 3, 500n)).toMatchObject({ pot: 21n, fee: 1n, payout: 20n });
  });
  it("clamps fee above 500 bps", () => {
    const r = ok(10_000n, 2, 10_000n);
    expect(r.fee).toBe(1000n);
    expect(r.feeBps).toBe(500n);
    expect(r).toEqual(ok(10_000n, 2, 500n));
  });
  it("allows zero stake and zero fee", () => {
    expect(ok(0n, 2, 100n)).toMatchObject({ pot: 0n, fee: 0n, payout: 0n });
    expect(ok(5n, 2, 0n)).toMatchObject({ fee: 0n, payout: 10n });
  });
  it("rejects bad input", () => {
    expect(potAndFee(-1n, 2, 0n)).toEqual({ ok: false, error: { kind: "negative_stake" } });
    for (const p of [0, -1, 1.5, NaN, Infinity]) {
      expect(potAndFee(1n, p, 0n)).toEqual({ ok: false, error: { kind: "bad_players" } });
    }
    expect(potAndFee(1n, 2, -1n)).toEqual({ ok: false, error: { kind: "bad_fee" } });
  });
  it("conserves pot = payout + fee and fee <= 5%", () => {
    const stakes = [0n, 1n, 2n, 3n, 7n, 99n, 1000n, 123_456_789n, 10n ** 12n + 7n, 2n ** 63n];
    const fees = [0n, 1n, 99n, 250n, 499n, 500n, 501n, 9999n, 10_000n, 10n ** 9n];
    let n = 0;
    for (const s of stakes) for (let p = 1; p <= 16; p++) for (const f of fees) {
      const r = ok(s, p, f);
      expect(r.payout + r.fee).toBe(r.pot);
      expect(r.pot).toBe(s * BigInt(p));
      expect(r.fee * 10_000n <= r.pot * 500n).toBe(true);
      expect(r.payout >= 0n).toBe(true);
      n++;
    }
    expect(n).toBe(1600);
  });
});

describe("matchAddress", () => {
  const program = Keypair.generate().publicKey;
  it("is deterministic", () => {
    const a = matchAddress(program, 1n);
    const b = matchAddress(program, 1n);
    expect(a.address.equals(b.address)).toBe(true);
    expect(a.bump).toBe(b.bump);
  });
  it("differs per match id and per program", () => {
    expect(matchAddress(program, 1n).address.equals(matchAddress(program, 2n).address)).toBe(false);
    const other = Keypair.generate().publicKey;
    expect(matchAddress(program, 1n).address.equals(matchAddress(other, 1n).address)).toBe(false);
  });
  it("accepts u64 bounds", () => {
    expect(() => matchAddress(program, 0n)).not.toThrow();
    expect(() => matchAddress(program, 2n ** 64n - 1n)).not.toThrow();
  });
  it("rejects ids outside u64", () => {
    expect(() => matchAddress(program, -1n)).toThrow(RangeError);
    expect(() => matchAddress(program, 2n ** 64n)).toThrow(RangeError);
  });
});
