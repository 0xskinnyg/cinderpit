// Pure lobby/roulette model. Money is bigint lamports; no float math on amounts.
import { BET_PRESET_LAMPORTS, BET_PRESETS_SOL } from "@cinderpit/protocol";

export interface BetLike { playerId: number; color: number; amountLamports: string }
export interface Slice { playerId: number; color: number; amountLamports: bigint; shareBps: number; startDeg: number; endDeg: number }

export const LAMPORTS_PER_SOL = 1_000_000_000n;
export const PRESETS: readonly { sol: string; lamports: string }[] =
  BET_PRESET_LAMPORTS.map((lamports, i) => ({ lamports, sol: BET_PRESETS_SOL[i]! }));

const BPS = 10_000n;

export const MAX_SEATS = 4;

/** Bot controls: only the host sees them; `+` needs a free seat, `-` needs a bot to remove. */
export function botControls(isHost: boolean, humans: number, bots: number): { visible: boolean; canAdd: boolean; canRemove: boolean } {
  return { visible: isHost, canAdd: isHost && humans + bots < MAX_SEATS, canRemove: isHost && bots > 0 };
}

/** Whole seconds left to bet: `betMs` as received at `receivedAt`, seen at `now` (same clock, ms). Never below 0. */
export function betSecondsLeft(betMs: number, receivedAt: number, now: number): number {
  return Math.max(0, Math.ceil((betMs - (now - receivedAt)) / 1000));
}

/** Share of each bet in basis points (rounded down); the remainder goes to the largest bet so the total is exactly 10000. */
export function sharesBps(amounts: readonly bigint[]): number[] {
  const total = amounts.reduce((a, b) => a + b, 0n);
  if (total <= 0n) return amounts.map(() => 0);
  const out = amounts.map((a) => Number((a * BPS) / total));
  const rest = 10_000 - out.reduce((a, b) => a + b, 0);
  let big = 0;
  amounts.forEach((a, i) => { if (a > amounts[big]!) big = i; });
  out[big]! += rest;
  return out;
}

/** Roulette slices from bets: one per bettor with a positive amount, in input order, starting at 0 degrees. */
export function buildSlices(bets: readonly BetLike[]): Slice[] {
  const live = bets.filter((b) => BigInt(b.amountLamports) > 0n);
  const amounts = live.map((b) => BigInt(b.amountLamports));
  const bps = sharesBps(amounts);
  let acc = 0;
  return live.map((b, i) => {
    const startDeg = (acc * 360) / 10_000;
    acc += bps[i]!;
    const endDeg = acc === 10_000 ? 360 : (acc * 360) / 10_000;
    return { playerId: b.playerId, color: b.color, amountLamports: amounts[i]!, shareBps: bps[i]!, startDeg, endDeg };
  });
}

/** Index of the slice containing the angle (degrees, any real), or -1 when the wheel is empty. */
export function sliceAt(slices: readonly Slice[], deg: number): number {
  if (slices.length === 0) return -1;
  const d = ((deg % 360) + 360) % 360;
  const i = slices.findIndex((s) => d >= s.startDeg && d < s.endDeg);
  return i < 0 ? slices.length - 1 : i;
}

/** "12.5" style SOL text from lamports: no trailing zeros, up to 9 decimals. */
export function formatSol(lamports: bigint | string): string {
  const v = BigInt(lamports);
  const whole = v / LAMPORTS_PER_SOL;
  const frac = (v % LAMPORTS_PER_SOL).toString().padStart(9, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : `${whole}`;
}

/** "33.3%" from basis points. */
export function formatPercent(bps: number): string {
  return `${Math.floor(bps / 100)}.${String(bps % 100).padStart(2, "0").slice(0, 1)}%`;
}
