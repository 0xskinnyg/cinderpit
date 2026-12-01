import { DEFAULT_THEME, parseTheme, type ThemeId } from "@cinderpit/render";
import { SPELL_DEFS, SPELLS, type SpellId } from "@cinderpit/sim";

/** Player settings. `bindings` maps each spell to a KeyboardEvent.code. */
export interface Settings {
  masterVolume: number;
  sfxVolume: number;
  muted: boolean;
  theme: ThemeId;
  bindings: Record<SpellId, string>;
}

/** Keys that cannot be bound to a spell (menu / chat). */
export const RESERVED_CODES: readonly string[] = ["Escape", "Enter"];

export function defaultBindings(): Record<SpellId, string> {
  const b = {} as Record<SpellId, string>;
  for (const s of SPELLS) b[s] = `Key${SPELL_DEFS[s].key.toUpperCase()}`;
  return b;
}

export function defaultSettings(): Settings {
  return { masterVolume: 0.8, sfxVolume: 1, muted: false, theme: DEFAULT_THEME, bindings: defaultBindings() };
}

const clamp01 = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** Parses stored JSON. Never throws; bad input gives defaults, bad fields give default fields. */
export function parseSettings(json: string | null | undefined): Settings {
  const out = defaultSettings();
  if (typeof json !== "string") return out;
  let raw: unknown;
  try { raw = JSON.parse(json); } catch { return out; }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  out.masterVolume = clamp01(r.masterVolume, out.masterVolume);
  out.sfxVolume = clamp01(r.sfxVolume, out.sfxVolume);
  if (typeof r.muted === "boolean") out.muted = r.muted;
  const t = parseTheme(r.theme);
  if (t.ok) out.theme = t.id;
  if (typeof r.bindings === "object" && r.bindings !== null && !Array.isArray(r.bindings)) {
    const b = r.bindings as Record<string, unknown>;
    const used = new Set<string>();
    const accepted: Partial<Record<SpellId, string>> = {};
    for (const s of SPELLS) {
      const c = b[s];
      // Unknown spells are ignored (we only read known ones). Reject reserved, empty and duplicate codes.
      if (typeof c === "string" && c !== "" && !RESERVED_CODES.includes(c) && !used.has(c)) {
        used.add(c);
        accepted[s] = c;
      }
    }
    // Spells without a valid stored code keep their default, unless that would duplicate an accepted key.
    const defaults = out.bindings;
    const valid = SPELLS.every((s) => accepted[s] !== undefined || !used.has(defaults[s]));
    if (valid) for (const s of SPELLS) out.bindings[s] = accepted[s] ?? defaults[s];
    else return { ...out, bindings: defaultBindings() };
  }
  return out;
}

export function serializeSettings(s: Settings): string {
  return JSON.stringify(s);
}

export interface RebindResult {
  ok: boolean;
  settings: Settings;
}

/**
 * Binds `spell` to `code`. Reserved keys are rejected (settings returned unchanged).
 * If another spell already uses `code`, the two spells swap keys, so no key is bound twice.
 */
export function rebind(settings: Settings, spell: SpellId, code: string): RebindResult {
  if (code === "" || RESERVED_CODES.includes(code) || !SPELLS.includes(spell)) return { ok: false, settings };
  const bindings = { ...settings.bindings };
  const old = bindings[spell];
  for (const s of SPELLS) {
    if (s !== spell && bindings[s] === code) bindings[s] = old;
  }
  bindings[spell] = code;
  return { ok: true, settings: { ...settings, bindings } };
}
