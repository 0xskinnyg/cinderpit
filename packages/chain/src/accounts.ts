import { PublicKey } from "@solana/web3.js";

/** Anchor account discriminators: sha256("account:<Name>")[0..8]. */
export const CONFIG_DISCRIMINATOR = Uint8Array.of(0x9b, 0x0c, 0xaa, 0xe0, 0x1e, 0xfa, 0xcc, 0x82);
export const MATCH_DISCRIMINATOR = Uint8Array.of(0xec, 0x3f, 0xa9, 0x26, 0x0f, 0x38, 0xc4, 0xa2);

export const MAX_MATCH_PLAYERS = 6;
/** 8 + Config::INIT_SPACE */
export const CONFIG_SIZE = 8 + 32 + 32 + 2 + 1;
/** 8 + Match::INIT_SPACE: players is a Vec with max_len 6, and the account is allocated for the maximum. */
export const MATCH_SIZE = 8 + 16 + 32 + 8 + 1 + (4 + 32 * MAX_MATCH_PLAYERS) + 1 + 8 + 32 + 1;

export const MATCH_STATES = ["Open", "Locked", "Settled", "Cancelled"] as const;
export type MatchState = (typeof MATCH_STATES)[number];

export type Config = { authority: PublicKey; treasury: PublicKey; feeBps: number; bump: number };
export type Match = {
  matchId: Uint8Array;
  creator: PublicKey;
  stake: bigint;
  maxPlayers: number;
  players: PublicKey[];
  state: MatchState;
  settleDeadline: bigint;
  resultHash: Uint8Array;
  bump: number;
};

export type DecodeError =
  | { kind: "bad_length"; expected: number; actual: number }
  | { kind: "bad_discriminator" }
  | { kind: "invalid_field"; field: string };
export type Decoded<T> = { ok: true; value: T } | { ok: false; error: DecodeError };

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

function header(bytes: Uint8Array, disc: Uint8Array, size: number): DecodeError | null {
  if (bytes.length !== size) return { kind: "bad_length", expected: size, actual: bytes.length };
  if (!sameBytes(bytes.subarray(0, 8), disc)) return { kind: "bad_discriminator" };
  return null;
}

/** Never throws. The account must be exactly the allocated size. */
export function decodeConfig(bytes: Uint8Array): Decoded<Config> {
  const err = header(bytes, CONFIG_DISCRIMINATOR, CONFIG_SIZE);
  if (err) return { ok: false, error: err };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    ok: true,
    value: {
      authority: new PublicKey(bytes.slice(8, 40)),
      treasury: new PublicKey(bytes.slice(40, 72)),
      feeBps: view.getUint16(72, true),
      bump: bytes[74] as number,
    },
  };
}

/**
 * Never throws. The account must be exactly the allocated size. `players` is a Borsh Vec, so the fields after
 * it sit right behind the last player; bytes after `bump` are unused padding (zero, or stale after a leave) and
 * are not read.
 */
export function decodeMatch(bytes: Uint8Array): Decoded<Match> {
  const err = header(bytes, MATCH_DISCRIMINATOR, MATCH_SIZE);
  if (err) return { ok: false, error: err };
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bad = (field: string): Decoded<Match> => ({ ok: false, error: { kind: "invalid_field", field } });
  let o = 8;
  const matchId = bytes.slice(o, o + 16);
  o += 16;
  const creator = new PublicKey(bytes.slice(o, o + 32));
  o += 32;
  const stake = view.getBigUint64(o, true);
  o += 8;
  const maxPlayers = bytes[o] as number;
  o += 1;
  const n = view.getUint32(o, true);
  o += 4;
  if (n > MAX_MATCH_PLAYERS) return bad("players");
  const players: PublicKey[] = [];
  for (let i = 0; i < n; i++, o += 32) players.push(new PublicKey(bytes.slice(o, o + 32)));
  const state = MATCH_STATES[bytes[o] as number];
  if (state === undefined) return bad("state");
  o += 1;
  const settleDeadline = view.getBigInt64(o, true);
  o += 8;
  const resultHash = bytes.slice(o, o + 32);
  o += 32;
  const bump = bytes[o] as number;
  return { ok: true, value: { matchId, creator, stake, maxPlayers, players, state, settleDeadline, resultHash, bump } };
}
