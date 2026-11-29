/** Pure helpers for the load script: no clock, no I/O. */

/** Nearest-rank percentile (p in 0..100) of `samples`. NaN for an empty list. */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return NaN;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.ceil((Math.min(100, Math.max(0, p)) / 100) * sorted.length);
  return sorted[Math.max(0, rank - 1)]!;
}

/** Bytes per second per player. 0 when the run or the player count is empty. */
export function bytesPerSecondPerPlayer(totalBytes: number, elapsedMs: number, players: number): number {
  if (elapsedMs <= 0 || players <= 0) return 0;
  return totalBytes / (elapsedMs / 1000) / players;
}

export interface LoadReport {
  ticks: number;
  tickP50Ms: number;
  tickP99Ms: number;
  bytesPerSecPerPlayer: number;
  droppedInputs: number;
}

export function summarizeLoad(input: { tickMs: readonly number[]; totalBytes: number; elapsedMs: number; players: number; droppedInputs: number }): LoadReport {
  return {
    ticks: input.tickMs.length,
    tickP50Ms: percentile(input.tickMs, 50),
    tickP99Ms: percentile(input.tickMs, 99),
    bytesPerSecPerPlayer: bytesPerSecondPerPlayer(input.totalBytes, input.elapsedMs, input.players),
    droppedInputs: input.droppedInputs,
  };
}
