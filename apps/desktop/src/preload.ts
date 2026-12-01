/** Minimal preload surface. No raw ipcRenderer is exposed. */
export interface CinderpitBridge {
  platform: string;
  steam: { available: false };
}

export interface ContextBridgeLike {
  exposeInMainWorld(key: string, api: unknown): void;
}

export function exposeBridge(bridge: ContextBridgeLike, platform: string): void {
  const api: CinderpitBridge = Object.freeze({ platform, steam: Object.freeze({ available: false as const }) });
  bridge.exposeInMainWorld("cinderpit", api);
}
