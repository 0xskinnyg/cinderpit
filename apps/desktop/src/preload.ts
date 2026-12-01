/** What the web client reports at match end. Kills and deaths are optional: the online flow does not track them yet. */
export interface ReportedMatch {
  won: boolean;
  kills?: number;
  deaths?: number;
}

/** Minimal preload surface. No raw ipcRenderer is exposed. */
export interface CinderpitBridge {
  platform: string;
  steam: { available: boolean; reportMatch(result: ReportedMatch): void };
}

export interface ContextBridgeLike {
  exposeInMainWorld(key: string, api: unknown): void;
}

export interface BridgeOptions {
  /** Injected by the shell once Steam is wired. Absent means Steam is unavailable and reporting is a no-op. */
  reportMatch?: (result: ReportedMatch) => void;
}

export function exposeBridge(bridge: ContextBridgeLike, platform: string, opts: BridgeOptions = {}): void {
  const report = opts.reportMatch;
  const steam = Object.freeze({
    available: report !== undefined,
    reportMatch: (result: ReportedMatch): void => { report?.(result); },
  });
  const api: CinderpitBridge = Object.freeze({ platform, steam });
  bridge.exposeInMainWorld("cinderpit", api);
}
