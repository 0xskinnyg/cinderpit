import { describe, expect, it } from "vitest";
import type { ClientMessage } from "@cinderpit/protocol";
import { LobbyScreen, type Grid, type Wallet } from "../src/lobbyScreen";
import { SKINS } from "../src/skin";

const setup = (walletOk: boolean | "throw" = true) => {
  const sent: ClientMessage[] = [];
  const saved: string[] = [];
  const wallet: Wallet = { confirm: () => walletOk === "throw" ? Promise.reject(new Error("x")) : Promise.resolve(walletOk === true) };
  const s = new LobbyScreen({ send: (m) => sent.push(m), wallet, saveSkin: (k) => saved.push(k), playerId: () => 1 }, SKINS[0]);
  return { s, sent, saved };
};

const text = (s: LobbyScreen): string => {
  const cells = new Map<string, string>();
  const g: Grid = { put: (c, r, str) => { [...str].forEach((ch, i) => cells.set(`${r},${c + i}`, ch)); } };
  s.draw(g, 100, 40);
  const rows: string[] = [];
  for (let r = 0; r < 40; r++) { let l = ""; for (let c = 0; c < 100; c++) l += cells.get(`${r},${c}`) ?? " "; rows.push(l); }
  return rows.join("\n");
};

describe("LobbyScreen", () => {
  it("cycles skins with wraparound and saves", () => {
    const { s, saved } = setup();
    s.nextSkin(-1);
    expect(s.skin).toBe(SKINS[SKINS.length - 1]);
    s.nextSkin(1);
    expect(s.skin).toBe(SKINS[0]);
    expect(saved).toEqual([SKINS[SKINS.length - 1], SKINS[0]]);
  });
  it("sends bet only after the wallet confirms", async () => {
    const { s, sent } = setup(true);
    expect(await s.confirm()).toBe(false); // nothing selected
    s.select(2);
    expect(await s.confirm()).toBe(true);
    expect(sent).toEqual([{ type: "bet", amountLamports: "1000000000" }]);
    expect(s.selected).toBeNull();
  });
  it("sends nothing when the wallet declines or throws", async () => {
    for (const ok of [false, "throw"] as const) {
      const { s, sent } = setup(ok);
      s.select(0);
      expect(await s.confirm()).toBe(false);
      expect(sent).toEqual([]);
      expect(s.confirming).toBe(false);
    }
  });
  it("ignores out-of-range presets", () => {
    const { s } = setup();
    s.select(9); s.select(-1);
    expect(s.selected).toBeNull();
  });
  it("draws both halves, bets, pool and presets", () => {
    const { s } = setup();
    s.setBets({ entries: [{ playerId: 1, color: 1, amountLamports: "1000000000", shareBps: 2500 }, { playerId: 2, color: 2, amountLamports: "3000000000", shareBps: 7500 }], poolLamports: "4000000000" });
    s.select(1);
    const t = text(s);
    expect(t).toContain("CHARACTER");
    expect(t).toContain("JACKPOT ROULETTE");
    expect(t).toContain("25.0%");
    expect(t).toContain("75.0%");
    expect(t).toContain("POOL 4 SOL");
    expect(t).toContain("[6]25");
    expect(t).toContain("CONFIRM 0.5 SOL");
  });
});
