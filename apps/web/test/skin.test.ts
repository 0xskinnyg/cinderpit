import { describe, expect, it } from "vitest";
import { DEFAULT_SKIN, SKINS, SKIN_KEY, loadSkin, saveSkin } from "../src/skin";
import type { NameStorage } from "../src/playerName";

const fake = (): NameStorage & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
};

describe("skin", () => {
  it("defaults, saves and loads", () => {
    const s = fake();
    expect(loadSkin(s)).toBe(DEFAULT_SKIN);
    expect(saveSkin(s, SKINS[2])).toBe(SKINS[2]);
    expect(s.m.get(SKIN_KEY)).toBe(SKINS[2]);
    expect(loadSkin(s)).toBe(SKINS[2]);
  });
  it("rejects unknown skins", () => {
    const s = fake();
    expect(saveSkin(s, "nope")).toBe(DEFAULT_SKIN);
    s.m.set(SKIN_KEY, "bogus");
    expect(loadSkin(s)).toBe(DEFAULT_SKIN);
  });
  it("survives throwing storage", () => {
    const bad: NameStorage = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadSkin(bad)).toBe(DEFAULT_SKIN);
    expect(saveSkin(bad, SKINS[1])).toBe(SKINS[1]);
  });
});
