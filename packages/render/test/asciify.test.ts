import { describe, expect, it } from "vitest";
import { asciify, asciiRows, isFire } from "../src/index.js";

const px = (rgb: [number, number, number][]) => new Uint8ClampedArray(rgb.flatMap(([r, g, b]) => [r, g, b, 255]));

describe("asciify", () => {
  it("maps black to space and white to @", () => {
    const a = asciify(px([[0, 0, 0], [255, 255, 255]]), 2, 1, 0);
    expect(asciiRows(a)[0]).toBe(" @");
  });
  it("is monotonic in luminance for greys", () => {
    const greys = [0, 40, 80, 120, 160, 200, 255].map((v) => [v, v, v] as [number, number, number]);
    const a = asciify(px(greys), greys.length, 1, 0);
    const ramp = " .:-=+*#%@";
    const idx = [...asciiRows(a)[0]!].map((c) => ramp.indexOf(c));
    expect(idx).toEqual([...idx].sort((x, y) => x - y));
    expect(new Set(idx).size).toBeGreaterThan(4);
  });
  it("detects fire colours and not stone", () => {
    expect(isFire(230, 90, 20)).toBe(true);
    expect(isFire(100, 90, 80)).toBe(false);
    expect(isFire(40, 200, 220)).toBe(false);
  });
  it("shimmers fire over time but keeps stone steady", () => {
    const fire = px(Array.from({ length: 64 }, () => [200, 90, 30] as [number, number, number]));
    const stone = px(Array.from({ length: 64 }, () => [120, 110, 100] as [number, number, number]));
    const f0 = asciiRows(asciify(fire, 64, 1, 0))[0], f1 = asciiRows(asciify(fire, 64, 1, 4))[0];
    expect(f0).not.toBe(f1);
    expect(asciiRows(asciify(stone, 64, 1, 0))[0]).toBe(asciiRows(asciify(stone, 64, 1, 40))[0]);
  });
  it("is deterministic and keeps colour for lit cells only", () => {
    const img = px([[0, 0, 0], [200, 50, 20]]);
    const a = asciify(img, 2, 1, 7), b = asciify(img, 2, 1, 7);
    expect([...a.ch]).toEqual([...b.ch]);
    expect(a.fg[0]).toBe(0);
    expect(a.fg[1]! >> 16).toBeGreaterThan(0xa0);
  });
  it("has one output cell per pixel", () => {
    const a = asciify(new Uint8ClampedArray(6 * 4 * 4), 6, 4, 0);
    expect(a.ch.length).toBe(24);
    expect(a.fg.length).toBe(24);
  });
});
