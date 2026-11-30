import { describe, expect, it } from "vitest";
import { SPELLS, HOOK_PULL, RECHARGE_REFUND, SILENCE_SECONDS, botInput, Rng, castSpell, createBrain, createGame, setMode, step, type Game, type Input, type SpellId, type SpellMode } from "../src/index.js";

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
    expect(setMode(g, 0, "blink", "b")).toBe(false);
    expect(g.warlocks[0]!.modes.lightning).toBe("a");
  });
  it("Ghost hits harder and leaves fireballs alone; Strike detonates them", () => {
    const s = strike("a");
    const gh = strike("b");
    expect(gh.fireballs).toBe(1);
    expect(s.fireballs).toBe(0);
    expect(gh.hp).toBeLessThan(s.hp);
  });
  it("setMode accepts the boomerang modes", () => {
    const g = countdown();
    expect(setMode(g, 0, "boomerang", "b")).toBe(true);
    expect(g.warlocks[0]!.modes.boomerang).toBe("b");
    expect(setMode(g, 0, "boomerang", "a")).toBe(true);
  });
  it("Recharge refunds cooldown on the catch, Bounce does not, and it floors at 0", () => {
    const run = (mode: SpellMode, cd: number): number => {
      const g = fight();
      const a = g.warlocks[0]!;
      g.phase = "shop"; setMode(g, 0, "boomerang", mode); g.phase = "fight";
      a.x = 0; a.y = 0; a.cd.boomerang = cd;
      g.missiles.push({ id: 998, kind: "boomerang", owner: 0, x: 0.3, y: 0, vx: 0, vy: 0, r: 0.45, dmg: 1, life: 5, tx: 5, ty: 0, returning: true, hitDone: true });
      const before = a.cd.boomerang;
      step(g);
      expect(g.missiles.some((m) => m.id === 998)).toBe(false);
      return before - a.cd.boomerang;
    };
    const dt = fight().cfg.dt;
    expect(run("a", 15)).toBeCloseTo(dt, 5);
    expect(run("b", 15)).toBeCloseTo(RECHARGE_REFUND + dt, 5);
    const g = fight();
    expect(run("b", 3)).toBeCloseTo(3, 5);
    expect(g.warlocks[0]!.cd.boomerang).toBeGreaterThanOrEqual(0);
  });
  it("setMode accepts the gravity modes, and only in shop or countdown", () => {
    const g = countdown();
    expect(setMode(g, 0, "gravity", "b")).toBe(true);
    expect(g.warlocks[0]!.modes.gravity).toBe("b");
    const f = fight();
    expect(setMode(f, 0, "gravity", "b")).toBe(false);
    expect(f.warlocks[0]!.modes.gravity).toBe("a");
  });
  it("Entangle pulls and hurts foes in the well and does not silence", () => {
    const g = fight();
    const [a, b] = g.warlocks;
    g.zones.push({ id: 900, kind: "well", owner: 0, x: 5, y: 0, r: 3.2, dur: 2.4, t: 0 });
    b!.x = 6; b!.y = 0; b!.vx = 0; b!.vy = 0;
    const hp = b!.hp;
    step(g);
    expect(b!.vx).toBeLessThan(0);
    expect(b!.hp).toBeLessThan(hp);
    expect(b!.silence).toBe(0);
    expect(castSpell(g, b!, "fireball", 0, 0)).toBe(true);
    expect(a!.silence).toBe(0);
  });
  it("Silence blocks casts in the well, expires on time, spares the owner and distant foes", () => {
    const g = fight();
    const [a, b] = g.warlocks;
    g.phase = "shop"; setMode(g, 0, "gravity", "b"); g.phase = "fight";
    g.zones.push({ id: 900, kind: "well", owner: 0, x: 5, y: 0, r: 3.2, dur: 0.2, t: 0 });
    a!.x = 5; a!.y = 0; b!.x = 6; b!.y = 0; b!.vx = 0; b!.vy = 0;
    const hp = b!.hp;
    step(g);
    expect(b!.silence).toBeGreaterThan(0);
    expect(b!.vx).toBe(0);
    expect(b!.hp).toBe(hp);
    expect(a!.silence).toBe(0);
    expect(castSpell(g, b!, "fireball", 0, 0)).toBe(false);
    expect(b!.cd.fireball).toBe(0);
    expect(castSpell(g, a!, "fireball", 0, 5)).toBe(true);
    // well is gone after dur; the silence runs out after SILENCE_SECONDS
    const dt = g.cfg.dt;
    for (let i = 0; i < Math.ceil(0.3 / dt); i++) { b!.x = 6; b!.y = 0; step(g); }
    expect(g.zones.length).toBe(0);
    for (let i = 0; i < Math.ceil(SILENCE_SECONDS / dt) + 2; i++) step(g);
    expect(b!.silence).toBe(0);
    expect(castSpell(g, b!, "fireball", 0, 0)).toBe(true);
  });
  it("Silence does not reach foes outside the well", () => {
    const g = fight();
    const b = g.warlocks[1]!;
    g.phase = "shop"; setMode(g, 0, "gravity", "b"); g.phase = "fight";
    g.zones.push({ id: 900, kind: "well", owner: 0, x: 5, y: 0, r: 3.2, dur: 2, t: 0 });
    b.x = 12; b.y = 0;
    step(g);
    expect(b.silence).toBe(0);
  });
  it("setMode accepts the fireball modes, and only in shop or countdown", () => {
    const g = countdown();
    expect(setMode(g, 0, "fireball", "b")).toBe(true);
    expect(g.warlocks[0]!.modes.fireball).toBe("b");
    const f = fight();
    expect(setMode(f, 0, "fireball", "b")).toBe(false);
    expect(f.warlocks[0]!.modes.fireball).toBe("a");
  });
  it("Hook drags the target toward the caster, Link does not, and the pull stops at touching distance", () => {
    const run = (mode: SpellMode, bx: number, killOwner = false): { bx: number; hp: number; state: string } => {
      const g = fight();
      const [a, b] = g.warlocks;
      g.phase = "shop"; setMode(g, 0, "fireball", mode); g.phase = "fight";
      a!.x = 0; a!.y = 0; b!.x = bx; b!.y = 0; b!.vx = 0; b!.vy = 0;
      g.missiles.push({ id: 997, kind: "fireball", owner: 0, x: bx - 0.5, y: 0, vx: 11, vy: 0, r: 0.4, dmg: 5, life: 5, tx: bx, ty: 0, returning: false, hitDone: false });
      if (killOwner) a!.alive = false;
      const hp = b!.hp;
      step(g);
      expect(g.missiles.some((m) => m.id === 997)).toBe(false);
      return { bx: b!.x, hp: hp - b!.hp, state: JSON.stringify(g) };
    };
    const link = run("a", 10), hk = run("b", 10);
    expect(link.hp).toBeGreaterThan(0);
    expect(hk.hp).toBeCloseTo(link.hp, 5);
    expect(link.bx).toBeGreaterThan(9.9);
    expect(hk.bx).toBeLessThan(link.bx - HOOK_PULL + 0.5);
    // close target: never dragged past touching distance
    const near = run("b", 2.5);
    expect(near.bx).toBeGreaterThanOrEqual(2 * fight().cfg.bodyRadius - 1e-9);
    // dead owner: no pull
    expect(run("b", 10, true).bx).toBeGreaterThan(9.9);
    expect(run("b", 10).state).toBe(hk.state);
  });
  it("is deterministic", () => {
    expect(strike("b").state).toBe(strike("b").state);
    expect(strike("a").state).toBe(strike("a").state);
  });
});

describe("bot spell modes", () => {
  const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
  const picks = (seed: number): string => {
    const g = createGame([{ name: "a", bot: true }, { name: "b", bot: true }, { name: "c" }], { seed });
    return JSON.stringify(g.warlocks.map((w) => w.modes));
  };
  it("gives bots a valid mode for every pair and leaves humans on mode a", () => {
    const g = createGame([{ name: "a", bot: true }, { name: "b" }], { seed: 3 });
    for (const s of ["lightning", "boomerang", "gravity", "fireball"] as const) expect(["a", "b"]).toContain(g.warlocks[0]!.modes[s]);
    for (const m of Object.values(g.warlocks[1]!.modes)) expect(m).toBe("a");
  });
  it("is deterministic per seed and varies across seeds", () => {
    for (const s of SEEDS) expect(picks(s)).toBe(picks(s));
    expect(new Set(SEEDS.map(picks)).size).toBeGreaterThan(1);
  });
  it("fights without throwing under every mode choice", () => {
    for (const mode of ["a", "b"] as const) {
      const g = createGame([{ name: "a", bot: true }, { name: "b", bot: true }], { seed: 9 });
      for (const w of g.warlocks) for (const k of Object.keys(w.modes)) w.modes[k as keyof typeof w.modes] = mode;
      const brains = g.warlocks.map((w) => createBrain(9, w.id, 2));
      for (let i = 0; i < 1500 && g.matchWinner < 0; i++) {
        const inputs: Record<number, Input> = {};
        for (const w of g.warlocks) inputs[w.id] = botInput(g, w.id, brains[w.id]!);
        step(g, inputs);
      }
      expect(g.tick).toBeGreaterThan(100);
    }
  });
  it("still rejects an unknown mode", () => {
    const g = countdown();
    expect(setMode(g, 0, "lightning", "c" as SpellMode)).toBe(false);
  });
});

describe("bot mode-aware casting", () => {
  /** A fight with bot 0 at the origin; every spell of 0 is on cooldown except `ready`; foes are placed by the caller. */
  function arena(foes: Array<[number, number]>, ready: SpellId[]): { g: Game; me: Game["warlocks"][number] } {
    const g = createGame([{ name: "me", bot: true }, ...foes.map((_, i) => ({ name: `f${i}`, bot: true }))], { seed: 1, cooldownScale: 1 });
    while (g.phase === "countdown") step(g);
    const me = g.warlocks[0]!;
    me.x = 0; me.y = 0; me.vx = 0; me.vy = 0;
    for (const s of SPELLS) me.cd[s] = ready.includes(s) ? 0 : 99;
    foes.forEach(([x, y], i) => { const f = g.warlocks[i + 1]!; f.x = x; f.y = y; f.vx = 0; f.vy = 0; });
    return { g, me };
  }
  /** What the bot casts with a fixed roll and no aim error, under the given modes. */
  function cast(setup: () => { g: Game; me: Game["warlocks"][number] }, modes: Partial<Record<SpellId, SpellMode>>, roll: number) {
    const { g, me } = setup();
    Object.assign(me.modes, modes);
    const b = createBrain(1, 0);
    b.rng = { next: () => roll === -1 ? 0.5 : roll } as unknown as Rng;
    return botInput(g, 0, b).cast;
  }

  it("Silence casts gravity at a caster in a 1v1; Entangle does not", () => {
    const setup = () => arena([[5, 0]], ["gravity", "fireball"]);
    expect(cast(setup, { gravity: "a" }, 0.1)?.spell).toBe("fireball");
    const c = cast(setup, { gravity: "b" }, 0.99);
    expect(c).toMatchObject({ spell: "gravity", x: 5, y: 0 });
  });
  it("Silence skips a foe with no attack ready and picks the caster among foes", () => {
    const setup = () => { const r = arena([[4, 0], [-7, 0]], ["gravity", "fireball"]); for (const s of SPELLS) { r.g.warlocks[1]!.cd[s] = 99; r.g.warlocks[2]!.cd[s] = 99; } return r; };
    expect(cast(setup, { gravity: "b" }, 0.99)?.spell).toBe("fireball");
    const d = cast(() => { const r = arena([[4, 0], [-7, 0]], ["gravity"]); for (const s of SPELLS) r.g.warlocks[1]!.cd[s] = 99; return r; }, { gravity: "b" }, 0.99);
    expect(d).toMatchObject({ spell: "gravity", x: -7, y: 0 });
  });
  it("Recharge throws the boomerang past the roll gate; Bounce does not", () => {
    const setup = () => arena([[6, 0]], ["boomerang", "fireball"]);
    expect(cast(setup, { boomerang: "a" }, 0.95)?.spell).toBe("fireball");
    expect(cast(setup, { boomerang: "b" }, 0.95)?.spell).toBe("boomerang");
    expect(cast(setup, { boomerang: "b" }, 0.1)?.spell).toBe("boomerang");
  });
  it("Strike holds back near our own fireball; Ghost strikes anyway", () => {
    const setup = () => {
      const r = arena([[6, 0]], ["lightning", "fireball"]);
      r.g.missiles.push({ id: 900, kind: "fireball", owner: 0, x: 5.5, y: 0.5, vx: 0, vy: 0, r: 0.4, dmg: 5, life: 5, tx: 6, ty: 0, returning: false, hitDone: false });
      return r;
    };
    expect(cast(setup, { lightning: "a" }, 0.1)?.spell).toBe("fireball");
    expect(cast(setup, { lightning: "b" }, 0.1)?.spell).toBe("lightning");
  });
  it("Strike still strikes when our fireball is far from the target", () => {
    const setup = () => {
      const r = arena([[6, 0]], ["lightning", "fireball"]);
      r.g.missiles.push({ id: 900, kind: "fireball", owner: 0, x: 0, y: 3, vx: 0, vy: 0, r: 0.4, dmg: 5, life: 5, tx: 0, ty: 3, returning: false, hitDone: false });
      return r;
    };
    expect(cast(setup, { lightning: "a" }, 0.1)?.spell).toBe("lightning");
  });
  it("Hook prefers a distant foe over one inside the full-pull range", () => {
    const setup = () => arena([[2, 0], [-5, 0]], ["fireball"]);
    const near = cast(setup, { fireball: "a" }, -1);
    const far = cast(setup, { fireball: "b" }, -1);
    expect(near?.spell).toBe("fireball"); expect(near!.x).toBeGreaterThan(0);
    expect(far?.spell).toBe("fireball"); expect(far!.x).toBeLessThan(0);
  });
  it("live matches with different seeds get different bot modes and play out differently", () => {
    const play = (seed: number) => {
      const g = createGame([1, 2, 3, 4].map((i) => ({ name: `b${i}`, bot: true })), { seed });
      const modes = JSON.stringify(g.warlocks.map((w) => w.modes));
      const brains = g.warlocks.map((w) => createBrain(seed, w.id));
      for (let i = 0; i < 900; i++) {
        const inputs: Record<number, Input> = {};
        for (const w of g.warlocks) inputs[w.id] = botInput(g, w.id, brains[w.id]!);
        step(g, inputs);
      }
      return { modes, state: JSON.stringify(g) };
    };
    const a = play(21), b = play(22);
    expect(a.modes).not.toBe(b.modes);
    expect(a.state).not.toBe(b.state);
    expect(play(21)).toEqual(a);
  });
});
