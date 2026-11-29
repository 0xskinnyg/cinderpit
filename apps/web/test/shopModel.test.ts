import { describe, expect, it } from "vitest";
import { buyMessage, countdownText, goldLine, shopOpen, shopRows } from "../src/shopModel";

describe("shopModel", () => {
  it("flags affordable, unaffordable and owned items", () => {
    const rows = shopRows({ gold: 12, items: ["boots"], secondsLeft: 10 });
    expect(rows.map((r) => [r.id, r.cost, r.owned, r.affordable])).toEqual([
      ["armour", 15, false, false], ["boots", 10, true, false], ["ring", 12, false, true],
    ]);
  });
  it("builds buy only for buyable slots", () => {
    const s = { gold: 12, items: ["boots"], secondsLeft: 10 };
    expect(buyMessage(s, 2)).toEqual({ type: "buy", item: "ring" });
    expect(buyMessage(s, 0)).toBeNull();
    expect(buyMessage(s, 1)).toBeNull();
    expect(buyMessage(s, 9)).toBeNull();
    expect(buyMessage(s, -1)).toBeNull();
  });
  it("formats the countdown, rounding up and clamping at zero", () => {
    expect(countdownText(12.2)).toBe("SHOP CLOSES IN 13s");
    expect(countdownText(-3)).toBe("SHOP CLOSES IN 0s");
  });
  it("is open only with state and time left", () => {
    expect(shopOpen(null)).toBe(false);
    expect(shopOpen({ gold: 0, items: [], secondsLeft: 0 })).toBe(false);
    expect(shopOpen({ gold: 0, items: [], secondsLeft: 1 })).toBe(true);
  });
  it("formats the HUD gold line", () => {
    expect(goldLine(5, [])).toBe("GOLD 5  no items");
    expect(goldLine(5, ["armour", "ring"])).toBe("GOLD 5  ARMOUR RING");
  });
});
