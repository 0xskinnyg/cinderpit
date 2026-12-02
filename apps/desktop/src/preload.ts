/** What the web client reports at match end. Kills and deaths are optional: the online flow does not track them yet. */
export interface ReportedMatch {
  won: boolean;
  kills?: number;
  deaths?: number;
}

/** Minimal preload surface. No raw ipcRenderer is exposed. */
export interface CinderpitBridge {
  platform: string;
  steam: {
    available: boolean;
    reportMatch(result: ReportedMatch): void;
    /** Makes a Steam lobby for a room code. Returns the lobby id, or undefined when Steam is unavailable or refuses. */
    createLobby(roomCode: string): string | undefined;
    /** Joins a known Steam lobby. Returns its room code, or undefined when unavailable or unknown. */
    joinLobby(lobbyId: string): string | undefined;
  };
}

export interface ContextBridgeLike {
  exposeInMainWorld(key: string, api: unknown): void;
}

export interface BridgeOptions {
  /** Injected by the shell once Steam is wired. Absent means Steam is unavailable and reporting is a no-op. */
  reportMatch?: (result: ReportedMatch) => void;
  createLobby?: (roomCode: string) => string | undefined;
  joinLobby?: (lobbyId: string) => string | undefined;
}

export function exposeBridge(bridge: ContextBridgeLike, platform: string, opts: BridgeOptions = {}): void {
  const report = opts.reportMatch;
  const steam = Object.freeze({
    available: report !== undefined,
    reportMatch: (result: ReportedMatch): void => { report?.(result); },
    createLobby: (roomCode: string): string | undefined => opts.createLobby?.(roomCode),
    joinLobby: (lobbyId: string): string | undefined => opts.joinLobby?.(lobbyId),
  });
  const api: CinderpitBridge = Object.freeze({ platform, steam });
  bridge.exposeInMainWorld("cinderpit", api);
}

/** IPC channel between the preload and the main process. */
export const REPORT_MATCH_CHANNEL = "cinderpit:report-match";

function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0;
}

/** Validates an untrusted payload. Returns null when it is malformed. Used on both sides of the IPC. */
export function parseReportedMatch(payload: unknown): ReportedMatch | null {
  if (typeof payload !== "object" || payload === null) return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.won !== "boolean") return null;
  if (p.kills !== undefined && !isCount(p.kills)) return null;
  if (p.deaths !== undefined && !isCount(p.deaths)) return null;
  const out: ReportedMatch = { won: p.won };
  if (p.kills !== undefined) out.kills = p.kills as number;
  if (p.deaths !== undefined) out.deaths = p.deaths as number;
  return out;
}

/** Builds the `reportMatch` option for the bridge. `send` is ipcRenderer.send in the real preload. */
export function createIpcReporter(send: (channel: string, payload: ReportedMatch) => void): (result: ReportedMatch) => void {
  return (result) => {
    const valid = parseReportedMatch(result);
    if (valid) send(REPORT_MATCH_CHANNEL, valid);
  };
}
