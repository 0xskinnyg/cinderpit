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
});
