import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(__dirname, "..");
const viteOut = resolve(root, "apps/web", "dist"); // vite default build.outDir, see vite.config.ts

function load(dir: string) {
  return JSON.parse(readFileSync(resolve(root, dir, "vercel.json"), "utf8"));
}

describe("vercel.json", () => {
  for (const dir of [".", "apps/web"]) {
    it(`${dir}: outputDirectory resolves to the vite output`, () => {
      expect(resolve(root, dir, load(dir).outputDirectory)).toBe(viteOut);
    });
    it(`${dir}: builds from the repo root and caches assets as immutable`, () => {
      const cfg = load(dir);
      expect(cfg.buildCommand).toMatch(/pnpm build$/);
      expect(cfg.installCommand).toMatch(/pnpm install --frozen-lockfile$/);
      expect(JSON.stringify(cfg.headers)).toContain("immutable");
    });
  }
  it("vite config does not override outDir", () => {
    expect(readFileSync(resolve(root, "apps/web/vite.config.ts"), "utf8")).not.toMatch(/outDir/);
  });
});
