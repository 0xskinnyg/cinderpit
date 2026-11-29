/** Hard cap on the platform fee, in basis points. Larger requested fees are clamped to this. */
export const MAX_FEE_BPS = 500n;
const BPS_DENOM = 10_000n;

export type PotError =
  | { kind: "negative_stake" }
  | { kind: "bad_players" }
  | { kind: "bad_fee" };

export type PotResult =
  | { ok: true; pot: bigint; fee: bigint; payout: bigint; feeBps: bigint }
  | { ok: false; error: PotError };

/**
 * pot = stake * players. fee = floor(pot * min(feeBps, 500) / 10000). payout = pot - fee,
 * so pot === payout + fee always. A feeBps above the cap is clamped (not rejected);
 * a negative feeBps is an error. players must be an integer >= 1.
 */
export function potAndFee(stake: bigint, players: number, feeBps: bigint): PotResult {
  if (stake < 0n) return { ok: false, error: { kind: "negative_stake" } };
  if (!Number.isSafeInteger(players) || players < 1) return { ok: false, error: { kind: "bad_players" } };
  if (feeBps < 0n) return { ok: false, error: { kind: "bad_fee" } };
  const bps = feeBps > MAX_FEE_BPS ? MAX_FEE_BPS : feeBps;
  const pot = stake * BigInt(players);
  const fee = (pot * bps) / BPS_DENOM;
  return { ok: true, pot, fee, payout: pot - fee, feeBps: bps };
}
