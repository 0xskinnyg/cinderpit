import { describe, expect, it, vi } from "vitest";
import { REPORT_MATCH_CHANNEL, STEAM_AVAILABLE_CHANNEL, bootstrap, preloadMain, type ElectronLike, type SteamworksClient, type SteamworksModule } from "../src/index.js";

type Handler = (e: unknown, p: unknown) => void;

function setup(opts: { failInit?: boolean } = {}) {
  const handlers = new Map<string, Handler>();
  const ipcMain = { on: (ch: string, h: Handler) => { handlers.set(ch, h); } };
  const activated = new Set<string>();
  const client: SteamworksClient = {
    localplayer: { getName: () => "p", getSteamId: () => ({ steamId64: 1n }) },
    achievement: { activate: (n) => { activated.add(n); return true; }, isActivated: (n) => activated.has(n) },
    matchmaking: { createLobby: () => ({ id: 1n }), joinLobby: () => {}, leave: () => {} },
  };
  const loadSteamworks = (): SteamworksModule => ({
    init: () => { if (opts.failInit) throw new Error("steam not running"); return client; },
  });
  const loadFile = vi.fn();
  const electron: ElectronLike = {
    app: { whenReady: async () => {}, on: () => {}, quit: () => {} },
    createWindow: () => ({ loadFile, webContents: { on: () => {}, setWindowOpenHandler: () => {} } }),
    platform: "linux",
  };
  const paths = { distDir: "/app/web/dist", preload: "/app/preload.js" };
  const run = () => bootstrap({ electron, ipcMain, loadSteamworks, appId: 480, paths });
  const available = () => { const ev: { returnValue?: unknown } = {}; handlers.get(STEAM_AVAILABLE_CHANNEL)?.(ev, undefined); return ev.returnValue; };
  return { handlers, activated, loadFile, run, available };
}

describe("bootstrap", () => {
  it("starts the shell without Steam when init fails", async () => {
    const s = setup({ failInit: true });
    const r = await s.run();
    expect(r.steamAvailable).toBe(false);
    expect(r.steamError?.message).toContain("steam init failed");
    expect(s.loadFile).toHaveBeenCalledWith("/app/web/dist/index.html");
    expect(s.available()).toBe(false);
    expect(s.handlers.has(REPORT_MATCH_CHANNEL)).toBe(false);
  });
  it("reaches the tracker with a valid report", async () => {
    const s = setup();
    const r = await s.run();
    expect(r.steamAvailable).toBe(true);
    expect(s.available()).toBe(true);
    s.handlers.get(REPORT_MATCH_CHANNEL)?.({}, { won: true, kills: 1, deaths: 1 });
    expect(s.activated.has("FIRST_WIN")).toBe(true);
  });
  it("drops a malformed report", async () => {
    const s = setup();
    await s.run();
    for (const bad of [undefined, "x", { won: 1 }, { won: true, kills: -1 }]) s.handlers.get(REPORT_MATCH_CHANNEL)?.({}, bad);
    expect(s.activated.size).toBe(0);
  });
});

describe("preloadMain", () => {
  function pre(available: boolean) {
    const exposed: Record<string, { steam: { available: boolean; reportMatch(r: unknown): void } }> = {};
    const send = vi.fn();
    const sendSync = vi.fn((ch: string) => (ch === STEAM_AVAILABLE_CHANNEL ? available : undefined));
    preloadMain({
      contextBridge: { exposeInMainWorld: (k, a) => { exposed[k] = a as never; } },
      ipcRenderer: { send, sendSync },
      platform: "linux",
    });
    return { api: exposed.cinderpit!, send };
  }
  it("sends reports on the channel when Steam is up", () => {
    const { api, send } = pre(true);
    expect(api.steam.available).toBe(true);
    api.steam.reportMatch({ won: true });
    expect(send).toHaveBeenCalledWith(REPORT_MATCH_CHANNEL, { won: true });
  });
  it("is unavailable and sends nothing when Steam is down", () => {
    const { api, send } = pre(false);
    expect(api.steam.available).toBe(false);
    api.steam.reportMatch({ won: true });
    expect(send).not.toHaveBeenCalled();
  });
});
