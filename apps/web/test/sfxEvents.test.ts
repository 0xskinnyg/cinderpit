import { describe, expect, it } from "vitest";
import type { GameEvent } from "@cinderpit/sim";
import { sfxForEvents } from "../src/sfxEvents.js";

describe("sfxForEvents", () => {
  it("maps casts, hits, deaths and reflects in order", () => {
    const evs: GameEvent[] = [
      { type: "cast", spell: "meteor", by: 0, x: 0, y: 0 },
      { type: "hit", target: 1, by: 0, dmg: 5, x: 0, y: 0 },
      { type: "reflect", x: 0, y: 0 },
      { type: "death", id: 1, by: 0, lava: false },
    ];
    expect(sfxForEvents(evs)).toEqual(["cast_meteor", "hit", "shield", "death"]);
  });
  it("ignores tiny hits and events without a sound", () => {
    const evs: GameEvent[] = [
      { type: "hit", target: 1, by: 0, dmg: 0.5, x: 0, y: 0 },
      { type: "blast", x: 0, y: 0, r: 1 },
      { type: "shrink", radius: 3 },
      { type: "round", winner: 0 },
    ];
    expect(sfxForEvents(evs)).toEqual([]);
  });
  it("returns nothing for no events", () => { expect(sfxForEvents([])).toEqual([]); });
});
