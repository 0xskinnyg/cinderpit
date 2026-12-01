import { afterEach, describe, expect, it, vi } from "vitest";
import { startRadius, type Game } from "@cinderpit/sim";
import { DEFAULT_THEME, THEME_IDS, THEMES, sceneColors, type ThemeId } from "@cinderpit/render";
import type { Fx } from "../src/fx.js";
import { COLS, Scene, VIEW_TILES_Y, makeView, toCellY, ROWS } from "../src/scene.js";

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

describe("Scene theme", () => {
  /** Draws one frame on a fake canvas and returns the first lava pixel and the disc gradient stops. */
  function frame(theme?: ThemeId) {
    const stops: string[] = [];
    const data = new Uint8ClampedArray(COLS * ROWS * 4);
    const ctx = {
      createImageData: () => ({ data }),
      putImageData: () => {},
      setTransform: () => {},
      createRadialGradient: () => ({ addColorStop: (_o: number, c: string) => { stops.push(c); } }),
      beginPath: () => {}, arc: () => {}, fill: () => {}, stroke: () => {}, moveTo: () => {}, lineTo: () => {}, setLineDash: () => {},
      getImageData: () => ({}),
    };
    vi.stubGlobal("document", { createElement: () => ({ getContext: () => ctx }) });
    const scene = new Scene();
    if (theme) scene.setTheme(theme);
    const g = { radius: 10, target: 10, shrinkT: 0, phase: "lobby", cfg: { shrinkBase: 10, minRadius: 4 }, warlocks: [], zones: [], missiles: [] } as unknown as Game;
    scene.draw(g, makeView(1000, 500), 0, { shake: 0, flashes: [] } as unknown as Fx, 0);
    return { lava: Array.from(data.slice(0, 3)), stops: stops.slice(0, 3) };
  }
  afterEach(() => vi.unstubAllGlobals());

  it("draws each theme with its own colors", () => {
    const seen = new Set(THEME_IDS.map((id) => JSON.stringify(frame(id))));
    expect(seen.size).toBe(THEME_IDS.length);
  });
  it("uses the default theme until one is set", () => {
    expect(frame()).toEqual(frame(DEFAULT_THEME));
  });
  it("draws the theme's disc and lava colors", () => {
    const c = sceneColors(THEMES.ice);
    const f = frame("ice");
    expect(f.stops).toEqual([c.discInner, c.discMid, c.discOuter]);
    expect(f.lava).not.toEqual(frame("ember").lava);
  });
});
