import { describe, expect, it } from "vitest";
import { ITEM_IDS_WIRE } from "@cinderpit/protocol";
import { ITEM_IDS } from "@cinderpit/sim";

describe("protocol item ids", () => {
  it("match the sim's ITEM_IDS exactly, in order", () => {
    expect([...ITEM_IDS_WIRE]).toEqual([...ITEM_IDS]);
  });
});
