import { describe, expect, it } from "vitest";
import { createBrain, botInput, createGame, step, castSpell, damage, SPELL_DEFS, type Game, type Input } from "../src/index.js";

function fight(n = 2, cfg = {}): Game {
  const g = createGame(Array.from({ length: n }, (_, i) => ({ name: "p" + i })), { cooldownScale: 1, ...cfg });
  while (g.phase === "countdown") step(g);
  return g;
}
const run = (g: Game, secs: number, inp: Record<number, Input> = {}) => { for (let i = 0; i < secs / g.cfg.dt; i++) step(g, inp); };

describe("setup", () => {
  it("starts radius at 1.3 * (9 + sqrt(players))", () => {
    expect(createGame([{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }]).radius).toBeCloseTo(14.3);
  });
  it("counts down before fight", () => {
    const g = createGame([{ name: "a" }, { name: "b" }]);
    expect(g.phase).toBe("countdown");
    expect(castSpell(g, g.warlocks[0]!, "fireball", 5, 0)).toBe(false);
    run(g, 3.2);
    expect(g.phase).toBe("fight");
  });
});

describe("lava and shrink", () => {
  it("burns warlocks outside the arena and credits last hitter", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    b.x = g.radius + 1; b.y = 0; b.lastHitBy = a.id; b.lastHitTick = g.tick;
    run(g, 6);
    expect(b.alive).toBe(false);
    expect(a.kills).toBe(1);
    expect(g.phase).toBe("over");
    expect(g.winner).toBe(a.id);
  });
  it("gives no kill credit when the last hit is old", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    b.x = g.radius + 1; b.lastHitBy = a.id; b.lastHitTick = g.tick - 30 * 20;
    run(g, 6);
    expect(a.kills).toBe(0);
  });
  it("does not burn immortal warlocks", () => {
    const g = fight(3);
    const b = g.warlocks[1]!;
    b.x = g.radius + 2; b.y = 0; b.immortal = 100;
    run(g, 2);
    expect(b.alive).toBe(true);
  });
  it("shrinks target by 1 every shrinkBase*sqrt(alive) seconds and warns first", () => {
    const g = fight(4, { shrinkBase: 5 });
    const r0 = g.target;
    const warns: number[] = []; const shr: number[] = [];
    const t0 = g.tick;
    for (let i = 0; i < 11 * 30; i++) { step(g); g.events.forEach((e) => { if (e.type === "warn") warns.push(g.tick - t0); if (e.type === "shrink") shr.push(g.tick - t0); }); }
    expect(Math.abs(shr[0]! - 300)).toBeLessThanOrEqual(2); // 5*sqrt(4)=10s
    expect(g.target).toBe(r0 - 1);
    expect(warns.length).toBe(1);
    expect(Math.abs(warns[0]! - 210)).toBeLessThanOrEqual(2);
  });
  it("never shrinks below minRadius", () => {
    const g = fight(2, { shrinkBase: 0.1, minRadius: 3 });
    g.warlocks.forEach((w) => (w.immortal = 1e9));
    run(g, 60);
    expect(g.target).toBe(3);
    expect(g.radius).toBeCloseTo(3);
  });
  it("radius eases rather than jumping", () => {
    const g = fight(2, { shrinkBase: 1 });
    g.warlocks.forEach((w) => (w.immortal = 1e9));
    let jump = 0; let prev = g.radius;
    for (let i = 0; i < 300; i++) { step(g); jump = Math.max(jump, prev - g.radius); prev = g.radius; }
    expect(jump).toBeLessThan(0.05);
  });
});

describe("knockback", () => {
  it("scales with damage already taken", () => {
    const g = fight();
    const a = g.warlocks[0]!, b = g.warlocks[1]!;
    damage(g, a, b.id, 7, 1, 0);
    const first = a.vx;
    a.vx = 0; a.taken = 90;
    damage(g, a, b.id, 7, 1, 0);
    expect(a.vx).toBeGreaterThan(first * 2.5);
  });
  it("decays friction", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    a.vx = 5; a.vy = 0;
    run(g, 3);
    expect(Math.abs(a.vx)).toBeLessThan(0.1);
  });
});

describe("spells", () => {
  it("fireball damages and respects cooldown", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    a.x = 0; a.y = 0; b.x = 5; b.y = 0; a.vx = a.vy = b.vx = b.vy = 0;
    expect(castSpell(g, a, "fireball", 5, 0)).toBe(true);
    expect(castSpell(g, a, "fireball", 5, 0)).toBe(false);
    run(g, 1);
    expect(b.hp).toBeCloseTo(93);
    expect(b.vx).toBeGreaterThan(0);
  });
  it("cooldown frees after cd seconds", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    castSpell(g, a, "fireball", 0, 5);
    run(g, SPELL_DEFS.fireball.cd + 0.1);
    expect(castSpell(g, a, "fireball", 0, 5)).toBe(true);
  });
  it("rejects NaN targets and unknown spells", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    expect(castSpell(g, a, "fireball", NaN, 0)).toBe(false);
    expect(castSpell(g, a, "nope" as any, 1, 1)).toBe(false);
  });
  it("stun blocks casting and moving", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    a.stun = 1;
    expect(castSpell(g, a, "fireball", 1, 1)).toBe(false);
    const x = a.x; a.dest = { x: x + 5, y: a.y };
    step(g);
    expect(a.x).toBe(x);
  });
  it("dead warlocks cannot cast", () => {
    const g = fight(3);
    const a = g.warlocks[0]!; a.alive = false;
    expect(castSpell(g, a, "fireball", 1, 1)).toBe(false);
  });
  it("reflect turns missiles around and changes owner", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    a.x = 0; a.y = 0; b.x = 5; b.y = 0;
    castSpell(g, a, "fireball", 5, 0);
    castSpell(g, b, "reflect", 0, 0);
    run(g, 0.7);
    expect(a.hp).toBeLessThan(100);
    expect(b.hp).toBe(100);
  });
  it("lightning hits the closest warlock after its telegraph", () => {
    const g = fight(3);
    const [a, b, c] = g.warlocks as [any, any, any];
    a.x = -8; a.y = 0; b.x = 3; b.y = 0; c.x = 3.8; c.y = 0;
    castSpell(g, a, "lightning", 3.2, 0);
    run(g, 0.4);
    expect(b.hp).toBe(100);
    run(g, 0.3);
    expect(b.hp).toBe(93);
    expect(c.hp).toBe(100);
  });
  it("lightning detonates a fireball in the strike", () => {
    const g = fight(3);
    const [a, b, c] = g.warlocks as [any, any, any];
    a.x = -3; a.y = 0; b.x = 0; b.y = 6; c.x = 3; c.y = -6;
    castSpell(g, b, "fireball", 20, 6); // flies along +x from (0,6), ~6.7 after 0.55s
    castSpell(g, a, "lightning", 6.7, 6);
    run(g, 0.7);
    expect(g.missiles.filter((m) => m.kind === "fireball").length).toBe(0);
  });
  it("meteor hurts more at the centre than at the edge", () => {
    const g = fight(3);
    const [a, b, c] = g.warlocks as [any, any, any];
    a.x = -8; a.y = 0; b.x = 3; b.y = 0; c.x = 3 + 1.6; c.y = 0;
    castSpell(g, a, "meteor", 3, 0);
    run(g, 1.4);
    expect(100 - b.hp).toBeGreaterThan(100 - c.hp);
    expect(c.hp).toBeLessThan(100);
  });
  it("blink moves at most its range and trims knockback", () => {
    const g = fight();
    const a = g.warlocks[0]!;
    a.x = 0; a.y = 0; a.vx = 10; a.vy = 0;
    castSpell(g, a, "blink", 50, 0);
    expect(a.x).toBeCloseTo(6);
    expect(a.vx).toBeCloseTo(8);
  });
  it("boomerang stuns once, comes back, and expires at the owner", () => {
    const g = fight();
    const [a, b] = g.warlocks as [any, any];
    a.x = 0; a.y = 0; b.x = 5; b.y = 0;
    castSpell(g, a, "boomerang", 8, 0);
    run(g, 0.7);
    expect(b.hp).toBeCloseTo(100 - 6.6);
    expect(b.stun).toBeGreaterThan(0);
    run(g, 5);
    expect(g.missiles.length).toBe(0);
    expect(b.hp).toBeCloseTo(100 - 6.6);
  });
  it("gravity well pulls enemies in and ignores its owner", () => {
    const g = fight(2);
    const [a, b] = g.warlocks as [any, any];
    a.x = -3; a.y = 0; b.x = 0; b.y = 3;
    castSpell(g, a, "gravity", 0, 0);
    a.x = 1; a.y = 1; a.dest = null;
    run(g, 2.5);
    expect(Math.hypot(b.x, b.y)).toBeLessThan(3);
    expect(a.vx).toBeCloseTo(0, 0);
  });
});

describe("rounds", () => {
  it("does not end a solo game", () => {
    const g = fight(1);
    run(g, 5);
    expect(g.phase).toBe("fight");
  });
  it("starts the next round and ends the match at winsToMatch", () => {
    const g = fight(2, { winsToMatch: 2 });
    const kill = () => { g.warlocks[1]!.x = 99; run(g, 6); };
    kill();
    expect(g.phase).toBe("over");
    expect(g.warlocks[0]!.wins).toBe(1);
    run(g, 3.2);
    expect(g.phase).toBe("shop");
    run(g, 40.2);
    expect(g.round).toBe(2);
    expect(g.warlocks[1]!.alive).toBe(true);
    run(g, 3.2);
    kill();
    expect(g.matchWinner).toBe(0);
    run(g, 5);
    expect(g.round).toBe(2);
  });
});

describe("determinism and bots", () => {
  const play = (seed: number) => {
    const g = createGame(Array.from({ length: 4 }, (_, i) => ({ name: "b" + i, bot: true })), { seed });
    const brains = g.warlocks.map((w) => createBrain(seed, w.id, 2));
    for (let i = 0; i < 30 * 60 * 5 && g.matchWinner < 0; i++) {
      const inputs: Record<number, Input> = {};
      for (const w of g.warlocks) inputs[w.id] = botInput(g, w.id, brains[w.id]!);
      step(g, inputs);
    }
    return g;
  };
  it("same seed gives identical games", () => {
    const strip = (g: Game) => JSON.stringify({ ...g, events: [] });
    expect(strip(play(7))).toBe(strip(play(7)));
  });
  it("different seeds diverge", () => {
    expect(JSON.stringify(play(7).warlocks)).not.toBe(JSON.stringify(play(8).warlocks));
  });
  it("bot matches finish with finite numbers", () => {
    const g = play(3);
    for (const w of g.warlocks) { expect(Number.isFinite(w.x + w.y + w.hp)).toBe(true); }
    expect(g.round).toBeGreaterThan(1);
  });
  it("bots only act during the fight", () => {
    const g = createGame([{ name: "a", bot: true }, { name: "b", bot: true }]);
    expect(botInput(g, 0, createBrain(1, 0))).toEqual({});
  });
});
