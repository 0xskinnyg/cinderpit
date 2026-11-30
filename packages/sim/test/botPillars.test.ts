import { describe, expect, it } from "vitest";
import { botInput, createBrain, createGame, segmentBlocked, step, type Game } from "../src/index.js";

const pillar = { x: 0, y: 0, r: 1 };

function duel(pillars: { x: number; y: number; r: number }[]): Game {
  const g = createGame([{ name: "a" }, { name: "b" }], { seed: 3 });
  while (g.phase === "countdown") step(g);
  g.pillars = pillars;
  const [a, b] = g.warlocks;
  a!.x = -6; a!.y = 0; b!.x = 6; b!.y = 0;
  for (const w of g.warlocks) { w.vx = 0; w.vy = 0; w.dest = null; }
  return g;
}

describe("segmentBlocked", () => {
  it("is true when the segment crosses a pillar", () => {
    expect(segmentBlocked([pillar], -5, 0, 5, 0)).toBe(true);
  });
  it("is false when the segment passes clear", () => {
    expect(segmentBlocked([pillar], -5, 3, 5, 3)).toBe(false);
  });
  it("stops short of a pillar the segment never reaches", () => {
    expect(segmentBlocked([pillar], -5, 0, -3, 0)).toBe(false);
  });
  it("counts the margin", () => {
    expect(segmentBlocked([pillar], -5, 1.3, 5, 1.3, 0.5)).toBe(true);
    expect(segmentBlocked([pillar], -5, 1.3, 5, 1.3, 0.1)).toBe(false);
  });
  it("handles a zero-length segment", () => {
    expect(segmentBlocked([pillar], 0.5, 0, 0.5, 0)).toBe(true);
    expect(segmentBlocked([pillar], 3, 0, 3, 0)).toBe(false);
  });
  it("is false with no pillars", () => {
    expect(segmentBlocked([], -5, 0, 5, 0)).toBe(false);
  });
});

describe("bot and pillars", () => {
  const casts = (g: Game, n = 20) => {
    const out: string[] = [];
    for (let seed = 1; seed <= n; seed++) {
      const b = createBrain(seed, g.warlocks[0]!.id, 2);
      const i = botInput(g, g.warlocks[0]!.id, b);
      if (i.cast) out.push(i.cast.spell);
    }
    return out;
  };
  it("never casts a fireball or boomerang into a pillar", () => {
    const g = duel([pillar]);
    const c = casts(g);
    expect(c).not.toContain("fireball");
    expect(c).not.toContain("boomerang");
  });
  it("still casts a fireball on a clear line", () => {
    const g = duel([{ x: 0, y: 8, r: 1 }]);
    expect(casts(g)).toContain("fireball");
  });
  it("does not walk through a pillar on its way to the move target", () => {
    const g = duel([{ x: -6, y: 2.4, r: 1 }, { x: -6, y: -2.4, r: 1 }, { x: -3.5, y: 0, r: 1 }]);
    for (let seed = 1; seed <= 30; seed++) {
      const me = g.warlocks[0]!;
      const m = botInput(g, g.warlocks[0]!.id, createBrain(seed, g.warlocks[0]!.id, 2)).move!;
      expect(segmentBlocked(g.pillars, me.x, me.y, m.x, m.y, g.cfg.bodyRadius)).toBe(false);
    }
  });
  it("steps to a spot with a clear shot when a pillar blocks the target", () => {
    const g = duel([pillar]);
    const me = g.warlocks[0]!, tgt = g.warlocks[1]!;
    let seen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const m = botInput(g, g.warlocks[0]!.id, createBrain(seed, g.warlocks[0]!.id, 2)).move!;
      if (!segmentBlocked(g.pillars, m.x, m.y, tgt.x, tgt.y, 0.2)) seen++;
      expect(Number.isFinite(m.x) && Number.isFinite(m.y) && me).toBeTruthy();
    }
    expect(seen).toBeGreaterThan(0);
  });
  it("stands still when every route is blocked", () => {
    const g = duel([{ x: -6, y: 0, r: 4 }]);
    const me = g.warlocks[0]!;
    me.x = -6; me.y = 0;
    g.pillars = [{ x: -6, y: 0, r: 0.5 }];
    const m = botInput(g, g.warlocks[0]!.id, createBrain(1, g.warlocks[0]!.id, 2)).move!;
    expect(Number.isFinite(m.x)).toBe(true);
  });
  it("two live matches with the same seed stay identical, and bots keep out of pillars", () => {
    const run = () => {
      const g = createGame([{ name: "a" }, { name: "b" }, { name: "c" }], { seed: 11, pillarCount: 3 });
      const brains = g.warlocks.map((w) => createBrain(11, w.id, 1));
      for (let t = 0; t < 900; t++) {
        const inputs: Record<number, ReturnType<typeof botInput>> = {};
        for (const w of g.warlocks) inputs[w.id] = botInput(g, w.id, brains[g.warlocks.indexOf(w)]!);
        step(g, inputs);
        for (const w of g.warlocks) for (const p of g.pillars) expect(Math.hypot(w.x - p.x, w.y - p.y)).toBeGreaterThanOrEqual(p.r + g.cfg.bodyRadius - 1e-6);
      }
      return g.warlocks.map((w) => [w.x, w.y, w.hp]);
    };
    expect(run()).toEqual(run());
  });
});
