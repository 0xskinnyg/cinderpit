import { describe, expect, it } from "vitest";
import { Room, MAX_CATCHUP_TICKS, TICK_MS } from "../src/room.js";

function run(seed: number): string {
  const r = new Room({ seed });
  r.join(1, "a"); r.join(2, "b");
  r.start(1);
  const log: unknown[] = [];
  let t = 0;
  for (let i = 0; i < 300; i++) {
    t += TICK_MS;
    if (i % 7 === 0) r.queueInput(1, i, { move: { x: i % 5, y: 3 }, cast: { spell: "fireball", x: 1, y: 1 } });
    log.push([...r.advance(t)]);
  }
  return JSON.stringify(log);
}

describe("Room", () => {
  it("is deterministic for the same seed and inputs", () => {
    expect(run(7)).toBe(run(7));
  });

  it("runs at 30 Hz", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.start(1);
    r.advance(0);
    for (let i = 1; i <= 30; i++) r.advance(i * TICK_MS);
    expect(r.game!.tick).toBe(30);
  });

  it("catches up at most 5 ticks after a stall", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.start(1);
    r.advance(0);
    r.advance(10_000);
    expect(r.game!.tick).toBe(MAX_CATCHUP_TICKS);
    r.advance(10_000 + TICK_MS);
    expect(r.game!.tick).toBe(MAX_CATCHUP_TICKS + 1);
  });

  it("rejects start from a non-host", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    expect(r.start(2)).toBe(false);
    expect(r.started).toBe(false);
    expect(r.drain().get(2)!.some((m) => m.type === "error")).toBe(true);
    expect(r.start(1)).toBe(true);
  });

  it("frees the seat on leave before start and hands over host", () => {
    const r = new Room({ seed: 1, seats: 2 });
    r.join(1, "a"); r.join(2, "b");
    expect(r.join(3, "c")).toBe(false);
    r.leave(1);
    expect(r.host).toBe(2);
    expect(r.join(3, "c")).toBe(true);
  });

  it("fills empty seats with bots and queues input for the next tick", () => {
    const r = new Room({ seed: 1, seats: 3 });
    r.join(1, "a");
    r.start(1);
    expect(r.game!.warlocks.map((w) => w.bot)).toEqual([false, true, true]);
    r.advance(0);
    r.queueInput(1, 5, { move: { x: 3, y: 0 } });
    expect(r.game!.warlocks[0]!.dest).toBeNull();
    const out = r.advance(TICK_MS + 1);
    const snap = out.get(1)!.find((m) => m.type === "snap");
    expect(snap && snap.type === "snap" && snap.ack).toBe(5);
  });
});
