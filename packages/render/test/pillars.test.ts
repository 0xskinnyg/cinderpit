import { describe, expect, it } from "vitest";
import { Bits, drawPillars, PILLAR_LAYER } from "../src/index.js";

const proj = { ox: 20, oy: 20, kx: 4, ky: 4 };
const lit = (b: Bits) => { const out: [number, number][] = []; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.get(x, y)) out.push([x, y]); return out; };

describe("drawPillars", () => {
  it("draws nothing for an empty list", () => {
    const b = new Bits(40, 40);
    drawPillars(b, [], proj);
    expect(lit(b)).toHaveLength(0);
  });
  it("sets the cell at the pillar centre", () => {
    const b = new Bits(40, 40);
    drawPillars(b, [{ x: 0, y: 0, r: 1 }], proj);
    expect(b.get(20, 20)).toBe(PILLAR_LAYER);
  });
  it("never draws outside its radius", () => {
    const b = new Bits(40, 40);
    drawPillars(b, [{ x: 0, y: 0, r: 2 }], proj);
    const pts = lit(b);
    expect(pts.length).toBeGreaterThan(0);
    for (const [x, y] of pts) expect(Math.hypot(x - 20, y - 20)).toBeLessThanOrEqual(8 + 1e-9);
  });
  it("offsets by pillar position", () => {
    const b = new Bits(40, 40);
    drawPillars(b, [{ x: 2, y: -1, r: 0.5 }], proj);
    expect(b.get(28, 16)).toBe(PILLAR_LAYER);
    expect(b.get(20, 20)).toBe(0);
  });
});
