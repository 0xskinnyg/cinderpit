import { Rng } from "./rng.js";
import { SPELLS, type Game, type SpellId, type SpellMode } from "./types.js";

export const SPELL_MODES = ["a", "b"] as const;

export interface ModeDef { name: string; desc: string }

/**
 * Second spell modes. Only the lightning pair is implemented so far; other spells have a mode "a" only
 * and ignore "b" until their pair is added. The semantics below are a design choice (SPEC does not define them):
 * - lightning a "Strike": the existing behaviour.
 * - lightning b "Ghost": the bolt passes through fireballs (does not detonate them) and hits 20% harder.
 * - boomerang a "Bounce": the existing behaviour.
 * - boomerang b "Recharge": when the boomerang returns to its owner, RECHARGE_REFUND seconds come off its cooldown.
 * - gravity (dark matter) a "Entangle": the existing behaviour, the well pulls and wears down foes inside it.
 * - gravity b "Silence": the well does not pull or hurt; foes inside it cannot cast, for SILENCE_SECONDS after they
 *   last touched it. Missiles are still bent by the well.
 * SPEC names no Entangle/Silence spell, so the pair is attached to gravity.
 * - fireball a "Link": the existing behaviour.
 * - fireball b "Hook": a fireball that hits a foe also yanks them HOOK_PULL units toward the caster (never closer
 *   than touching distance, and not at all if the caster is dead). SPEC names no Link/Hook spell, so the pair is
 *   attached to fireball.
 */
export const MODE_DEFS: Partial<Record<SpellId, Record<SpellMode, ModeDef>>> = {
  boomerang: {
    a: { name: "Bounce", desc: "Flies out and bounces back to you." },
    b: { name: "Recharge", desc: "Catching it returns 8s of cooldown." },
  },
  fireball: {
    a: { name: "Link", desc: "A plain fireball." },
    b: { name: "Hook", desc: "Hits drag the foe toward you." },
  },
  gravity: {
    a: { name: "Entangle", desc: "Pulls foes and missiles in and wears foes down." },
    b: { name: "Silence", desc: "Foes in the well cannot cast." },
  },
  lightning: {
    a: { name: "Strike", desc: "Detonates fireballs caught in the zone." },
    b: { name: "Ghost", desc: "Passes through fireballs and hits 20% harder." },
  },
};

export const GHOST_DAMAGE_MUL = 1.2;
/** Seconds taken off the boomerang cooldown when a Recharge boomerang is caught. */
export const RECHARGE_REFUND = 8;

/** Distance a Hook fireball drags its target toward the caster. */
export const HOOK_PULL = 2.5;

/** Seconds a warlock stays silenced after last being inside a Silence well. */
export const SILENCE_SECONDS = 1.5;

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

/**
 * The modes a bot picks for a match: one coin flip per spell that has a second mode, from its own stream
 * seeded by (seed, id). Pure, so a replay of the match reproduces the same choice.
 */
export function botModes(seed: number, id: number): Record<SpellId, SpellMode> {
  const r = new Rng(((seed ^ (id * 2654435761)) ^ 0x9e3779b9) >>> 0);
  const m = emptyModes();
  for (const s of SPELLS) if (MODE_DEFS[s]) m[s] = r.next() < 0.5 ? "a" : "b";
  return m;
}
