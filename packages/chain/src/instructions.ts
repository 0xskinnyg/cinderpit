import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

/** Seeds, in one place, matching `apps/chain/programs/cinderpit/src/state.rs`. */
export const CONFIG_SEED = "config";
export const MATCH_ID_BYTES = 16;
export const RESULT_HASH_BYTES = 32;

const enc = new TextEncoder();

/** Anchor instruction discriminators: sha256("global:<name>")[0..8], fixed by the program's IDL. */
export const DISCRIMINATORS = {
  initializeConfig: Uint8Array.of(0xd0, 0x7f, 0x15, 0x01, 0xc2, 0xbe, 0xc4, 0x46),
  createMatch: Uint8Array.of(0x6b, 0x02, 0xb8, 0x91, 0x46, 0x8e, 0x11, 0xa5),
  joinMatch: Uint8Array.of(0xf4, 0x08, 0x2f, 0x82, 0xc0, 0x3b, 0xb3, 0x2c),
  lockMatch: Uint8Array.of(0x35, 0x4c, 0xa9, 0x71, 0xe0, 0xf8, 0x0b, 0x76),
  leaveMatch: Uint8Array.of(0xc7, 0x0e, 0x10, 0x5b, 0x68, 0x5f, 0xa6, 0x0f),
  refund: Uint8Array.of(0x02, 0x60, 0xb7, 0xfb, 0x3f, 0xd0, 0x2e, 0x2e),
  settle: Uint8Array.of(0xaf, 0x2a, 0xb9, 0x57, 0x90, 0x83, 0x66, 0xd4),
} as const;

const U64_MAX = (1n << 64n) - 1n;
const I64_MIN = -(1n << 63n);
const I64_MAX = (1n << 63n) - 1n;

export function configAddress(programId: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([enc.encode(CONFIG_SEED)], programId)[0];
}

/** Match PDA of the deployed program: seeds ["match", match_id (16 raw bytes)]. */
export function matchAddressFromId(programId: PublicKey, matchId: Uint8Array): PublicKey {
  checkMatchId(matchId);
  return PublicKey.findProgramAddressSync([enc.encode("match"), matchId], programId)[0];
}

function checkMatchId(id: Uint8Array): void {
  if (id.length !== MATCH_ID_BYTES) throw new RangeError("matchId must be 16 bytes");
}

function checkResultHash(hash: Uint8Array): void {
  if (hash.length !== RESULT_HASH_BYTES) throw new RangeError("resultHash must be 32 bytes");
}

function u8(v: number, name: string): Uint8Array {
  if (!Number.isInteger(v) || v < 0 || v > 0xff) throw new RangeError(`${name} must fit in u8`);
  return Uint8Array.of(v);
}

function u16(v: number, name: string): Uint8Array {
  if (!Number.isInteger(v) || v < 0 || v > 0xffff) throw new RangeError(`${name} must fit in u16`);
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v, true);
  return b;
}

function u64(v: bigint, name: string): Uint8Array {
  if (v < 0n || v > U64_MAX) throw new RangeError(`${name} must fit in u64`);
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigUint64(0, v, true);
  return b;
}

function i64(v: bigint, name: string): Uint8Array {
  if (v < I64_MIN || v > I64_MAX) throw new RangeError(`${name} must fit in i64`);
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, v, true);
  return b;
}

function concat(...parts: Uint8Array[]): Buffer {
  return Buffer.concat(parts);
}

/** Pure: no I/O. Throws RangeError on out-of-range arguments. */
export function initializeConfigIx(
  programId: PublicKey,
  a: { payer: PublicKey; authority: PublicKey; treasury: PublicKey; feeBps: number },
): TransactionInstruction {
  const data = concat(DISCRIMINATORS.initializeConfig, a.authority.toBytes(), a.treasury.toBytes(), u16(a.feeBps, "feeBps"));
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configAddress(programId), isSigner: false, isWritable: true },
      { pubkey: a.payer, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function createMatchIx(
  programId: PublicKey,
  a: { creator: PublicKey; matchId: Uint8Array; stake: bigint; maxPlayers: number; settleDeadline: bigint },
): TransactionInstruction {
  checkMatchId(a.matchId);
  const data = concat(
    DISCRIMINATORS.createMatch,
    a.matchId,
    u64(a.stake, "stake"),
    u8(a.maxPlayers, "maxPlayers"),
    i64(a.settleDeadline, "settleDeadline"),
  );
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: matchAddressFromId(programId, a.matchId), isSigner: false, isWritable: true },
      { pubkey: a.creator, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

export function joinMatchIx(programId: PublicKey, a: { player: PublicKey; matchId: Uint8Array }): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: matchAddressFromId(programId, a.matchId), isSigner: false, isWritable: true },
      { pubkey: a.player, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.from(DISCRIMINATORS.joinMatch),
  });
}

export function lockMatchIx(programId: PublicKey, a: { authority: PublicKey; matchId: Uint8Array }): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configAddress(programId), isSigner: false, isWritable: false },
      { pubkey: a.authority, isSigner: true, isWritable: false },
      { pubkey: matchAddressFromId(programId, a.matchId), isSigner: false, isWritable: true },
    ],
    data: Buffer.from(DISCRIMINATORS.lockMatch),
  });
}

export function leaveMatchIx(programId: PublicKey, a: { player: PublicKey; matchId: Uint8Array }): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: matchAddressFromId(programId, a.matchId), isSigner: false, isWritable: true },
      { pubkey: a.player, isSigner: true, isWritable: true },
    ],
    data: Buffer.from(DISCRIMINATORS.leaveMatch),
  });
}

/** No signer account. `players` must be `Match.players` in its on-chain order, which is kept as given. */
export function refundIx(
  programId: PublicKey,
  a: { matchId: Uint8Array; creator: PublicKey; players: readonly PublicKey[] },
): TransactionInstruction {
  return new TransactionInstruction({
    programId,
    keys: [matchAddressFromId(programId, a.matchId), a.creator, ...a.players].map((pubkey) => ({
      pubkey,
      isSigner: false,
      isWritable: true,
    })),
    data: Buffer.from(DISCRIMINATORS.refund),
  });
}

export function settleIx(
  programId: PublicKey,
  a: { authority: PublicKey; matchId: Uint8Array; winner: PublicKey; treasury: PublicKey; creator: PublicKey; resultHash: Uint8Array },
): TransactionInstruction {
  checkResultHash(a.resultHash);
  return new TransactionInstruction({
    programId,
    keys: [
      { pubkey: configAddress(programId), isSigner: false, isWritable: false },
      { pubkey: a.authority, isSigner: true, isWritable: false },
      { pubkey: matchAddressFromId(programId, a.matchId), isSigner: false, isWritable: true },
      { pubkey: a.winner, isSigner: false, isWritable: true },
      { pubkey: a.treasury, isSigner: false, isWritable: true },
      { pubkey: a.creator, isSigner: false, isWritable: true },
    ],
    data: concat(DISCRIMINATORS.settle, a.winner.toBytes(), a.resultHash),
  });
}
