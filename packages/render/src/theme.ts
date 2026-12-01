/** Asciimage color themes. Pure data and parsing, no I/O. */
export type ThemeId = "ember" | "ice" | "void" | "crt";

export const THEME_IDS: readonly ThemeId[] = ["ember", "ice", "void", "crt"];

export interface Theme {
  id: ThemeId;
  /** Display name. */
  name: string;
  background: string;
  arenaFloor: string;
  border: string;
  text: string;
  accent: string;
  fire: string;
  lava: string;
  /** Whether the CRT scanline effect is drawn. */
  scanlines: boolean;
  /** Scanline darkness, 0..1. */
  scanlineStrength: number;
}

export const THEMES: Readonly<Record<ThemeId, Theme>> = {
  ember: { id: "ember", name: "Ember", background: "#120806", arenaFloor: "#2a1710", border: "#8a3b1c", text: "#f2d9c4", accent: "#ff9a3c", fire: "#ffb347", lava: "#e8431a", scanlines: false, scanlineStrength: 0 },
  ice: { id: "ice", name: "Ice", background: "#06101a", arenaFloor: "#10283a", border: "#3b82a8", text: "#dff3ff", accent: "#7fd8ff", fire: "#a8e6ff", lava: "#2f6fd6", scanlines: false, scanlineStrength: 0 },
  void: { id: "void", name: "Void", background: "#050008", arenaFloor: "#150a22", border: "#5b2a8c", text: "#e6d9f5", accent: "#b66bff", fire: "#d49cff", lava: "#7a1fd1", scanlines: false, scanlineStrength: 0 },
  crt: { id: "crt", name: "CRT", background: "#020a02", arenaFloor: "#0a1f0a", border: "#1f8a2c", text: "#9dffa8", accent: "#39ff5a", fire: "#c8ff6a", lava: "#ff5a2a", scanlines: true, scanlineStrength: 0.35 },
};

export const DEFAULT_THEME: ThemeId = "ember";

export type ParseThemeResult = { ok: true; id: ThemeId; theme: Theme } | { ok: false; error: string };

/** Parses a theme id. Never throws. */
export function parseTheme(text: unknown): ParseThemeResult {
  if (typeof text !== "string") return { ok: false, error: "theme must be a string" };
  const id = THEME_IDS.find((t) => t === text);
  if (id === undefined) return { ok: false, error: `unknown theme: ${text.slice(0, 32)}` };
  return { ok: true, id, theme: THEMES[id] };
}
