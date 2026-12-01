import { describe, expect, it } from "vitest";
import { applySnapshot, createGame, onIce, placeIce, resetRound, snapshot, step, type Game } from "../src/index.js";

const P = [{ name: "a" }, { name: "b" }];
const mk = (seed: number, iceCount = 3, pillarCount = 3): Game => createGame(P, { seed, iceCount, pillarCount, platformCount: 0 });

describe("ice terrain", () => {
  it("is on by default: two ice patches and two platforms, same layout for the same seed", () => {
    const g = createGame(P, { seed: 9 });
    expect(g.terrain.filter((t) => t.kind === "ice")).toHaveLength(2);
    expect(g.terrain.filter((t) => t.kind === "platform")).toHaveLength(2);
    expect(createGame(P, { seed: 9 }).terrain).toEqual(g.terrain);
  });
  it("is deterministic for the same seed and differs between seeds", () => {
    expect(mk(5).terrain).toEqual(mk(5).terrain);
    expect(mk(5).terrain).not.toEqual(mk(6).terrain);
    expect(mk(5).terrain).toHaveLength(3);
  });
  it("never overlaps a pillar", () => {
    for (let seed = 1; seed < 50; seed++) {
      const g = mk(seed, 4, 4);
      for (const t of g.terrain) for (const p of g.pillars) expect(Math.hypot(t.x - p.x, t.y - p.y)).toBeGreaterThanOrEqual(t.r + p.r);
    }
  });
  it("gives up on a patch that cannot be placed instead of overlapping", () => {
    const wall = [{ x: 0, y: 0, r: 100 }];
    expect(placeIce(1, 1, 3, 2, 10, wall)).toEqual([]);
  });
  it("does not touch g.rng or pillars, and count 0 leaves the sim unchanged", () => {
    expect(mk(7).rng).toBe(7);
    expect(mk(7).pillars).toEqual(mk(7, 0).pillars);
    const a = mk(9, 0), b = createGame(P, { seed: 9, pillarCount: 3 });
    for (let i = 0; i < 60; i++) { step(a); step(b); }
    expect(snapshot(a)).toEqual(snapshot(b));
  });
  it("makes a warlock slide further than on normal ground", () => {
    const slide = (ice: boolean): number => {
      const g = createGame(P, { seed: 3, iceCount: ice ? 1 : 0, iceRadius: 50, pillarCount: 0 });
      while (g.phase === "countdown") step(g);
      const w = g.warlocks[0]!;
      w.x = 0; w.y = 0; w.vx = 4; w.vy = 0; w.dest = null;
      expect(onIce(g, w.x, w.y)).toBe(ice);
      for (let i = 0; i < 30; i++) step(g);
      return w.x;
    };
    expect(slide(true)).toBeGreaterThan(slide(false));
  });
  it("matches after applySnapshot on a fresh game, in round 1 and later rounds", () => {
    const a = mk(7), b = mk(7);
    applySnapshot(b, snapshot(a));
    expect(b.terrain).toEqual(a.terrain);
    a.round = 3; resetRound(a);
    expect(a.terrain).not.toEqual(b.terrain);
    applySnapshot(b, snapshot(a));
    expect(b.terrain).toEqual(a.terrain);
  });
});
