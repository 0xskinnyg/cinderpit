import { Connection, Keypair, PublicKey, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import type { ServerConfig } from "./config.js";
import type { Settler } from "./settler.js";
import { Web3Settler } from "./web3Settler.js";
import type { ChainClient } from "./web3Settler.js";

/** The deployed program's id (`declare_id!` in apps/chain). */
export const CINDERPIT_PROGRAM_ID = "DQwaCiVHkaWMc9uiBgPE7f9nkmb3zkfEjVfwVmnj3Sx2";
/** How long after `openMatch` a refund becomes possible. */
export const SETTLE_WINDOW_SEC = 600;

/** The authority key as a JSON array of 64 bytes (the `solana-keygen` file format). The message never contains the key. */
export function parseAuthorityKey(raw: string): Keypair {
  let bytes: unknown;
  try {
    bytes = JSON.parse(raw);
  } catch {
    throw new Error("AUTHORITY_KEY must be a JSON array of 64 bytes");
  }
  if (!Array.isArray(bytes) || bytes.length !== 64 || !bytes.every((b) => Number.isInteger(b) && b >= 0 && b <= 255)) {
    throw new Error("AUTHORITY_KEY must be a JSON array of 64 bytes");
  }
  try {
    return Keypair.fromSecretKey(Uint8Array.from(bytes as number[]));
  } catch {
    throw new Error("AUTHORITY_KEY is not a valid keypair");
  }
}

/** The I/O a real ChainClient needs from web3.js; tests pass fakes. */
export interface ChainIo {
  send(tx: Transaction, signer: Keypair): Promise<void>;
  getAccountData(address: PublicKey): Promise<Uint8Array | null>;
}

export function web3ChainIo(connection: Connection): ChainIo {
  return {
    send: async (tx, signer) => {
      await sendAndConfirmTransaction(connection, tx, [signer], { commitment: "confirmed" });
    },
    getAccountData: async (a) => (await connection.getAccountInfo(a, "confirmed"))?.data ?? null,
  };
}

export function createChainClient(io: ChainIo, authority: Keypair): ChainClient {
  return {
    sendAsAuthority: (ixs) => io.send(new Transaction().add(...ixs), authority),
    getAccountData: (a) => io.getAccountData(a),
  };
}

/** A Web3Settler when the config has the chain pair, otherwise undefined (no wagers). */
export function settlerFromConfig(
  chain: ServerConfig["chain"],
  deps: { io?: (rpcUrl: string) => ChainIo; nowSec: () => number },
): Settler | undefined {
  if (!chain) return undefined;
  const authority = parseAuthorityKey(chain.authorityKey);
  const io = (deps.io ?? ((url) => web3ChainIo(new Connection(url, "confirmed"))))(chain.rpcUrl);
  return new Web3Settler({
    client: createChainClient(io, authority),
    programId: new PublicKey(CINDERPIT_PROGRAM_ID),
    authority: authority.publicKey,
    nowSec: deps.nowSec,
    settleWindowSec: SETTLE_WINDOW_SEC,
  });
}
