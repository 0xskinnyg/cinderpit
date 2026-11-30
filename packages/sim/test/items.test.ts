import { describe, expect, it } from "vitest";
import {
  ARMOUR_DAMAGE_MUL, BOOTS_SPEED_MUL, GOLD_PER_ROUND, ITEM_DEFS, RING_COOLDOWN_MUL, START_GOLD,
  buy, castSpell, shopBuy, shopSeconds, SHOP_FIRST_SECONDS, SHOP_NEXT_SECONDS, applySnapshot, createGame, damage, snapshot, step, type Game, type Input,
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
  it("sells the scourge ultimate once, for its cost", () => {
    const p = { gold: 30, items: [] as any[] };
    expect(buy(p, "scourge")).toEqual({ ok: true, gold: 30 - ITEM_DEFS.scourge.cost });
    expect(p.items).toEqual(["scourge"]);
    expect(buy(p, "scourge")).toEqual({ ok: false, reason: "already_owned" });
    const poor = { gold: ITEM_DEFS.scourge.cost - 1, items: [] as any[] };
    expect(buy(poor, "scourge")).toEqual({ ok: false, reason: "not_enough_gold" });
    expect(poor.items).toEqual([]);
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
    for (let i = 0; i < 2000 && g.round === 1; i++) step(g);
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

function endRound(g: Game): void {
  (g.warlocks[1] as any).alive = false;
  step(g);
  while (g.phase === "fight" || g.phase === "over") step(g);
}

describe("shop phase", () => {
  it("goes over -> shop -> countdown", () => {
    const g = fight();
    (g.warlocks[1] as any).alive = false;
    step(g);
    expect(g.phase).toBe("over");
    while (g.phase === "over") step(g);
    expect(g.phase).toBe("shop");
    expect(g.round).toBe(1);
    while (g.phase === "shop") step(g);
    expect(g.phase).toBe("countdown");
    expect(g.round).toBe(2);
  });
  it("lasts 40 s first and 30 s after", () => {
    const g = fight();
    const shopTicks = () => { let n = 0; while (g.phase === "shop") { step(g); n++; } return n; };
    endRound(g);
    expect(shopSeconds(g)).toBe(SHOP_FIRST_SECONDS);
    expect(shopTicks() * g.cfg.dt).toBeCloseTo(SHOP_FIRST_SECONDS, 1);
    while (g.phase === "countdown") step(g);
    (g.warlocks[1] as any).alive = true;
    (g.warlocks[0] as any).alive = false;
    g.warlocks[0]!.wins = 0;
    endRound(g);
    expect(shopSeconds(g)).toBe(SHOP_NEXT_SECONDS);
    expect(shopTicks() * g.cfg.dt).toBeCloseTo(SHOP_NEXT_SECONDS, 1);
  });
  it("shopBuy only works in the shop phase", () => {
    const g = fight();
    expect(shopBuy(g, 0, "boots")).toEqual({ ok: false, reason: "not_shop" });
    endRound(g);
    expect(g.phase).toBe("shop");
    expect(shopBuy(g, 0, "boots")).toEqual({ ok: true, gold: START_GOLD + GOLD_PER_ROUND - ITEM_DEFS.boots.cost });
    expect(shopBuy(g, 9, "boots")).toEqual({ ok: false, reason: "no_warlock" });
  });
  it("shopBuy rejects unknown, duplicate and unaffordable", () => {
    const g = fight();
    endRound(g);
    expect(shopBuy(g, 0, "sword")).toEqual({ ok: false, reason: "unknown_item" });
    shopBuy(g, 0, "boots");
    expect(shopBuy(g, 0, "boots")).toEqual({ ok: false, reason: "already_owned" });
    g.warlocks[0]!.gold = 1;
    expect(shopBuy(g, 0, "armour")).toEqual({ ok: false, reason: "not_enough_gold" });
  });
  it("bots buy affordable items on entering the shop", () => {
    const g = createGame([{ name: "a" }, { name: "b", bot: true }], { cooldownScale: 1 });
    while (g.phase === "countdown") step(g);
    endRound(g);
    const [h, b] = g.warlocks;
    expect(h!.items).toEqual([]);
    expect(b!.items).toEqual(["armour", "boots"]);
    expect(b!.gold).toBe(START_GOLD + GOLD_PER_ROUND - ITEM_DEFS.armour.cost - ITEM_DEFS.boots.cost);
  });
  it("snapshot round trips the shop phase", () => {
    const g = fight();
    endRound(g);
    const s = snapshot(g);
    const c = createGame([{ name: "a" }, { name: "b" }]);
    applySnapshot(c, s);
    expect(c.phase).toBe("shop");
    expect(snapshot(c).phase).toBe(s.phase);
    expect(s.phase).toBe(3);
  });
});
