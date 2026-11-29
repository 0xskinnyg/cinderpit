import { parseCluster, potAndFee } from "@cinderpit/chain";

/** Program id declared in Anchor.toml `[programs.localnet]`. */
export const PROGRAM_ID = "DQwaCiVHkaWMc9uiBgPE7f9nkmb3zkfEjVfwVmnj3Sx2";
export const RPC_URL = "http://127.0.0.1:8899";

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface Background {
  stop(): Promise<void>;
}

/** All process spawning goes through this, so tests can use a fake. */
export interface Runner {
  run(cmd: string, args: string[], opts?: { cwd?: string }): Promise<RunResult>;
  start(cmd: string, args: string[], opts?: { cwd?: string }): Background;
}

export type ExpectedDelta = { ok: true; delta: bigint } | { ok: false; reason: string };

/** What the winner's balance should rise by: pot minus fee, minus the winner's own stake already paid in. */
export function expectedWinnerDelta(stake: bigint, players: number, feeBps: bigint): ExpectedDelta {
  const r = potAndFee(stake, players, feeBps);
  if (!r.ok) return { ok: false, reason: r.error.kind };
  return { ok: true, delta: r.payout };
}

export type PayoutCheck =
  | { ok: true; delta: bigint }
  | { ok: false; delta: bigint; expected: bigint; reason: string };

/**
 * `before` is the winner's balance after joining (stake already paid in) and `after` is the balance once
 * settled, with the transaction fees of the settle path excluded by the caller. The rise must equal `expected`
 * exactly.
 */
export function checkPayout(before: bigint, after: bigint, expected: bigint): PayoutCheck {
  const delta = after - before;
  if (delta === expected) return { ok: true, delta };
  return { ok: false, delta, expected, reason: `winner balance rose by ${delta}, expected ${expected}` };
}

export function requireLocalnet(text: string): void {
  const c = parseCluster(text);
  if (!c.ok) throw new Error(`unsupported cluster "${c.error.input}"`);
  if (c.cluster !== "localnet") throw new Error(`e2e-local only runs on localnet, got "${c.cluster}"`);
}

export interface PrepareOptions {
  runner: Runner;
  chainDir: string;
  ledgerDir: string;
  soPath: string;
  /** Wallet addresses to fund: authority first, then players. */
  wallets: string[];
  airdropSol: number;
  sleep: (ms: number) => Promise<void>;
  maxReadyChecks?: number;
}

/**
 * Builds the program, starts a validator with it preloaded at its declared id (no program keypair needed),
 * waits for readiness and airdrops. Returns the validator handle; the caller must stop it. If a step
 * fails the validator is stopped before the error is rethrown.
 */
export async function prepareLocalnet(o: PrepareOptions): Promise<Background> {
  const { runner } = o;
  const build = await runner.run("cargo", ["build-sbf"], { cwd: o.chainDir });
  if (build.code !== 0) throw new Error(`cargo build-sbf failed: ${build.stderr}`);

  const validator = runner.start("solana-test-validator", [
    "--reset",
    "--quiet",
    "--ledger",
    o.ledgerDir,
    "--bpf-program",
    PROGRAM_ID,
    o.soPath,
  ]);
  try {
    const max = o.maxReadyChecks ?? 60;
    let ready = false;
    for (let i = 0; i < max && !ready; i++) {
      ready = (await runner.run("solana", ["cluster-version", "--url", RPC_URL])).code === 0;
      if (!ready) await o.sleep(500);
    }
    if (!ready) throw new Error("validator did not become ready");
    for (const w of o.wallets) {
      const r = await runner.run("solana", ["airdrop", String(o.airdropSol), w, "--url", RPC_URL]);
      if (r.code !== 0) throw new Error(`airdrop to ${w} failed: ${r.stderr}`);
    }
  } catch (e) {
    await validator.stop();
    throw e;
  }
  return validator;
}
