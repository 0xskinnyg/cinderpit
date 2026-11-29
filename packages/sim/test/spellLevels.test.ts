import { describe, expect, it } from "vitest";
import {
  MAX_SPELL_LEVEL, SPELLS, SPELL_LEVELS, castSpell, createGame, normalizeLevel, setSpellLevel, spellCooldown, spellDamage, step,
  type Game, type SpellId,
} from "../src/index.js";

function fight(): Game {
  const g = createGame([{ name: "a" }, { name: "b" }], { cooldownScale: 1 });
  while (g.phase === "countdown") step(g);
  return g;
}

describe("spell level tables", () => {
  it("level 1 is the base value", () => {
    for (const s of SPELLS) {
      expect(spellDamage(s, 7, 1)).toBe(7);
      expect(spellCooldown(s, 10, 1)).toBe(10);
    }
  });
  it("damage rises and cooldown falls up to level 6, never below zero", () => {
    for (const s of SPELLS) {
      expect(SPELL_LEVELS[s]).toHaveLength(MAX_SPELL_LEVEL);
      for (let l = 2; l <= MAX_SPELL_LEVEL; l++) {
        expect(spellDamage(s, 7, l)).toBeGreaterThanOrEqual(spellDamage(s, 7, l - 1));
        expect(spellCooldown(s, 10, l)).toBeLessThan(spellCooldown(s, 10, l - 1));
        expect(spellCooldown(s, 10, l)).toBeGreaterThan(0);
        expect(spellDamage(s, 7, l)).toBeGreaterThanOrEqual(0);
      }
    }
    expect(spellDamage("fireball", 7, 6)).toBeGreaterThan(7);
  });
  it("normalizeLevel treats bad values as 1", () => {
    for (const bad of [0, 7, NaN, -1, 2.5, Infinity, "3", undefined]) expect(normalizeLevel(bad)).toBe(1);
    expect(normalizeLevel(6)).toBe(6);
  });
  it("an unknown spell falls back to the base value", () => {
    expect(spellDamage("nope" as SpellId, 7, 3)).toBe(7);
  });
});

describe("setSpellLevel", () => {
  it("defaults to 1 and sets valid levels", () => {
    const g = fight();
    expect(g.warlocks[0]!.levels.fireball).toBe(1);
    expect(setSpellLevel(g, 0, "fireball", 4)).toBe(true);
    expect(g.warlocks[0]!.levels.fireball).toBe(4);
  });
  it("rejects bad input without changes", () => {
    const g = fight();
    for (const lv of [0, 7, NaN, 1.5]) expect(setSpellLevel(g, 0, "fireball", lv)).toBe(false);
    expect(setSpellLevel(g, 0, "nope" as SpellId, 2)).toBe(false);
    expect(setSpellLevel(g, 99, "fireball", 2)).toBe(false);
    expect(g.warlocks[0]!.levels.fireball).toBe(1);
  });
});

describe("levels in the sim", () => {
  it("cast applies level cooldown and fireball damage", () => {
    const g = fight();
    const w = g.warlocks[0]!;
    setSpellLevel(g, 0, "fireball", 6);
    expect(castSpell(g, w, "fireball", 5, 0)).toBe(true);
    expect(w.cd.fireball).toBeCloseTo(spellCooldown("fireball", 4.8, 6));
    expect(w.cd.fireball).toBeLessThan(4.8);
    expect(g.missiles[0]!.dmg).toBeCloseTo(spellDamage("fireball", 7, 6));
  });
  it("level 1 cast matches the base values", () => {
    const g = fight();
    castSpell(g, g.warlocks[0]!, "fireball", 5, 0);
    expect(g.missiles[0]!.dmg).toBe(7);
    expect(g.warlocks[0]!.cd.fireball).toBe(4.8);
  });
  it("lightning and meteor hit harder at higher level", () => {
    const run = (spell: SpellId, level: number): number => {
      const g = fight();
      const a = g.warlocks[0]!, b = g.warlocks[1]!;
      setSpellLevel(g, 0, spell, level);
      b.x = a.x + 2; b.y = a.y;
      castSpell(g, a, spell, b.x, b.y);
      const hp = b.hp;
      for (let i = 0; i < 120 && b.hp === hp; i++) step(g);
      return hp - b.hp;
    };
    for (const s of ["lightning", "meteor"] as const) expect(run(s, 6)).toBeGreaterThan(run(s, 1));
  });
  it("same inputs at the same level replay to the same state", () => {
    const play = (): string => {
      const g = fight();
      setSpellLevel(g, 0, "fireball", 3);
      setSpellLevel(g, 1, "meteor", 5);
      for (let i = 0; i < 200; i++) {
        step(g, {
          0: { cast: { spell: "fireball", x: g.warlocks[1]!.x, y: g.warlocks[1]!.y } },
          1: { cast: { spell: "meteor", x: g.warlocks[0]!.x, y: g.warlocks[0]!.y } },
        });
      }
      return JSON.stringify(g);
    };
    expect(play()).toBe(play());
  });
});
