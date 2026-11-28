import { z } from "zod";

export interface ServerConfig {
  port: number;
  maxRooms: number;
  allowedOrigins: string[];
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const intString = (name: string) =>
  z.string().regex(/^\d+$/, `${name} must be a non-negative integer`).transform(Number);

const EnvSchema = z.object({
  PORT: intString("PORT")
    .refine((n) => n <= 65535, "PORT must be between 0 and 65535")
    .default("8080" as never),
  MAX_ROOMS: intString("MAX_ROOMS")
    .refine((n) => n >= 1, "MAX_ROOMS must be a positive integer")
    .default("100" as never),
  ALLOWED_ORIGINS: z.string().default(""),
});

/** Parses and validates the environment. Never reads process.env; pass it in. Throws ConfigError. */
export function parseConfig(env: Readonly<Record<string, string | undefined>>): ServerConfig {
  const r = EnvSchema.safeParse({
    PORT: env.PORT,
    MAX_ROOMS: env.MAX_ROOMS,
    ALLOWED_ORIGINS: env.ALLOWED_ORIGINS,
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
  };
}
