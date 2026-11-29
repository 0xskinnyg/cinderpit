import { describe, expect, it } from "vitest";
import { createGame, step } from "@cinderpit/sim";
import type { Game, Input } from "@cinderpit/sim";
import { MAX_PENDING, Predictor, SMOOTH_MS, SNAP_DISTANCE } from "../src/prediction";
import type { SeqInput } from "../src/prediction";
import type { Snap } from "../src/snapshotBuffer";

const ID = 0;
const newServer = (): Game => {
  const g = createGame([{ name: "me" }]);
  g.phase = "fight";
  return g;
};
const wire = (g: Game, ack: number, tick = g.tick): Snap => {
  const w = g.warlocks[0]!;
  return {
    type: "snap", tick, ack, arena: { radius: g.radius, target: g.target }, zones: [], missiles: [],
    warlocks: [{ id: ID, x: w.x, y: w.y, vx: w.vx, vy: w.vy, hp: w.hp, alive: w.alive, shield: w.shield, stun: w.stun, facing: w.facing, cd: { ...w.cd } }],
  };
};
const mv = (seq: number, x: number, y: number): SeqInput => ({ seq, move: { x, y } });
const idle = (seq: number): SeqInput => ({ seq });
const serverStep = (g: Game, i: SeqInput): void => { const { seq: _s, ...inp } = i; step(g, { [ID]: inp as Input }); };

describe("Predictor", () => {
  it("does not drift when the server agrees", () => {
    const p = new Predictor({ id: ID });
    const server = newServer();
    for (let seq = 0; seq < 120; seq++) {
      const inp = seq === 0 ? mv(0, 5, 3) : idle(seq);
      p.applyLocalInput(inp);
      serverStep(server, inp);
      if (seq % 10 === 9) {
        expect(p.reconcile(wire(server, seq, seq + 1), seq * 33)).toBe(true);
        expect(p.position.x).toBeCloseTo(server.warlocks[0]!.x, 9);
        expect(p.position.y).toBeCloseTo(server.warlocks[0]!.y, 9);
        expect(p.renderPosition(seq * 33)).toEqual(p.position);
      }
    }
  });

  it("replays unacked inputs on top of a lagging server state without error", () => {
    const p = new Predictor({ id: ID });
    const server = newServer();
    const inputs = [mv(0, 5, 0), idle(1), idle(2), idle(3), idle(4), idle(5)];
    inputs.forEach((i) => p.applyLocalInput(i));
    const full = p.position;
    inputs.slice(0, 3).forEach((i) => serverStep(server, i));
    p.reconcile(wire(server, 2, 3), 1000);
    expect(p.pendingCount).toBe(3);
    expect(p.position.x).toBeCloseTo(full.x, 9);
    expect(p.renderPosition(1000)).toEqual(p.position);
  });

  it("smooths a correction under one tile, monotonic, reaching zero at 100 ms", () => {
    const p = new Predictor({ id: ID });
    for (let i = 0; i < 5; i++) p.applyLocalInput(i === 0 ? mv(0, 8, 0) : idle(i));
    const server = newServer();
    [mv(0, 8, 0), idle(1), idle(2), idle(3), idle(4)].forEach((i) => serverStep(server, i));
    server.warlocks[0]!.x -= 0.5; // server disagrees by half a tile
    const before = p.position.x;
    p.reconcile(wire(server, 4, 5), 2000);
    const target = p.position.x;
    expect(before - target).toBeCloseTo(0.5, 5);
    expect(p.renderPosition(2000).x).toBeCloseTo(before, 9);
    let prev = Math.abs(p.renderPosition(2000).x - target);
    for (let t = 2010; t <= 2000 + SMOOTH_MS; t += 10) {
      const off = Math.abs(p.renderPosition(t).x - target);
      expect(off).toBeLessThanOrEqual(prev);
      prev = off;
    }
    expect(p.renderPosition(2000 + SMOOTH_MS)).toEqual(p.position);
    expect(p.renderPosition(5000)).toEqual(p.position);
  });

  it("snaps when the correction is a tile or more", () => {
    const p = new Predictor({ id: ID });
    p.applyLocalInput(mv(0, 8, 0));
    const server = newServer();
    serverStep(server, mv(0, 8, 0));
    server.warlocks[0]!.x += SNAP_DISTANCE + 2;
    p.reconcile(wire(server, 0, 1), 3000);
    expect(p.renderPosition(3000)).toEqual({ x: server.warlocks[0]!.x, y: server.warlocks[0]!.y });
  });

  it("discards acknowledged inputs", () => {
    const p = new Predictor({ id: ID });
    for (let i = 0; i < 5; i++) p.applyLocalInput(idle(i));
    expect(p.pendingCount).toBe(5);
    p.reconcile(wire(newServer(), 2, 3), 0);
    expect(p.pendingCount).toBe(2);
    p.applyLocalInput(idle(1)); // already acked: ignored
    expect(p.pendingCount).toBe(2);
  });

  it("replays in seq order", () => {
    const a = new Predictor({ id: ID });
    const b = new Predictor({ id: ID });
    const m1 = mv(1, 5, 0), m2 = mv(2, 0, 5);
    a.applyLocalInput(m1); a.applyLocalInput(m2);
    b.applyLocalInput(m2); b.applyLocalInput(m1);
    const server = newServer();
    a.reconcile(wire(server, 0, 1), 0);
    b.reconcile(wire(server, 0, 1), 0);
    expect(b.position).toEqual(a.position);
  });

  it("replays a blink correctly", () => {
    const p = new Predictor({ id: ID });
    const start = p.position;
    const blink: SeqInput = { seq: 0, cast: { spell: "blink", x: start.x + 4, y: start.y } };
    const after: SeqInput = idle(1);
    p.applyLocalInput(blink);
    expect(p.position.x).toBeCloseTo(start.x + 4, 5);
    p.applyLocalInput(after);
    const server = newServer(); // server has not processed the blink yet
    p.reconcile(wire(server, -1, 1), 0);
    expect(p.pendingCount).toBe(2);
    expect(p.position.x).toBeCloseTo(start.x + 4, 5);
    // now the server processed the blink; replaying only the remaining input agrees
    serverStep(server, blink);
    p.reconcile(wire(server, 0, 2), 100);
    expect(p.pendingCount).toBe(1);
    serverStep(server, after);
    expect(p.position.x).toBeCloseTo(server.warlocks[0]!.x, 9);
    expect(server.warlocks[0]!.cd.blink).toBeGreaterThan(0);
  });

  it("ignores old and duplicate snapshots", () => {
    const p = new Predictor({ id: ID });
    for (let i = 0; i < 4; i++) p.applyLocalInput(idle(i));
    const server = newServer();
    expect(p.reconcile(wire(server, 2, 5), 0)).toBe(true);
    expect(p.reconcile(wire(server, 2, 5), 10)).toBe(false); // duplicate
    expect(p.reconcile(wire(server, 1, 6), 10)).toBe(false); // ack went backwards
    expect(p.reconcile(wire(server, 3, 4), 10)).toBe(false); // older tick
    expect(p.pendingCount).toBe(1);
  });

  it("ignores snapshots that do not contain our warlock", () => {
    const p = new Predictor({ id: 7 });
    expect(p.reconcile(wire(newServer(), 0, 1), 0)).toBe(false);
  });

  it("ignores a repeated seq: no second step, one pending entry", () => {
    const p = new Predictor({ id: ID });
    p.applyLocalInput(mv(0, 8, 0));
    const after = p.position;
    p.applyLocalInput(mv(0, 8, 0));
    expect(p.pendingCount).toBe(1);
    expect(p.position).toEqual(after);
  });

  it("caps pending inputs and evicts the oldest seq", () => {
    const p = new Predictor({ id: ID });
    const start = p.position;
    p.applyLocalInput(mv(0, start.x + 8, start.y)); // oldest, will be evicted
    for (let seq = 1; seq <= MAX_PENDING; seq++) p.applyLocalInput(idle(seq));
    expect(p.pendingCount).toBe(MAX_PENDING);
    // fresh server at the start: replay no longer contains the evicted move, so we stay put
    p.reconcile(wire(newServer(), -1, 1), 0);
    expect(p.pendingCount).toBe(MAX_PENDING);
    expect(p.position).toEqual(start);
  });

  it("smooths just under one tile and snaps just over", () => {
    const run = (err: number) => {
      const p = new Predictor({ id: ID });
      const server = newServer();
      p.applyLocalInput(idle(0));
      serverStep(server, idle(0));
      server.warlocks[0]!.x += err;
      const before = p.position;
      p.reconcile(wire(server, 0, 1), 0);
      return { before, p, target: p.position };
    };
    const under = run(SNAP_DISTANCE - 0.001);
    expect(under.p.renderPosition(0).x).toBeCloseTo(under.before.x, 9);
    expect(under.p.renderPosition(SMOOTH_MS / 2).x).not.toBeCloseTo(under.target.x, 3);
    const over = run(SNAP_DISTANCE + 0.001);
    expect(over.p.renderPosition(0)).toEqual(over.target);
  });
});
