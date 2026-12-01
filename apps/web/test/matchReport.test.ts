import { describe, expect, it } from "vitest";
import { createGame } from "@cinderpit/sim";
import { buildMatchReport, createMatchReporter, type MatchReport } from "../src/matchReport.js";
import { soloConfig } from "../src/soloConfig.js";

const specs = [{ name: "A", bot: false }, { name: "B", bot: true }, { name: "C", bot: true }, { name: "D", bot: true }];

function ended(winner: number, kills = 0) {
  const g = createGame(specs, soloConfig(5));
  g.matchWinner = winner;
  g.warlocks[0]!.kills = kills;
  return g;
}

describe("buildMatchReport", () => {
  it("is null while the match runs", () => {
    expect(buildMatchReport(ended(-1), 0)).toBeNull();
  });
  it("reports a win with kills", () => {
    expect(buildMatchReport(ended(0, 3), 0)).toEqual({ won: true, kills: 3 });
  });
  it("reports a loss", () => {
    expect(buildMatchReport(ended(2, 1), 0)).toEqual({ won: false, kills: 1 });
  });
  it("is null for a spectator or demo (no such seat)", () => {
    expect(buildMatchReport(ended(1), -1)).toBeNull();
    expect(buildMatchReport(ended(1), 9)).toBeNull();
  });
});

describe("createMatchReporter", () => {
  it("reports exactly once per match and again after reset", () => {
    const sent: MatchReport[] = [];
    const r = createMatchReporter((x) => sent.push(x));
    const g = ended(-1);
    r.check(g, 0);
    expect(sent).toHaveLength(0);
    g.matchWinner = 0;
    r.check(g, 0); r.check(g, 0); r.check(g, 0);
    expect(sent).toEqual([{ won: true, kills: 0 }]);
    r.reset();
    r.check(ended(3, 2), 0);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual({ won: false, kills: 2 });
  });
  it("never reports for a demo game", () => {
    const sent: MatchReport[] = [];
    const r = createMatchReporter((x) => sent.push(x));
    r.check(ended(1), -1);
    expect(sent).toHaveLength(0);
  });
});
