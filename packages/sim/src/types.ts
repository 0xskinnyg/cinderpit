import type { ItemId } from "./items.js";

export const SPELLS = ["fireball", "lightning", "meteor", "blink", "boomerang", "gravity", "reflect", "scourge"] as const;
export type SpellId = (typeof SPELLS)[number];

export interface Vec { x: number; y: number }

export interface Input { move?: Vec; cast?: { spell: SpellId; x: number; y: number } }

export interface Config {
  seed: number;
  dt: number;
  moveSpeed: number;
  bodyRadius: number;
  maxHp: number;
  kb: number;
  friction: number;
  lavaDps: number;
  shrinkBase: number;
  shrinkSpeed: number;
  minRadius: number;
  cooldownScale: number;
  countdown: number;
  winsToMatch: number;
  /** Static pillars per round, placed from the seed. 0 disables them. */
  pillarCount: number;
  pillarRadius: number;
  /** Ice patches per round, placed from the seed. 0 disables them. */
  iceCount: number;
  iceRadius: number;
  /** Platforms per round: standing on one is safe from lava. 0 disables them. */
  platformCount: number;
  platformRadius: number;
  /** Map id (index into MAPS). Travels in the numeric cfg of `start`; 0 is the original layout. */
  map: number;
}

export interface Pillar { x: number; y: number; r: number }

export interface Terrain { kind: "ice" | "platform"; x: number; y: number; r: number }

export interface SpellDef { key: string; cd: number; range: number }

export interface Warlock {
  id: number; name: string; color: number; bot: boolean;
  x: number; y: number; vx: number; vy: number;
  dest: Vec | null;
  hp: number; taken: number; alive: boolean;
  cd: Record<SpellId, number>;
  levels: Record<SpellId, number>;
  modes: Record<SpellId, SpellMode>;
  shield: number; stun: number; silence: number; immortal: number;
  lastHitBy: number; lastHitTick: number;
  facing: number;
  wins: number; kills: number;
  gold: number; items: ItemId[];
}

export type MissileKind = "fireball" | "boomerang" | "orb";
export interface Missile {
  id: number; kind: MissileKind; owner: number;
  x: number; y: number; vx: number; vy: number;
  r: number; dmg: number; life: number;
  tx: number; ty: number; returning: boolean; hitDone: boolean;
}

export type ZoneKind = "lightning" | "meteor" | "well";
export interface Zone { id: number; kind: ZoneKind; owner: number; x: number; y: number; r: number; t: number; dur: number }

export type GameEvent =
  | { type: "cast"; spell: SpellId; by: number; x: number; y: number }
  | { type: "hit"; target: number; by: number; dmg: number; x: number; y: number }
  | { type: "blast"; x: number; y: number; r: number }
  | { type: "reflect"; x: number; y: number }
  | { type: "death"; id: number; by: number; lava: boolean }
  | { type: "shrink"; radius: number }
  | { type: "warn"; radius: number }
  | { type: "round"; winner: number }
  | { type: "match"; winner: number };

export type SpellMode = "a" | "b";

export type Phase = "countdown" | "fight" | "over" | "shop";

export interface Game {
  cfg: Config;
  tick: number;
  rng: number;
  phase: Phase;
  phaseT: number;
  round: number;
  winner: number;
  matchWinner: number;
  radius: number;
  target: number;
  shrinkT: number;
  warned: boolean;
  startPlayers: number;
  nextId: number;
  warlocks: Warlock[];
  missiles: Missile[];
  zones: Zone[];
  /** Fixed for the round and derived from seed + round, so they are not in the snapshot. */
  pillars: Pillar[];
  /** Fixed for the round and derived from seed + round, like pillars, so not in the snapshot. */
  terrain: Terrain[];
  events: GameEvent[];
}

/**
 * Compact wire snapshot (tuples, to stay under 2 KB for 6 warlocks and 20 missiles).
 * warlock: [id, x, y, vx, vy, hp, alive 0|1, shield, stun, facing, wins, kills, ...cd in SPELLS order]
 * missile: [id, kind index, owner, x, y, vx, vy, r]
 * zone:    [id, kind index, owner, x, y, r, t, dur]
 */
export interface Snapshot {
  tick: number;
  phase: number;
  phaseT: number;
  round: number;
  winner: number;
  matchWinner: number;
  radius: number;
  target: number;
  warlocks: number[][];
  missiles: number[][];
  zones: number[][];
}
