import { THEME_IDS, THEMES } from "@cinderpit/render";
import { SPELLS, type SpellId } from "@cinderpit/sim";
import { defaultSettings, rebind, type Settings } from "./settings.js";

/** Rows: 0 master volume, 1 sfx volume, 2 mute, 3 theme, 4..(4+SPELLS.length-1) spell keys, then reset. */
export const ROW_MASTER = 0;
export const ROW_SFX = 1;
export const ROW_MUTE = 2;
export const ROW_THEME = 3;
export const ROW_FIRST_SPELL = 4;
export const ROW_RESET = ROW_FIRST_SPELL + SPELLS.length;
export const ROW_COUNT = ROW_RESET + 1;
export const VOLUME_STEP = 0.1;

export interface SettingsScreenState {
  settings: Settings;
  cursor: number;
  /** Spell waiting for its new key ("press a key"), or null. */
  rebinding: SpellId | null;
  message: string;
}

export interface SettingsKeyResult {
  state: SettingsScreenState;
  /** True when the screen should close (settings are then saved by the caller). */
  close: boolean;
  /** True when settings changed and should be saved. */
  changed: boolean;
}

export function openSettings(settings: Settings): SettingsScreenState {
  return { settings, cursor: 0, rebinding: null, message: "" };
}

const round1 = (v: number): number => Math.round(v * 10) / 10;
const clamp01 = (v: number): number => Math.min(1, Math.max(0, round1(v)));

/** Human name of a KeyboardEvent.code, e.g. "KeyQ" to "Q". */
export function codeLabel(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

/** Handles one key press (KeyboardEvent.code). Pure. */
export function settingsKey(st: SettingsScreenState, code: string): SettingsKeyResult {
  const same = (state: SettingsScreenState, changed = false, close = false): SettingsKeyResult => ({ state, close, changed });
  if (st.rebinding) {
    if (code === "Escape") return same({ ...st, rebinding: null, message: "" });
    const r = rebind(st.settings, st.rebinding, code);
    if (!r.ok) return same({ ...st, message: `${codeLabel(code)} cannot be used` });
    return same({ ...st, settings: r.settings, rebinding: null, message: "" }, true);
  }
  const s = st.settings;
  switch (code) {
    case "Escape": return same(st, false, true);
    case "ArrowUp": return same({ ...st, cursor: (st.cursor + ROW_COUNT - 1) % ROW_COUNT, message: "" });
    case "ArrowDown": return same({ ...st, cursor: (st.cursor + 1) % ROW_COUNT, message: "" });
    case "ArrowLeft":
    case "ArrowRight": {
      const d = code === "ArrowLeft" ? -VOLUME_STEP : VOLUME_STEP;
      if (st.cursor === ROW_MASTER) return same({ ...st, settings: { ...s, masterVolume: clamp01(s.masterVolume + d) } }, true);
      if (st.cursor === ROW_SFX) return same({ ...st, settings: { ...s, sfxVolume: clamp01(s.sfxVolume + d) } }, true);
      if (st.cursor === ROW_THEME) {
        const i = THEME_IDS.indexOf(s.theme);
        const next = THEME_IDS[(i + (code === "ArrowLeft" ? -1 : 1) + THEME_IDS.length) % THEME_IDS.length]!;
        return same({ ...st, settings: { ...s, theme: next } }, true);
      }
      return same(st);
    }
    case "Enter":
    case "NumpadEnter": {
      if (st.cursor === ROW_MUTE) return same({ ...st, settings: { ...s, muted: !s.muted } }, true);
      if (st.cursor === ROW_THEME) {
        const next = THEME_IDS[(THEME_IDS.indexOf(s.theme) + 1) % THEME_IDS.length]!;
        return same({ ...st, settings: { ...s, theme: next } }, true);
      }
      if (st.cursor === ROW_RESET) return same({ ...st, settings: defaultSettings(), message: "defaults restored" }, true);
      const spell = SPELLS[st.cursor - ROW_FIRST_SPELL];
      if (spell !== undefined) return same({ ...st, rebinding: spell, message: "" });
      return same(st);
    }
    default: return same(st);
  }
}

/** Text lines for the screen, one per row, plus the cursor row index into `rows`. */
export function settingsLines(st: SettingsScreenState, names: Record<string, string>): string[] {
  const s = st.settings;
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const rows = [
    `MASTER VOLUME   < ${pct(s.masterVolume)} >`,
    `SFX VOLUME      < ${pct(s.sfxVolume)} >`,
    `SOUND           ${s.muted ? "MUTED" : "ON"}`,
    `THEME           < ${THEMES[s.theme].name} >`,
    ...SPELLS.map((sp) => {
      const label = (names[sp] ?? sp).padEnd(12);
      return `${label}    ${st.rebinding === sp ? "press a key..." : codeLabel(s.bindings[sp])}`;
    }),
    "RESET TO DEFAULTS",
  ];
  return rows.map((r, i) => `${i === st.cursor ? ">" : " "} ${r}`);
}
