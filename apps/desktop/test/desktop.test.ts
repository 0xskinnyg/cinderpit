import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS, FakeSteam, LobbyMap, LobbyMapError, SteamError, achievementsFor, isAchievementId } from "../src/index.js";

const stats = { wins: 0, matches: 0, kills: 0 };

describe("FakeSteam", () => {
  it("throws init_failed when steam is not running", () => {
    expect(() => new FakeSteam({ failInit: true }).init()).toThrowError(expect.objectContaining({ code: "init_failed" }));
  });
  it("requires init before use", () => {
    expect(() => new FakeSteam().createLobby()).toThrowError(expect.objectContaining({ code: "not_initialized" }));
  });
  it("rejects an unknown achievement id", () => {
    const s = new FakeSteam({ knownAchievements: ACHIEVEMENTS });
    s.init();
    expect(() => s.unlockAchievement("NOPE")).toThrow(SteamError);
    expect(s.unlockAchievement("FIRST_WIN")).toBe(true);
  });
  it("does not unlock twice", () => {
    const s = new FakeSteam();
    s.init();
    expect(s.unlockAchievement("FIRST_WIN")).toBe(true);
    expect(s.unlockAchievement("FIRST_WIN")).toBe(false);
  });
  it("throws no_lobby when leaving without a lobby", () => {
    const s = new FakeSteam();
    s.init();
    expect(() => s.leaveLobby()).toThrowError(expect.objectContaining({ code: "no_lobby" }));
    const id = s.createLobby();
    s.leaveLobby();
    expect(s.lobby).toBeNull();
    s.joinLobby(id);
    expect(s.lobby).toBe(id);
  });
});

describe("achievementsFor", () => {
  it("awards win, kill and flawless", () => {
    expect(achievementsFor({ won: true, kills: 2, deaths: 0 }, stats)).toEqual(["FIRST_WIN", "FIRST_KILL", "FLAWLESS"]);
  });
  it("awards nothing for a plain loss", () => {
    expect(achievementsFor({ won: false, kills: 0, deaths: 1 }, stats)).toEqual([]);
  });
  it("awards veteran on the 10th match", () => {
    expect(achievementsFor({ won: false, kills: 0, deaths: 1 }, { ...stats, matches: 8 })).toEqual([]);
    expect(achievementsFor({ won: false, kills: 0, deaths: 1 }, { ...stats, matches: 9 })).toEqual(["VETERAN_10"]);
  });
  it("skips already unlocked ids", () => {
    expect(achievementsFor({ won: true, kills: 1, deaths: 1 }, stats, new Set(["FIRST_WIN"]))).toEqual(["FIRST_KILL"]);
  });
  it("knows its ids", () => {
    expect(isAchievementId("FIRST_WIN")).toBe(true);
    expect(isAchievementId("x")).toBe(false);
  });
});

describe("LobbyMap", () => {
  it("maps both ways", () => {
    const m = new LobbyMap();
    m.link("109775240000000001", "ABCDE");
    expect(m.roomFor("109775240000000001")).toBe("ABCDE");
    expect(m.lobbyFor("ABCDE")).toBe("109775240000000001");
    expect(m.roomFor("5")).toBeUndefined();
  });
  it("rejects invalid lobby ids", () => {
    const m = new LobbyMap();
    for (const bad of ["", "abc", "0", "-1", "1.5", "99999999999999999999"]) {
      expect(() => m.link(bad, "ABCDE")).toThrowError(expect.objectContaining({ code: "invalid_lobby_id" }));
    }
    expect(() => m.roomFor("x")).toThrow(LobbyMapError);
  });
  it("rejects invalid room codes", () => {
    const m = new LobbyMap();
    expect(() => m.link("1", "abc")).toThrowError(expect.objectContaining({ code: "invalid_room_code" }));
    expect(() => m.lobbyFor("zz")).toThrow(LobbyMapError);
  });
  it("relinking replaces stale entries", () => {
    const m = new LobbyMap();
    m.link("1", "AAAAA");
    m.link("2", "AAAAA");
    expect(m.roomFor("1")).toBeUndefined();
    expect(m.lobbyFor("AAAAA")).toBe("2");
  });
});
