import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@cinderpit/protocol";
import { OnlineMatch, matchOverlay, withoutUnownedUltimate } from "../src/onlineMatch.js";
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

describe("matchOverlay", () => {
  it("shows the banner only while reconnecting", () => {
    const f = { ...initialFlow(), state: { kind: "playing", start } as const, pingMs: 42.4 };
    expect(matchOverlay({ ...f, status: "open" })).toEqual(["ping 42 ms"]);
    expect(matchOverlay({ ...f, status: "reconnecting" })).toEqual(["RECONNECTING...", "ping 42 ms"]);
    expect(matchOverlay({ ...f, status: "reconnecting", state: { kind: "menu" } })).toEqual(["ping 42 ms"]);
  });
});
