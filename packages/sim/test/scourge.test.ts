import { describe, expect, it } from "vitest";
import { SCOURGE_RADIUS, SPELL_DEFS, castSpell, createGame, step, type Game } from "../src/index.js";

function fight(): Game {
  const g = createGame([{ name: "a" }, { name: "b" }, { name: "c" }], { cooldownScale: 1 });
  while (g.phase === "countdown") step(g);
  const [a, b, c] = g.warlocks;
  a!.x = 0; a!.y = 0; b!.x = 2; b!.y = 0; c!.x = SCOURGE_RADIUS + 3; c!.y = 0;
  for (const w of g.warlocks) { w.vx = 0; w.vy = 0; w.dest = null; }
  return g;
}

describe("scourge", () => {
  it("hits foes in range and misses foes out of range", () => {
    const g = fight();
    expect(castSpell(g, g.warlocks[0]!, "scourge", 0, 0)).toBe(true);
    expect(g.warlocks[1]!.hp).toBeLessThan(100);
    expect(g.warlocks[1]!.vx).toBeGreaterThan(0);
    expect(g.warlocks[2]!.hp).toBe(100);
  });
  it("never hurts the caster", () => {
    const g = fight();
    castSpell(g, g.warlocks[0]!, "scourge", 0, 0);
    expect(g.warlocks[0]!.hp).toBe(100);
    expect(g.warlocks[0]!.vx).toBe(0);
  });
  it("sets the cooldown and is blocked while it is above 0", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    expect(castSpell(g, a, "scourge", 0, 0)).toBe(true);
    expect(a.cd.scourge).toBeCloseTo(SPELL_DEFS.scourge.cd);
    const hp = g.warlocks[1]!.hp;
    expect(castSpell(g, a, "scourge", 0, 0)).toBe(false);
    expect(g.warlocks[1]!.hp).toBe(hp);
  });
  it("cannot be cast by a dead caster", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    a.alive = false;
    expect(castSpell(g, a, "scourge", 0, 0)).toBe(false);
    expect(a.cd.scourge).toBe(0);
    expect(g.warlocks[1]!.hp).toBe(100);
  });
  it("is deterministic for the same inputs", () => {
    const run = (): string => {
      const g = fight();
      castSpell(g, g.warlocks[0]!, "scourge", 0, 0);
      for (let i = 0; i < 30; i++) step(g);
      return JSON.stringify(g);
    };
    expect(run()).toBe(run());
  });
});
