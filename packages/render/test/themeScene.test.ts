import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES, hexToRgb, lavaPixel, sceneColors, scanlineParams } from "../src/index.js";

describe("theme scene colors", () => {
  it("gives each theme a different palette", () => {
    const seen = new Set(THEME_IDS.map((id) => JSON.stringify(sceneColors(THEMES[id]))));
    expect(seen.size).toBe(THEME_IDS.length);
  });
  it("parses hex", () => { expect(hexToRgb("#ff9a3c")).toEqual([255, 154, 60]); });
  it("ember lava stays close to the original look", () => {
    const base = hexToRgb(THEMES.ember.lava);
    for (let n = 0; n <= 1; n += 0.1) {
      const [r, g, b] = lavaPixel(base, n);
      expect(Math.abs(r - (55 + 200 * n))).toBeLessThanOrEqual(2);
      expect(Math.abs(g - (6 + 130 * n * n))).toBeLessThanOrEqual(2);
      expect(Math.abs(b - (5 + 14 * n))).toBeLessThanOrEqual(2);
    }
  });
  it("lava is darker at low noise and equals the base at n=1", () => {
    const base = hexToRgb(THEMES.ice.lava);
    expect(lavaPixel(base, 1)).toEqual(base);
    expect(lavaPixel(base, 0)[2]).toBeLessThan(base[2]);
  });
});

describe("scanlines", () => {
  it("are on only for crt", () => {
    for (const id of THEME_IDS) expect(scanlineParams(THEMES[id]).enabled).toBe(id === "crt");
  });
  it("have a positive period and strength in 0..1 for crt", () => {
    const p = scanlineParams(THEMES.crt);
    expect(p.period).toBeGreaterThan(0);
    expect(p.strength).toBeGreaterThan(0);
    expect(p.strength).toBeLessThanOrEqual(1);
  });
  it("are off when strength is zero", () => {
    expect(scanlineParams({ ...THEMES.crt, scanlineStrength: 0 }).enabled).toBe(false);
  });
});
