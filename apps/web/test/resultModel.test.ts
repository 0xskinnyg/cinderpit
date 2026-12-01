import { describe, expect, it } from "vitest";
import { computePayouts } from "@cinderpit/chain";
import { buildResult } from "../src/resultModel";
import { NO_BETS, type BetsState } from "../src/onlineFlow";

const players = [{ id: 1, name: "Ann", color: 2 }, { id: 2, name: "Bob", color: 3 }, { id: 3, name: "Cy", color: 1 }];
const bets = (...a: [number, string][]): BetsState => ({
  entries: a.map(([playerId, amountLamports]) => ({ playerId, color: playerId, amountLamports, shareBps: 0 })),
  poolLamports: String(a.reduce((s, [, v]) => s + BigInt(v), 0n)),
});
const B = bets([1, "100000000"], [2, "300000000"]);

describe("buildResult", () => {
  it("win: winner gets the net pot", () => {
    const r = buildResult(2, players, B, 2);
    expect(r.won).toBe(true);
    expect(r.headline).toBe("VICTORY");
    expect(r.poolLamports).toBe(400_000_000n);
    expect(r.payoutLamports).toBe(372_000_000n); // 400M - 5% - 2%
    expect(r.winnerColor).toBe(3);
    expect(r.lines.join("\n")).toContain("your payout: 0.372 SOL");
  });
  it("loss: bet shown, payout zero", () => {
    const r = buildResult(2, players, B, 1);
    expect(r.won).toBe(false);
    expect(r.headline).toBe("DEFEAT");
    expect(r.betLamports).toBe(100_000_000n);
    expect(r.payoutLamports).toBe(0n);
    expect(r.winnerName).toBe("Bob");
  });
  it("spectator with no bet", () => {
    const r = buildResult(2, players, B, 3);
    expect(r.betLamports).toBe(0n);
    expect(r.payoutLamports).toBe(0n);
    expect(r.lines).toContain("you did not bet");
    expect(buildResult(2, players, B, null).headline).toBe("Bob WINS");
  });
  it("0-bet match", () => {
    const r = buildResult(1, players, NO_BETS, 1);
    expect(r.won).toBe(true);
    expect(r.poolLamports).toBe(0n);
    expect(r.payoutLamports).toBe(0n);
    expect(r.lines).toEqual(["no bets in this match"]);
    expect(buildResult(1, players, bets([1, "0"]), 1).poolLamports).toBe(0n);
  });
  it("winner without a bet pays nothing and does not throw", () => {
    const r = buildResult(3, players, B, 1);
    expect(r.payoutLamports).toBe(0n);
    expect(r.poolLamports).toBe(400_000_000n);
  });
  it("unknown winner id falls back to ?", () => {
    expect(buildResult(9, players, B, 1).winnerName).toBe("?");
  });
  it("payouts plus fees equal the pool", () => {
    const b = bets([1, "100000000"], [2, "333333333"], [3, "1"]);
    const r = computePayouts([{ playerId: "1", lamports: 100000000n }, { playerId: "2", lamports: 333333333n }, { playerId: "3", lamports: 1n }], ["2"]);
    if (!r.ok) throw new Error("payout");
    expect(r.payouts[0]!.lamports + r.fee + r.revShare).toBe(r.pool);
    expect(buildResult(2, players, b, 2).payoutLamports).toBe(r.payouts[0]!.lamports);
  });
  it("maps warlock ids to session ids when colour differs from the session id", () => {
    // sessions 10 (colour 2) and 11 (colour 3); the server's end.winner and start.players use warlock ids 2 and 3
    const lobby = [{ id: 10, color: 2 }, { id: 11, color: 3 }];
    const ps = [{ id: 2, name: "Ann", color: 2 }, { id: 3, name: "Bob", color: 3 }];
    const b = bets([10, "100000000"], [11, "300000000"]);
    const win = buildResult(3, ps, b, 11, lobby);
    expect(win.headline).toBe("VICTORY");
    expect(win.payoutLamports).toBe(372_000_000n);
    const lose = buildResult(3, ps, b, 10, lobby);
    expect(lose.headline).toBe("DEFEAT");
    expect(lose.betLamports).toBe(100_000_000n);
    expect(lose.winnerName).toBe("Bob");
  });
});
