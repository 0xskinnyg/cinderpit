// Deploys the Cinderpit program to devnet with the person's Solana CLI keypair.
// Run: pnpm devnet   (needs the Solana CLI, a built program, and network access; never run by tests)
// Never reads, prints or writes key material: only the keypair PATH is used and only the public key is shown.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { parseCluster } from "../packages/chain/src/cluster.js";
import { runAirdrop } from "./devnet-airdrop.js";

const AIRDROP_SOL = 2;
const PROGRAM_SO = resolve("apps/chain/target/deploy/cinderpit.so");
const PROGRAM_KEYPAIR = resolve("apps/chain/target/deploy/cinderpit-keypair.json");

function solana(args: string[]): { code: number; out: string; err: string } {
  const r = spawnSync("solana", args, { encoding: "utf8" });
  return { code: r.status ?? 1, out: (r.stdout ?? "").trim(), err: (r.stderr ?? "").trim() };
}

function fail(msg: string): never {
  console.error(`devnet: ${msg}`);
  process.exit(1);
}

async function main(): Promise<void> {
  const cluster = parseCluster(process.env.DEVNET_CLUSTER ?? "devnet");
  if (!cluster.ok || cluster.cluster !== "devnet") fail("this script only deploys to devnet");

  if (solana(["--version"]).code !== 0) fail("the Solana CLI is not installed or not on PATH (see docs/SOLANA.md)");
  const keypairPath = process.env.SOLANA_KEYPAIR_PATH ?? join(homedir(), ".config", "solana", "id.json");
  if (!existsSync(keypairPath)) fail(`keypair file not found at ${keypairPath}; set SOLANA_KEYPAIR_PATH or run solana-keygen new`);
  if (!existsSync(PROGRAM_SO)) fail("apps/chain/target/deploy/cinderpit.so not found; run `cargo build-sbf` in apps/chain first");

  const common = ["--url", "devnet", "--keypair", keypairPath];
  const addr = solana(["address", "--keypair", keypairPath]);
  if (addr.code !== 0) fail("could not read the public key from the keypair");
  const authority = addr.out;
  console.log(`devnet: authority ${authority}`);

  const bal = () => Number.parseFloat(solana(["balance", ...common]).out);
  if (!(bal() >= AIRDROP_SOL)) {
    const outcome = await runAirdrop({
      request: async () => {
        const r = solana(["airdrop", String(AIRDROP_SOL), authority, "--url", "devnet"]);
        return r.code === 0 ? { ok: true } : { ok: false, error: r.err || r.out || "airdrop failed" };
      },
      sleep: (ms) => new Promise((res) => setTimeout(res, ms)),
      log: (s) => console.log(`devnet: ${s}`),
    });
    if (!outcome.funded) console.log("devnet: continuing; the deploy will fail if the authority has too little SOL.");
  }

  const deployArgs = ["program", "deploy", PROGRAM_SO, ...common];
  if (existsSync(PROGRAM_KEYPAIR)) deployArgs.push("--program-id", PROGRAM_KEYPAIR);
  const d = solana(deployArgs);
  if (d.code !== 0) fail(`deploy failed: ${d.err || d.out}`);
  const m = /Program Id:\s*(\w+)/.exec(d.out);
  if (!m) fail("deploy finished but no program id was printed; check `solana program show`");
  console.log(`devnet: program id ${m[1]}`);
  console.log("devnet: record it under 'Verified program id' in docs/SOLANA.md");
}

void main();
