import { describe, expect, it } from "vitest";
import { Matchmaker } from "../src/matchmaker.js";

function fill(m: Matchmaker, ids: number[], t = 0): void {
  for (const id of ids) m.enqueue(id, t);
}

describe("Matchmaker", () => {
  it("forms a group immediately with 4 waiting", () => {
    const m = new Matchmaker();
    fill(m, [1, 2, 3, 4]);
    expect(m.poll(0)).toEqual([{ playerIds: [1, 2, 3, 4], botSeats: 0 }]);
    expect(m.size()).toBe(0);
  });

  it.each([
    [2, 2],
    [3, 1],
  ])("%i waiting form a group with %i bots at 8 s", (n, bots) => {
    const m = new Matchmaker();
    fill(m, [1, 2, 3].slice(0, n), 1000);
    expect(m.poll(8999)).toEqual([]);
    const g = m.poll(9000);
    expect(g).toHaveLength(1);
    expect(g[0]!.playerIds).toHaveLength(n);
    expect(g[0]!.botSeats).toBe(bots);
  });

  it("never forms a group for 1 waiting", () => {
    const m = new Matchmaker();
    m.enqueue(1, 0);
    expect(m.poll(1_000_000)).toEqual([]);
    expect(m.size()).toBe(1);
  });

  it("timer follows the next-oldest when the oldest leaves", () => {
    const m = new Matchmaker();
    m.enqueue(1, 0);
    m.enqueue(2, 5000);
    m.enqueue(3, 6000);
    expect(m.leave(1)).toBe(true);
    expect(m.poll(12999)).toEqual([]);
    expect(m.poll(13000)).toEqual([{ playerIds: [2, 3], botSeats: 2 }]);
  });

  it("forms nothing if a player leaves and only 1 remains at 8 s", () => {
    const m = new Matchmaker();
    fill(m, [1, 2]);
    m.leave(2);
    expect(m.poll(8000)).toEqual([]);
    expect(m.size()).toBe(1);
  });

  it("9 waiting forms two groups and leaves 1", () => {
    const m = new Matchmaker();
    fill(m, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const g = m.poll(0);
    expect(g.map((x) => x.playerIds)).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
    expect(m.size()).toBe(1);
  });

  it("duplicate enqueue neither resets the wait nor double-counts", () => {
    const m = new Matchmaker();
    m.enqueue(1, 0);
    m.enqueue(1, 5000);
    expect(m.size()).toBe(1);
    m.enqueue(2, 5000);
    expect(m.poll(8000)).toEqual([{ playerIds: [1, 2], botSeats: 2 }]);
  });

  it("leave of an unknown player returns false", () => {
    expect(new Matchmaker().leave(42)).toBe(false);
  });
});
