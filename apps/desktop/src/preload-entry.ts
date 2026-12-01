import { STEAM_AVAILABLE_CHANNEL } from "./entry.js";
import { createIpcReporter, exposeBridge, type ContextBridgeLike, type ReportedMatch } from "./preload.js";

export interface PreloadDeps {
  contextBridge: ContextBridgeLike;
  ipcRenderer: {
    send(channel: string, payload: ReportedMatch): void;
    sendSync(channel: string): unknown;
  };
  platform: string;
}

/** Preload wiring. Reporting is only offered when the main process says Steam is up. */
export function preloadMain(deps: PreloadDeps): void {
  const available = deps.ipcRenderer.sendSync(STEAM_AVAILABLE_CHANNEL) === true;
  exposeBridge(
    deps.contextBridge,
    deps.platform,
    available ? { reportMatch: createIpcReporter((ch, p) => deps.ipcRenderer.send(ch, p)) } : {},
  );
}
