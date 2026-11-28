import { describe, expect, it } from "vitest";
import { L, SPRITE_H, SPRITE_W, warlockBits, warlockCells } from "../src/index.js";

const base = { left: false, frame: 0, shield: false, stun: false, hurt: false };
const count = (cells: ReturnType<typeof warlockCells>, layer: number) => cells.layers.flat().filter((l) => l === layer).length;

describe("warlock sprite", () => {
  it("has the expected cell grid and only braille glyphs", () => {
    const c = warlockCells(base);
    expect(c.cols).toBe(SPRITE_W / 2);
    expect(c.rows).toBe(SPRITE_H / 4);
    for (const row of c.chars) for (const ch of row) { const n = ch.charCodeAt(0); expect(n).toBeGreaterThanOrEqual(0x2800); expect(n).toBeLessThanOrEqual(0x28ff); }
  });
  it("draws every body part", () => {
    const c = warlockCells(base);
    for (const l of [L.ROBE, L.HAT, L.BEARD, L.EYES, L.STAFF, L.ORB]) expect(count(c, l)).toBeGreaterThan(0);
  });
  it("mirrors exactly when facing left", () => {
    const a = warlockBits(base), b = warlockBits({ ...base, left: true });
    for (let y = 0; y < SPRITE_H; y++) for (let x = 0; x < SPRITE_W; x++) expect(b.get(SPRITE_W - 1 - x, y)).toBe(a.get(x, y));
  });
  it("shield and stun add dots; frames animate", () => {
    const n = (p: object) => warlockBits({ ...base, ...p }).layer.filter(Boolean).length;
    expect(n({ shield: true })).toBeGreaterThan(n({}));
    expect(n({ stun: true })).toBeGreaterThan(n({}));
    expect(warlockBits({ ...base, frame: 0 }).layer.join()).not.toBe(warlockBits({ ...base, frame: 1 }).layer.join());
  });
  it("stays inside its bitmap", () => {
    const b = warlockBits({ ...base, shield: true, stun: true });
    expect(b.layer.length).toBe(SPRITE_W * SPRITE_H);
  });
});
