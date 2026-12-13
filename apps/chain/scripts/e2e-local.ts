/**
 * Local end to end: validator, program, airdrops, then a 2-player wagered match checked against the expected payout.
 * The bot-client match (`playMatch`) is not wired yet, so the script fails until it is.
 * Run by hand from the repo root: `pnpm e2e:local`. Not part of `pnpm test`.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:net";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import {
  RPC_URL,
  balanceReader,
  buildMatchStepDeps,
  prepareLocalnet,
  requireLocalnet,
  runMatchStep,
  waitForHealth,
  type Background,
  type Runner,
} from "./e2e-lib.js";

const chainDir = join(dirname(fileURLToPath(import.meta.url)), "..");

const nodeRunner: Runner = {
  async run(cmd, args, opts) {
    const r = spawnSync(cmd, args, { cwd: opts?.cwd, encoding: "utf8" });
    return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.error ? String(r.error) : (r.stderr ?? "") };
  },
  start(cmd, args, opts): Background {
    const child = spawn(cmd, args, { cwd: opts?.cwd, stdio: "ignore", env: { ...process.env, ...opts?.env } });
    return {
      stop: () =>
        new Promise<void>((resolve) => {
          if (child.exitCode !== null) return resolve();
          child.once("exit", () => resolve());
          child.kill("SIGTERM");
        }),
    };
  },
};

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as { port: number }).port;
      srv.close(() => resolve(port));
    });
  });
}

/** Launches apps/server on a free loopback port and waits for /healthz. */
async function startServer(): Promise<Background> {
  const port = await freePort();
  const serverDir = join(chainDir, "..", "server");
  const proc = nodeRunner.start("pnpm", ["exec", "tsx", "src/start.ts"], {
    cwd: serverDir,
    env: { PORT: String(port), HOST: "127.0.0.1" },
  });
  try {
    await waitForHealth(
      async (u) => (await fetch(u)).ok,
      `http://127.0.0.1:${port}/healthz`,
      (ms) => new Promise((r) => setTimeout(r, ms)),
    );
  } catch (e) {
    await proc.stop();
    throw e;
  }
  return proc;
}

async function main(): Promise<void> {
  requireLocalnet(process.env.CINDERPIT_CLUSTER ?? "localnet");
  const ledgerDir = mkdtempSync(join(tmpdir(), "cinderpit-ledger-"));
  // Throwaway keys, kept in memory only: authority, player A, player B.
  const wallets = [Keypair.generate(), Keypair.generate(), Keypair.generate()];
  const validator = await prepareLocalnet({
    runner: nodeRunner,
    chainDir,
    ledgerDir,
    soPath: join(chainDir, "target", "deploy", "cinderpit.so"),
    wallets: wallets.map((w) => w.publicKey.toBase58()),
    airdropSol: 10,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  });
  try {
    console.log("validator up, program loaded, wallets funded");
    const [, playerA, playerB] = wallets.map((w) => w.publicKey.toBase58()) as [string, string, string];
    const connection = new Connection(RPC_URL, "confirmed");
    const notImplemented = (): never => {
      // The server has no wager messages in its protocol and no wager rooms in the Hub yet, so there are no real bots.
      throw new Error("match step not implemented: the server cannot host a wagered match over WebSocket yet");
    };
    const r = await runMatchStep(
      buildMatchStepDeps({
        startServer,
        makeBots: notImplemented,
        wager: {
          release: notImplemented,
          confirmSettlement: notImplemented,
          setTimer: (fn, ms) => {
            const h = setTimeout(fn, ms);
            return () => clearTimeout(h);
          },
          timeoutMs: 60_000,
        },
        getBalance: balanceReader({
          getBalance: (a) => connection.getBalance(new PublicKey(a)),
          accountExists: async (a) => (await connection.getAccountInfo(new PublicKey(a))) !== null,
        }),
        stake: 100_000_000n,
        players: [playerA, playerB],
        feeBps: 250n,
      }),
    );
    if (r.ok) console.log(`PASS: ${r.message}`);
    else {
      console.error(`FAIL: ${r.message}`);
      process.exitCode = 1;
    }
  } finally {
    await validator.stop();
    rmSync(ledgerDir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
