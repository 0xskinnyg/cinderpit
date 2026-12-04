import { describe, expect, it } from "vitest";
import { SHUTDOWN_SIGNALS, SHUTDOWN_TIMEOUT_MS, shutdownOnSignal } from "../src/signals.js";

function setup() {
  const handlers = new Map<string, () => void>();
  const exits: number[] = [];
  const timers: { fn: () => void; ms: number; cleared: boolean }[] = [];
  const closes: (() => void)[] = [];
  shutdownOnSignal(
    { close: (done) => { closes.push(done ?? (() => {})); } },
    {
      on: (signal, handler) => { handlers.set(signal, handler); },
      exit: (code) => { exits.push(code); },
      setTimeout: (fn, ms) => {
        const t = { fn, ms, cleared: false };
        timers.push(t);
        return t;
      },
      clearTimeout: (handle) => { (handle as { cleared: boolean }).cleared = true; },
    },
  );
  const signal = (name: string): void => handlers.get(name)!();
  return { signal, exits, timers, closes };
}

describe("shutdownOnSignal", () => {
  for (const name of SHUTDOWN_SIGNALS) {
    it(`closes once on ${name} and exits 0 only after the close completes`, () => {
      const t = setup();
      expect(t.closes).toHaveLength(0);
      t.signal(name);
      expect(t.closes).toHaveLength(1);
      expect(t.exits).toEqual([]);
      t.closes[0]!();
      expect(t.exits).toEqual([0]);
      expect(t.timers[0]!.cleared).toBe(true);
    });
  }

  it("ignores repeated and mixed signals", () => {
    const t = setup();
    t.signal("SIGINT");
    t.signal("SIGINT");
    t.signal("SIGTERM");
    expect(t.closes).toHaveLength(1);
    expect(t.timers).toHaveLength(1);
    expect(t.exits).toEqual([]);
  });

  it("forces the exit when closing hangs, and exits only once", () => {
    const t = setup();
    t.signal("SIGTERM");
    expect(t.timers[0]!.ms).toBe(SHUTDOWN_TIMEOUT_MS);
    t.timers[0]!.fn();
    expect(t.exits).toEqual([0]);
    t.closes[0]!(); // a late close completion
    expect(t.exits).toEqual([0]);
  });
});
