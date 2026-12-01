import { describe, expect, it } from "vitest";
import { replay, snapshot } from "@cinderpit/sim";
import { Room, TICK_MS } from "../src/room.js";
import { fromJsonLine, toJsonLine } from "../src/matchRecord.js";
import { writeReplay, type ReplayFs } from "../src/replayWriter.js";
import { ConfigError, parseConfig } from "../src/config.js";

function finishedRoom(): Room {
  const r = new Room({ seed: 5 });
  r.join(1, "a"); r.join(2, "b");
  r.setBots(1, 3); r.start(1);
  let t = 0;
  r.advance(t);
  for (let i = 0; i < 30000 && !r.record; i++) {
    t += TICK_MS;
    if (i % 7 === 0) r.queueInput(1, i, { move: { x: i % 5, y: 3 }, cast: { spell: "fireball", x: 1, y: 1 } });
    r.advance(t);
  }
  return r;
}

describe("match record", () => {
  it("is null until the match ends", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1); r.advance(0); r.advance(TICK_MS);
    expect(r.record).toBeNull();
  });

  it("replays to the room's final state and round-trips as one JSON line", () => {
    const r = finishedRoom();
    const rec = r.record!;
    expect(rec).not.toBeNull();
    expect(rec.players).toHaveLength(4);
    expect(rec.cfg.platformCount).toBe(2);
    expect(r.game!.terrain.some((t) => t.kind === "platform")).toBe(true);
    expect(rec.inputs).toHaveLength(r.game!.tick);
    expect(snapshot(replay(rec))).toEqual(snapshot(r.game!));
    const line = toJsonLine(rec);
    expect(line.endsWith("\n")).toBe(true);
    expect(line.trimEnd()).not.toContain("\n");
    expect(fromJsonLine(line)).toEqual(rec);
    expect(snapshot(replay(fromJsonLine(line)))).toEqual(snapshot(r.game!));
  });
});

describe("writeReplay", () => {
  const fake = () => {
    const calls: string[][] = [];
    const fs: ReplayFs = { mkdir: (d) => calls.push(["mkdir", d]), appendFile: (p, d) => calls.push(["append", p, d]) };
    return { calls, fs };
  };
  const rec = { seed: 1, cfg: { seed: 1 }, players: [{ name: "a" }], inputs: [{}] };

  it("appends one line", () => {
    const { calls, fs } = fake();
    expect(writeReplay("/tmp/r/", rec, fs)).toBe(true);
    expect(calls).toEqual([["mkdir", "/tmp/r/"], ["append", "/tmp/r/matches.jsonl", toJsonLine(rec)]]);
  });

  it("does nothing when REPLAY_DIR is unset", () => {
    const { calls, fs } = fake();
    expect(writeReplay(undefined, rec, fs)).toBe(false);
    expect(writeReplay(parseConfig({}).replayDir, rec, fs)).toBe(false);
    expect(calls).toEqual([]);
  });
});

describe("REPLAY_DIR config", () => {
  it("is optional and parsed", () => {
    expect(parseConfig({}).replayDir).toBeUndefined();
    expect(parseConfig({ REPLAY_DIR: " /var/replays " }).replayDir).toBe("/var/replays");
  });
  it.each(["", "   "])("rejects empty REPLAY_DIR %j", (v) => {
    expect(() => parseConfig({ REPLAY_DIR: v })).toThrow(ConfigError);
  });
});
