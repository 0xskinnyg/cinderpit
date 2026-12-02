import { describe, expect, it } from "vitest";
import { CREATE_LOBBY_CHANNEL, FakeSteam, JOIN_LOBBY_CHANNEL, SteamError, registerLobbyIpc, preloadMain, STEAM_AVAILABLE_CHANNEL } from "../src/index.js";

type Handler = (e: unknown, p: unknown) => void;

function setup(steam = new FakeSteam()) {
  steam.init();
  const handlers = new Map<string, Handler>();
  registerLobbyIpc({ on: (ch, h) => { handlers.set(ch, h); } }, steam);
  const call = (ch: string, payload: unknown): unknown => { const ev: { returnValue?: unknown } = {}; handlers.get(ch)?.(ev, payload); return ev.returnValue; };
  return { steam, call };
}

describe("registerLobbyIpc", () => {
  it("creates a lobby and joins it back to the room code", () => {
    const { steam, call } = setup();
    const id = call(CREATE_LOBBY_CHANNEL, "ABCDE");
    expect(id).toBe(steam.lobby);
    expect(call(JOIN_LOBBY_CHANNEL, id)).toBe("ABCDE");
  });
  it("rejects an invalid room code without making a lobby", () => {
    const { steam, call } = setup();
    expect(call(CREATE_LOBBY_CHANNEL, "abc")).toBeUndefined();
    expect(call(CREATE_LOBBY_CHANNEL, 42)).toBeUndefined();
    expect(steam.lobby).toBeNull();
  });
  it("does not join an unknown or invalid lobby id", () => {
    const { steam, call } = setup();
    expect(call(JOIN_LOBBY_CHANNEL, "12345")).toBeUndefined();
    expect(call(JOIN_LOBBY_CHANNEL, "nope")).toBeUndefined();
    expect(call(JOIN_LOBBY_CHANNEL, 7)).toBeUndefined();
    expect(steam.lobby).toBeNull();
  });
  it("answers undefined when Steam throws", () => {
    const steam = new FakeSteam();
    const handlers = new Map<string, Handler>();
    registerLobbyIpc({ on: (ch, h) => { handlers.set(ch, h); } }, steam); // not initialised: createLobby throws
    const ev: { returnValue?: unknown } = {};
    handlers.get(CREATE_LOBBY_CHANNEL)?.(ev, "ABCDE");
    expect(ev.returnValue).toBeUndefined();
    expect(new SteamError("no_lobby", "x").code).toBe("no_lobby");
  });
});

describe("preload lobby bridge", () => {
  function pre(available: boolean) {
    const exposed: Record<string, { steam: { createLobby(c: string): string | undefined; joinLobby(i: string): string | undefined } }> = {};
    const calls: [string, unknown][] = [];
    preloadMain({
      contextBridge: { exposeInMainWorld: (k, a) => { exposed[k] = a as never; } },
      ipcRenderer: {
        send: () => {},
        sendSync: (ch, p) => { if (ch === STEAM_AVAILABLE_CHANNEL) return available; calls.push([ch, p]); return ch === CREATE_LOBBY_CHANNEL ? "99" : 1; },
      },
      platform: "linux",
    });
    return { api: exposed.cinderpit!, calls };
  }
  it("forwards over IPC and only accepts string answers", () => {
    const { api, calls } = pre(true);
    expect(api.steam.createLobby("ABCDE")).toBe("99");
    expect(api.steam.joinLobby("5")).toBeUndefined();
    expect(calls).toEqual([[CREATE_LOBBY_CHANNEL, "ABCDE"], [JOIN_LOBBY_CHANNEL, "5"]]);
  });
  it("does nothing when Steam is down", () => {
    const { api, calls } = pre(false);
    expect(api.steam.createLobby("ABCDE")).toBeUndefined();
    expect(api.steam.joinLobby("5")).toBeUndefined();
    expect(calls).toEqual([]);
  });
});
