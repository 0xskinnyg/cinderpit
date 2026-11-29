// Chosen skin storage, same pattern as playerName.ts. Skins are placeholders until final art lands.
import type { NameStorage } from "./playerName.js";

export const SKIN_KEY = "cinderpit.skin";
export const SKINS = ["ember", "frost", "venom", "storm", "shade"] as const;
export type SkinId = (typeof SKINS)[number];
export const DEFAULT_SKIN: SkinId = SKINS[0];

export const isSkin = (v: unknown): v is SkinId => (SKINS as readonly unknown[]).includes(v);

export function loadSkin(storage: NameStorage): SkinId {
  try { const v = storage.getItem(SKIN_KEY); return isSkin(v) ? v : DEFAULT_SKIN; } catch { return DEFAULT_SKIN; }
}

export function saveSkin(storage: NameStorage, skin: string): SkinId {
  const s = isSkin(skin) ? skin : DEFAULT_SKIN;
  try { storage.setItem(SKIN_KEY, s); } catch { /* storage unavailable */ }
  return s;
}
