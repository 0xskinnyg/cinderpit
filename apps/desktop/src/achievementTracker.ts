import { achievementsFor, type AchievementId, type MatchResult, type PlayerStats } from "./achievements.js";
import { SteamError, type SteamApi } from "./steam.js";

/** Applies match results to Steam achievements. Steam failures never reach the game. */
export class AchievementTracker {
  private stats: PlayerStats;
  private unlocked: Set<string>;
  /** Steam errors swallowed so far, for tests and diagnostics. */
  readonly errors: SteamError[] = [];

  constructor(private steam: SteamApi, stats: PlayerStats, unlocked: Iterable<string> = []) {
    this.stats = { ...stats };
    this.unlocked = new Set(unlocked);
  }

  /** Returns the ids newly unlocked by this match. */
  onMatchEnd(result: MatchResult): AchievementId[] {
    const earned = achievementsFor(result, this.stats, this.unlocked);
    const done: AchievementId[] = [];
    for (const id of earned) {
      try {
        if (this.steam.unlockAchievement(id)) done.push(id);
        this.unlocked.add(id);
      } catch (e) {
        if (!(e instanceof SteamError)) throw e;
        this.errors.push(e);
      }
    }
    this.stats = {
      wins: this.stats.wins + (result.won ? 1 : 0),
      matches: this.stats.matches + 1,
      kills: this.stats.kills + result.kills,
    };
    return done;
  }
}
