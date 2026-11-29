const BPS_DENOM = 10_000n;

/** Platform fee, 5% of the pool. */
export const PLATFORM_FEE_BPS = 500n;
/** Revenue share, 2% of the pool. */
export const REV_SHARE_BPS = 200n;

export interface Bet {
  playerId: string;
  /** Lamports bet before the start. */
  lamports: bigint;
}

export interface PayoutOptions {
  feeBps?: bigint;
  revShareBps?: bigint;
}

export type PayoutError =
  | { kind: "no_bets" }
  | { kind: "bad_bet"; playerId: string }
  | { kind: "duplicate_player"; playerId: string }
  | { kind: "no_winners" }
  | { kind: "unknown_winner"; playerId: string }
  | { kind: "duplicate_winner"; playerId: string }
  | { kind: "bad_bps" };

export interface Payout {
  playerId: string;
  lamports: bigint;
}

export type PayoutResult =
  | {
      ok: true;
      pool: bigint;
      fee: bigint;
      revShare: bigint;
      /** pool - fee - revShare, split among the winners. */
      net: bigint;
      payouts: Payout[];
    }
  | { ok: false; error: PayoutError };

/**
 * Pure payout math in bigint lamports. See docs/ECONOMY.md.
 *
 *   pool     = sum of all bets
 *   fee      = floor(pool * feeBps / 10000)
 *   revShare = floor(pool * revShareBps / 10000)
 *   net      = pool - fee - revShare
 *   winner i = floor(net * bet_i / sum of winners' bets), the rounding remainder goes to the first winner
 *
 * So sum(payouts) + fee + revShare === pool always. Never throws.
 */
export function computePayouts(bets: readonly Bet[], winnerIds: readonly string[], opts: PayoutOptions = {}): PayoutResult {
  const feeBps = opts.feeBps ?? PLATFORM_FEE_BPS;
  const revShareBps = opts.revShareBps ?? REV_SHARE_BPS;
  if (typeof feeBps !== "bigint" || typeof revShareBps !== "bigint" || feeBps < 0n || revShareBps < 0n || feeBps + revShareBps > BPS_DENOM) {
    return { ok: false, error: { kind: "bad_bps" } };
  }
  if (bets.length === 0) return { ok: false, error: { kind: "no_bets" } };
  const byId = new Map<string, bigint>();
  let pool = 0n;
  for (const b of bets) {
    if (typeof b.lamports !== "bigint" || b.lamports <= 0n) return { ok: false, error: { kind: "bad_bet", playerId: b.playerId } };
    if (byId.has(b.playerId)) return { ok: false, error: { kind: "duplicate_player", playerId: b.playerId } };
    byId.set(b.playerId, b.lamports);
    pool += b.lamports;
  }
  if (winnerIds.length === 0) return { ok: false, error: { kind: "no_winners" } };
  const seen = new Set<string>();
  let winnersBet = 0n;
  for (const id of winnerIds) {
    const bet = byId.get(id);
    if (bet === undefined) return { ok: false, error: { kind: "unknown_winner", playerId: id } };
    if (seen.has(id)) return { ok: false, error: { kind: "duplicate_winner", playerId: id } };
    seen.add(id);
    winnersBet += bet;
  }
  const fee = (pool * feeBps) / BPS_DENOM;
  const revShare = (pool * revShareBps) / BPS_DENOM;
  const net = pool - fee - revShare;
  const payouts: Payout[] = winnerIds.map((id) => ({ playerId: id, lamports: (net * byId.get(id)!) / winnersBet }));
  const paid = payouts.reduce((s, p) => s + p.lamports, 0n);
  payouts[0]!.lamports += net - paid;
  return { ok: true, pool, fee, revShare, net, payouts };
}
