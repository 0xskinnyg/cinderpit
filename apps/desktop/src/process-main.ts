// Process entry for Electron's main process. The only file that touches the real `electron` and `steamworks.js`.
// Built to dist/main.cjs by scripts/build.mjs. Not imported by tests (they use bootstrap with fakes).
import { bootstrap } from "./entry.js";
import type { ElectronLike } from "./main.js";
import type { SteamworksModule } from "./steamworks.js";

// Built as CommonJS, so Electron provides these globals.
declare const require: (id: string) => unknown;
declare const __dirname: string;
declare const process: { platform: string; env: Record<string, string | undefined>; resourcesPath: string; defaultApp?: boolean };
const electron = require("electron") as {
  app: ElectronLike["app"];
  ipcMain: { on(channel: string, handler: (event: unknown, payload: unknown) => void): void };
  BrowserWindow: new (options: unknown) => { loadFile(path: string): void; webContents: never };
};

const electronLike: ElectronLike = {
  app: electron.app,
  createWindow: (options) => new electron.BrowserWindow(options) as never,
  platform: process.platform,
};

// steamworks.js is loaded lazily, so a missing or unusable native module only turns Steam off.
const loadSteamworks = (): SteamworksModule => require("steamworks.js") as SteamworksModule;

const appId = process.env["STEAM_APP_ID"] ? Number(process.env["STEAM_APP_ID"]) : undefined;

void bootstrap({
  electron: electronLike,
  ipcMain: electron.ipcMain,
  loadSteamworks,
  ...(appId !== undefined && Number.isInteger(appId) ? { appId } : {}),
  // Packaged: the web bundle sits in resources/web/dist. From a checkout: apps/web/dist.
  paths: { distDir: process.defaultApp ? `${__dirname}/../../web/dist` : `${process.resourcesPath}/web/dist`, preload: `${__dirname}/preload.cjs` },
});
