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
  REPLAY_DIR: z.string().trim().min(1, "REPLAY_DIR must not be empty").optional(),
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
    ...(r.data.REPLAY_DIR !== undefined ? { replayDir: r.data.REPLAY_DIR } : {}),
  };
}
