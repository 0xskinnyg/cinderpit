import { describe, expect, it } from "vitest";
import type { ClientMessage } from "@cinderpit/protocol";
import type { Grid } from "../src/lobbyScreen";
import { ShopScreen } from "../src/shopScreen";

const setup = () => {
  const sent: ClientMessage[] = [];
  return { s: new ShopScreen({ send: (m) => sent.push(m) }), sent };
};
const lines = (s: ShopScreen): string[] => {
  const out: string[] = [];
  const g: Grid = { put: (_c, _r, str) => { out.push(str); } };
  s.draw(g, 100, 40);
  return out;
};

describe("ShopScreen", () => {
  it("draws nothing outside the shop", () => {
    const { s } = setup();
    expect(lines(s)).toEqual([]);
    s.setState({ gold: 20, items: [], secondsLeft: 0 });
    expect(s.visible).toBe(false);
    expect(lines(s)).toEqual([]);
    s.setState({ gold: 20, items: [], secondsLeft: 9 });
    s.hide();
    expect(lines(s)).toEqual([]);
  });
  it("shows gold, countdown and item states", () => {
    const { s } = setup();
    s.setState({ gold: 12, items: ["boots"], secondsLeft: 29.5 });
    const t = lines(s).join("\n");
    expect(t).toContain("GOLD 12");
    expect(t).toContain("SHOP CLOSES IN 30s");
    expect(t).toContain("OWNED");
    expect(t).toContain("[3] RING");
  });
  it("sends buy only for buyable items while open", () => {
    const { s, sent } = setup();
    expect(s.buy(2)).toBe(false); // closed
    s.setState({ gold: 12, items: ["boots"], secondsLeft: 10 });
    expect(s.buy(0)).toBe(false); // too dear
    expect(s.buy(1)).toBe(false); // owned
    expect(s.buy(2)).toBe(true);
    expect(sent).toEqual([{ type: "buy", item: "ring" }]);
  });
  it("lists scourge as slot 4 and buys it when affordable", () => {
    const { s, sent } = setup();
    s.setState({ gold: 30, items: [], secondsLeft: 10 });
    expect(lines(s).join("\n")).toContain("[4] SCOURGE");
    expect(s.buy(3)).toBe(true);
    expect(sent).toEqual([{ type: "buy", item: "scourge" }]);
    s.setState({ gold: 30, items: ["scourge"], secondsLeft: 10 });
    expect(s.buy(3)).toBe(false);
  });
});

describe("ShopScreen modes", () => {
  it("sends a mode flip only while the shop is open and tracks it", () => {
    const { s, sent } = setup();
    expect(s.chooseMode(1)).toBe(false);
    s.setState({ gold: 0, items: [], secondsLeft: 9 });
    expect(s.chooseMode(1)).toBe(true);
    expect(sent).toEqual([{ type: "mode", spell: "lightning", mode: "b" }]);
    expect(s.chooseMode(1)).toBe(true);
    expect(sent[1]).toEqual({ type: "mode", spell: "lightning", mode: "a" });
    expect(s.chooseMode(9)).toBe(false);
    s.hide();
    expect(s.chooseMode(0)).toBe(false);
    expect(sent).toHaveLength(2);
  });
  it("draws the MODES section with the current mode marked", () => {
    const { s } = setup();
    s.setState({ gold: 0, items: [], secondsLeft: 9 });
    s.chooseMode(1);
    const l = lines(s);
    expect(l).toContain("MODES");
    expect(l.some((x) => x.includes("LIGHTNING") && x.includes("Strike / <Ghost>"))).toBe(true);
    expect(l.some((x) => x.includes("[5] FIREBALL") && x.includes("<Link> / Hook"))).toBe(true);
  });
});
