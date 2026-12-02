import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CELL_ASPECT, fitFontSize, loadUiFont, UI_FONT } from "../src/font";

const root = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const css = readFileSync(root("../src/style.css"), "utf8");

describe("pixel font assets", () => {
  it("declares a local @font-face with swap", () => {
    expect(css).toMatch(/@font-face\s*{[^}]*font-family:\s*"Press Start 2P"/);
    expect(css).toMatch(/font-display:\s*swap/);
    const m = css.match(/url\("([^"]+)"\)/);
    expect(m).not.toBeNull();
    expect(m![1]!.startsWith("./")).toBe(true);
    expect(existsSync(root("../src/" + m![1]!))).toBe(true);
  });
  it("defines --font-ui with a monospace fallback matching the canvas stack", () => {
    expect(css).toMatch(/--font-ui:[^;]*monospace/);
    expect(UI_FONT.endsWith("monospace")).toBe(true);
  });
  it("references no external URL", () => {
    expect(css).not.toMatch(/https?:\/\//);
    expect(readFileSync(root("../index.html"), "utf8")).not.toMatch(/fonts\.(googleapis|gstatic)|https?:\/\/[^"']*font/i);
  });
  it("ships the licence beside the font", () => {
    expect(readFileSync(root("../src/assets/fonts/press-start-2p.OFL.txt"), "utf8")).toContain("SIL Open Font License");
  });
});

describe("loadUiFont", () => {
  it("returns false without a font set", async () => { expect(await loadUiFont(undefined)).toBe(false); });
  it("returns true when the font loads", async () => {
    const asked: string[] = [];
    expect(await loadUiFont({ load: async (f) => { asked.push(f); } })).toBe(true);
    expect(asked[0]).toContain("Press Start 2P");
  });
  it("falls back when loading rejects", async () => {
    expect(await loadUiFont({ load: () => Promise.reject(new Error("x")) })).toBe(false);
  });
});

describe("fitFontSize", () => {
  it("matches the old sizing for the 0.602 monospace ratio", () => {
    expect(fitFontSize(1204, 10000, 100, 40, 0.602)).toBe(20);
  });
  it("keeps the grid inside the window for a square-advance font", () => {
    const fs = fitFontSize(1000, 600, 100, 40, 1);
    expect(fs * 100).toBeLessThanOrEqual(1000);
    expect(Math.round(fs * CELL_ASPECT) * 40).toBeLessThanOrEqual(600 + 40);
  });
  it("never goes below 6", () => { expect(fitFontSize(10, 10, 100, 40, 1)).toBe(6); });
});
