// Pure shop model: turns the server's `shop` message into what the screen shows, and builds `buy`.
import { ITEM_DEFS, ITEM_IDS, type ItemId } from "@cinderpit/sim";
import type { ClientMessage } from "@cinderpit/protocol";

export interface ShopState { gold: number; items: readonly string[]; secondsLeft: number }
export interface ShopRow { id: ItemId; cost: number; owned: boolean; affordable: boolean }

export const SHOP_LABELS: Record<ItemId, string> = { armour: "ARMOUR", boots: "BOOTS", ring: "RING" };
export const SHOP_BLURBS: Record<ItemId, string> = {
  armour: "take less damage", boots: "move faster", ring: "spells recharge faster",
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
