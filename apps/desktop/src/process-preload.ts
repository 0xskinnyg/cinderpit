// Process entry for the sandboxed preload script. Built to dist/preload.cjs by scripts/build.mjs.
import { preloadMain, type PreloadDeps } from "./preload-entry.js";

declare const require: (id: string) => unknown;
declare const process: { platform: string };
const { contextBridge, ipcRenderer } = require("electron") as Pick<PreloadDeps, "contextBridge" | "ipcRenderer">;

preloadMain({ contextBridge, ipcRenderer, platform: process.platform });
