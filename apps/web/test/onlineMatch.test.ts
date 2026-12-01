import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@cinderpit/protocol";
import { createGame } from "@cinderpit/sim";
import { OnlineMatch, matchOverlay, warlockIdFor, withoutUnownedUltimate } from "../src/onlineMatch.js";
import { drawBanner, type Screen } from "../src/hud.js";
import { initialFlow } from "../src/onlineFlow.js";
import type { Snap } from "../src/snapshotBuffer.js";

type StartMsg = Extract<ServerMessage, { type: "start" }>;
const start: StartMsg = { type: "start", seed: 7, cfg: {}, players: [{ id: 3, name: "A", color: 1 }, { id: 5, name: "B", color: 2, bot: true }] };
const wl = (id: number, x: number) => ({ id, x, y: 0, vx: 0, vy: 0, hp: 80, alive: true });
const snap = (tick: number, ack: number, x: number): Snap => ({
  type: "snap", tick, ack, warlocks: [wl(3, x), wl(5, -x)],
  missiles: [{ id: 1, kind: "fireball", owner: 5, x: 1, y: 2, vx: 0, vy: 0, r: 0.5 }], zones: [], arena: { radius: 9 },
});

describe("OnlineMatch", () => {
  it("builds pillars from the start cfg, and falls back to the default pillars when the cfg lacks them", () => {
    const withP = new OnlineMatch({ ...start, cfg: { pillarCount: 3, pillarRadius: 0.8 } }, 3);
    expect(withP.game.pillars).toHaveLength(3);
    expect(new OnlineMatch(start, 3).game.pillars).toHaveLength(4);
  });

  it("builds ice and platforms from the start cfg, the same as a game made from the same seed and cfg", () => {
    const cfg = { pillarCount: 3, pillarRadius: 0.8, iceCount: 2, iceRadius: 2.5, platformCount: 2, platformRadius: 2 };
    const m = new OnlineMatch({ ...start, cfg }, 3);
    const server = createGame([{ name: "A" }, { name: "B" }], { ...cfg, seed: start.seed });
    expect(m.game.terrain.filter((t) => t.kind === "ice")).toHaveLength(2);
    expect(m.game.terrain.filter((t) => t.kind === "platform")).toHaveLength(2);
    expect(m.game.terrain).toEqual(server.terrain);
    expect(m.game.pillars).toEqual(server.pillars);
    expect(new OnlineMatch({ ...start, cfg: { iceCount: 0, platformCount: 0 } }, 3).game.terrain).toEqual([]);
  });

  it("a snapshot updates the render state", () => {
    const m = new OnlineMatch(start, 3);
    expect(m.game.warlocks.map((w) => w.id)).toEqual([3, 5]);
    m.onSnap(snap(1, -1, 4), 1000);
    const g = m.view(1200);
    expect(g.warlocks.find((w) => w.id === 5)!.x).toBe(-4);
    expect(g.warlocks.find((w) => w.id === 3)!.x).toBe(4);
    expect(g.missiles).toHaveLength(1);
    expect(g.radius).toBe(9);
  });

  it("sends inputs with the seq from the sender, growing, and skips prediction when not sent", () => {
    const m = new OnlineMatch(start, 3);
    let n = 0;
    const sent: number[] = [];
    const send = () => { sent.push(n); return n++; };
    m.sendInput(send, {});
    m.sendInput(send, { move: { x: 1, y: 1 } });
    expect(sent).toEqual([0, 1]);
    expect(m.sendInput(() => null, {})).toBeNull();
  });
});

describe("ultimate ownership", () => {
  const cast = (spell: "scourge" | "fireball") => ({ cast: { spell, x: 1, y: 2 } });
  it("drops an unowned scourge cast but keeps its move and other spells", () => {
    expect(withoutUnownedUltimate({ ...cast("scourge"), move: { x: 1, y: 1 } }, [])).toEqual({ cast: undefined, move: { x: 1, y: 1 } });
    expect(withoutUnownedUltimate(cast("fireball"), [])).toEqual(cast("fireball"));
  });
  it("keeps an owned scourge cast", () => {
    expect(withoutUnownedUltimate(cast("scourge"), ["scourge"])).toEqual(cast("scourge"));
  });
  it("sendInput sends no scourge cast when it is not owned", () => {
    const sentInputs: unknown[] = [];
    const send = (i: unknown) => { sentInputs.push(i); return 0; };
    new OnlineMatch(start, 3).sendInput(send, cast("scourge"));
    new OnlineMatch(start, 3, ["scourge"]).sendInput(send, cast("scourge"));
    expect(sentInputs).toEqual([{ cast: undefined }, cast("scourge")]);
  });
});

describe("ultimate ownership over time", () => {
  const scourge = { cast: { spell: "scourge" as const, x: 1, y: 2 } };
  it("sends the scourge cast once a later shop adds it", () => {
    const sent: unknown[] = [];
    const send = (i: unknown) => { sent.push(i); return 0; };
    const m = new OnlineMatch(start, 3);
    m.sendInput(send, scourge);
    m.setItems(["scourge"]);
    m.sendInput(send, scourge);
    expect(sent).toEqual([{ cast: undefined }, scourge]);
  });
  it("does not carry items over from a previous match", () => {
    const sent: unknown[] = [];
    const send = (i: unknown) => { sent.push(i); return 0; };
    const first = new OnlineMatch(start, 3, ["scourge"]);
    first.setItems(["scourge"]);
    new OnlineMatch(start, 3).sendInput(send, scourge);
    expect(sent).toEqual([{ cast: undefined }]);
  });
});

describe("matchOverlay", () => {
  it("shows the banner only while reconnecting", () => {
    const f = { ...initialFlow(), state: { kind: "playing", start } as const, pingMs: 42.4 };
    expect(matchOverlay({ ...f, status: "open" })).toEqual(["ping 42 ms"]);
    expect(matchOverlay({ ...f, status: "reconnecting" })).toEqual(["RECONNECTING...", "ping 42 ms"]);
    expect(matchOverlay({ ...f, status: "reconnecting", state: { kind: "menu" } })).toEqual(["ping 42 ms"]);
  });
});

describe("warlockIdFor", () => {
  const lobby = [{ id: 7, color: 2 }, { id: 9, color: 0 }, { id: 11 }];
  it("maps the session id to the warlock seat, which is the lobby colour", () => {
    expect(warlockIdFor(7, lobby)).toBe(2);
    expect(warlockIdFor(9, lobby)).toBe(0);
  });
  it("falls back to the session id when there is no colour or no lobby entry", () => {
    expect(warlockIdFor(11, lobby)).toBe(11);
    expect(warlockIdFor(4, lobby)).toBe(4);
  });
  it("a session id that differs from its seat still predicts and is acknowledged on the own warlock", () => {
    const s: StartMsg = { type: "start", seed: 7, cfg: {}, players: [{ id: 0, name: "B", color: 0, bot: true }, { id: 1, name: "A", color: 1 }] };
    const mine = warlockIdFor(8, [{ id: 8, color: 1 }]);
    const m = new OnlineMatch(s, mine);
    const sent: number[] = [];
    m.sendInput(() => { sent.push(1); return sent.length - 1; }, { move: { x: 5, y: 0 } });
    expect(m.myId).toBe(1);
    expect(m.game.warlocks.some((w) => w.id === m.myId)).toBe(true);
    m.onSnap({ type: "snap", tick: 1, ack: 0, warlocks: [wl(0, -3), wl(1, 2)], missiles: [], zones: [], arena: { radius: 9 } }, 1000);
    expect(m.view(1200).warlocks.find((w) => w.id === 1)).toBeDefined();
  });

  it("phaseT counts seconds from the first view, so the FIGHT banner ends after 3 s", () => {
    const m = new OnlineMatch(start, 3);
    expect(m.view(5000).phaseT).toBe(0);
    expect(m.view(5000 + 2900).phaseT).toBeCloseTo(2.9);
    expect(m.view(5000 + 3500).phaseT).toBeGreaterThanOrEqual(3);
    const texts: string[] = [];
    const s: Screen = { put() {}, center() {}, plate() {}, big: (t) => { texts.push(t); } };
    drawBanner(s, m.view(5000 + 2900), 3);
    expect(texts).toEqual(["FIGHT!"]);
    drawBanner(s, m.view(5000 + 3100), 3);
    expect(texts).toEqual(["FIGHT!"]);
  });
});
