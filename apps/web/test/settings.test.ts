import { describe, expect, it } from "vitest";
import { SPELLS, type SpellId } from "@cinderpit/sim";
import { defaultSettings, parseSettings, rebind, serializeSettings } from "../src/settings.js";

describe("settings", () => {
  it("defaults have a unique code per spell", () => {
    const d = defaultSettings();
    expect(new Set(SPELLS.map((s) => d.bindings[s])).size).toBe(SPELLS.length);
  });
  it("round-trips", () => {
    const d = rebind(defaultSettings(), "scourge", "KeyZ").settings;
    const s = { ...d, masterVolume: 0.3, muted: true };
    expect(parseSettings(serializeSettings(s))).toEqual(s);
  });
  it("clamps volumes", () => {
    const s = parseSettings(JSON.stringify({ masterVolume: 5, sfxVolume: -2 }));
    expect(s.masterVolume).toBe(1);
    expect(s.sfxVolume).toBe(0);
  });
  it("falls back on non-numeric volumes and bad muted", () => {
    const s = parseSettings(JSON.stringify({ masterVolume: "x", sfxVolume: null, muted: "yes" }));
    expect(s).toEqual(defaultSettings());
  });
  it("falls back to defaults on bad json, null and non-objects", () => {
    for (const j of ["{", "", null, undefined, "[]", "3", "null"]) expect(parseSettings(j)).toEqual(defaultSettings());
  });
  it("drops unknown spells", () => {
    const s = parseSettings(JSON.stringify({ bindings: { nope: "KeyQ" } }));
    expect(s).toEqual(defaultSettings());
    expect(Object.keys(s.bindings).sort()).toEqual([...SPELLS].sort());
  });
  it("ignores reserved, empty and non-string codes", () => {
    const s = parseSettings(JSON.stringify({ bindings: { scourge: "Escape", [SPELLS[1]!]: "", [SPELLS[2]!]: 5 } }));
    expect(s).toEqual(defaultSettings());
  });
  it("falls back to default bindings when stored ones collide", () => {
    const d = defaultSettings();
    const s = parseSettings(JSON.stringify({ bindings: { [SPELLS[0]!]: d.bindings[SPELLS[1]!] } }));
    expect(s.bindings).toEqual(d.bindings);
  });
  it("accepts a valid stored rebind", () => {
    const s = parseSettings(JSON.stringify({ bindings: { scourge: "KeyZ" } }));
    expect(s.bindings.scourge).toBe("KeyZ");
  });
  it("rebinds to a free key", () => {
    const r = rebind(defaultSettings(), "scourge", "KeyZ");
    expect(r.ok).toBe(true);
    expect(r.settings.bindings.scourge).toBe("KeyZ");
  });
  it("swaps when the key is taken", () => {
    const d = defaultSettings();
    const [a, b] = [SPELLS[0]!, SPELLS[1]!];
    const r = rebind(d, a, d.bindings[b]);
    expect(r.settings.bindings[a]).toBe(d.bindings[b]);
    expect(r.settings.bindings[b]).toBe(d.bindings[a]);
    expect(new Set(SPELLS.map((s) => r.settings.bindings[s])).size).toBe(SPELLS.length);
  });
  it("rejects reserved keys and empty codes", () => {
    const d = defaultSettings();
    for (const c of ["Escape", "Enter", ""]) {
      const r = rebind(d, "scourge", c);
      expect(r.ok).toBe(false);
      expect(r.settings).toBe(d);
    }
  });
  it("does not mutate its input", () => {
    const d = defaultSettings();
    const before = JSON.stringify(d);
    rebind(d, "scourge", "KeyZ");
    expect(JSON.stringify(d)).toBe(before);
  });
  it("rejects an unknown spell and returns the same object", () => {
    const d = defaultSettings();
    const r = rebind(d, "nope" as SpellId, "KeyZ");
    expect(r.ok).toBe(false);
    expect(r.settings).toBe(d);
  });
  it("falls back to defaults when bindings is an array or a number", () => {
    expect(parseSettings(JSON.stringify({ bindings: [] }))).toEqual(defaultSettings());
    expect(parseSettings(JSON.stringify({ bindings: 5 }))).toEqual(defaultSettings());
  });
});

describe("theme setting", () => {
  it("defaults to ember", () => { expect(defaultSettings().theme).toBe("ember"); });
  it("keeps a valid stored theme", () => { expect(parseSettings(JSON.stringify({ theme: "void" })).theme).toBe("void"); });
  it("falls back to ember for invalid stored values", () => {
    for (const t of ["neon", 3, null, {}]) expect(parseSettings(JSON.stringify({ theme: t })).theme).toBe("ember");
    expect(parseSettings("not json").theme).toBe("ember");
  });
});
