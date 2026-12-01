import { describe, expect, it } from "vitest";
import { applySnapshot, createGame, onPlatform, placePlatforms, resetRound, snapshot, step, type Game } from "../src/index.js";

const P = [{ name: "a" }, { name: "b" }];
const mk = (seed: number, platformCount = 2, extra: object = {}): Game =>
  createGame(P, { seed, platformCount, pillarCount: 3, iceCount: 2, ...extra });
const plats = (g: Game) => g.terrain.filter((t) => t.kind === "platform");

describe("platform terrain", () => {
  it("is on by default", () => {
    expect(plats(createGame(P))).toHaveLength(2);
  });
  it("is deterministic for the same seed and keeps g.rng untouched", () => {
    expect(plats(mk(5))).toEqual(plats(mk(5)));
    expect(plats(mk(5))).not.toEqual(plats(mk(6)));
    expect(plats(mk(5))).toHaveLength(2);
    expect(mk(7).rng).toBe(7);
  });
  it("count 0 gives no platforms and leaves ice as it was", () => {
    const a = mk(4, 0);
    expect(plats(a)).toEqual([]);
    expect(a.terrain).toEqual(mk(4, 2).terrain.filter((t) => t.kind === "ice"));
  });
  it("never overlaps pillars, ice or another platform", () => {
    for (let seed = 1; seed < 50; seed++) {
      const g = mk(seed, 3);
      const ps = plats(g);
      ps.forEach((t) => {
        for (const p of g.pillars) expect(Math.hypot(t.x - p.x, t.y - p.y)).toBeGreaterThanOrEqual(t.r + p.r);
        for (const o of g.terrain) if (o !== t) expect(Math.hypot(t.x - o.x, t.y - o.y)).toBeGreaterThanOrEqual(t.r + o.r);
      });
    }
  });
  it("gives up when a platform cannot be placed", () => {
    expect(placePlatforms(1, 1, 3, 2, 10, [{ x: 0, y: 0, r: 100 }], [])).toEqual([]);
  });
  it("matches after applySnapshot on a fresh game", () => {
    const a = mk(7), b = mk(7);
    a.round = 3; resetRound(a);
    applySnapshot(b, snapshot(a));
    expect(plats(b)).not.toEqual(plats(mk(7)));
    expect(b.terrain).toEqual(a.terrain);
  });
  it("protects a warlock from lava on a platform but not off it", () => {
    const g = createGame(P, { seed: 3, platformCount: 1, platformRadius: 1 });
    while (g.phase === "countdown") step(g);
    const t = plats(g)[0]!;
    g.radius = 0.5; g.target = 0.5; g.shrinkT = -1e6;
    const [on, off] = g.warlocks as [typeof g.warlocks[0], typeof g.warlocks[0]];
    on.x = t.x; on.y = t.y; on.vx = 0; on.vy = 0; on.dest = null;
    off.x = -t.x * 3 - 1; off.y = -t.y * 3 - 1; off.vx = 0; off.vy = 0; off.dest = null;
    expect(onPlatform(g, on.x, on.y)).toBe(true);
    expect(onPlatform(g, off.x, off.y)).toBe(false);
    step(g);
    expect(on.hp).toBe(g.cfg.maxHp);
    expect(off.hp).toBeLessThan(g.cfg.maxHp);
  });
});
