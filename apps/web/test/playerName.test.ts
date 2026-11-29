import { describe, expect, it } from "vitest";
import { DEFAULT_NAME, NAME_KEY, NAME_MAX, loadName, sanitizeName, saveName } from "../src/playerName";
import type { NameStorage } from "../src/playerName";

const fake = (): NameStorage & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
};

describe("playerName", () => {
  it("sanitises: trims, collapses, caps, falls back", () => {
    expect(sanitizeName("  Ann   Lee ")).toBe("Ann Lee");
    expect(sanitizeName("x".repeat(100))).toHaveLength(NAME_MAX);
    expect(sanitizeName("   ")).toBe(DEFAULT_NAME);
    expect(sanitizeName(null)).toBe(DEFAULT_NAME);
  });
  it("saves and loads", () => {
    const s = fake();
    expect(loadName(s)).toBe(DEFAULT_NAME);
    expect(saveName(s, "  Bob ")).toBe("Bob");
    expect(s.m.get(NAME_KEY)).toBe("Bob");
    expect(loadName(s)).toBe("Bob");
  });
  it("survives throwing storage", () => {
    const bad: NameStorage = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadName(bad)).toBe(DEFAULT_NAME);
    expect(saveName(bad, "Zed")).toBe("Zed");
  });
});
