import { describe, expect, it } from "vitest";
import { defaultSettings, rebind } from "../src/settings.js";
import { SETTINGS_KEY, loadSettings, saveSettings, type KeyValueStore } from "../src/settingsStore.js";

const fake = (): KeyValueStore & { m: Map<string, string> } => {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); } };
};

describe("settingsStore", () => {
  it("loads defaults when empty", () => {
    expect(loadSettings(fake())).toEqual(defaultSettings());
  });
  it("saves and loads", () => {
    const st = fake();
    const s = { ...rebind(defaultSettings(), "scourge", "KeyZ").settings, muted: true };
    saveSettings(st, s);
    expect(st.m.has(SETTINGS_KEY)).toBe(true);
    expect(loadSettings(st)).toEqual(s);
  });
  it("survives a throwing store", () => {
    const bad: KeyValueStore = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(loadSettings(bad)).toEqual(defaultSettings());
    expect(() => saveSettings(bad, defaultSettings())).not.toThrow();
  });
  it("recovers from corrupt stored data", () => {
    const st = fake();
    st.m.set(SETTINGS_KEY, "{oops");
    expect(loadSettings(st)).toEqual(defaultSettings());
  });
});
