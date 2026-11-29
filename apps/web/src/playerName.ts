// Player name storage. Limits match the protocol's `hello` schema (1..32 chars).
export interface NameStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const NAME_KEY = "cinderpit.name";
export const NAME_MAX = 32;
export const DEFAULT_NAME = "Warlock";

/** Trim, collapse whitespace, cap at NAME_MAX, fall back to DEFAULT_NAME if empty. */
export function sanitizeName(raw: string | null | undefined): string {
  const s = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
  return s.length > 0 ? s : DEFAULT_NAME;
}

export function loadName(storage: NameStorage): string {
  try { return sanitizeName(storage.getItem(NAME_KEY)); } catch { return DEFAULT_NAME; }
}

/** Saves the sanitised name and returns it. Storage failures are ignored. */
export function saveName(storage: NameStorage, raw: string): string {
  const name = sanitizeName(raw);
  try { storage.setItem(NAME_KEY, name); } catch { /* storage unavailable */ }
  return name;
}
