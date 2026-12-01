// Pure model of the online result screen. Money is bigint lamports; payouts come from the shared
// payout math in @cinderpit/chain (docs/ECONOMY.md), never a copy of the formula.
import { computePayouts } from "@cinderpit/chain/payout";
import { formatSol } from "./lobbyModel.js";
import type { BetsState } from "./onlineFlow.js";

export interface ResultPlayer { id: number; name: string; color?: number | undefined }

export interface ResultView {
  headline: string;
  won: boolean;
  spectator: boolean;
  winnerName: string;
  winnerColor: number | null;
  /** Lines under the headline: pool, your bet, your payout. Empty when nobody bet. */
  lines: string[];
  hint: string;
  betLamports: bigint;
  payoutLamports: bigint;
  poolLamports: bigint;
}

export const RESULT_HINT = "[ENTER] back to menu";

/**
 * `winnerId` is a warlock id and `players` (from `start`) are keyed by warlock id, but `myId` and the bets are keyed
 * by session id. `lobby` (id + colour, the warlock seat) maps between the two; without it both are assumed equal.
 */
export function buildResult(winnerId: number, players: readonly ResultPlayer[], bets: BetsState, myId: number | null, lobby: readonly { id: number; color?: number }[] = []): ResultView {
  const winner = players.find((p) => p.id === winnerId);
  const seatOf = (session: number): number => lobby.find((l) => l.id === session)?.color ?? session;
  const winnerSession = lobby.find((l) => (l.color ?? l.id) === winnerId)?.id ?? winnerId;
  const myWarlock = myId === null ? null : seatOf(myId);
  const winnerName = winner?.name ?? "?";
  const amounts = bets.entries
    .map((e) => ({ playerId: String(e.playerId), lamports: BigInt(e.amountLamports) }))
    .filter((b) => b.lamports > 0n);
  const mine = myId === null ? 0n : amounts.find((b) => b.playerId === String(myId))?.lamports ?? 0n;
  const settled = computePayouts(amounts, [String(winnerSession)]);
  const pool = settled.ok ? settled.pool : amounts.reduce((a, b) => a + b.lamports, 0n);
  const payout = settled.ok ? settled.payouts.find((p) => p.playerId === String(myId))?.lamports ?? 0n : 0n;
  const spectator = myId === null || !players.some((p) => p.id === myWarlock);
  const won = myWarlock !== null && myWarlock === winnerId;
  const headline = spectator ? `${winnerName} WINS` : won ? "VICTORY" : "DEFEAT";
  const lines: string[] = [];
  if (pool > 0n) {
    lines.push(`${winnerName} takes the pot of ${formatSol(pool)} SOL`);
    if (mine > 0n) {
      lines.push(`your bet: ${formatSol(mine)} SOL`);
      lines.push(payout > 0n ? `your payout: ${formatSol(payout)} SOL` : `your payout: 0 SOL (lost ${formatSol(mine)} SOL)`);
    } else lines.push("you did not bet");
  } else lines.push("no bets in this match");
  return { headline, won, spectator, winnerName, winnerColor: winner?.color ?? null, lines, hint: RESULT_HINT, betLamports: mine, payoutLamports: payout, poolLamports: pool };
}
