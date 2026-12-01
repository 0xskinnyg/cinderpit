import { SPELL_DEFS, SPELLS, type SpellId } from "@cinderpit/sim";

/** Lower-case hotkey letter to spell, built from the sim's spell table. */
export const KEYS: Record<string, SpellId> = {};
for (const s of SPELLS) KEYS[SPELL_DEFS[s].key.toLowerCase()] = s;

/**
 * Spell for a key press. `code` is KeyboardEvent.code, `key` is KeyboardEvent.key.
 * With `bindings` (spell to code) those are used; without, the default hotkeys.
 */
export function spellForKey(code: string, key: string, bindings?: Record<SpellId, string>): SpellId | undefined {
  if (bindings) {
    const c = code !== "" ? code : key.length === 1 ? `Key${key.toUpperCase()}` : "";
    return c === "" ? undefined : SPELLS.find((s) => bindings[s] === c);
  }
  return code.startsWith("Key") ? KEYS[code.slice(3).toLowerCase()] : KEYS[key.toLowerCase()];
}
