import { describe, expect, it } from "vitest";
import { SPELLS } from "@cinderpit/sim";
import { SPELL_NAMES, SPELL_SLOT } from "../src/hud.js";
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
