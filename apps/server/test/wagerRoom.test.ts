import { describe, expect, it } from "vitest";
import { FakeSettler } from "../src/settler.js";
import { DEFAULT_STAKE_LIMITS, WageredRoom } from "../src/wagerRoom.js";

const STAKE = 100_000_000n;

function make(seats = 2) {
  const settler = new FakeSettler();
  let now = 0; // fake clock
  const room = WageredRoom.createWagered({
    settler, matchId: "m1", stakeLamports: STAKE, limits: DEFAULT_STAKE_LIMITS, seats, depositTimeoutMs: 1000,
  });
  return { settler, room, tick: (ms: number) => (now += ms), now: () => now };
}

async function ready(seats = 2) {
  const t = make(seats);
  const names = ["A", "B", "C", "D", "E", "F"].slice(0, seats);
  for (const n of names) await t.room.join(n, t.now());
  for (const n of names) t.settler.deposit("m1", n);
  await t.room.confirmDeposits(t.now());
  return { ...t, names };
}

const count = (s: FakeSettler, op: string) => s.calls.filter((c) => c.op === op).length;

describe("WageredRoom", () => {
  it("rejects a stake below the minimum or above the maximum", () => {
    const o = { settler: new FakeSettler(), matchId: "m", limits: DEFAULT_STAKE_LIMITS, seats: 2, depositTimeoutMs: 1 };
    expect(() => WageredRoom.createWagered({ ...o, stakeLamports: 9_999_999n })).toThrow(/below the minimum/);
    expect(() => WageredRoom.createWagered({ ...o, stakeLamports: 1_000_000_001n })).toThrow(/above the maximum/);
    expect(WageredRoom.createWagered({ ...o, stakeLamports: 10_000_000n }).phase).toBe("Open");
    expect(WageredRoom.createWagered({ ...o, stakeLamports: 1_000_000_000n }).phase).toBe("Open");
  });

  it("rejects invalid limits and seat counts", () => {
    const o = { settler: new FakeSettler(), matchId: "m", stakeLamports: 5n, depositTimeoutMs: 1 };
    expect(() => WageredRoom.createWagered({ ...o, limits: { minLamports: 10n, maxLamports: 1n }, seats: 2 })).toThrow(/limits/);
    expect(() => WageredRoom.createWagered({ ...o, limits: { minLamports: 1n, maxLamports: 10n }, seats: 1 })).toThrow(/seats/);
    expect(() => WageredRoom.createWagered({ ...o, limits: { minLamports: 1n, maxLamports: 10n }, seats: 7 })).toThrow(/seats/);
  });

  it("opens the match on chain when the last seat fills; join guards", async () => {
    const { room, settler } = make();
    await room.join("A", 0);
    expect(room.phase).toBe("Open");
    await expect(room.join("A", 0)).rejects.toThrow(/already/);
    await room.join("B", 0);
    expect(room.phase).toBe("Depositing");
    expect(settler.calls[0]).toEqual({ op: "openMatch", matchId: "m1", stakeLamports: 100_000_000, players: ["A", "B"] });
    await expect(room.join("C", 0)).rejects.toThrow(/Depositing/);
  });

  it("refuses to start while a seat is unpaid", async () => {
    const { room, settler, now } = make();
    await room.join("A", now());
    expect(() => room.start()).toThrow(/Open/);
    await room.join("B", now());
    settler.deposit("m1", "A");
    expect(await room.confirmDeposits(500)).toBe("Depositing");
    expect(() => room.start()).toThrow(/Depositing/);
    settler.deposit("m1", "B");
    expect(await room.confirmDeposits(600)).toBe("Ready");
    room.start();
    expect(room.phase).toBe("Playing");
    expect(() => room.start()).toThrow(/Playing/);
  });

  it("a deposit timeout refunds once and never starts", async () => {
    const { room, settler, tick, now } = make();
    await room.join("A", now());
    await room.join("B", now());
    settler.deposit("m1", "A");
    tick(999);
    expect(await room.confirmDeposits(now())).toBe("Depositing");
    tick(1);
    expect(await room.confirmDeposits(now())).toBe("Refunded");
    expect(await room.confirmDeposits(now() + 5000)).toBe("Refunded");
    expect(count(settler, "refund")).toBe(1);
    expect(() => room.start()).toThrow(/Refunded/);
    expect(await room.settle("A", "h")).toBe(false);
  });

  it("concurrent deposit checks refund only once", async () => {
    const { room, settler } = make();
    await room.join("A", 0);
    await room.join("B", 0);
    await Promise.all([room.confirmDeposits(5000), room.confirmDeposits(5000)]);
    expect(count(settler, "refund")).toBe(1);
  });

  it("a dropped paid player is replaced by a bot and stays in the pot", async () => {
    const { room } = await ready();
    room.start();
    expect(room.drop("B")).toBe(true);
    expect(room.drop("B")).toBe(false);
    expect(room.drop("Z")).toBe(false);
    expect(room.botReplaced).toEqual(["B"]);
    expect(room.paidPlayers).toEqual(["A", "B"]);
    expect(room.phase).toBe("Playing");
  });

  it("drop frees a seat when Open and is ignored while Depositing", async () => {
    const { room } = make(3);
    await room.join("A", 0);
    expect(room.drop("A")).toBe(true);
    expect(room.players).toEqual([]);
    for (const n of ["A", "B", "C"]) await room.join(n, 0);
    expect(room.drop("A")).toBe(false);
    expect(room.botReplaced).toEqual([]);
  });

  it("settles once with the right winner; the pot still goes to the match winner after a drop", async () => {
    const { room, settler } = await ready();
    room.start();
    room.drop("A");
    expect(await room.settle("B", "hash1")).toBe(true);
    expect(room.phase).toBe("Settled");
    expect(settler.calls.filter((c) => c.op === "settle")).toEqual([{ op: "settle", matchId: "m1", winner: "B", hash: "hash1" }]);
  });

  it("ignores a double settle", async () => {
    const { room, settler } = await ready();
    room.start();
    expect(await room.settle("A", "h")).toBe(true);
    expect(await room.settle("B", "h2")).toBe(false);
    expect(count(settler, "settle")).toBe(1);
  });

  it("does not settle before Playing", async () => {
    const { room, settler } = await ready();
    expect(await room.settle("A", "h")).toBe(false);
    expect(count(settler, "settle")).toBe(0);
  });

  it("a non-paid wallet cannot win the pot", async () => {
    const { room, settler } = await ready();
    room.start();
    await expect(room.settle("Mallory", "h")).rejects.toThrow(/not a paid player/);
    expect(count(settler, "settle")).toBe(0);
    expect(room.phase).toBe("Playing");
  });
});
