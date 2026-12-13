import { z } from "zod";

export interface ServerConfig {
  port: number;
  maxRooms: number;
  allowedOrigins: string[];
  /** Wagered room stake limits, in lamports. */
  minStakeLamports: bigint;
  maxStakeLamports: bigint;
  /** Directory for finished-match records; unset disables recording. */
  replayDir?: string;
  /** On-chain settlement; both values come from the environment, or neither is set. */
  chain?: { rpcUrl: string; authorityKey: string };
  /** Abuse limits; see limits.ts. */
  maxMsgsPerSec: number;
  maxViolations: number;
  maxMsgBytes: number;
  maxConnPerIp: number;
  idleLobbyMs: number;
  emptyRoomMs: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const intString = (name: string) =>
  z.string().regex(/^\d+$/, `${name} must be a non-negative integer`).transform(Number);

const lamportsString = (name: string) =>
  z
    .string()
    .regex(/^\d+$/, `${name} must be a positive integer`)
    .transform((v) => BigInt(v))
    .refine((n) => n > 0n && n <= BigInt(Number.MAX_SAFE_INTEGER), `${name} must be a positive integer`);

const positiveInt = (name: string, dflt: string) =>
  intString(name)
    .refine((n) => n >= 1 && Number.isSafeInteger(n), `${name} must be a positive integer`)
    .default(dflt as never);

const EnvSchema = z.object({
  PORT: intString("PORT")
    .refine((n) => n <= 65535, "PORT must be between 0 and 65535")
    .default("8080" as never),
  MAX_ROOMS: intString("MAX_ROOMS")
    .refine((n) => n >= 1, "MAX_ROOMS must be a positive integer")
    .default("100" as never),
  ALLOWED_ORIGINS: z.string().default(""),
  MIN_STAKE_LAMPORTS: lamportsString("MIN_STAKE_LAMPORTS").default("10000000"),
  MAX_STAKE_LAMPORTS: lamportsString("MAX_STAKE_LAMPORTS").default("1000000000"),
  MAX_MSGS_PER_SEC: positiveInt("MAX_MSGS_PER_SEC", "60"),
  MAX_VIOLATIONS: positiveInt("MAX_VIOLATIONS", "3"),
  MAX_MSG_BYTES: positiveInt("MAX_MSG_BYTES", "4096"),
  MAX_CONN_PER_IP: positiveInt("MAX_CONN_PER_IP", "10"),
  IDLE_LOBBY_MS: positiveInt("IDLE_LOBBY_MS", "600000"),
  EMPTY_ROOM_MS: positiveInt("EMPTY_ROOM_MS", "60000"),
  REPLAY_DIR: z.string().trim().min(1, "REPLAY_DIR must not be empty").optional(),
  SOLANA_RPC_URL: z.string().trim().min(1, "SOLANA_RPC_URL must not be empty").optional(),
  AUTHORITY_KEY: z.string().trim().min(1, "AUTHORITY_KEY must not be empty").optional(),
}).refine((e) => (e.SOLANA_RPC_URL === undefined) === (e.AUTHORITY_KEY === undefined), {
  path: ["AUTHORITY_KEY"],
  message: "SOLANA_RPC_URL and AUTHORITY_KEY must be set together or not at all",
}).refine((e) => e.MAX_STAKE_LAMPORTS >= e.MIN_STAKE_LAMPORTS, {
  path: ["MAX_STAKE_LAMPORTS"],
  message: "MAX_STAKE_LAMPORTS must be at least MIN_STAKE_LAMPORTS",
});

/** Parses and validates the environment. Never reads process.env; pass it in. Throws ConfigError. */
export function parseConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const r = EnvSchema.safeParse({
    PORT: env.PORT,
    MAX_ROOMS: env.MAX_ROOMS,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
    MIN_STAKE_LAMPORTS: env.MIN_STAKE_LAMPORTS,
    MAX_STAKE_LAMPORTS: env.MAX_STAKE_LAMPORTS,
    REPLAY_DIR: env.REPLAY_DIR,
    SOLANA_RPC_URL: env.SOLANA_RPC_URL,
    AUTHORITY_KEY: env.AUTHORITY_KEY,
    MAX_MSGS_PER_SEC: env.MAX_MSGS_PER_SEC,
    MAX_VIOLATIONS: env.MAX_VIOLATIONS,
    MAX_MSG_BYTES: env.MAX_MSG_BYTES,
    MAX_CONN_PER_IP: env.MAX_CONN_PER_IP,
    IDLE_LOBBY_MS: env.IDLE_LOBBY_MS,
    EMPTY_ROOM_MS: env.EMPTY_ROOM_MS,
  });
  if (!r.success) {
    const lines = r.error.issues.map((i) => `${i.path.join(".") || "env"}: ${i.message}`);
    throw new ConfigError(`Invalid server configuration:\n  ${lines.join("\n  ")}`);
  }
  return {
    port: r.data.PORT,
    maxRooms: r.data.MAX_ROOMS,
    allowedOrigins: r.data.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0),
    minStakeLamports: r.data.MIN_STAKE_LAMPORTS,
    maxStakeLamports: r.data.MAX_STAKE_LAMPORTS,
    maxMsgsPerSec: r.data.MAX_MSGS_PER_SEC,
    maxViolations: r.data.MAX_VIOLATIONS,
    maxMsgBytes: r.data.MAX_MSG_BYTES,
    maxConnPerIp: r.data.MAX_CONN_PER_IP,
    idleLobbyMs: r.data.IDLE_LOBBY_MS,
    emptyRoomMs: r.data.EMPTY_ROOM_MS,
    ...(r.data.REPLAY_DIR !== undefined ? { replayDir: r.data.REPLAY_DIR } : {}),
    ...(r.data.SOLANA_RPC_URL !== undefined && r.data.AUTHORITY_KEY !== undefined
      ? { chain: { rpcUrl: r.data.SOLANA_RPC_URL, authorityKey: r.data.AUTHORITY_KEY } }
      : {}),
  };
}
