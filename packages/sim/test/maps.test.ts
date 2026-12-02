import { describe, expect, it } from "vitest";
import { MAPS, createGame, mapConfig, mapForSeed, spawnPoint, startRadius } from "../src/index.js";

const specs = [{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }];

describe("maps", () => {
  it("has the original map plus two more", () => {
    expect(MAPS.length).toBe(3);
    expect(mapConfig(0)).toMatchObject({ pillarCount: 3, iceCount: 2, platformCount: 2, map: 0 });
  });

  it("falls back to map 0 for unknown ids", () => {
    expect(mapConfig(99).map).toBe(0);
    expect(mapConfig(-1).map).toBe(0);
    expect(mapConfig(1.5).map).toBe(0);
  });

  it("picks the same map for the same seed and covers every map", () => {
    expect(mapForSeed(12345)).toBe(mapForSeed(12345));
    const seen = new Set([0, 1, 2].map((s) => mapForSeed(s)));
    expect(seen.size).toBe(MAPS.length);
  });

  for (let id = 0; id < MAPS.length; id++) {
    it(`map ${id} is valid: terrain inside the arena, spawns clear, deterministic`, () => {
      for (const seed of [1, 2, 3, 77]) {
        const cfg = { seed, ...mapConfig(id) };
        const g = createGame(specs, cfg);
        const r = startRadius(specs.length);
        expect(g.pillars).toHaveLength(MAPS[id]!.pillarCount);
        for (const p of g.pillars) expect(Math.hypot(p.x, p.y) + p.r).toBeLessThan(r);
        for (const t of g.terrain) expect(Math.hypot(t.x, t.y) + t.r).toBeLessThan(r);
        for (let i = 0; i < specs.length; i++) {
          const s = spawnPoint(i, specs.length, r);
          for (const p of g.pillars) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThan(p.r);
        }
        const again = createGame(specs, cfg);
        expect(again.pillars).toEqual(g.pillars);
        expect(again.terrain).toEqual(g.terrain);
      }
    });
  }

  it("different maps give different layouts", () => {
    const a = createGame(specs, { seed: 1, ...mapConfig(0) });
    const b = createGame(specs, { seed: 1, ...mapConfig(2) });
    expect(b.pillars.length).not.toBe(a.pillars.length);
  });
});
