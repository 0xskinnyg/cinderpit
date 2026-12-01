import { describe, expect, it } from "vitest";
import { startRadius } from "@cinderpit/sim";
import { VIEW_TILES_Y, makeView, toCellY, ROWS } from "../src/scene.js";

describe("scene view", () => {
  it("fits the start arena for 2 to 8 players", () => {
    for (let n = 2; n <= 8; n++) expect(startRadius(n)).toBeLessThanOrEqual(VIEW_TILES_Y / 2);
  });
  it("maps the largest start radius inside the canvas rows", () => {
    const v = makeView(1000, 500);
    const r = startRadius(8);
    expect(toCellY(v, -r)).toBeGreaterThanOrEqual(0);
    expect(toCellY(v, r)).toBeLessThanOrEqual(ROWS);
  });
});
