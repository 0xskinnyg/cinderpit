import { describe, expect, it } from "vitest";
import { ITEM_IDS_WIRE, SPELL_MODES_WIRE } from "@cinderpit/protocol";
import { ITEM_IDS, SPELL_MODES } from "@cinderpit/sim";

describe("protocol item ids", () => {
  it("match the sim's ITEM_IDS exactly, in order", () => {
    expect([...ITEM_IDS_WIRE]).toEqual([...ITEM_IDS]);
  });

  it("spell modes match the sim's SPELL_MODES exactly, in order", () => {
    expect([...SPELL_MODES_WIRE]).toEqual([...SPELL_MODES]);
  });
});
