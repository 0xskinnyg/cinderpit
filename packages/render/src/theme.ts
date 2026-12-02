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
  ember: { id: "ember", name: "Ember", background: "#121110", arenaFloor: "#24211e", border: "#6b6259", text: "#e8e2d9", accent: "#c9a27a", fire: "#d8b48a", lava: "#c0805a", scanlines: false, scanlineStrength: 0 },
  ice: { id: "ice", name: "Ice", background: "#101214", arenaFloor: "#202428", border: "#5f6b73", text: "#e3e8ea", accent: "#9ab8c6", fire: "#c4d6de", lava: "#7f9fb0", scanlines: false, scanlineStrength: 0 },
  void: { id: "void", name: "Void", background: "#100f12", arenaFloor: "#1c1b20", border: "#6a6475", text: "#e6e3ea", accent: "#aaa0c0", fire: "#cfc8de", lava: "#8a7fa6", scanlines: false, scanlineStrength: 0 },
  crt: { id: "crt", name: "CRT", background: "#0e100e", arenaFloor: "#1a1e1a", border: "#5f7360", text: "#c4dcc4", accent: "#8fc08f", fire: "#d2e8c8", lava: "#7da07d", scanlines: true, scanlineStrength: 0.35 },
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
