import { describe, expect, it } from "vitest";
import { castSpell, createGame, setMode, step, type Game, type SpellMode } from "../src/index.js";

function countdown(): Game {
  return createGame([{ name: "a" }, { name: "b" }], { cooldownScale: 1 });
}
function fight(): Game {
  const g = countdown();
  while (g.phase === "countdown") step(g);
  return g;
}

/** Warlock 0 strikes warlock 1 standing in the zone, with a fireball of warlock 1 inside it. */
function strike(mode: SpellMode): { hp: number; fireballs: number; state: string } {
  const g = fight();
  const [a, b] = g.warlocks;
  expect(g.phase).toBe("fight");
  g.phase = "shop"; expect(setMode(g, 0, "lightning", mode)).toBe(true); g.phase = "fight";
  a!.x = 0; a!.y = 0; b!.x = 5; b!.y = 0; b!.vx = 0; b!.vy = 0;
  expect(castSpell(g, a!, "lightning", 5, 0)).toBeTruthy();
  g.missiles.push({ id: 999, kind: "fireball", owner: 1, x: 5, y: 0.5, vx: 0, vy: 0, r: 0.4, dmg: 5, life: 5, tx: 5, ty: 0, returning: false, hitDone: false });
  for (let i = 0; i < 60; i++) { b!.x = 5; b!.y = 0; step(g); if (g.zones.length === 0) break; }
  return { hp: b!.hp, fireballs: g.missiles.filter((m) => m.id === 999).length, state: JSON.stringify(g) };
}

describe("spell modes", () => {
  it("defaults to mode a for every spell", () => {
    for (const w of countdown().warlocks) for (const m of Object.values(w.modes)) expect(m).toBe("a");
  });
  it("setMode works in countdown and shop", () => {
    const g = countdown();
    expect(setMode(g, 0, "lightning", "b")).toBe(true);
    expect(g.warlocks[0]!.modes.lightning).toBe("b");
    g.phase = "shop";
    expect(setMode(g, 0, "lightning", "a")).toBe(true);
  });
  it("setMode is rejected in fight and over phases", () => {
    const g = fight();
    expect(setMode(g, 0, "lightning", "b")).toBe(false);
    g.phase = "over";
    expect(setMode(g, 0, "lightning", "b")).toBe(false);
    expect(g.warlocks[0]!.modes.lightning).toBe("a");
  });
  it("setMode rejects unknown spell, mode, warlock and spells without a second mode", () => {
    const g = countdown();
    expect(setMode(g, 0, "nope" as never, "b")).toBe(false);
    expect(setMode(g, 0, "lightning", "c" as never)).toBe(false);
    expect(setMode(g, 9, "lightning", "b")).toBe(false);
    expect(setMode(g, 0, "fireball", "b")).toBe(false);
    expect(g.warlocks[0]!.modes.lightning).toBe("a");
  });
  it("Ghost hits harder and leaves fireballs alone; Strike detonates them", () => {
    const s = strike("a");
    const gh = strike("b");
    expect(gh.fireballs).toBe(1);
    expect(s.fireballs).toBe(0);
    expect(gh.hp).toBeLessThan(s.hp);
  });
  it("is deterministic", () => {
    expect(strike("b").state).toBe(strike("b").state);
    expect(strike("a").state).toBe(strike("a").state);
  });
});
