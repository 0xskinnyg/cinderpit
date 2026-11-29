import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = (f: string) => readFileSync(fileURLToPath(new URL(`../../../${f}`, import.meta.url)), "utf8");

describe("deploy files", () => {
  it("fly.toml health-checks /healthz on the port the image exposes", () => {
    const fly = root("fly.toml");
    expect(fly).toMatch(/path\s*=\s*"\/healthz"/);
    expect(fly).toMatch(/internal_port\s*=\s*8080/);
    expect(root("Dockerfile")).toMatch(/EXPOSE 8080/);
  });
  it("the image runs as a non-root user", () => {
    const users = [...root("Dockerfile").matchAll(/^USER\s+(\S+)/gm)].map((m) => m[1]);
    expect(users.length).toBeGreaterThan(0);
    expect(users.at(-1)).not.toMatch(/^(root|0)$/);
  });
  it("keeps keypairs and env files out of the build context", () => {
    const ignore = root(".dockerignore");
    for (const p of ["node_modules", ".git", "*-keypair.json", ".env"]) expect(ignore).toContain(p);
  });
  it("the deploy command fits the pinned pnpm major (9: no --legacy)", () => {
    const d = root("Dockerfile");
    const major = Number(/pnpm@(\d+)\./.exec(d)?.[1]);
    expect(major).toBe(9);
    expect(d).not.toContain("--legacy");
    expect(d).toContain("pnpm --filter @cinderpit/server deploy --prod /out/server");
  });
  it("fly.toml holds no secrets", () => {
    expect(root("fly.toml")).not.toMatch(/keypair|secret_key|private_key|password|token\s*=/i);
  });
});
