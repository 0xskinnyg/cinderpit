// Check for the Solana program in apps/chain. Add `node scripts/check-chain.mjs` to roboto.toml checks.
// - no apps/chain/Cargo.toml: print a skip line, exit 0
// - Cargo.toml but no cargo on PATH: fail
// - otherwise: run `cargo test` in apps/chain and pass on its exit code
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

/** Pure decision. Returns { action: "skip" | "fail" | "run", message }. */
export function decide({ hasCargoToml, cargoAvailable }) {
  if (!hasCargoToml) return { action: "skip", message: "check-chain: apps/chain/Cargo.toml not found, skipping" };
  if (!cargoAvailable) return { action: "fail", message: "check-chain: cargo is not installed or not on PATH (see docs/SOLANA.md)" };
  return { action: "run", message: "check-chain: running cargo test in apps/chain" };
}

/**
 * Runs the check through an injected runner:
 * { hasCargoToml(): boolean, cargoAvailable(): boolean, cargoTest(): number, log(s), error(s) }.
 * Returns the process exit code.
 */
export function runCheck(runner) {
  const d = decide({ hasCargoToml: runner.hasCargoToml(), cargoAvailable: runner.cargoAvailable() });
  if (d.action === "skip") { runner.log(d.message); return 0; }
  if (d.action === "fail") { runner.error(d.message); return 1; }
  runner.log(d.message);
  const code = runner.cargoTest();
  return code === 0 ? 0 : 1;
}

/** The real runner: fs and child processes. */
export function realRunner(root) {
  const chainDir = join(root, "apps", "chain");
  return {
    hasCargoToml: () => existsSync(join(chainDir, "Cargo.toml")),
    cargoAvailable: () => {
      const r = spawnSync("cargo", ["--version"], { stdio: "ignore" });
      return !r.error && r.status === 0;
    },
    cargoTest: () => spawnSync("cargo", ["test"], { cwd: chainDir, stdio: "inherit" }).status ?? 1,
    log: (s) => console.log(s),
    error: (s) => console.error(s),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  process.exit(runCheck(realRunner(root)));
}
