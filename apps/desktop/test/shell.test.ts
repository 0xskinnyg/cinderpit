import { describe, expect, it, vi } from "vitest";
import { createWindowOptions, exposeBridge, isAllowedNavigation, startShell, type ElectronLike } from "../src/index.js";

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
