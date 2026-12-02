import { describe, expect, it } from "vitest";
import {
  balanceReader,
  checkPayout,
  expectedWinnerDelta,
  prepareLocalnet,
  requireLocalnet,
  runMatchStep,
  waitForHealth,
  type MatchStepDeps,
  type Runner,
  type RunResult,
} from "../scripts/e2e-lib.js";

describe("expectedWinnerDelta", () => {
  it("is pot minus fee", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 250n)).toEqual({ ok: true, delta: 1_950_000n });
  });
  it("fee 0 pays the whole pot", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 0n)).toEqual({ ok: true, delta: 2_000_000n });
  });
  it("fee 500 bps takes 5%", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 500n)).toEqual({ ok: true, delta: 1_900_000n });
  });
  it("reports bad input", () => {
    expect(expectedWinnerDelta(1n, 0, 0n).ok).toBe(false);
  });
});

describe("checkPayout", () => {
  it("accepts an exact rise", () => {
    expect(checkPayout(10n, 1_950_010n, 1_950_000n)).toEqual({ ok: true, delta: 1_950_000n });
  });
  it("rejects off by one in both directions", () => {
    expect(checkPayout(10n, 1_950_011n, 1_950_000n).ok).toBe(false);
    expect(checkPayout(10n, 1_950_009n, 1_950_000n).ok).toBe(false);
  });
});

describe("requireLocalnet", () => {
  it("allows localnet", () => expect(() => requireLocalnet("localnet")).not.toThrow());
  it("refuses other clusters and garbage", () => {
    for (const c of ["devnet", "testnet", "mainnet-beta", "Localnet", ""]) {
      expect(() => requireLocalnet(c)).toThrow();
    }
  });
});

function fakeRunner(failOn?: (cmd: string, args: string[]) => boolean, readyAfter = 0) {
  const calls: string[] = [];
  let stopped = 0;
  let versionCalls = 0;
  const runner: Runner = {
    async run(cmd, args): Promise<RunResult> {
      calls.push([cmd, ...args].join(" "));
      let bad = failOn?.(cmd, args) ?? false;
      if (args[0] === "cluster-version") bad = versionCalls++ < readyAfter;
      return { code: bad ? 1 : 0, stdout: "", stderr: bad ? "boom" : "" };
    },
    start(cmd, args) {
      calls.push(`start ${cmd} ${args.join(" ")}`);
      return { stop: async () => void stopped++ };
    },
  };
  return { runner, calls, stopped: () => stopped };
}

const base = { chainDir: "/c", ledgerDir: "/l", soPath: "/c/p.so", wallets: ["A", "B", "C"], airdropSol: 5, sleep: async () => {} };

describe("prepareLocalnet", () => {
  it("builds, starts, waits, airdrops to every wallet", async () => {
    const f = fakeRunner(undefined, 2);
    await prepareLocalnet({ ...base, runner: f.runner });
    expect(f.calls[0]).toBe("cargo build-sbf");
    expect(f.calls[1]).toContain("start solana-test-validator --reset");
    expect(f.calls[1]).toContain("--bpf-program");
    expect(f.calls.filter((c) => c.startsWith("solana airdrop"))).toHaveLength(3);
    expect(f.stopped()).toBe(0);
  });
  it("fails on build error without starting a validator", async () => {
    const f = fakeRunner((c) => c === "cargo");
    await expect(prepareLocalnet({ ...base, runner: f.runner })).rejects.toThrow("build-sbf");
    expect(f.calls.some((c) => c.startsWith("start"))).toBe(false);
  });
  it("stops the validator when it never becomes ready", async () => {
    const f = fakeRunner(undefined, 1000);
    await expect(prepareLocalnet({ ...base, runner: f.runner, maxReadyChecks: 3 })).rejects.toThrow("ready");
    expect(f.stopped()).toBe(1);
  });
  it("stops the validator when an airdrop fails", async () => {
    const f = fakeRunner((_c, a) => a[0] === "airdrop");
    await expect(prepareLocalnet({ ...base, runner: f.runner })).rejects.toThrow("airdrop");
    expect(f.stopped()).toBe(1);
  });
});

function matchDeps(balances: Record<string, bigint | null>[], over: Partial<MatchStepDeps> = {}) {
  // balances[0] is read at join, balances[1] after settle.
  let phase = 0;
  const log: string[] = [];
  const deps: MatchStepDeps = {
    async startServer() {
      log.push("start");
      return { stop: async () => void log.push("stop") };
    },
    async playMatch(onJoined) {
      await onJoined();
      phase = 1;
      return { winner: "A" };
    },
    async getBalance(a) {
      return balances[phase]![a] ?? null;
    },
    stake: 1_000_000n,
    players: ["A", "B"],
    feeBps: 250n,
    ...over,
  };
  return { deps, log };
}

describe("runMatchStep", () => {
  it("passes when the winner rises by pot minus fee", async () => {
    const { deps, log } = matchDeps([{ A: 100n, B: 100n }, { A: 1_950_100n, B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(true);
    expect(log).toEqual(["start", "stop"]);
  });
  it("fails on a wrong winner delta and names it", async () => {
    const { deps } = matchDeps([{ A: 100n, B: 100n }, { A: 2_000_100n, B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("expected 1950000");
  });
  it("fails when a balance is missing after settle", async () => {
    const { deps, log } = matchDeps([{ A: 100n, B: 100n }, { B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("missing");
    expect(log).toContain("stop");
  });
  it("fails when a balance is missing at join", async () => {
    const { deps } = matchDeps([{ A: 100n }, { A: 1_950_100n }]);
    expect((await runMatchStep(deps)).ok).toBe(false);
  });
  it("fails on bad parameters, a stranger winner, and a thrown error", async () => {
    const b = [{ A: 1n, B: 1n }, { A: 1n, B: 1n }];
    expect((await runMatchStep(matchDeps(b, { players: [] }).deps)).ok).toBe(false);
    expect((await runMatchStep(matchDeps(b, { playMatch: async (j) => (await j(), { winner: "Z" }) }).deps)).ok).toBe(false);
    const t = matchDeps(b, { playMatch: async () => { throw new Error("boom"); } });
    const r = await runMatchStep(t.deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("boom");
    expect(t.log).toContain("stop");
  });
});

describe("balanceReader", () => {
  it("returns the balance as a bigint", async () => {
    const read = balanceReader({ getBalance: async () => 42, accountExists: async () => true });
    expect(await read("A")).toBe(42n);
  });
  it("returns null for a missing account", async () => {
    const read = balanceReader({ getBalance: async () => 0, accountExists: async () => false });
    expect(await read("A")).toBeNull();
  });
});

describe("waitForHealth", () => {
  it("retries until the server answers", async () => {
    let n = 0;
    const sleeps: number[] = [];
    await waitForHealth(async () => ++n >= 3, "u", async (ms) => void sleeps.push(ms));
    expect(n).toBe(3);
    expect(sleeps).toHaveLength(2);
  });
  it("treats a throwing fetch as not ready, then gives up", async () => {
    await expect(
      waitForHealth(async () => { throw new Error("refused"); }, "http://x", async () => {}, 3),
    ).rejects.toThrow("server did not become healthy at http://x");
  });
});
