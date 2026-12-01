import type { AchievementTracker } from "./achievementTracker.js";
import { REPORT_MATCH_CHANNEL, parseReportedMatch } from "./preload.js";
import { createWindowOptions, isAllowedNavigation, type WindowOptions } from "./window.js";

/** The slice of Electron the shell uses. The real `electron` module is passed in by the process entry. */
export interface WebContentsLike {
  on(event: "will-navigate", handler: (e: { preventDefault(): void }, url: string) => void): void;
  setWindowOpenHandler(handler: (details: { url: string }) => { action: "deny" }): void;
}
export interface WindowLike {
  loadFile(path: string): void;
  webContents: WebContentsLike;
}
export interface ElectronLike {
  app: {
    whenReady(): Promise<void>;
    on(event: "window-all-closed", handler: () => void): void;
    quit(): void;
  };
  createWindow(options: WindowOptions): WindowLike;
  platform: string;
}

export interface ShellPaths {
  /** Absolute path to apps/web/dist. */
  distDir: string;
  /** Absolute path to the compiled preload script. */
  preload: string;
}

export async function startShell(electron: ElectronLike, paths: ShellPaths): Promise<WindowLike> {
  const { app } = electron;
  app.on("window-all-closed", () => {
    // macOS keeps apps alive without windows, but Steam overlay games quit.
    app.quit();
  });
  await app.whenReady();
  const win = electron.createWindow(createWindowOptions(paths.preload));
  win.webContents.on("will-navigate", (e, url) => {
    if (!isAllowedNavigation(url, paths.distDir)) e.preventDefault();
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadFile(`${paths.distDir}/index.html`);
  return win;
}

export interface IpcMainLike {
  on(channel: string, handler: (event: unknown, payload: unknown) => void): void;
}

/** Listens for match reports from the renderer. The renderer is untrusted, so the payload is validated again. */
export function registerSteamIpc(ipcMain: IpcMainLike, tracker: AchievementTracker): void {
  ipcMain.on(REPORT_MATCH_CHANNEL, (_event, payload) => {
    const m = parseReportedMatch(payload);
    if (!m) return;
    // Unknown deaths count as 1 so an online match without stats cannot earn FLAWLESS.
    tracker.onMatchEnd({ won: m.won, kills: m.kills ?? 0, deaths: m.deaths ?? 1 });
  });
}
