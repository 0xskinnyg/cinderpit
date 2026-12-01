import { describe, expect, it, vi } from "vitest";
import { AchievementTracker, FakeSteam, REPORT_MATCH_CHANNEL, createIpcReporter, createWindowOptions, exposeBridge, isAllowedNavigation, registerSteamIpc, startShell, type ElectronLike } from "../src/index.js";

describe("window", () => {
  it("is locked down", () => {
    const o = createWindowOptions("/p/preload.js");
    expect(o.webPreferences).toEqual({ contextIsolation: true, nodeIntegration: false, sandbox: true, preload: "/p/preload.js" });
  });
  it("allows only file urls inside dist", () => {
    const d = "/app/web/dist";
    expect(isAllowedNavigation("file:///app/web/dist/index.html", d)).toBe(true);
    expect(isAllowedNavigation("file:///app/web/dist/../secret", d)).toBe(false);
    expect(isAllowedNavigation("file:///app/web/distx/a.html", d)).toBe(false);
    expect(isAllowedNavigation("file:///etc/passwd", d)).toBe(false);
    expect(isAllowedNavigation("https://example.com/", d)).toBe(false);
    expect(isAllowedNavigation("not a url", d)).toBe(false);
  });
});

function fake() {
  let navigate: (e: { preventDefault(): void }, url: string) => void = () => {};
  let closed = () => {};
  let openHandler: (d: { url: string }) => { action: "deny" } = () => ({ action: "deny" });
  const loadFile = vi.fn();
  const quit = vi.fn();
  const createWindow = vi.fn(() => ({
    loadFile,
    webContents: {
      on: (_: "will-navigate", h: typeof navigate) => { navigate = h; },
      setWindowOpenHandler: (h: typeof openHandler) => { openHandler = h; },
    },
  }));
  const electron: ElectronLike = {
    app: { whenReady: async () => {}, on: (_, h) => { closed = h; }, quit },
    createWindow,
    platform: "darwin",
  };
  return { electron, loadFile, quit, createWindow, nav: (u: string) => { const e = { preventDefault: vi.fn() }; navigate(e, u); return e; }, close: () => closed(), open: (u: string) => openHandler({ url: u }) };
}

describe("startShell", () => {
  const paths = { distDir: "/app/web/dist", preload: "/app/preload.js" };
  it("loads index.html in a locked window", async () => {
    const f = fake();
    await startShell(f.electron, paths);
    expect(f.createWindow).toHaveBeenCalledWith(createWindowOptions("/app/preload.js"));
    expect(f.loadFile).toHaveBeenCalledWith("/app/web/dist/index.html");
  });
  it("blocks disallowed navigation and allows inside dist", async () => {
    const f = fake();
    await startShell(f.electron, paths);
    expect(f.nav("https://evil.example/").preventDefault).toHaveBeenCalled();
    expect(f.nav("file:///app/web/dist/index.html").preventDefault).not.toHaveBeenCalled();
  });
  it("denies new windows", async () => {
    const f = fake();
    await startShell(f.electron, paths);
    expect(f.open("https://evil.example/")).toEqual({ action: "deny" });
  });
  it("quits when all windows close", async () => {
    const f = fake();
    await startShell(f.electron, paths);
    f.close();
    expect(f.quit).toHaveBeenCalled();
  });
});

describe("preload", () => {
  it("exposes only the whitelisted keys", () => {
    const exposed: Record<string, unknown> = {};
    exposeBridge({ exposeInMainWorld: (k, a) => { exposed[k] = a; } }, "darwin");
    expect(Object.keys(exposed)).toEqual(["cinderpit"]);
    const api = exposed.cinderpit as Record<string, unknown>;
    expect(Object.keys(api).sort()).toEqual(["platform", "steam"]);
    expect(api.platform).toBe("darwin");
    expect(api).not.toHaveProperty("ipcRenderer");
    const steam = api.steam as { available: boolean; reportMatch(r: { won: boolean }): void };
    expect(steam.available).toBe(false);
    expect(() => steam.reportMatch({ won: true })).not.toThrow();
  });

  it("forwards reportMatch when injected", () => {
    const exposed: Record<string, unknown> = {};
    const seen: unknown[] = [];
    exposeBridge({ exposeInMainWorld: (k, a) => { exposed[k] = a; } }, "linux", { reportMatch: (r) => seen.push(r) });
    const steam = (exposed.cinderpit as { steam: { available: boolean; reportMatch(r: { won: boolean }): void } }).steam;
    expect(steam.available).toBe(true);
    steam.reportMatch({ won: true });
    expect(seen).toEqual([{ won: true }]);
  });
});

describe("report-match IPC", () => {
  function setup() {
    let handler: (e: unknown, p: unknown) => void = () => {};
    const ipcMain = { on: (ch: string, h: (e: unknown, p: unknown) => void) => { if (ch === REPORT_MATCH_CHANNEL) handler = h; } };
    const steam = new FakeSteam();
    steam.init();
    registerSteamIpc(ipcMain, new AchievementTracker(steam, { wins: 0, matches: 0, kills: 0 }));
    return { steam, deliver: (p: unknown) => handler({}, p) };
  }

  it("reporter sends valid payloads on the channel", () => {
    const send = vi.fn();
    createIpcReporter(send)({ won: true, kills: 2, deaths: 1 });
    expect(send).toHaveBeenCalledWith(REPORT_MATCH_CHANNEL, { won: true, kills: 2, deaths: 1 });
  });
  it("reporter drops bad payloads", () => {
    const send = vi.fn();
    const r = createIpcReporter(send);
    for (const bad of [{ won: "yes" }, { won: true, kills: NaN }, { won: true, kills: -1 }, { won: true, deaths: 1.5 }, { won: true, kills: Infinity }, null]) {
      r(bad as never);
    }
    expect(send).not.toHaveBeenCalled();
  });
  it("main applies a valid report to the tracker", () => {
    const { steam, deliver } = setup();
    deliver({ won: true, kills: 1, deaths: 1 });
    expect(steam.unlocked.has("FIRST_WIN")).toBe(true);
  });
  it("main without stats cannot unlock FLAWLESS", () => {
    const { steam, deliver } = setup();
    deliver({ won: true });
    expect(steam.unlocked.has("FIRST_WIN")).toBe(true);
    expect(steam.unlocked.has("FLAWLESS")).toBe(false);
  });
  it("main drops malformed payloads", () => {
    const { steam, deliver } = setup();
    for (const bad of [undefined, "x", { won: 1 }, { won: true, kills: -1 }, { won: true, deaths: NaN }, { won: true, kills: "3" }]) deliver(bad);
    expect(steam.unlocked.size).toBe(0);
  });
  it("without a reporter the bridge is unavailable and reporting is a no-op", () => {
    let api: { steam: { available: boolean; reportMatch(r: { won: boolean }): void } } | undefined;
    exposeBridge({ exposeInMainWorld: (_k, a) => { api = a as never; } }, "darwin");
    expect(api?.steam.available).toBe(false);
    expect(() => api?.steam.reportMatch({ won: true })).not.toThrow();
  });
});
