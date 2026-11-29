import { describe, expect, it } from "vitest";
import {
  ARMOUR_DAMAGE_MUL, BOOTS_SPEED_MUL, GOLD_PER_ROUND, ITEM_DEFS, RING_COOLDOWN_MUL, START_GOLD,
  buy, castSpell, createGame, damage, snapshot, step, type Game, type Input,
} from "../src/index.js";

function fight(): Game {
  const g = createGame([{ name: "a" }, { name: "b" }], { cooldownScale: 1 });
  while (g.phase === "countdown") step(g);
  return g;
}

describe("buy", () => {
  it("buys with enough gold", () => {
    const p = { gold: 20, items: [] as any[] };
    expect(buy(p, "boots")).toEqual({ ok: true, gold: 20 - ITEM_DEFS.boots.cost });
    expect(p.items).toEqual(["boots"]);
  });
  it("rejects too little gold without changes", () => {
    const p = { gold: 5, items: [] as any[] };
    expect(buy(p, "armour")).toEqual({ ok: false, reason: "not_enough_gold" });
    expect(p).toEqual({ gold: 5, items: [] });
  });
  it("rejects a duplicate", () => {
    const p = { gold: 50, items: [] as any[] };
    buy(p, "ring");
    const gold = p.gold;
    expect(buy(p, "ring")).toEqual({ ok: false, reason: "already_owned" });
    expect(p.gold).toBe(gold);
  });
  it("rejects an unknown item", () => {
    const p = { gold: 50, items: [] as any[] };
    expect(buy(p, "sword")).toEqual({ ok: false, reason: "unknown_item" });
    expect(buy(p, "toString")).toEqual({ ok: false, reason: "unknown_item" });
  });
});

describe("gold", () => {
  it("starts at 20 and gains 10 per new round", () => {
    const g = fight();
    expect(g.warlocks.every((w) => w.gold === START_GOLD)).toBe(true);
    (g.warlocks[1] as any).hp = 0; (g.warlocks[1] as any).alive = false;
    step(g);
    expect(g.phase).toBe("over");
    for (let i = 0; i < 200 && g.round === 1; i++) step(g);
    expect(g.round).toBe(2);
    expect(g.warlocks.every((w) => w.gold === START_GOLD + GOLD_PER_ROUND)).toBe(true);
  });
});

describe("effects", () => {
  it("armour reduces damage", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    damage(g, a, b.id, 10, 1, 0);
    b.items.push("armour");
    damage(g, b, a.id, 10, 1, 0);
    expect(a.hp).toBe(90);
    expect(b.hp).toBeCloseTo(100 - 10 * ARMOUR_DAMAGE_MUL);
  });
  it("boots raise move speed", () => {
    const dist = (items: any[]) => {
      const g = fight();
      const w = g.warlocks[0] as any;
      w.items = items; w.x = 0; w.y = 0;
      step(g, { [w.id]: { move: { x: 100, y: 0 } } as Input });
      return Math.hypot(w.x, w.y);
    };
    expect(dist(["boots"]) / dist([])).toBeCloseTo(BOOTS_SPEED_MUL);
  });
  it("ring cuts cooldowns", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    b.items.push("ring");
    castSpell(g, a, "fireball", 5, 0);
    castSpell(g, b, "fireball", 5, 0);
    expect(b.cd.fireball).toBeCloseTo(a.cd.fireball * RING_COOLDOWN_MUL);
  });
});

describe("determinism", () => {
  it("same inputs give the same state", () => {
    const run = () => {
      const g = fight();
      buy(g.warlocks[0]!, "boots"); buy(g.warlocks[1]!, "armour");
      for (let i = 0; i < 300; i++) step(g, { 0: { move: { x: 3, y: 1 }, cast: { spell: "fireball", x: 3, y: 0 } } });
      return JSON.stringify([g.warlocks, snapshot(g)]);
    };
    expect(run()).toBe(run());
  });
});
