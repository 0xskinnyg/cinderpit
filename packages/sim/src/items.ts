import type { Warlock } from "./types.js";

export const ITEM_IDS = ["armour", "boots", "ring", "scourge"] as const;
export type ItemId = (typeof ITEM_IDS)[number];

export const START_GOLD = 20;
export const GOLD_PER_ROUND = 10;
export const SHOP_FIRST_SECONDS = 40;
export const SHOP_NEXT_SECONDS = 30;

/** Effect values are tuning guesses; SPEC gives none. */
export const ARMOUR_DAMAGE_MUL = 0.85;
export const BOOTS_SPEED_MUL = 1.15;
export const RING_COOLDOWN_MUL = 0.9;

export interface ItemDef { cost: number }

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  armour: { cost: 15 },
  boots: { cost: 10 },
  ring: { cost: 12 },
  /** The Scourge ultimate (F). Owning it is not yet required to cast it. */
  scourge: { cost: 25 },
};

export type BuyResult =
  | { ok: true; gold: number }
  | { ok: false; reason: "unknown_item" | "already_owned" | "not_enough_gold" };

export function isItemId(id: string): id is ItemId {
  return (ITEM_IDS as readonly string[]).includes(id);
}

export function hasItem(w: Pick<Warlock, "items">, id: ItemId): boolean {
  return w.items.includes(id);
}

/** Buy one item for a player. Mutates `gold` and `items` on success only. No I/O. */
export function buy(w: Pick<Warlock, "gold" | "items">, itemId: string): BuyResult {
  if (!isItemId(itemId)) return { ok: false, reason: "unknown_item" };
  if (w.items.includes(itemId)) return { ok: false, reason: "already_owned" };
  const cost = ITEM_DEFS[itemId].cost;
  if (w.gold < cost) return { ok: false, reason: "not_enough_gold" };
  w.gold -= cost;
  w.items.push(itemId);
  return { ok: true, gold: w.gold };
}
