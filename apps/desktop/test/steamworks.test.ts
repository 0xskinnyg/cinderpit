import { describe, expect, it } from "vitest";
import { RealSteam, type SteamworksClient, type SteamworksModule } from "../src/index.js";

function fakeModule() {
  const activated = new Set<string>();
  const calls: string[] = [];
  const client: SteamworksClient = {
    localplayer: { getName: () => "Ash", getSteamId: () => ({ steamId64: 76561190000000042n }) },
    achievement: {
      isActivated: (n) => activated.has(n),
      activate: (n) => {
        activated.add(n);
        return true;
      },
    },
    matchmaking: {
      createLobby: () => ({ id: 109775240000000007n }),
      joinLobby: (id) => void calls.push(`join:${id}`),
      leave: (id) => void calls.push(`leave:${id}`),
    },
  };
  const mod: SteamworksModule = { init: () => client };
  return { mod, calls, activated };
}

const code = (c: string) => expect.objectContaining({ code: c });

describe("RealSteam", () => {
  it("throws init_failed when the module throws on init", () => {
    const s = new RealSteam({
      loadSteamworks: () => ({
        init: () => {
          throw new Error("steam is not running");
        },
      }),
    });
    expect(() => s.init()).toThrowError(code("init_failed"));
  });
  it("throws init_failed when the module is missing", () => {
    const s = new RealSteam({
      loadSteamworks: () => {
        throw new Error("Cannot find module 'steamworks.js'");
      },
    });
    expect(() => s.init()).toThrowError(code("init_failed"));
    expect(() => s.localPlayer()).toThrowError(code("not_initialized"));
  });
  it("requires init before use", () => {
    const s = new RealSteam({ loadSteamworks: () => fakeModule().mod });
    expect(() => s.localPlayer()).toThrowError(code("not_initialized"));
    expect(() => s.unlockAchievement("FIRST_WIN")).toThrowError(code("not_initialized"));
    expect(() => s.createLobby()).toThrowError(code("not_initialized"));
    expect(() => s.joinLobby("1")).toThrowError(code("not_initialized"));
    expect(() => s.leaveLobby()).toThrowError(code("not_initialized"));
  });
  it("returns the local player", () => {
    const s = new RealSteam({ loadSteamworks: () => fakeModule().mod });
    s.init();
    expect(s.localPlayer()).toEqual({ steamId: "76561190000000042", name: "Ash" });
  });
  it("rejects an unknown achievement and unlocks a known one once", () => {
    const s = new RealSteam({ loadSteamworks: () => fakeModule().mod });
    s.init();
    expect(() => s.unlockAchievement("NOPE")).toThrowError(code("unknown_achievement"));
    expect(s.unlockAchievement("FIRST_WIN")).toBe(true);
    expect(s.unlockAchievement("FIRST_WIN")).toBe(false);
  });
  it("creates, joins and leaves lobbies", () => {
    const { mod, calls } = fakeModule();
    const s = new RealSteam({ loadSteamworks: () => mod });
    s.init();
    expect(() => s.leaveLobby()).toThrowError(code("no_lobby"));
    expect(s.createLobby()).toBe("109775240000000007");
    s.leaveLobby();
    s.joinLobby("55");
    s.leaveLobby();
    expect(calls).toEqual(["leave:109775240000000007", "join:55", "leave:55"]);
    expect(() => s.leaveLobby()).toThrowError(code("no_lobby"));
  });
});
