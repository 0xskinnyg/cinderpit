import { describe, expect, it } from "vitest";
import { ServerMessage } from "@cinderpit/protocol";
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

  it("drops the backlog after a stall: the next tick-length advance runs exactly one tick", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.start(1);
    r.advance(0);
    r.advance(10_000);
    const before = r.game!.tick;
    r.advance(10_000 + TICK_MS);
    expect(r.game!.tick).toBe(before + 1);
  });

  it("ignores queueInput before start and from unknown players", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.queueInput(1, 3, { move: { x: 1, y: 1 } });
    r.start(1);
    r.queueInput(99, 4, { move: { x: 1, y: 1 } });
    r.advance(0);
    const out = r.advance(TICK_MS + 1);
    const snap = out.get(1)!.find((m) => m.type === "snap");
    expect(snap && snap.type === "snap" && snap.ack).toBe(0);
    expect(r.game!.warlocks[0]!.dest).toBeNull();
  });

  it("rejects join after start and duplicate join", () => {
    const r = new Room({ seed: 1, seats: 4 });
    expect(r.join(1, "a")).toBe(true);
    expect(r.join(1, "again")).toBe(false);
    expect(r.playerIds).toEqual([1]);
    r.start(1);
    expect(r.join(2, "b")).toBe(false);
    expect(r.playerIds).toEqual([1]);
  });

  it("sends end exactly once when the match is won", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.start(1);
    r.advance(0);
    r.game!.matchWinner = 0;
    const ends = (o: Map<number, ServerMessage[]>) => o.get(1)!.filter((m) => m.type === "end");
    expect(ends(r.advance(TICK_MS + 1))).toEqual([{ type: "end", winner: 0 }]);
    expect(ends(r.advance(2 * TICK_MS + 2))).toEqual([]);
  });

  it("emits messages that satisfy the protocol schema, including events", () => {
    const r = new Room({ seed: 3, seats: 3 });
    r.join(1, "a"); r.start(1);
    let t = 0;
    let sawEvents = false;
    for (let i = 0; i < 600; i++) {
      t += TICK_MS;
      for (const msgs of r.advance(t).values()) {
        for (const m of msgs) {
          expect(ServerMessage.safeParse(m).success).toBe(true);
          if (m.type === "events") sawEvents = true;
        }
      }
    }
    expect(sawEvents).toBe(true);
  });
});
