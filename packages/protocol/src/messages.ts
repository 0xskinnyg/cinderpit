import { z } from "zod";

// z.number() already rejects NaN; .finite() also rejects Infinity.
const num = z.number().finite();
const int = z.number().int().finite();
const spell = z.enum(["fireball", "lightning", "meteor", "blink", "boomerang", "gravity", "reflect"]);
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

export const ClientMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello"), name: z.string().min(1).max(32), token: z.string().max(128).optional() }).strict(),
  z.object({ type: z.literal("create") }).strict(),
  z.object({ type: z.literal("join"), code: z.string().min(1).max(16) }).strict(),
  z.object({ type: z.literal("quickplay") }).strict(),
  z.object({ type: z.literal("ready") }).strict(),
  z.object({
    type: z.literal("input"), seq: int.nonnegative(),
    move: vec.optional(),
    cast: z.object({ spell, x: num, y: num }).strict().optional(),
  }).strict(),
  z.object({ type: z.literal("ping"), t: num }).strict(),
  z.object({ type: z.literal("authStart"), pubkey: Base58Pubkey }).strict(),
  z.object({ type: z.literal("authProve"), pubkey: Base58Pubkey, signature: Base64Signature }).strict(),
]);

export const ServerMessage = z.discriminatedUnion("type", [
  z.object({ type: z.literal("welcome"), id: int, token: z.string().max(128) }).strict(),
  z.object({ type: z.literal("lobby"), code: z.string().max(16), players: z.array(PlayerInfo).max(16), host: int }).strict(),
  z.object({ type: z.literal("start"), seed: int, cfg: z.record(num), players: z.array(PlayerInfo).max(16) }).strict(),
  z.object({
    type: z.literal("snap"), tick: int, ack: int,
    warlocks: z.array(WarlockSnap).max(16), missiles: z.array(MissileSnap).max(64), zones: z.array(ZoneSnap).max(32),
    arena: ArenaSnap,
  }).strict(),
  z.object({ type: z.literal("events"), tick: int, events: z.array(GameEventSchema).max(64) }).strict(),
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
