// Pure shop model: turns the server's `shop` message into what the screen shows, and builds `buy`.
import { ITEM_DEFS, ITEM_IDS, MODE_DEFS, SPELLS, type ItemId, type SpellId, type SpellMode } from "@cinderpit/sim";
import type { ClientMessage } from "@cinderpit/protocol";

export interface ShopState { gold: number; items: readonly string[]; secondsLeft: number }
export interface ShopRow { id: ItemId; cost: number; owned: boolean; affordable: boolean }

export const SHOP_LABELS: Record<ItemId, string> = { armour: "ARMOUR", boots: "BOOTS", ring: "RING", scourge: "SCOURGE" };
export const SHOP_BLURBS: Record<ItemId, string> = {
  armour: "take less damage", boots: "move faster", ring: "spells recharge faster", scourge: "ultimate on F",
};

/** One row per item in a stable order. A row is buyable only when not owned and affordable. */
export function shopRows(s: ShopState): ShopRow[] {
  return ITEM_IDS.map((id) => {
    const cost = ITEM_DEFS[id].cost;
    const owned = s.items.includes(id);
    return { id, cost, owned, affordable: !owned && s.gold >= cost };
  });
}

/** "SHOP CLOSES IN 12s"; whole seconds rounded up, never negative. */
export function countdownText(secondsLeft: number): string {
  return `SHOP CLOSES IN ${Math.max(0, Math.ceil(secondsLeft))}s`;
}

export const shopOpen = (s: ShopState | null): s is ShopState => s !== null && s.secondsLeft > 0;

/** The `buy` message for item slot `index` (0-based), or null when the slot is unknown, owned or too dear. */
export function buyMessage(s: ShopState, index: number): ClientMessage | null {
  const row = shopRows(s)[index];
  return row && row.affordable ? { type: "buy", item: row.id } : null;
}

/** "GOLD 12  ARMOUR BOOTS" style line for the HUD. */
export function goldLine(gold: number, items: readonly string[]): string {
  const owned = items.length ? items.map((i) => SHOP_LABELS[i as ItemId] ?? i.toUpperCase()).join(" ") : "no items";
  return `GOLD ${gold}  ${owned}`;
}

export interface ModeRow { spell: SpellId; mode: SpellMode; a: string; b: string }

/** One row per spell that has a second mode, in SPELLS order, with the current mode and both labels. */
export function modeRows(modes: Partial<Record<SpellId, SpellMode>>): ModeRow[] {
  const rows: ModeRow[] = [];
  for (const spell of SPELLS) {
    const d = MODE_DEFS[spell];
    if (d) rows.push({ spell, mode: modes[spell] === "b" ? "b" : "a", a: d.a.name, b: d.b.name });
  }
  return rows;
}

/** HUD name for a spell: the active mode's name if the spell has modes, else `baseName`; cut to `maxLen` if given. */
export function spellLabel(spell: SpellId, modes: Partial<Record<SpellId, SpellMode>>, baseName: string, maxLen = Infinity): string {
  const row = modeRows(modes).find((r) => r.spell === spell);
  const name = row ? (row.mode === "b" ? row.b : row.a) : baseName;
  return name.slice(0, Math.max(0, maxLen));
}

/** The `mode` message choosing `mode` for `spell`, or null for a spell without modes or a mode already chosen. */
export function modeMessage(modes: Partial<Record<SpellId, SpellMode>>, spell: string, mode: SpellMode): ClientMessage | null {
  const row = modeRows(modes).find((r) => r.spell === spell);
  return row && row.mode !== mode ? { type: "mode", spell: row.spell, mode } : null;
}
