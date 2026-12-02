import { describe, expect, it } from "vitest";
import { createGame } from "@cinderpit/sim";
import { soloConfig } from "../src/soloConfig.js";

const specs = [{ name: "A", bot: false }, { name: "B", bot: true }, { name: "C", bot: true }, { name: "D", bot: true }];

describe("soloConfig", () => {
  it("puts seed, pillars, ice and platforms in the game", () => {
    const g = createGame(specs, soloConfig(12));
    expect(g.cfg.seed).toBe(12);
    expect(g.cfg.platformCount).toBe(2);
    expect(g.pillars.length).toBe(3);
    const kinds = g.terrain.map((t) => t.kind);
    expect(kinds).toContain("ice");
    expect(kinds).toContain("platform");
  });
});

describe("soloConfig map", () => {
  it("picks the map from the seed", () => {
    expect(soloConfig(1).map).toBe(1);
    expect(soloConfig(2).map).toBe(2);
    expect(soloConfig(3).map).toBe(0);
  });
});
