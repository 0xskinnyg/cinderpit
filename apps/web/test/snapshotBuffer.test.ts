import { describe, expect, it } from "vitest";
import { INTERP_DELAY_MS, MAX_EXTRAPOLATE_MS, SnapshotBuffer } from "../src/snapshotBuffer";
import type { Snap } from "../src/snapshotBuffer";

const snap = (tick: number, x: number, vx = 0, extra: Partial<Snap> = {}): Snap => ({
  type: "snap", tick, ack: 0, arena: { radius: 10 }, zones: [],
  warlocks: [{ id: 1, x, y: 0, vx, vy: 0, hp: 100, alive: true }],
  missiles: [{ id: 5, kind: "fireball", owner: 1, x: x * 2, y: 0, vx: 0, vy: 0, r: 0.3 }],
  ...extra,
});

describe("SnapshotBuffer", () => {
  it("returns null when empty", () => {
    expect(new SnapshotBuffer().sample(500)).toBeNull();
  });

  it("interpolates warlocks and missiles at the midpoint", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 0), 1000);
    b.add(snap(2, 10), 1100);
    const s = b.sample(1050 + INTERP_DELAY_MS)!;
    expect(s.warlocks[0]!.x).toBeCloseTo(5);
    expect(s.missiles[0]!.x).toBeCloseTo(10);
  });

  it("renders 100 ms behind the clock", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 0), 1000);
    b.add(snap(2, 10), 1100);
    expect(b.sample(1100)!.warlocks[0]!.x).toBeCloseTo(0); // render time 1000
    expect(b.sample(1200)!.warlocks[0]!.x).toBeCloseTo(10); // render time 1100
  });

  it("picks the right pair among several snapshots", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 0), 1000);
    b.add(snap(2, 10), 1100);
    b.add(snap(4, 30), 1200);
    expect(b.sample(1150 + INTERP_DELAY_MS)!.warlocks[0]!.x).toBeCloseTo(20);
  });

  it("extrapolates with velocity up to 250 ms, then holds", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 0, 10), 1000); // 10 units/s
    const at = (ms: number) => b.sample(1000 + INTERP_DELAY_MS + ms)!.warlocks[0]!.x;
    expect(at(100)).toBeCloseTo(1);
    expect(at(MAX_EXTRAPOLATE_MS)).toBeCloseTo(2.5);
    expect(at(1000)).toBeCloseTo(2.5);
  });

  it("holds the single snapshot before and after it", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 4), 1000);
    expect(b.sample(0)!.warlocks[0]!.x).toBe(4);
    expect(b.sample(1000)!.warlocks[0]!.x).toBe(4);
  });

  it("does not extrapolate dead warlocks", () => {
    const b = new SnapshotBuffer();
    const s = snap(0, 0, 10);
    s.warlocks[0]!.alive = false;
    b.add(s, 1000);
    expect(b.sample(1200)!.warlocks[0]!.x).toBe(0);
  });

  it("shows new entities at their position and drops vanished ones", () => {
    const b = new SnapshotBuffer();
    b.add(snap(0, 0), 1000);
    b.add(snap(2, 10, 0, { missiles: [{ id: 9, kind: "orb", owner: 1, x: 7, y: 0, vx: 0, vy: 0, r: 1 }] }), 1100);
    const s = b.sample(1050 + INTERP_DELAY_MS)!;
    expect(s.missiles.map((m) => m.id)).toEqual([9]);
    expect(s.missiles[0]!.x).toBe(7);
  });

  it("ignores out-of-order snapshots and bounds its size", () => {
    const b = new SnapshotBuffer();
    b.add(snap(1, 1), 1000);
    b.add(snap(0, 0), 900);
    expect(b.size).toBe(1);
    for (let i = 0; i < 100; i++) b.add(snap(i, i), 1001 + i);
    expect(b.size).toBeLessThanOrEqual(32);
  });
});
