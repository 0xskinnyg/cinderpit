import { describe, expect, it } from "vitest";
import { computePayouts, type Bet } from "../src/index";

const bet = (playerId: string, lamports: bigint): Bet => ({ playerId, lamports });

describe("computePayouts", () => {
  it("single winner takes pool minus 5% and 2%", () => {
    const r = computePayouts([bet("a", 1000n), bet("b", 1000n)], ["a"]);
    expect(r).toEqual({ ok: true, pool: 2000n, fee: 100n, revShare: 40n, net: 1860n, payouts: [{ playerId: "a", lamports: 1860n }] });
  });

  it("splits net among winners relative to their bets, remainder to the first", () => {
    const r = computePayouts([bet("a", 1n), bet("b", 2n), bet("c", 100n)], ["a", "b"]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // pool 103, fee 5, rev 2, net 96; a = floor(96/3)=32, b = 64
    expect(r.payouts).toEqual([{ playerId: "a", lamports: 32n }, { playerId: "b", lamports: 64n }]);
  });

  it("payouts + fee + revShare === pool for many bet sets", () => {
    let seed = 12345n;
    const next = () => (seed = (seed * 6364136223846793005n + 1442695040888963407n) % (1n << 64n));
    for (let i = 0; i < 500; i++) {
      const n = 1 + Number(next() % 6n);
      const bets = Array.from({ length: n }, (_, k) => bet(`p${k}`, 1n + (next() % 10_000_000_007n)));
      const winners = bets.filter((_, k) => k === 0 || next() % 2n === 0n).map((b) => b.playerId);
      const r = computePayouts(bets, winners);
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const paid = r.payouts.reduce((s, p) => s + p.lamports, 0n);
      expect(paid + r.fee + r.revShare).toBe(r.pool);
      expect(r.pool).toBe(bets.reduce((s, b) => s + b.lamports, 0n));
      for (const p of r.payouts) expect(p.lamports >= 0n).toBe(true);
    }
  });

  it("handles odd lamports exactly", () => {
    const r = computePayouts([bet("a", 3n), bet("b", 4n)], ["b"]);
    expect(r.ok && r.fee + r.revShare + r.payouts[0]!.lamports).toBe(7n);
  });

  it("supports custom bps", () => {
    const r = computePayouts([bet("a", 100n)], ["a"], { feeBps: 0n, revShareBps: 0n });
    expect(r).toMatchObject({ ok: true, fee: 0n, revShare: 0n, net: 100n });
  });

  it("rejects empty bets", () => expect(computePayouts([], ["a"])).toEqual({ ok: false, error: { kind: "no_bets" } }));
  it("rejects zero bet", () => expect(computePayouts([bet("a", 0n)], ["a"])).toEqual({ ok: false, error: { kind: "bad_bet", playerId: "a" } }));
  it("rejects negative bet", () => expect(computePayouts([bet("a", -1n)], ["a"])).toEqual({ ok: false, error: { kind: "bad_bet", playerId: "a" } }));
  it("rejects non-bigint bet", () =>
    expect(computePayouts([{ playerId: "a", lamports: 5 as unknown as bigint }], ["a"])).toEqual({ ok: false, error: { kind: "bad_bet", playerId: "a" } }));
  it("rejects duplicate players", () =>
    expect(computePayouts([bet("a", 1n), bet("a", 1n)], ["a"])).toEqual({ ok: false, error: { kind: "duplicate_player", playerId: "a" } }));
  it("rejects no winners", () => expect(computePayouts([bet("a", 1n)], [])).toEqual({ ok: false, error: { kind: "no_winners" } }));
  it("rejects unknown winner", () =>
    expect(computePayouts([bet("a", 1n)], ["z"])).toEqual({ ok: false, error: { kind: "unknown_winner", playerId: "z" } }));
  it("rejects duplicate winner", () =>
    expect(computePayouts([bet("a", 1n)], ["a", "a"])).toEqual({ ok: false, error: { kind: "duplicate_winner", playerId: "a" } }));
  it("rejects bad bps", () => {
    const bad = { ok: false, error: { kind: "bad_bps" } };
    expect(computePayouts([bet("a", 1n)], ["a"], { feeBps: -1n })).toEqual(bad);
    expect(computePayouts([bet("a", 1n)], ["a"], { revShareBps: -1n })).toEqual(bad);
    expect(computePayouts([bet("a", 1n)], ["a"], { feeBps: 9000n, revShareBps: 1001n })).toEqual(bad);
    expect(computePayouts([bet("a", 1n)], ["a"], { feeBps: 5 as unknown as bigint })).toEqual(bad);
  });
});
