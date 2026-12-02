import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, parseTheme, THEME_IDS, THEMES } from "../src/index.js";

describe("themes", () => {
  it("defines ember, ice, void and crt", () => {
    expect([...THEME_IDS].sort()).toEqual(["crt", "ember", "ice", "void"]);
    for (const id of THEME_IDS) expect(THEMES[id].id).toBe(id);
  });
  it("defaults to ember", () => { expect(DEFAULT_THEME).toBe("ember"); });
  it("uses #rrggbb colors", () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      for (const c of [t.background, t.arenaFloor, t.border, t.text, t.accent, t.fire, t.lava]) expect(c).toMatch(/^#[0-9a-f]{6}$/);
      expect(t.scanlineStrength).toBeGreaterThanOrEqual(0);
      expect(t.scanlineStrength).toBeLessThanOrEqual(1);
    }
  });
  it("only crt has scanlines", () => {
    for (const id of THEME_IDS) expect(THEMES[id].scanlines).toBe(id === "crt");
  });
  it("parses every id", () => {
    for (const id of THEME_IDS) {
      const r = parseTheme(id);
      expect(r.ok && r.id).toBe(id);
    }
  });
  it("rejects unknown ids and non-strings without throwing", () => {
    for (const v of ["", "EMBER", "toString", "__proto__", "neon", 1, null, undefined, {}, ["ember"]]) expect(parseTheme(v).ok).toBe(false);
  });
  it("keeps every theme calm: low saturation surfaces, readable foreground", () => {
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      expect(hex(t.arenaFloor)).not.toEqual(hex(t.background));
      for (const c of [t.background, t.arenaFloor, t.border]) expect(saturation(c)).toBeLessThanOrEqual(0.25);
      for (const c of [t.text, t.accent, t.fire, t.lava]) expect(contrast(c, t.arenaFloor)).toBeGreaterThanOrEqual(3);
      expect(contrast(t.text, t.arenaFloor)).toBeGreaterThanOrEqual(7);
    }
  });
});

function hex(c: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
}
function saturation(c: string): number {
  const [r, g, b] = hex(c).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}
function luminance(c: string): number {
  const [r, g, b] = hex(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
