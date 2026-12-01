import { describe, expect, it } from "vitest";
import { SPELLS } from "@cinderpit/sim";
import { defaultSettings } from "../src/settings.js";
import { ROW_FIRST_SPELL, ROW_MASTER, ROW_MUTE, ROW_RESET, ROW_SFX, ROW_THEME, ROW_COUNT, openSettings, settingsKey, settingsLines, type SettingsScreenState } from "../src/settingsScreen.js";

const at = (cursor: number, st = openSettings(defaultSettings())): SettingsScreenState => ({ ...st, cursor });

describe("settingsScreen", () => {
  it("moves the cursor and wraps", () => {
    expect(settingsKey(openSettings(defaultSettings()), "ArrowUp").state.cursor).toBe(ROW_COUNT - 1);
    expect(settingsKey(at(ROW_COUNT - 1), "ArrowDown").state.cursor).toBe(0);
    expect(settingsKey(at(0), "ArrowDown").state.cursor).toBe(1);
  });
  it("steps volumes and clamps to 0..1", () => {
    let st = at(ROW_MASTER);
    const r = settingsKey(st, "ArrowRight");
    expect(r.state.settings.masterVolume).toBe(0.9);
    expect(r.changed).toBe(true);
    st = at(ROW_MASTER, { ...st, settings: { ...st.settings, masterVolume: 1 } });
    expect(settingsKey(st, "ArrowRight").state.settings.masterVolume).toBe(1);
    st = at(ROW_SFX, { ...st, settings: { ...st.settings, sfxVolume: 0 } });
    expect(settingsKey(st, "ArrowLeft").state.settings.sfxVolume).toBe(0);
    expect(settingsKey(at(ROW_SFX), "ArrowLeft").state.settings.sfxVolume).toBe(0.9);
  });
  it("arrows do nothing on non-volume rows", () => {
    const r = settingsKey(at(ROW_MUTE), "ArrowRight");
    expect(r.changed).toBe(false);
  });
  it("toggles mute", () => {
    const r = settingsKey(at(ROW_MUTE), "Enter");
    expect(r.state.settings.muted).toBe(true);
    expect(r.changed).toBe(true);
  });
  it("rebinds a spell through press-a-key", () => {
    const a = settingsKey(at(ROW_FIRST_SPELL), "Enter");
    expect(a.state.rebinding).toBe(SPELLS[0]);
    const b = settingsKey(a.state, "KeyZ");
    expect(b.state.rebinding).toBeNull();
    expect(b.state.settings.bindings[SPELLS[0]!]).toBe("KeyZ");
    expect(b.changed).toBe(true);
  });
  it("rejects reserved keys while rebinding and keeps waiting", () => {
    const a = settingsKey(at(ROW_FIRST_SPELL), "Enter").state;
    const b = settingsKey(a, "Enter");
    expect(b.state.rebinding).toBe(SPELLS[0]);
    expect(b.changed).toBe(false);
    expect(b.state.message).toContain("cannot");
    expect(b.state.settings).toBe(a.settings);
  });
  it("Escape cancels a rebind without closing", () => {
    const a = settingsKey(at(ROW_FIRST_SPELL), "Enter").state;
    const b = settingsKey(a, "Escape");
    expect(b.state.rebinding).toBeNull();
    expect(b.close).toBe(false);
  });
  it("swaps keys when the key is already bound to another spell", () => {
    const d = defaultSettings();
    const a = settingsKey(at(ROW_FIRST_SPELL), "Enter").state;
    const b = settingsKey(a, d.bindings[SPELLS[1]!]);
    expect(b.state.settings.bindings[SPELLS[0]!]).toBe(d.bindings[SPELLS[1]!]);
    expect(b.state.settings.bindings[SPELLS[1]!]).toBe(d.bindings[SPELLS[0]!]);
  });
  it("resets to defaults", () => {
    const st = at(ROW_FIRST_SPELL, openSettings({ ...defaultSettings(), muted: true, masterVolume: 0.2 }));
    const r = settingsKey({ ...st, cursor: ROW_RESET }, "Enter");
    expect(r.state.settings).toEqual(defaultSettings());
    expect(r.changed).toBe(true);
  });
  it("Escape closes; unknown keys do nothing", () => {
    expect(settingsKey(at(0), "Escape").close).toBe(true);
    const r = settingsKey(at(0), "KeyX");
    expect(r.close).toBe(false);
    expect(r.changed).toBe(false);
  });
  it("cycles the theme with arrows and Enter, wrapping", () => {
    expect(settingsKey(at(ROW_THEME), "ArrowRight").state.settings.theme).toBe("ice");
    expect(settingsKey(at(ROW_THEME), "ArrowRight").changed).toBe(true);
    expect(settingsKey(at(ROW_THEME), "ArrowLeft").state.settings.theme).toBe("crt");
    expect(settingsKey(at(ROW_THEME), "Enter").state.settings.theme).toBe("ice");
    expect(settingsLines(at(ROW_THEME), {})[ROW_THEME]).toContain("Ember");
  });
  it("renders one line per row with a cursor marker and rebind prompt", () => {
    const st = settingsKey(at(ROW_FIRST_SPELL), "Enter").state;
    const lines = settingsLines(st, {});
    expect(lines).toHaveLength(ROW_COUNT);
    expect(lines[ROW_FIRST_SPELL]).toContain("press a key");
    expect(lines[ROW_FIRST_SPELL]!.startsWith(">")).toBe(true);
    expect(lines[0]).toContain("80%");
  });
});
