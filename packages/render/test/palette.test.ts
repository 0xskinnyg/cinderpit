import { describe, expect, it } from "vitest";
import { PLAYER_COLOR, THEMES, warlockTint, WARLOCK_PALETTE, contrastRatio, luminance, saturation } from "../src/index.js";

describe("calm palette", () => {
  it("computes saturation and contrast", () => {
    expect(saturation("#000000")).toBe(0);
    expect(saturation("#808080")).toBe(0);
    expect(saturation("#ff0000")).toBe(1);
    expect(luminance("#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 3);
  });
  it.each(Object.values(THEMES))("keeps $id terrain colors low-saturation", (t) => {
    for (const c of [t.background, t.arenaFloor, t.border]) expect(saturation(c)).toBeLessThanOrEqual(0.2);
    for (const c of [t.accent, t.fire, t.lava]) expect(saturation(c)).toBeLessThanOrEqual(0.6);
  });
  it.each(Object.values(THEMES))("makes the local player the highest-contrast element on $id", (t) => {
    const bg = t.background;
    expect(contrastRatio(PLAYER_COLOR, bg)).toBeGreaterThanOrEqual(12);
    for (const c of WARLOCK_PALETTE) expect(contrastRatio(PLAYER_COLOR, bg)).toBeGreaterThan(contrastRatio(c, bg));
  });
  it("keeps every other warlock distinguishable from the player", () => {
    for (const c of WARLOCK_PALETTE) expect(contrastRatio(PLAYER_COLOR, c)).toBeGreaterThanOrEqual(1.3);
  });
  it("keeps warlock colors muted, unique and readable on the background", () => {
    expect(new Set(WARLOCK_PALETTE).size).toBe(WARLOCK_PALETTE.length);
    for (const c of WARLOCK_PALETTE) {
      expect(saturation(c)).toBeLessThanOrEqual(0.45);
      for (const t of Object.values(THEMES)) expect(contrastRatio(c, t.background)).toBeGreaterThanOrEqual(5);
    }
  });
});

describe("warlockTint", () => {
  it("gives the local player the bright color and leaves others alone", () => {
    expect(warlockTint("#d98880", 2, 2)).toBe(PLAYER_COLOR);
    expect(warlockTint("#d98880", 3, 2)).toBe("#d98880");
  });
  it("highlights nobody for an unknown local id", () => {
    expect(warlockTint("#d98880", 0, null)).toBe("#d98880");
    expect(warlockTint("#d98880", 0, undefined)).toBe("#d98880");
  });
});
