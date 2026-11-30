import { describe, expect, it } from "vitest";
import { SPELLS, createGame } from "@cinderpit/sim";
import { SPELL_NAMES, SPELL_SLOT, ULTIMATES, drawSpells, type Screen } from "../src/hud.js";
import { COLS } from "../src/scene.js";

describe("spell bar", () => {
  it("fits within the screen for every spell", () => {
    expect(SPELLS.length * SPELL_SLOT + 2).toBeLessThanOrEqual(COLS);
  });
  it("names every spell and the longest name fits its label", () => {
    for (const sp of SPELLS) expect(SPELL_NAMES[sp], sp).toBeTruthy();
    for (const sp of SPELLS) expect(SPELL_NAMES[sp]!.length).toBeLessThanOrEqual(SPELL_SLOT - 5);
  });
  it("keeps the cooldown number inside its slot", () => {
    expect(12 + "60.0".length).toBeLessThanOrEqual(SPELL_SLOT);
  });
});

describe("ultimate slot", () => {
  const draw = (cd: number): string[] => {
    const g = createGame([{ name: "A", bot: false }, { name: "B", bot: true }], { seed: 1 });
    g.warlocks[0]!.cd.scourge = cd;
    const out: string[] = [];
    const s: Screen = { put: (_c, _r, t) => { out.push(t); }, center() {}, plate() {}, big() {} };
    drawSpells(s, g, g.warlocks[0]!.id);
    return out;
  };
  it("shows F SCOURGE label as ready when off cooldown", () => {
    const out = draw(0);
    expect(out.some((t) => t.startsWith("[F] SCOURGE"))).toBe(true);
    expect(out.some((t) => /^\d+\.\d$/.test(t))).toBe(false);
    expect(out).toContain("ULT");
  });
  it("marks only ultimates as ULT", () => {
    expect(ULTIMATES).toEqual(["scourge"]);
    expect(draw(0).filter((t) => t === "ULT")).toHaveLength(1);
  });
  it("shows the remaining cooldown while recharging", () => {
    const out = draw(12.5);
    expect(out).toContain("12.5");
    expect(out).not.toContain("ULT");
  });
});
