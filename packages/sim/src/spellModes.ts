import { SPELLS, type Game, type SpellId, type SpellMode } from "./types.js";

export const SPELL_MODES = ["a", "b"] as const;

export interface ModeDef { name: string; desc: string }

/**
 * Second spell modes. Only the lightning pair is implemented so far; other spells have a mode "a" only
 * and ignore "b" until their pair is added. The semantics below are a design choice (SPEC does not define them):
 * - lightning a "Strike": the existing behaviour.
 * - lightning b "Ghost": the bolt passes through fireballs (does not detonate them) and hits 20% harder.
 */
export const MODE_DEFS: Partial<Record<SpellId, Record<SpellMode, ModeDef>>> = {
  lightning: {
    a: { name: "Strike", desc: "Detonates fireballs caught in the zone." },
    b: { name: "Ghost", desc: "Passes through fireballs and hits 20% harder." },
  },
};

export const GHOST_DAMAGE_MUL = 1.2;

export function emptyModes(): Record<SpellId, SpellMode> {
  const m = {} as Record<SpellId, SpellMode>;
  for (const s of SPELLS) m[s] = "a";
  return m;
}

/**
 * Choose a mode. Returns false and changes nothing for an unknown warlock, spell or mode, for a spell that
 * has no second mode yet, or outside the shop and countdown phases.
 */
export function setMode(g: Game, id: number, spell: SpellId, mode: SpellMode): boolean {
  if (g.phase !== "shop" && g.phase !== "countdown") return false;
  const w = g.warlocks.find((x) => x.id === id);
  if (!w) return false;
  if (!(SPELLS as readonly string[]).includes(spell)) return false;
  if (!(SPELL_MODES as readonly string[]).includes(mode)) return false;
  if (!MODE_DEFS[spell]) return false;
  w.modes[spell] = mode;
  return true;
}
