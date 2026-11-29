import { describe, expect, it } from "vitest";
import { FAUCET_URL, MAX_BACKOFF_MS, isRateLimited, planAirdrop, runAirdrop, type AirdropAttempt } from "./devnet-airdrop.js";

function fake(results: AirdropAttempt[]) {
  const logs: string[] = [];
  const sleeps: number[] = [];
  let calls = 0;
  return {
    logs, sleeps, calls: () => calls,
    deps: {
      request: async () => { calls++; return results[Math.min(calls - 1, results.length - 1)]!; },
      sleep: async (ms: number) => { sleeps.push(ms); },
      log: (s: string) => logs.push(s),
    },
  };
}

describe("planAirdrop", () => {
  it("detects rate limit errors", () => {
    expect(isRateLimited("429 Too Many Requests")).toBe(true);
    expect(isRateLimited("airdrop limit reached")).toBe(true);
    expect(isRateLimited("connection refused")).toBe(false);
  });
  it("retries with doubling backoff capped", () => {
    const a = planAirdrop(1, "boom");
    const b = planAirdrop(2, "boom");
    expect(a).toMatchObject({ retry: true, delayMs: 2000 });
    expect(b).toMatchObject({ retry: true, delayMs: 4000 });
    expect(planAirdrop(4, "boom", 99)).toMatchObject({ retry: true, delayMs: 16000 });
    expect(planAirdrop(10, "boom", 99)).toMatchObject({ retry: true, delayMs: MAX_BACKOFF_MS });
  });
  it("gives up on the last attempt with faucet advice", () => {
    const p = planAirdrop(5, "429");
    expect(p.retry).toBe(false);
    expect(p.kind).toBe("rate_limited");
    expect(p.message).toContain(FAUCET_URL);
    expect(p.message).toMatch(/wait/);
    const o = planAirdrop(5, "timeout");
    expect(o).toMatchObject({ retry: false, kind: "other" });
    expect(o.message).toContain(FAUCET_URL);
  });
});

describe("runAirdrop", () => {
  it("succeeds first try without sleeping", async () => {
    const f = fake([{ ok: true }]);
    expect(await runAirdrop(f.deps)).toEqual({ funded: true, attempts: 1 });
    expect(f.sleeps).toEqual([]);
    expect(f.logs).toEqual([]);
  });
  it("retries then succeeds", async () => {
    const f = fake([{ ok: false, error: "429" }, { ok: false, error: "timeout" }, { ok: true }]);
    expect(await runAirdrop(f.deps)).toEqual({ funded: true, attempts: 3 });
    expect(f.sleeps).toEqual([2000, 4000]);
    expect(f.logs).toHaveLength(2);
  });
  it("rate limit to the end prints advice and does not throw", async () => {
    const f = fake([{ ok: false, error: "429 Too Many Requests" }]);
    const out = await runAirdrop(f.deps, 3);
    expect(out).toEqual({ funded: false, attempts: 3, kind: "rate_limited" });
    expect(f.calls()).toBe(3);
    expect(f.sleeps).toHaveLength(2);
    expect(f.logs.at(-1)).toContain(FAUCET_URL);
  });
  it("gives up on other errors too", async () => {
    const f = fake([{ ok: false, error: "network down" }]);
    const out = await runAirdrop(f.deps, 2);
    expect(out).toEqual({ funded: false, attempts: 2, kind: "other" });
    expect(f.logs.at(-1)).toContain("network down");
  });
});
