import { describe, expect, it } from "vitest";
import { betSecondsLeft, botControls, PRESETS, buildSlices, formatPercent, formatSol, sharesBps, sliceAt } from "../src/lobbyModel";

const bet = (playerId: number, sol: string) => ({ playerId, color: playerId, amountLamports: (BigInt(sol) * 1_000_000_000n).toString() });

describe("lobbyModel", () => {
  it("presets match the protocol", () => {
    expect(PRESETS.map((p) => p.sol)).toEqual(["0.1", "0.5", "1", "5", "10", "25"]);
    expect(PRESETS[0]!.lamports).toBe("100000000");
  });
  it("counts the betting window down from arrival and never below 0", () => {
    expect(betSecondsLeft(10_000, 500, 500)).toBe(10);
    expect(betSecondsLeft(10_000, 500, 1501)).toBe(9);
    expect(betSecondsLeft(10_000, 500, 10_499)).toBe(1);
    expect(betSecondsLeft(10_000, 500, 10_500)).toBe(0);
    expect(betSecondsLeft(10_000, 500, 60_000)).toBe(0);
  });
  it("empty pool has no slices and zero shares", () => {
    expect(buildSlices([])).toEqual([]);
    expect(buildSlices([bet(0, "0")])).toEqual([]);
    expect(sharesBps([])).toEqual([]);
    expect(sharesBps([0n, 0n])).toEqual([0, 0]);
    expect(sliceAt([], 10)).toBe(-1);
  });
  it("single player owns the full circle", () => {
    const s = buildSlices([bet(3, "5")]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ playerId: 3, shareBps: 10000, startDeg: 0, endDeg: 360 });
  });
  it("several players: shares sum to 100% and slices are contiguous to 360", () => {
    const s = buildSlices([bet(0, "1"), bet(1, "1"), bet(2, "1")]);
    expect(s.reduce((a, x) => a + x.shareBps, 0)).toBe(10000);
    expect(s[0]!.startDeg).toBe(0);
    for (let i = 1; i < s.length; i++) expect(s[i]!.startDeg).toBe(s[i - 1]!.endDeg);
    expect(s[2]!.endDeg).toBe(360);
    expect(s.map((x) => x.shareBps).sort()).toEqual([3333, 3333, 3334]);
  });
  it("shares follow amounts", () => {
    const s = buildSlices([bet(0, "1"), bet(1, "3")]);
    expect(s.map((x) => x.shareBps)).toEqual([2500, 7500]);
    expect(s[0]!.endDeg).toBe(90);
  });
  it("sliceAt wraps angles", () => {
    const s = buildSlices([bet(0, "1"), bet(1, "3")]);
    expect(sliceAt(s, 10)).toBe(0);
    expect(sliceAt(s, 90)).toBe(1);
    expect(sliceAt(s, -10)).toBe(1);
    expect(sliceAt(s, 370)).toBe(0);
  });
  it("formats SOL and percent", () => {
    expect(formatSol("100000000")).toBe("0.1");
    expect(formatSol(25_000_000_000n)).toBe("25");
    expect(formatSol(0n)).toBe("0");
    expect(formatSol("1500000001")).toBe("1.500000001");
    expect(formatPercent(3333)).toBe("33.3%");
    expect(formatPercent(10000)).toBe("100.0%");
    expect(formatPercent(0)).toBe("0.0%");
  });
});

describe("botControls", () => {
  it("hides the controls from non-hosts", () => {
    expect(botControls(false, 1, 0)).toEqual({ visible: false, canAdd: false, canRemove: false });
  });
  it("host can add until the room is full and remove only when there are bots", () => {
    expect(botControls(true, 1, 0)).toEqual({ visible: true, canAdd: true, canRemove: false });
    expect(botControls(true, 1, 3)).toEqual({ visible: true, canAdd: false, canRemove: true });
    expect(botControls(true, 2, 2)).toMatchObject({ canAdd: false, canRemove: true });
  });
});
