import { AchievementTracker } from "./achievementTracker.js";
import { startShell, registerSteamIpc, type ElectronLike, type IpcMainLike, type ShellPaths, type WindowLike } from "./main.js";
import { registerLobbyIpc } from "./lobbyIpc.js";
import { RealSteam, type SteamworksModule } from "./steamworks.js";

/** Renderer-side question to the main process: did Steam initialise? Answered with `event.returnValue`. */
export const STEAM_AVAILABLE_CHANNEL = "cinderpit:steam-available";

export interface EntryDeps {
  electron: ElectronLike;
  ipcMain: IpcMainLike;
  /** Does the real `require("steamworks.js")`. Only the process entry file touches the real module. */
  loadSteamworks: () => SteamworksModule;
  appId?: number;
  paths: ShellPaths;
}

export interface EntryResult {
  steamAvailable: boolean;
  window: WindowLike;
  /** The error that made Steam unavailable, if any. */
  steamError?: Error;
}

/** Main-process bootstrap. Steam failing to start never stops the game from opening. */
export async function bootstrap(deps: EntryDeps): Promise<EntryResult> {
  const steam = new RealSteam({ loadSteamworks: deps.loadSteamworks, ...(deps.appId !== undefined ? { appId: deps.appId } : {}) });
  let steamError: Error | undefined;
  try {
    steam.init();
  } catch (e) {
    steamError = e instanceof Error ? e : new Error(String(e));
  }
  const steamAvailable = steamError === undefined;
  if (steamAvailable) {
    registerSteamIpc(deps.ipcMain, new AchievementTracker(steam, { wins: 0, matches: 0, kills: 0 }));
    registerLobbyIpc(deps.ipcMain, steam);
  }
  deps.ipcMain.on(STEAM_AVAILABLE_CHANNEL, (event) => {
    (event as { returnValue?: unknown }).returnValue = steamAvailable;
  });
  const window = await startShell(deps.electron, deps.paths);
  return steamError ? { steamAvailable, window, steamError } : { steamAvailable, window };
}
