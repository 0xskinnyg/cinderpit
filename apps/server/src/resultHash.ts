import { createHash } from "node:crypto";

export interface ResultHashInput {
  seed: number;
  cfg: unknown;
  inputs: unknown;
}

/**
 * Canonical encoding (stable; the O12 replay check depends on it):
 * JSON with object keys sorted lexicographically at every depth, array order
 * kept, no whitespace. `undefined` object members are dropped. Non-finite
 * numbers throw. The hash is the lowercase hex sha256 of the UTF-8 text of
 * `{"cfg":...,"inputs":...,"seed":...}`.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "number":
      if (!Number.isFinite(value)) throw new Error("canonicalJson: non-finite number");
      return JSON.stringify(value);
    case "string":
    case "boolean":
      return JSON.stringify(value);
    case "object": {
      if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
      const obj = value as Record<string, unknown>;
      const parts = Object.keys(obj)
        .filter((k) => obj[k] !== undefined)
        .sort()
        .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
      return `{${parts.join(",")}}`;
    }
    default:
      throw new Error(`canonicalJson: unsupported ${typeof value}`);
  }
}

export function resultHash(input: ResultHashInput): string {
  const text = canonicalJson({ seed: input.seed, cfg: input.cfg, inputs: input.inputs });
  return createHash("sha256").update(text, "utf8").digest("hex");
}
