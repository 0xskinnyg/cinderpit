import { describe, expect, it } from "vitest";
import { COUNTDOWN_SECONDS, secondsLeft } from "../src/countdown";
import { initialFlow, reduce, type Flow } from "../src/onlineFlow";

describe("secondsLeft", () => {
  it("counts down from the total to zero", () => {
    expect(secondsLeft(1000, 1000)).toBe(COUNTDOWN_SECONDS);
    expect(secondsLeft(1000, 1001)).toBe(COUNTDOWN_SECONDS);
    expect(secondsLeft(1000, 2000)).toBe(COUNTDOWN_SECONDS - 1);
    expect(secondsLeft(1000, 3999)).toBe(1);
    expect(secondsLeft(1000, 4000)).toBe(0);
  });
  it("never goes below zero or above the total", () => {
    expect(secondsLeft(0, 60_000)).toBe(0);
    expect(secondsLeft(5000, 1000)).toBe(COUNTDOWN_SECONDS);
  });
});

describe("countdownDone", () => {
  const start = { type: "start", seed: 1, cfg: {}, players: [] } as never;
  it("moves countdown to playing", () => {
    const f: Flow = { ...initialFlow(), state: { kind: "countdown", start } };
    expect(reduce(f, { type: "action", action: "countdownDone" }).flow.state.kind).toBe("playing");
  });
  it("is ignored outside the countdown", () => {
    const f: Flow = { ...initialFlow(), state: { kind: "ended", winner: 0 } };
    expect(reduce(f, { type: "action", action: "countdownDone" }).flow.state.kind).toBe("ended");
  });
});
