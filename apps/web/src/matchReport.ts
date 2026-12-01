// Pure: turns a finished single-player match into the report the desktop shell sends to Steam.
import type { Game } from "@cinderpit/sim";

export interface MatchReport {
  won: boolean;
  kills: number;
}

/** Null while the match is running, or when `playerId` is not a seat in it (demo or spectator). */
export function buildMatchReport(game: Game, playerId: number): MatchReport | null {
  if (game.matchWinner < 0) return null;
  const w = game.warlocks.find((x) => x.id === playerId);
  if (!w) return null;
  return { won: game.matchWinner === playerId, kills: w.kills };
}

/** Reports a match at most once until `reset()` (call it when a new match starts). */
export function createMatchReporter(send: (report: MatchReport) => void): {
  check(game: Game, playerId: number): void;
  reset(): void;
} {
  let reported = false;
  return {
    check(game, playerId) {
      if (reported) return;
      const report = buildMatchReport(game, playerId);
      if (!report) return;
      reported = true;
      send(report);
    },
    reset() { reported = false; },
  };
}
