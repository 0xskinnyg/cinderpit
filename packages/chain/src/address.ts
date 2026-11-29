import { PublicKey } from "@solana/web3.js";

/** Seed prefix of the match PDA. Not final until the program lands (C3); keep it in one place. */
export const MATCH_SEED_PREFIX = "match";

const U64_MAX = (1n << 64n) - 1n;

/**
 * Match PDA: seeds = [utf8(MATCH_SEED_PREFIX), matchId as u64 little-endian (8 bytes)].
 * Pure derivation, no I/O. Throws RangeError if matchId is outside u64.
 */
export function matchAddress(programId: PublicKey, matchId: bigint): { address: PublicKey; bump: number } {
  if (matchId < 0n || matchId > U64_MAX) throw new RangeError("matchId must fit in u64");
  const id = new Uint8Array(8);
  new DataView(id.buffer).setBigUint64(0, matchId, true);
  const [address, bump] = PublicKey.findProgramAddressSync([new TextEncoder().encode(MATCH_SEED_PREFIX), id], programId);
  return { address, bump };
}
