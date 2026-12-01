export interface WindowOptions {
  width: number;
  height: number;
  webPreferences: {
    contextIsolation: true;
    nodeIntegration: false;
    sandbox: true;
    preload: string;
  };
}

/** BrowserWindow options. Pure: paths are passed in. */
export function createWindowOptions(preloadPath: string): WindowOptions {
  return {
    width: 1280,
    height: 720,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: preloadPath },
  };
}

/** Only file:// URLs inside the dist directory may be navigated to. `distDir` is a file:// URL or absolute path. */
export function isAllowedNavigation(url: string, distDir: string): boolean {
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    return false;
  }
  if (target.protocol !== "file:") return false;
  const base = distDir.startsWith("file:") ? new URL(distDir) : new URL(`file://${distDir.startsWith("/") ? "" : "/"}${distDir}`);
  let prefix = base.pathname;
  if (!prefix.endsWith("/")) prefix += "/";
  if (target.pathname.split("/").includes("..")) return false;
  return target.pathname.startsWith(prefix);
}
