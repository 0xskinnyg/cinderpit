import { describe, expect, it } from "vitest";
import { AchievementTracker, FakeSteam } from "../src/index.js";

const zero = { wins: 0, matches: 0, kills: 0 };
function make(opts?: ConstructorParameters<typeof FakeSteam>[0], stats = zero, unlocked: string[] = []) {
  const steam = new FakeSteam(opts);
  steam.init();
  return { steam, t: new AchievementTracker(steam, stats, unlocked) };
}

describe("AchievementTracker", () => {
  it("unlocks FIRST_WIN and FLAWLESS on a clean win", () => {
    const { t, steam } = make();
    expect(t.onMatchEnd({ won: true, kills: 0, deaths: 0 })).toEqual(["FIRST_WIN", "FLAWLESS"]);
    expect(steam.unlocked.has("FIRST_WIN")).toBe(true);
  });
  it("unlocks FIRST_KILL on a loss with a kill", () => {
    const { t } = make();
    expect(t.onMatchEnd({ won: false, kills: 1, deaths: 1 })).toEqual(["FIRST_KILL"]);
  });
  it("unlocks VETERAN_10 on the tenth match", () => {
    const { t } = make(undefined, { wins: 0, matches: 9, kills: 0 });
    expect(t.onMatchEnd({ won: false, kills: 0, deaths: 1 })).toEqual(["VETERAN_10"]);
  });
  it("counts matches across calls", () => {
    const { t } = make();
    for (let i = 0; i < 9; i++) expect(t.onMatchEnd({ won: false, kills: 0, deaths: 1 })).toEqual([]);
    expect(t.onMatchEnd({ won: false, kills: 0, deaths: 1 })).toEqual(["VETERAN_10"]);
  });
  it("skips repeat unlocks", () => {
    const { t } = make();
    t.onMatchEnd({ won: true, kills: 1, deaths: 0 });
    expect(t.onMatchEnd({ won: true, kills: 1, deaths: 0 })).toEqual([]);
  });
  it("skips ids already unlocked at construction", () => {
    const { t } = make(undefined, zero, ["FIRST_WIN"]);
    expect(t.onMatchEnd({ won: true, kills: 0, deaths: 1 })).toEqual([]);
  });
  it("swallows SteamError and records it", () => {
    const { t } = make({ knownAchievements: ["FIRST_WIN"] });
    expect(() => t.onMatchEnd({ won: true, kills: 1, deaths: 0 })).not.toThrow();
    expect(t.errors.map((e) => e.code)).toEqual(["unknown_achievement", "unknown_achievement"]);
  });
  it("swallows not_initialized", () => {
    const t = new AchievementTracker(new FakeSteam(), zero);
    expect(t.onMatchEnd({ won: true, kills: 0, deaths: 0 })).toEqual([]);
    expect(t.errors[0]?.code).toBe("not_initialized");
  });
  it("rethrows non-Steam errors", () => {
    const steam = new FakeSteam();
    steam.unlockAchievement = () => { throw new TypeError("boom"); };
    const t = new AchievementTracker(steam, zero);
    expect(() => t.onMatchEnd({ won: true, kills: 0, deaths: 0 })).toThrow(TypeError);
  });
});
