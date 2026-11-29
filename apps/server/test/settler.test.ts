import { describe, expect, it } from "vitest";
import { FakeSettler, PaidRoomGate } from "../src/settler.js";

function make() {
  const settler = new FakeSettler();
  const gate = new PaidRoomGate({ settler, matchId: "m1", stakeLamports: 100, players: ["A", "B"], depositTimeoutMs: 1000 });
  return { settler, gate };
}

describe("PaidRoomGate", () => {
  it("opens the match and waits until all deposits are in", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    expect(settler.calls[0]).toEqual({ op: "openMatch", matchId: "m1", stakeLamports: 100, players: ["A", "B"] });
    settler.deposit("m1", "A");
    expect(await gate.poll(500)).toBe("waiting");
    settler.deposit("m1", "B");
    expect(await gate.poll(600)).toBe("ready");
  });

  it("a missing deposit at the deadline cancels and refunds, and never starts", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    settler.deposit("m1", "A");
    expect(await gate.poll(999)).toBe("waiting");
    expect(await gate.poll(1000)).toBe("cancelled");
    expect(settler.calls.filter((c) => c.op === "refund")).toHaveLength(1);
    expect(await gate.poll(2000)).toBe("cancelled");
    expect(settler.calls.filter((c) => c.op === "refund")).toHaveLength(1);
    expect(await gate.settle("A", "h")).toBe(false);
  });

  it("settles once with the right winner; a second call is a no-op", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    settler.deposit("m1", "A");
    settler.deposit("m1", "B");
    await gate.poll(1);
    expect(await gate.settle("B", "abc")).toBe(true);
    expect(await gate.settle("A", "def")).toBe(false);
    expect(settler.calls.filter((c) => c.op === "settle")).toEqual([{ op: "settle", matchId: "m1", winner: "B", hash: "abc" }]);
  });

  it("rejects a winner who is not a player, and does not settle", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    settler.deposit("m1", "A");
    settler.deposit("m1", "B");
    await gate.poll(1);
    await expect(gate.settle("Z", "h")).rejects.toThrow();
    expect(settler.calls.some((c) => c.op === "settle")).toBe(false);
    expect(await gate.settle("A", "h")).toBe(true);
  });

  it("does not settle before the room is ready", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    expect(await gate.settle("A", "h")).toBe(false);
    expect(settler.calls.some((c) => c.op === "settle")).toBe(false);
  });

  it("calling open twice records only one openMatch", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    await gate.open(5);
    expect(settler.calls.filter((c) => c.op === "openMatch")).toHaveLength(1);
  });

  it("concurrent polls past the deadline refund exactly once", async () => {
    const { settler, gate } = make();
    await gate.open(0);
    const r = await Promise.all([gate.poll(1000), gate.poll(1000)]);
    expect(r).toEqual(["cancelled", "cancelled"]);
    expect(settler.calls.filter((c) => c.op === "refund")).toHaveLength(1);
  });
});
