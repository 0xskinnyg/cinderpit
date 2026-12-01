export const ACHIEVEMENTS = ["FIRST_WIN", "FIRST_KILL", "FLAWLESS", "VETERAN_10"] as const;
export type AchievementId = (typeof ACHIEVEMENTS)[number];

export interface MatchResult {
  won: boolean;
  kills: number;
  deaths: number;
}

/** Lifetime stats BEFORE this match is applied. */
export interface PlayerStats {
  wins: number;
  matches: number;
  kills: number;
}

export function isAchievementId(id: string): id is AchievementId {
  return (ACHIEVEMENTS as readonly string[]).includes(id);
}

/** Pure: ids newly earned by this match, skipping any in `unlocked`. */
export function achievementsFor(
  result: MatchResult,
  stats: PlayerStats,
  unlocked: ReadonlySet<string> = new Set(),
): AchievementId[] {
  const earned: AchievementId[] = [];
  if (result.won) earned.push("FIRST_WIN");
  if (result.kills > 0) earned.push("FIRST_KILL");
  if (result.won && result.deaths === 0) earned.push("FLAWLESS");
  if (stats.matches + 1 >= 10) earned.push("VETERAN_10");
  return earned.filter((id) => !unlocked.has(id));
}
