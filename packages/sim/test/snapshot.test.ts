import { describe, expect, it } from "vitest";
import { applySnapshot, createGame, snapshot, step, SPELLS, type Game, type Missile } from "../src/index.js";

const names = (n: number) => Array.from({ length: n }, (_, i) => ({ name: "p" + i }));
const missile = (id: number, kind: Missile["kind"] = "fireball"): Missile => ({
  id, kind, owner: id % 6, x: -12.3456789 + id, y: 11.2345678 - id, vx: -17.7654321, vy: 13.1234567, r: 0.3333333,
  dmg: 10, life: 2, tx: 0, ty: 0, returning: false, hitDone: false,
});
const render = (g: Game) => snapshot(g);

function busy(): Game {
  const g = createGame(names(6), { cooldownScale: 1 });
  while (g.phase === "countdown") step(g);
  for (let i = 0; i < 20; i++) g.missiles.push(missile(i + 1, (["fireball", "boomerang", "orb"] as const)[i % 3]));
  g.zones.push({ id: 99, kind: "meteor", owner: 1, x: 1.23456, y: -2.34567, r: 2, t: 0.5555, dur: 1.5 });
  g.warlocks.forEach((w, i) => {
    w.x = -9.87654 + i; w.y = 8.76543 - i; w.vx = -3.33333; w.vy = 4.44444; w.hp = 87.65432;
    w.shield = 1.23456; w.stun = 0.98765; w.facing = -2.71828; w.wins = i % 3; w.kills = i;
    for (const s of SPELLS) w.cd[s] = 12.34567;
    w.gold = 7 + i; w.items = i % 2 ? ["armour", "boots", "ring"] : ["ring"];
  });
  return g;
}

describe("snapshot", () => {
  it("apply on a fresh game gives equal render state", () => {
    const a = busy();
    const b = createGame(names(6), { cooldownScale: 1 });
    applySnapshot(b, snapshot(a));
    expect(render(b)).toEqual(render(a));
  });

  it("rounds to 3 decimals", () => {
    const s = snapshot(busy());
    expect(s.warlocks[0]![1]).toBe(-9.877);
    expect(s.warlocks[0]![5]).toBe(87.654);
    expect(s.missiles[0]![7]).toBe(0.333);
    expect(s.zones[0]![6]).toBe(0.556);
  });

  it("normalises negative zero", () => {
    const g = busy();
    g.warlocks[0]!.vx = -0.0001;
    expect(Object.is(snapshot(g).warlocks[0]![3], 0)).toBe(true);
  });

  it("stays under 2 KB for 6 warlocks and 20 missiles", () => {
    const n = JSON.stringify(snapshot(busy())).length;
    expect(n).toBeLessThan(2048);
  });

  it("round trips gold and items, including in the shop phase", () => {
    const a = busy();
    a.phase = "shop"; a.phaseT = 31.25;
    const b = createGame(names(6), { cooldownScale: 1 });
    applySnapshot(b, snapshot(a));
    expect(b.phase).toBe("shop");
    expect(b.phaseT).toBe(31.25);
    b.warlocks.forEach((w, i) => {
      expect(w.gold).toBe(7 + i);
      expect(w.items).toEqual(i % 2 ? ["armour", "boots", "ring"] : ["ring"]);
    });
    expect(render(b)).toEqual(render(a));
  });

  it("round trips non-default modes and stays under 2 KB", () => {
    const a = busy();
    a.warlocks[0]!.modes.lightning = "b";
    a.warlocks[1]!.modes.fireball = "b";
    a.warlocks[1]!.modes.gravity = "b";
    const s = snapshot(a);
    expect(JSON.stringify(s).length).toBeLessThan(2048);
    const b = createGame(names(6), { cooldownScale: 1 });
    applySnapshot(b, s);
    expect(b.warlocks[0]!.modes.lightning).toBe("b");
    expect(b.warlocks[0]!.modes.fireball).toBe("a");
    expect(b.warlocks[1]!.modes.fireball).toBe("b");
    expect(b.warlocks[1]!.modes.gravity).toBe("b");
    expect(render(b)).toEqual(render(a));
  });

  it("applying a snapshot resets a stale mode back to a", () => {
    const a = busy();
    const b = busy();
    b.warlocks[2]!.modes.boomerang = "b";
    applySnapshot(b, snapshot(a));
    expect(b.warlocks[2]!.modes.boomerang).toBe("a");
  });

  it("a row without the mode column leaves modes untouched", () => {
    const a = busy();
    const b = busy();
    b.warlocks[0]!.modes.lightning = "b";
    const s = snapshot(a);
    s.warlocks = s.warlocks.map((r) => r.slice(0, r.length - 1));
    applySnapshot(b, s);
    expect(b.warlocks[0]!.modes.lightning).toBe("b");
  });

  it("ignores mask bits above the known spells", () => {
    const a = busy();
    const s = snapshot(a);
    s.warlocks[0]![s.warlocks[0]!.length - 1] = 0xffff_ffff & ~((1 << SPELLS.length) - 1);
    const b = createGame(names(6), { cooldownScale: 1 });
    applySnapshot(b, s);
    for (const sp of SPELLS) expect(b.warlocks[0]!.modes[sp]).toBe("a");
  });

  it("applying twice is idempotent", () => {
    const s = snapshot(busy());
    const b = createGame(names(6), { cooldownScale: 1 });
    applySnapshot(b, s);
    const once = JSON.parse(JSON.stringify(b));
    applySnapshot(b, s);
    expect(b).toEqual(once);
  });

  it("ignores snapshot warlock ids the game does not have", () => {
    const a = busy();
    const b = createGame(names(5), { cooldownScale: 1 });
    expect(() => applySnapshot(b, snapshot(a))).not.toThrow();
    expect(b.warlocks).toHaveLength(5);
    expect(b.warlocks[4]!.x).toBe(snapshot(a).warlocks[4]![1]);
  });

  it("leaves game warlocks missing from the snapshot untouched", () => {
    const a = createGame(names(2));
    const b = createGame(names(3));
    const before = JSON.parse(JSON.stringify(b.warlocks[2]));
    applySnapshot(b, snapshot(a));
    expect(b.warlocks[2]).toEqual(before);
  });

  it("drops extra missiles when the snapshot has fewer", () => {
    const a = createGame(names(2));
    const b = createGame(names(2));
    b.missiles.push(missile(1), missile(2), missile(3));
    a.missiles.push(missile(2));
    applySnapshot(b, snapshot(a));
    expect(b.missiles.map((m) => m.id)).toEqual([2]);
  });

  it("adds missiles when the snapshot has more, keeping local fields of known ids", () => {
    const a = createGame(names(2));
    const b = createGame(names(2));
    a.missiles.push(missile(1), missile(2));
    b.missiles.push({ ...missile(1), dmg: 77 });
    applySnapshot(b, snapshot(a));
    expect(b.missiles.map((m) => m.id)).toEqual([1, 2]);
    expect(b.missiles[0]!.dmg).toBe(77);
  });

  it("skips malformed entries without throwing", () => {
    const b = createGame(names(2));
    const s = snapshot(b);
    s.missiles.push([1, 9, 0, 0, 0, 0, 0, 0]);
    s.warlocks.push([0, 1]);
    expect(() => applySnapshot(b, s)).not.toThrow();
    expect(b.missiles).toHaveLength(0);
  });
});
