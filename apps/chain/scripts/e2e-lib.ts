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
  start(cmd: string, args: string[], opts?: { cwd?: string; env?: Record<string, string> }): Background;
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

export type StepResult = { ok: true; message: string } | { ok: false; message: string };

export interface MatchStepDeps {
  /** Starts the loopback server (127.0.0.1). */
  startServer(): Promise<Background>;
  /**
   * Plays a 2-player wagered match with bot clients and returns the winner's address. It must call `onJoined`
   * once, after every stake is paid in and before the match is settled.
   */
  playMatch(onJoined: () => Promise<void>): Promise<{ winner: string }>;
  /** Lamport balance of an address, or null when the account is missing. */
  getBalance(address: string): Promise<bigint | null>;
  stake: bigint;
  players: string[];
  feeBps: bigint;
}

/** Runs the match step and compares the winner's balance rise with the expected payout. Never throws. */
export async function runMatchStep(d: MatchStepDeps): Promise<StepResult> {
  const expected = expectedWinnerDelta(d.stake, d.players.length, d.feeBps);
  if (!expected.ok) return { ok: false, message: `bad match parameters: ${expected.reason}` };
  let server: Background | undefined;
  try {
    server = await d.startServer();
    const before = new Map<string, bigint>();
    let joinError: string | undefined;
    const { winner } = await d.playMatch(async () => {
      for (const p of d.players) {
        const b = await d.getBalance(p);
        if (b === null) joinError = `balance missing for ${p} after join`;
        else before.set(p, b);
      }
    });
    if (joinError) return { ok: false, message: joinError };
    if (!d.players.includes(winner)) return { ok: false, message: `winner ${winner} is not a player` };
    const start = before.get(winner);
    if (start === undefined) return { ok: false, message: "match ended without a join snapshot" };
    const after = await d.getBalance(winner);
    if (after === null) return { ok: false, message: `balance missing for winner ${winner} after settle` };
    const c = checkPayout(start, after, expected.delta);
    if (!c.ok) return { ok: false, message: c.reason };
    return { ok: true, message: `winner ${winner} balance rose by ${c.delta}` };
  } catch (e) {
    return { ok: false, message: `match step failed: ${e instanceof Error ? e.message : String(e)}` };
  } finally {
    await server?.stop().catch(() => {});
  }
}

/** The one RPC call the balance reader needs; `Connection.getBalance` fits it. */
export interface BalanceClient {
  getBalance(address: string): Promise<number>;
  /** Null when the account does not exist. */
  accountExists(address: string): Promise<boolean>;
}

/** Lamport balance of an address, or null when the account is missing. */
export function balanceReader(c: BalanceClient): (address: string) => Promise<bigint | null> {
  return async (address) => {
    if (!(await c.accountExists(address))) return null;
    return BigInt(await c.getBalance(address));
  };
}

/** Polls `url` until it answers ok. Throws when it never does. `fetchOk` returns false or throws while the server is down. */
export async function waitForHealth(
  fetchOk: (url: string) => Promise<boolean>,
  url: string,
  sleep: (ms: number) => Promise<void>,
  maxChecks = 60,
): Promise<void> {
  for (let i = 0; i < maxChecks; i++) {
    if (await fetchOk(url).catch(() => false)) return;
    await sleep(250);
  }
  throw new Error(`server did not become healthy at ${url}`);
}
