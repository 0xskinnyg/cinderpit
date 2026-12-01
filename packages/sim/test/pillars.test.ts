import { describe, expect, it } from "vitest";
import { applySnapshot, castSpell, createGame, resetRound, snapshot, step, type Game } from "../src/index.js";

const P = [{ name: "a" }, { name: "b" }];
const mk = (seed: number, pillarCount = 3): Game => createGame(P, { seed, pillarCount });

function fight(g: Game): Game {
  while (g.phase === "countdown") step(g);
  for (const w of g.warlocks) { w.vx = 0; w.vy = 0; w.dest = null; }
  return g;
}

describe("pillars", () => {
  it("are on by default and the arena is 30% larger", () => {
    const g = createGame(P);
    expect(g.pillars).toHaveLength(4);
    expect(g.cfg.pillarRadius).toBe(0.8);
    expect(g.radius).toBeCloseTo(1.3 * (9 + Math.sqrt(2)));
  });
  it("leave every default spawn point clear across seeds and player counts", () => {
    for (let n = 2; n <= 8; n++) {
      const specs = Array.from({ length: n }, (_, i) => ({ name: `p${i}` }));
      for (let seed = 1; seed < 40; seed++) {
        const g = createGame(specs, { seed });
        for (const p of g.pillars) for (const w of g.warlocks) expect(Math.hypot(p.x - w.x, p.y - w.y)).toBeGreaterThan(p.r + g.cfg.bodyRadius);
      }
    }
  });
  it("do not stop lightning from hitting a warlock standing behind one", () => {
    const g = fight(mk(3, 1));
    const p = g.pillars[0]!;
    const a = g.warlocks[0]!, b = g.warlocks[1]!;
    a.x = p.x - 4; a.y = p.y; b.x = p.x + 2; b.y = p.y;
    expect(castSpell(g, a, "lightning", b.x, b.y)).toBe(true);
    for (let i = 0; i < 90; i++) { b.vx = 0; b.vy = 0; b.dest = null; step(g); }
    expect(b.hp).toBeLessThan(100);
  });
  it("are the same for the same seed, differ between seeds", () => {
    expect(mk(5).pillars).toEqual(mk(5).pillars);
    expect(mk(5).pillars).not.toEqual(mk(6).pillars);
    expect(mk(5).pillars).toHaveLength(3);
  });
  it("stay inside the arena and away from the spawn ring", () => {
    for (let seed = 1; seed < 30; seed++) {
      const g = mk(seed);
      for (const p of g.pillars) {
        expect(Math.hypot(p.x, p.y) + p.r).toBeLessThan(g.radius);
        for (const w of g.warlocks) expect(Math.hypot(p.x - w.x, p.y - w.y)).toBeGreaterThan(p.r + g.cfg.bodyRadius);
      }
    }
  });
  it("do not touch g.rng", () => {
    expect(mk(7).rng).toBe(7);
  });
  it("match after applySnapshot on a fresh game with the same seed, in round 1 and later rounds", () => {
    const a = mk(7);
    const b = mk(7);
    applySnapshot(b, snapshot(a));
    expect(b.pillars).toEqual(a.pillars);
    a.round = 3; resetRound(a);
    expect(a.pillars).not.toEqual(b.pillars);
    applySnapshot(b, snapshot(a));
    expect(b.round).toBe(3);
    expect(b.pillars).toEqual(a.pillars);
  });
  it("remove a fireball that enters one", () => {
    const g = fight(mk(3, 1));
    const p = g.pillars[0]!;
    const a = g.warlocks[0]!;
    a.x = p.x - 4; a.y = p.y; g.warlocks[1]!.x = p.x + 4; g.warlocks[1]!.y = p.y;
    expect(castSpell(g, a, "fireball", p.x + 4, p.y)).toBe(true);
    expect(g.missiles).toHaveLength(1);
    for (let i = 0; i < 60; i++) step(g);
    expect(g.missiles.filter((m) => m.kind === "fireball")).toHaveLength(0);
    expect(g.warlocks[1]!.hp).toBe(100);
  });
  it("stop a warlock walking into one", () => {
    const g = fight(mk(3, 1));
    const p = g.pillars[0]!;
    const a = g.warlocks[0]!;
    a.x = p.x - 3; a.y = p.y; a.dest = { x: p.x + 3, y: p.y };
    for (let i = 0; i < 90; i++) step(g);
    expect(Math.hypot(a.x - p.x, a.y - p.y)).toBeGreaterThanOrEqual(p.r + g.cfg.bodyRadius - 1e-6);
    expect(a.x).toBeLessThan(p.x);
  });
});
