import { describe, expect, it } from "vitest";
import { botInput, createBrain, createGame, replay, snapshot, step } from "../src/index.js";
import type { Input, MatchRecord } from "../src/index.js";

function liveBotMatch(seed: number, maxTicks = 3000): { record: MatchRecord; final: ReturnType<typeof createGame> } {
  const players = [1, 2, 3, 4].map((i) => ({ name: `Bot ${i}`, bot: true }));
  const g = createGame(players, { seed });
  const brains = players.map((_, i) => createBrain(seed, i));
  const inputs: MatchRecord["inputs"] = [];
  while (g.matchWinner < 0 && g.tick < maxTicks) {
    const inp: Record<number, Input | undefined> = {};
    brains.forEach((b, i) => { inp[i] = botInput(g, i, b); });
    inputs.push(JSON.parse(JSON.stringify(inp)));
    step(g, inp);
  }
  return { record: { seed, cfg: { seed }, players, inputs }, final: g };
}

describe("replay", () => {
  it("reproduces the final state of a recorded bot match", () => {
    const { record, final } = liveBotMatch(11);
    expect(record.inputs.length).toBeGreaterThan(100);
    const r = replay(record);
    expect(r.tick).toBe(final.tick);
    expect(r.matchWinner).toBe(final.matchWinner);
    expect(snapshot(r)).toEqual(snapshot(final));
    expect(r).toEqual(final);
  });

  it("gives a different match for a different seed", () => {
    const a = liveBotMatch(11, 600);
    const b = liveBotMatch(12, 600);
    expect(snapshot(replay(b.record))).toEqual(snapshot(b.final));
    expect(snapshot(replay(a.record))).not.toEqual(snapshot(replay(b.record)));
  });
});
