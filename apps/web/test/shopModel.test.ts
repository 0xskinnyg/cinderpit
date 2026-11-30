import { describe, expect, it } from "vitest";
import { buyMessage, countdownText, goldLine, shopOpen, shopRows } from "../src/shopModel";

describe("shopModel", () => {
  it("flags affordable, unaffordable and owned items", () => {
    const rows = shopRows({ gold: 12, items: ["boots"], secondsLeft: 10 });
    expect(rows.map((r) => [r.id, r.cost, r.owned, r.affordable])).toEqual([
      ["armour", 15, false, false], ["boots", 10, true, false], ["ring", 12, false, true], ["scourge", 25, false, false],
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
  it("builds a buy for the scourge slot only when affordable and not owned", () => {
    expect(buyMessage({ gold: 25, items: [], secondsLeft: 10 }, 3)).toEqual({ type: "buy", item: "scourge" });
    expect(buyMessage({ gold: 24, items: [], secondsLeft: 10 }, 3)).toBeNull();
    expect(buyMessage({ gold: 99, items: ["scourge"], secondsLeft: 10 }, 3)).toBeNull();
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

describe("mode rows", () => {
  it("lists mode spells in order with current mode and labels", async () => {
    const { modeRows } = await import("../src/shopModel");
    const rows = modeRows({ gravity: "b" });
    expect(rows.map((r) => r.spell)).toEqual(["fireball", "lightning", "boomerang", "gravity"]);
    expect(rows.find((r) => r.spell === "gravity")).toEqual({ spell: "gravity", mode: "b", a: "Entangle", b: "Silence" });
    expect(rows[1]).toMatchObject({ mode: "a", a: "Strike", b: "Ghost" });
  });
  it("builds a mode message, null for unknown spell or same mode", async () => {
    const { modeMessage } = await import("../src/shopModel");
    expect(modeMessage({}, "lightning", "b")).toEqual({ type: "mode", spell: "lightning", mode: "b" });
    expect(modeMessage({}, "lightning", "a")).toBeNull();
    expect(modeMessage({ lightning: "b" }, "lightning", "b")).toBeNull();
    expect(modeMessage({}, "meteor", "b")).toBeNull();
    expect(modeMessage({}, "nope", "b")).toBeNull();
  });
  it("labels a spell with its active mode, or the plain name without modes", async () => {
    const { spellLabel } = await import("../src/shopModel");
    expect(spellLabel("lightning", {}, "LIGHTNING")).toBe("Strike");
    expect(spellLabel("lightning", { lightning: "b" }, "LIGHTNING")).toBe("Ghost");
    expect(spellLabel("meteor", { lightning: "b" }, "METEOR")).toBe("METEOR");
  });
  it("truncates the label to the given width", async () => {
    const { spellLabel } = await import("../src/shopModel");
    expect(spellLabel("gravity", { gravity: "b" }, "DARK MATTER", 4)).toBe("Sile");
    expect(spellLabel("meteor", {}, "METEOR", 3)).toBe("MET");
    expect(spellLabel("meteor", {}, "METEOR", 0)).toBe("");
  });
});
