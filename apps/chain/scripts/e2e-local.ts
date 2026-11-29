/**
 * Local end to end: validator, program, airdrops, then (pending) a 2-player wagered match.
 * Run by hand from the repo root: `pnpm e2e:local`. Not part of `pnpm test`.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Keypair } from "@solana/web3.js";
import { prepareLocalnet, requireLocalnet, type Background, type Runner } from "./e2e-lib.js";

const chainDir = join(dirname(fileURLToPath(import.meta.url)), "..");

const nodeRunner: Runner = {
  async run(cmd, args, opts) {
    const r = spawnSync(cmd, args, { cwd: opts?.cwd, encoding: "utf8" });
    return { code: r.status ?? 1, stdout: r.stdout ?? "", stderr: r.error ? String(r.error) : (r.stderr ?? "") };
  },
  start(cmd, args, opts): Background {
    const child = spawn(cmd, args, { cwd: opts?.cwd, stdio: "ignore" });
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
    // TODO(C9, second piece): start the loopback server, drive a 2-player wagered match with bot clients,
    // then compare the winner's balance with expectedWinnerDelta/checkPayout from ./e2e-lib.
    console.log("match step pending: nothing verified beyond setup");
  } finally {
    await validator.stop();
    rmSync(ledgerDir, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
