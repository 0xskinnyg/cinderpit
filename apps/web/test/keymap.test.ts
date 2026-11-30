import { describe, expect, it } from "vitest";
import { SPELLS, SPELL_DEFS } from "@cinderpit/sim";
import { spellForKey } from "../src/keymap.js";

describe("keymap", () => {
  it("maps F to scourge", () => {
    expect(spellForKey("KeyF", "f")).toBe("scourge");
    expect(spellForKey("", "F")).toBe("scourge");
  });
  it("gives every spell its own key", () => {
    const keys = SPELLS.map((s) => SPELL_DEFS[s].key);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("does not use a movement key for a spell", () => {
    for (const s of SPELLS) expect(["W", "A", "S", "D"]).not.toContain(SPELL_DEFS[s].key);
  });
  it("round-trips every spell through its key", () => {
    for (const s of SPELLS) expect(spellForKey(`Key${SPELL_DEFS[s].key}`, SPELL_DEFS[s].key)).toBe(s);
  });
  it("returns nothing for an unbound key", () => {
    expect(spellForKey("KeyZ", "z")).toBeUndefined();
  });
});
