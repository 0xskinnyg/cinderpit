import { describe, expect, it } from "vitest";
import { Bits, drawIce, drawPlatforms, ICE_LAYER, PLATFORM_LAYER } from "../src/index.js";

const proj = { ox: 20, oy: 20, kx: 4, ky: 4 };
const lit = (b: Bits) => { const out: [number, number][] = []; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.get(x, y)) out.push([x, y]); return out; };

describe("drawIce", () => {
  it("draws nothing for an empty list", () => {
    const b = new Bits(40, 40);
    drawIce(b, [], proj);
    expect(lit(b)).toHaveLength(0);
  });
  it("draws cells inside the radius and none outside", () => {
    const b = new Bits(40, 40);
    drawIce(b, [{ kind: "ice", x: 0, y: 0, r: 2 }], proj);
    const pts = lit(b);
    expect(b.get(20, 20)).toBe(ICE_LAYER);
    expect(pts.length).toBeGreaterThan(0);
    for (const [x, y] of pts) expect(Math.hypot(x - 20, y - 20)).toBeLessThanOrEqual(8 + 1e-9);
  });
  it("ignores other terrain kinds", () => {
    const b = new Bits(40, 40);
    drawIce(b, [{ kind: "platform", x: 0, y: 0, r: 2 }], proj);
    expect(lit(b)).toHaveLength(0);
  });
  it("is deterministic", () => {
    const a = new Bits(40, 40), b = new Bits(40, 40);
    const t = [{ kind: "ice", x: 1, y: -1, r: 1.5 }];
    drawIce(a, t, proj); drawIce(b, t, proj);
    expect(lit(a)).toEqual(lit(b));
  });
});

describe("drawPlatforms", () => {
  it("draws nothing for an empty list or for ice", () => {
    const b = new Bits(40, 40);
    drawPlatforms(b, [], proj);
    drawPlatforms(b, [{ kind: "ice", x: 0, y: 0, r: 2 }], proj);
    expect(lit(b)).toHaveLength(0);
  });
  it("draws inside the radius only, with a ring on the rim", () => {
    const b = new Bits(40, 40);
    drawPlatforms(b, [{ kind: "platform", x: 0, y: 0, r: 2 }], proj);
    const pts = lit(b);
    expect(pts.length).toBeGreaterThan(0);
    for (const [x, y] of pts) expect(Math.hypot(x - 20, y - 20)).toBeLessThanOrEqual(8 + 1.5);
    expect(b.get(28, 20) || b.get(27, 20)).toBe(PLATFORM_LAYER);
  });
  it("is deterministic", () => {
    const a = new Bits(40, 40), b = new Bits(40, 40);
    const t = [{ kind: "platform", x: 1, y: -1, r: 1.5 }];
    drawPlatforms(a, t, proj); drawPlatforms(b, t, proj);
    expect(lit(a)).toEqual(lit(b));
  });
});
