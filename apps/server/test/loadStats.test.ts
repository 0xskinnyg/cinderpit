import { describe, expect, it } from "vitest";
import { bytesPerSecondPerPlayer, percentile, summarizeLoad } from "../src/loadStats.js";

describe("percentile", () => {
  it("uses nearest rank and does not mutate the input", () => {
    const xs = [5, 1, 4, 2, 3, 10, 9, 8, 7, 6];
    expect(percentile(xs, 50)).toBe(5);
    expect(percentile(xs, 99)).toBe(10);
    expect(percentile(xs, 0)).toBe(1);
    expect(percentile(xs, 100)).toBe(10);
    expect(xs[0]).toBe(5);
  });
  it("clamps p and is NaN when empty", () => {
    expect(percentile([1, 2], 500)).toBe(2);
    expect(percentile([1, 2], -5)).toBe(1);
    expect(percentile([], 50)).toBeNaN();
  });
});

describe("bytesPerSecondPerPlayer", () => {
  it("divides by seconds and players", () => {
    expect(bytesPerSecondPerPlayer(80_000, 10_000, 4)).toBe(2000);
  });
  it("is 0 for an empty run or no players", () => {
    expect(bytesPerSecondPerPlayer(100, 0, 4)).toBe(0);
    expect(bytesPerSecondPerPlayer(100, 1000, 0)).toBe(0);
  });
});

describe("summarizeLoad", () => {
  it("combines the figures", () => {
    const r = summarizeLoad({ tickMs: [1, 2, 3, 4], totalBytes: 4000, elapsedMs: 1000, players: 2, droppedInputs: 7 });
    expect(r).toEqual({ ticks: 4, tickP50Ms: 2, tickP99Ms: 4, bytesPerSecPerPlayer: 2000, droppedInputs: 7 });
  });
});
