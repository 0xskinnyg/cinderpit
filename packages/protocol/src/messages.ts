import { z } from "zod";

// z.number() already rejects NaN; .finite() also rejects Infinity.
const num = z.number().finite();
const int = z.number().int().finite();
const spell = z.enum(["fireball", "lightning", "meteor", "blink", "boomerang", "gravity", "reflect", "scourge"]);
/** Must equal ITEM_IDS in @cinderpit/sim (checked by a test in apps/server). */
export const ITEM_IDS_WIRE = ["armour", "boots", "ring", "scourge"] as const;
const item = z.enum(ITEM_IDS_WIRE);
/** Must equal SPELL_MODES in @cinderpit/sim (checked by a test in apps/server). */
export const SPELL_MODES_WIRE = ["a", "b"] as const;
const spellMode = z.enum(SPELL_MODES_WIRE);
const vec = z.object({ x: num, y: num }).strict();

export const PlayerInfo = z.object({ id: int, name: z.string().max(32), color: int.optional(), bot: z.boolean().optional() }).strict();
export const WarlockSnap = z.object({
  id: int, x: num, y: num, vx: num, vy: num, hp: num, alive: z.boolean(),
  shield: num.optional(), stun: num.optional(), facing: num.optional(),
  cd: z.record(num).optional(),
}).strict();
export const MissileSnap = z.object({ id: int, kind: z.enum(["fireball", "boomerang", "orb"]), owner: int, x: num, y: num, vx: num, vy: num, r: num }).strict();
export const ZoneSnap = z.object({ id: int, kind: z.enum(["lightning", "meteor", "well"]), owner: int, x: num, y: num, r: num, t: num, dur: num }).strict();
export const ArenaSnap = z.object({ radius: num, target: num.optional() }).strict();
export const GameEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cast"), spell, by: int, x: num, y: num }).strict(),
  z.object({ type: z.literal("hit"), target: int, by: int, dmg: num, x: num, y: num }).strict(),
  z.object({ type: z.literal("blast"), x: num, y: num, r: num }).strict(),
  z.object({ type: z.literal("reflect"), x: num, y: num }).strict(),
  z.object({ type: z.literal("death"), id: int, by: int, lava: z.boolean() }).strict(),
  z.object({ type: z.literal("shrink"), radius: num }).strict(),
  z.object({ type: z.literal("warn"), radius: num }).strict(),
  z.object({ type: z.literal("round"), winner: int }).strict(),
  z.object({ type: z.literal("match"), winner: int }).strict(),
]);

// Solana public keys are base58 (32 to 44 chars); ed25519 signatures are 64 bytes, base64 (88 chars).
export const Base58Pubkey = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "invalid pubkey");
export const Base64Signature = z.string().regex(/^[A-Za-z0-9+/]{86}==$/, "invalid signature");

/** Bet presets in SOL, and in lamports as decimal strings (bigint is not JSON). */
export const BET_PRESETS_SOL = ["0.1", "0.5", "1", "5", "10", "25"] as const;
export const BET_PRESET_LAMPORTS = ["100000000", "500000000", "1000000000", "5000000000", "10000000000", "25000000000"] as const;
const presetLamports = z.string().refine((v) => (BET_PRESET_LAMPORTS as readonly string[]).includes(v), "not a bet preset");
const lamportsStr = z.string().regex(/^(0|[1-9][0-9]{0,18})$/, "invalid lamports");
export const BetEntry = z.object({ playerId: int, color: int, amountLamports: lamportsStr, shareBps: int.min(0).max(10000) }).strict();

/** Largest `betMs` a lobby message may carry (10 minutes). */
export const MAX_BET_MS = 600_000;

export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello"), name: z.string().min(1).max(32), token: z.string().max(128).optional() }).strict(),
  z.object({ type: z.literal("create") }).strict(),
  z.object({ type: z.literal("join"), code: z.string().min(1).max(16) }).strict(),
  z.object({ type: z.literal("quickplay") }).strict(),
  z.object({ type: z.literal("ready") }).strict(),
  z.object({ type: z.literal("setBots"), count: int.min(0).max(3) }).strict(),
  z.object({ type: z.literal("bet"), amountLamports: presetLamports }).strict(),
  z.object({
    type: z.literal("input"), seq: int.nonnegative(),
    move: vec.optional(),
    cast: z.object({ spell, x: num, y: num }).strict().optional(),
  }).strict(),
  z.object({ type: z.literal("buy"), item }).strict(),
  z.object({ type: z.literal("mode"), spell, mode: spellMode }).strict(),
  z.object({ type: z.literal("ping"), t: num }).strict(),
  z.object({ type: z.literal("authStart"), pubkey: Base58Pubkey }).strict(),
  z.object({ type: z.literal("authProve"), pubkey: Base58Pubkey, signature: Base64Signature }).strict(),
]);

export const ServerMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("welcome"), id: int, token: z.string().max(128) }).strict(),
  z.object({ type: z.literal("lobby"), code: z.string().max(16), players: z.array(PlayerInfo).max(16), host: int, bots: int.min(0).max(3),
    // Time left in a quick-play betting window; absent in private rooms.
    betMs: int.min(0).max(MAX_BET_MS).optional(),
  }).strict(),
  z.object({ type: z.literal("bets"), entries: z.array(BetEntry).max(16), poolLamports: lamportsStr }).strict(),
  z.object({ type: z.literal("start"), seed: int, cfg: z.record(num), players: z.array(PlayerInfo).max(16) }).strict(),
  z.object({
    type: z.literal("snap"), tick: int, ack: int,
    warlocks: z.array(WarlockSnap).max(16), missiles: z.array(MissileSnap).max(64), zones: z.array(ZoneSnap).max(32),
    arena: ArenaSnap,
  }).strict(),
  z.object({ type: z.literal("events"), tick: int, events: z.array(GameEventSchema).max(64) }).strict(),
  z.object({ type: z.literal("shop"), gold: num.min(0), items: z.array(item).max(ITEM_IDS_WIRE.length), secondsLeft: num.min(0) }).strict(),
  z.object({ type: z.literal("end"), winner: int }).strict(),
  z.object({ type: z.literal("pong"), t: num }).strict(),
  z.object({ type: z.literal("authNonce"), nonce: z.string().min(1).max(128), expiresAt: num }).strict(),
  z.object({ type: z.literal("authOk"), pubkey: Base58Pubkey }).strict(),
  z.object({ type: z.literal("error"), code: z.string().max(64), message: z.string().max(256) }).strict(),
]);

export const Message = z.union([ClientMessage, ServerMessage]);

export type ClientMessage = z.infer<typeof ClientMessage>;
export type ServerMessage = z.infer<typeof ServerMessage>;
export type Message = ClientMessage | ServerMessage;
