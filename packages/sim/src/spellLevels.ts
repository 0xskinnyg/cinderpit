import { SPELLS, type Game, type SpellId } from "./types.js";

export const MAX_SPELL_LEVEL = 6;

export interface SpellLevel { dmgMul: number; cdMul: number }

/**
 * Per-level multipliers on base damage and base cooldown. Level 1 is the base value (exactly 1, so the
 * old behaviour is unchanged). The real "map tables" are not in the repo: this is a simple documented
 * curve (+10% damage, -6% cooldown per level) and can be tuned here, as data only.
 * Spells that deal no damage keep dmgMul at 1.
 */
const DMG_STEPS = [1, 1.1, 1.2, 1.3, 1.4, 1.5];
const CD_STEPS = [1, 0.94, 0.88, 0.82, 0.76, 0.7];

function curve(dealsDamage: boolean): SpellLevel[] {
  return DMG_STEPS.map((d, i) => ({ dmgMul: dealsDamage ? d : 1, cdMul: CD_STEPS[i]! }));
}

export const SPELL_LEVELS: Record<SpellId, SpellLevel[]> = {
  fireball: curve(true),
  lightning: curve(true),
  meteor: curve(true),
  blink: curve(false),
  boomerang: curve(true),
  gravity: curve(false),
  reflect: curve(false),
  /** Ultimate: levels stay at 1 until the shop sells them. */
  scourge: curve(false),
};

/** Clamp to an integer 1..6. NaN, non-numbers and out-of-range values become 1. */
export function normalizeLevel(level: unknown): number {
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > MAX_SPELL_LEVEL) return 1;
  return level;
}

function row(spell: SpellId, level: unknown): SpellLevel {
  const table = SPELL_LEVELS[spell];
  return table ? table[normalizeLevel(level) - 1]! : { dmgMul: 1, cdMul: 1 };
}

export function spellDamage(spell: SpellId, base: number, level: unknown): number {
  return base * row(spell, level).dmgMul;
}

export function spellCooldown(spell: SpellId, base: number, level: unknown): number {
  return base * row(spell, level).cdMul;
}

export function emptyLevels(): Record<SpellId, number> {
  const l = {} as Record<SpellId, number>;
  for (const s of SPELLS) l[s] = 1;
  return l;
}

/** Set a spell level. Returns false and changes nothing for an unknown warlock or spell or a level outside 1..6. */
export function setSpellLevel(g: Game, id: number, spell: SpellId, level: number): boolean {
  const w = g.warlocks.find((x) => x.id === id);
  if (!w) return false;
  if (!(SPELLS as readonly string[]).includes(spell)) return false;
  if (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > MAX_SPELL_LEVEL) return false;
  w.levels[spell] = level;
  return true;
}
