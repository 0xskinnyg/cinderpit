import { CREATE_LOBBY_CHANNEL, JOIN_LOBBY_CHANNEL } from "./lobbyIpc.js";
import { STEAM_AVAILABLE_CHANNEL } from "./entry.js";
import { createIpcReporter, exposeBridge, type ContextBridgeLike, type ReportedMatch } from "./preload.js";

export interface PreloadDeps {
  contextBridge: ContextBridgeLike;
  ipcRenderer: {
    send(channel: string, payload: ReportedMatch): void;
    sendSync(channel: string, payload?: unknown): unknown;
  };
  platform: string;
}

const asString = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** Preload wiring. Reporting is only offered when the main process says Steam is up. */
export function preloadMain(deps: PreloadDeps): void {
  const available = deps.ipcRenderer.sendSync(STEAM_AVAILABLE_CHANNEL) === true;
  exposeBridge(
    deps.contextBridge,
    deps.platform,
    available
      ? {
        reportMatch: createIpcReporter((ch, p) => deps.ipcRenderer.send(ch, p)),
        createLobby: (code) => asString(deps.ipcRenderer.sendSync(CREATE_LOBBY_CHANNEL, code)),
        joinLobby: (id) => asString(deps.ipcRenderer.sendSync(JOIN_LOBBY_CHANNEL, id)),
      }
      : {},
  );
}
