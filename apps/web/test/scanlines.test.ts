import { describe, expect, it } from "vitest";
import { THEME_IDS, THEMES } from "@cinderpit/render";
import { drawScanlines, type ScanlineCtx } from "../src/scanlines";

const stub = () => {
  const rects: number[][] = [];
  const ctx: ScanlineCtx = { globalAlpha: 0.5, fillStyle: "", fillRect: (...a) => { rects.push(a); } };
  return { ctx, rects };
};

describe("drawScanlines", () => {
  it("draws lines only for crt", () => {
    for (const id of THEME_IDS) {
      const { ctx, rects } = stub();
      const n = drawScanlines(ctx, THEMES[id], 100, 30);
      if (id === "crt") { expect(n).toBe(10); expect(rects).toHaveLength(10); } else { expect(n).toBe(0); expect(rects).toHaveLength(0); }
    }
  });
  it("spaces lines by the period, full width, 1 high, with theme strength", () => {
    const { ctx, rects } = stub();
    drawScanlines(ctx, THEMES.crt, 100, 9);
    expect(rects).toEqual([[0, 0, 100, 1], [0, 3, 100, 1], [0, 6, 100, 1]]);
    expect(ctx.fillStyle).toBe("rgba(0,0,0,0.35)");
    expect(ctx.globalAlpha).toBe(1);
  });
  it("leaves the context untouched for non-crt themes", () => {
    const { ctx } = stub();
    drawScanlines(ctx, THEMES.ember, 100, 30);
    expect(ctx.globalAlpha).toBe(0.5);
    expect(ctx.fillStyle).toBe("");
  });
});
