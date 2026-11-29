import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no type declarations
import { decide, runCheck } from "./check-chain.mjs";

function fake(opts: { toml: boolean; cargo: boolean; testCode?: number }) {
  const out: string[] = [];
  const err: string[] = [];
  let ran = 0;
  return {
    out, err, ran: () => ran,
    runner: {
      hasCargoToml: () => opts.toml,
      cargoAvailable: () => opts.cargo,
      cargoTest: () => { ran++; return opts.testCode ?? 0; },
      log: (s: string) => out.push(s),
      error: (s: string) => err.push(s),
    },
  };
}

describe("check-chain decide", () => {
  it("skips without Cargo.toml, even if cargo is missing", () => {
    expect(decide({ hasCargoToml: false, cargoAvailable: false }).action).toBe("skip");
    expect(decide({ hasCargoToml: false, cargoAvailable: true }).action).toBe("skip");
  });
  it("fails when Cargo.toml exists and cargo is missing", () => {
    expect(decide({ hasCargoToml: true, cargoAvailable: false }).action).toBe("fail");
  });
  it("runs when both exist", () => {
    expect(decide({ hasCargoToml: true, cargoAvailable: true }).action).toBe("run");
  });
});

describe("check-chain runCheck", () => {
  it("no folder: prints a line, exits 0, does not run cargo", () => {
    const f = fake({ toml: false, cargo: false });
    expect(runCheck(f.runner)).toBe(0);
    expect(f.out).toHaveLength(1);
    expect(f.ran()).toBe(0);
  });
  it("cargo missing: exits non-zero and never runs tests", () => {
    const f = fake({ toml: true, cargo: false });
    expect(runCheck(f.runner)).toBe(1);
    expect(f.err).toHaveLength(1);
    expect(f.ran()).toBe(0);
  });
  it("tests pass: exits 0", () => {
    const f = fake({ toml: true, cargo: true, testCode: 0 });
    expect(runCheck(f.runner)).toBe(0);
    expect(f.ran()).toBe(1);
  });
  it("tests fail: exits non-zero", () => {
    const f = fake({ toml: true, cargo: true, testCode: 101 });
    expect(runCheck(f.runner)).toBe(1);
    expect(f.ran()).toBe(1);
  });
});
