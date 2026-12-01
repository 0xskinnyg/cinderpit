import { defaultSettings, parseSettings, serializeSettings, type Settings } from "./settings.js";

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const SETTINGS_KEY = "cinderpit.settings";

export function loadSettings(store: KeyValueStore): Settings {
  try { return parseSettings(store.getItem(SETTINGS_KEY)); } catch { return defaultSettings(); }
}

/** Saves settings. Storage failures are ignored. */
export function saveSettings(store: KeyValueStore, s: Settings): void {
  try { store.setItem(SETTINGS_KEY, serializeSettings(s)); } catch { /* storage unavailable */ }
}
