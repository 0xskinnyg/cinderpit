import { createHash } from "node:crypto";
import { PublicKey, type TransactionInstruction } from "@solana/web3.js";
import {
  RESULT_HASH_BYTES,
  configAddress,
  createMatchIx,
  decodeConfig,
  decodeMatch,
  lockMatchIx,
  matchAddressFromId,
  refundIx,
  settleIx,
} from "@cinderpit/chain";
import type { Settler } from "./settler.js";

/**
 * The only chain I/O the Settler needs. The real one wraps a web3.js `Connection` and the authority keypair
 * (so this module holds no key); tests use a fake.
 */
export interface ChainClient {
  /** Signs with the authority, sends and confirms one transaction. Rejects when it fails. */
  sendAsAuthority(ixs: TransactionInstruction[]): Promise<void>;
  /** Raw account data, or null when the account does not exist. */
  getAccountData(address: PublicKey): Promise<Uint8Array | null>;
}

export interface Web3SettlerOptions {
  client: ChainClient;
  programId: PublicKey;
  authority: PublicKey;
  /** Unix seconds; injected so no clock is read here. */
  nowSec: () => number;
  /** How long after `openMatch` a refund becomes possible. */
  settleWindowSec: number;
}

/** Stable 16-byte on-chain id for a room's match id string. */
export function onChainMatchId(matchId: string): Uint8Array {
  return new Uint8Array(createHash("sha256").update(matchId, "utf8").digest().subarray(0, 16));
}

/** Lowercase or uppercase hex of exactly 32 bytes. */
export function parseResultHash(hex: string): Uint8Array {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length !== RESULT_HASH_BYTES * 2) {
    throw new Error(`result hash must be ${RESULT_HASH_BYTES * 2} hex characters`);
  }
  return new Uint8Array(Buffer.from(hex, "hex"));
}

/** Real on-chain Settler. Players pay their own stakes with `join_match`; the authority creates, locks, settles and refunds. */
export class Web3Settler implements Settler {
  constructor(private readonly o: Web3SettlerOptions) {}

  async openMatch(matchId: string, stakeLamports: number, players: string[]): Promise<void> {
    if (!Number.isSafeInteger(stakeLamports) || stakeLamports <= 0) throw new Error("stake must be a positive integer");
    await this.o.client.sendAsAuthority([
      createMatchIx(this.o.programId, {
        creator: this.o.authority,
        matchId: onChainMatchId(matchId),
        stake: BigInt(stakeLamports),
        maxPlayers: players.length,
        settleDeadline: BigInt(Math.floor(this.o.nowSec()) + this.o.settleWindowSec),
      }),
    ]);
  }

  async confirmDeposits(matchId: string): Promise<string[]> {
    const m = await this.readMatch(matchId);
    return m ? m.players.map((p) => p.toBase58()) : [];
  }

  async settle(matchId: string, winner: string, hash: string): Promise<void> {
    const resultHash = parseResultHash(hash);
    const winnerKey = new PublicKey(winner);
    const m = await this.readMatch(matchId);
    if (!m) throw new Error(`settle: match ${matchId} not found on chain`);
    const cfgBytes = await this.o.client.getAccountData(configAddress(this.o.programId));
    if (!cfgBytes) throw new Error("settle: config account not found");
    const cfg = decodeConfig(cfgBytes);
    if (!cfg.ok) throw new Error(`settle: bad config account (${cfg.error.kind})`);
    const id = onChainMatchId(matchId);
    const ixs: TransactionInstruction[] = [];
    // The program only settles a Locked match; lock an Open one in the same transaction.
    if (m.state === "Open") ixs.push(lockMatchIx(this.o.programId, { authority: this.o.authority, matchId: id }));
    else if (m.state !== "Locked") throw new Error(`settle: match is ${m.state}`);
    ixs.push(
      settleIx(this.o.programId, {
        authority: this.o.authority,
        matchId: id,
        winner: winnerKey,
        treasury: cfg.value.treasury,
        creator: m.creator,
        resultHash,
      }),
    );
    await this.o.client.sendAsAuthority(ixs);
  }

  async refund(matchId: string): Promise<void> {
    const m = await this.readMatch(matchId);
    if (!m) throw new Error(`refund: match ${matchId} not found on chain`);
    await this.o.client.sendAsAuthority([
      refundIx(this.o.programId, { matchId: onChainMatchId(matchId), creator: m.creator, players: m.players }),
    ]);
  }

  private async readMatch(matchId: string) {
    const bytes = await this.o.client.getAccountData(matchAddressFromId(this.o.programId, onChainMatchId(matchId)));
    if (!bytes) return null;
    const d = decodeMatch(bytes);
    if (!d.ok) throw new Error(`match ${matchId}: bad account (${d.error.kind})`);
    return d.value;
  }
}
