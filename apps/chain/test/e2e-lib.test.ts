import { describe, expect, it } from "vitest";
import {
  checkPayout,
  expectedWinnerDelta,
  prepareLocalnet,
  requireLocalnet,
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
