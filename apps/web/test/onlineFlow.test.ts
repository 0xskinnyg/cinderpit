import { describe, expect, it } from "vitest";
import type { ServerMessage } from "@cinderpit/protocol";
import { initialFlow, reduce, showReconnectBanner } from "../src/onlineFlow";
import type { Flow, FlowEvent } from "../src/onlineFlow";

const run = (f: Flow, ...evs: FlowEvent[]) => evs.reduce((acc, e) => reduce(acc.flow, e), { flow: f, send: [], connect: false, close: false } as ReturnType<typeof reduce>);
const msg = (m: ServerMessage): FlowEvent => ({ type: "message", msg: m });
const players = [{ id: 1, name: "A" }, { id: 2, name: "B" }];
const lobby = (host: number): ServerMessage => ({ type: "lobby", code: "ABCD", players, host, bots: 0 });
const start: ServerMessage = { type: "start", seed: 1, cfg: {}, players };

describe("onlineFlow", () => {
  it("quickplay connects, then sends quickplay after welcome", () => {
    const a = run(initialFlow(), { type: "action", action: "quickplay" });
    expect(a.connect).toBe(true);
    expect(a.flow.state.kind).toBe("connecting");
    const b = reduce(a.flow, msg({ type: "welcome", id: 1, token: "t" }));
    expect(b.send).toEqual([{ type: "quickplay" }]);
  });
  it("create and join send the right messages", () => {
    const c = run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }));
    expect(c.send).toEqual([{ type: "create" }]);
    const j = run(initialFlow(), { type: "join", code: " abcde " }, msg({ type: "welcome", id: 2, token: "t" }));
    expect(j.send).toEqual([{ type: "join", code: "ABCDE" }]);
  });
  it("rejects empty or oversized join codes without connecting", () => {
    for (const code of ["  ", "x".repeat(17), "ABCD", "ABCDI", "ABCD2"]) {
      const r = run(initialFlow(), { type: "join", code });
      expect(r.connect).toBe(false);
      expect(r.flow.state).toEqual({ kind: "menu", error: "bad_code" });
    }
  });
  it("lobby updates and host detection", () => {
    const base = run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }));
    const h = reduce(base.flow, msg(lobby(1)));
    expect(h.flow.state).toMatchObject({ kind: "lobby", code: "ABCD", isHost: true });
    const g = reduce(base.flow, msg(lobby(2)));
    expect(g.flow.state).toMatchObject({ kind: "lobby", isHost: false });
  });
  it("host start sends ready; outside lobby it is ignored", () => {
    const base = run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)));
    expect(reduce(base.flow, { type: "action", action: "start" }).send).toEqual([{ type: "ready" }]);
    expect(reduce(initialFlow(), { type: "action", action: "start" }).send).toEqual([]);
  });
  it("keeps the lobby bets and roster for the result screen, and clears them on back", () => {
    const entries = [{ playerId: 1, color: 0, amountLamports: "100000000", shareBps: 10000 }];
    const a = run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)),
      msg({ type: "bets", entries, poolLamports: "100000000" }), msg(start), msg({ type: "end", winner: 1 }));
    expect(a.flow.state.kind).toBe("ended");
    expect(a.flow.locked.bets.entries).toEqual(entries);
    expect(a.flow.locked.players).toEqual(players);
    const b = reduce(a.flow, { type: "action", action: "back" });
    expect(b.close).toBe(true);
    expect(b.flow.state.kind).toBe("menu");
    expect(b.flow.locked.bets.entries).toEqual([]);
    expect(b.flow.locked.players).toEqual([]);
  });
  it("back does nothing outside the ended state", () => {
    const r = reduce(initialFlow(), { type: "action", action: "back" });
    expect(r.close).toBe(false);
  });
  it("start leads to countdown, then playing, then ended", () => {
    const l = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)));
    const c = reduce(l.flow, msg(start));
    expect(c.flow.state.kind).toBe("countdown");
    const p = reduce(c.flow, { type: "action", action: "countdownDone" });
    expect(p.flow.state.kind).toBe("playing");
    const e = reduce(p.flow, msg({ type: "end", winner: 2 }));
    expect(e.flow.state).toEqual({ kind: "ended", winner: 2 });
    expect(reduce(e.flow, { type: "action", action: "back" }).flow.state.kind).toBe("menu");
  });
  it("error returns to the menu and closes", () => {
    const c = run(initialFlow(), { type: "action", action: "quickplay" });
    const r = reduce(c.flow, msg({ type: "error", code: "room_full", message: "full" }));
    expect(r.flow.state).toEqual({ kind: "menu", error: "room_full" });
    expect(r.close).toBe(true);
  });
  it("a quick play lobby gives nobody the host controls, not even the nominal host", () => {
    const base = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 1, token: "t" }),
      msg({ ...lobby(1), betMs: 10_000 } as ServerMessage));
    expect(base.flow.state).toMatchObject({ kind: "lobby", host: 1, isHost: false, betMs: 10_000 });
    expect(reduce(base.flow, { type: "action", action: "start" }).send).toEqual([]);
    expect(reduce(base.flow, { type: "setBots", count: 1 }).send).toEqual([]);
    const later = reduce(base.flow, msg({ type: "bets", entries: [], poolLamports: "0" }));
    expect(later.flow.state).toMatchObject({ betMs: 10_000 });
  });
  it("non-host start sends nothing", () => {
    const base = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 2, token: "t" }), msg(lobby(1)));
    expect(base.flow.state).toMatchObject({ kind: "lobby", isHost: false });
    const r = reduce(base.flow, { type: "action", action: "start" });
    expect(r.send).toEqual([]);
    expect(r.flow).toEqual(base.flow);
  });
  it("not_host error keeps state without closing; fatal codes still close", () => {
    const base = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 2, token: "t" }), msg(lobby(1)));
    const r = reduce(base.flow, msg({ type: "error", code: "not_host", message: "x" }));
    expect(r.flow).toEqual(base.flow);
    expect(r.close).toBe(false);
    for (const code of ["room_full", "bad_code", "no_such_room"]) {
      const f = reduce(base.flow, msg({ type: "error", code, message: "x" }));
      expect(f.flow.state).toEqual({ kind: "menu", error: code });
      expect(f.close).toBe(true);
    }
  });
  it("a bet that arrives after the start does not drop the player from the match", () => {
    const c = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)), msg(start));
    const r = reduce(c.flow, msg({ type: "error", code: "bets_locked", message: "x" }));
    expect(r.flow).toEqual(c.flow);
    expect(r.close).toBe(false);
  });
  describe("refused actions", () => {
    const welcome = msg({ type: "welcome", id: 1, token: "t" });
    const inLobby = run(initialFlow(), { type: "action", action: "quickplay" }, welcome, msg(lobby(1))).flow;
    const inPlay = run({ ...inLobby }, msg(start), { type: "action", action: "countdownDone" }).flow;
    const inShop = reduce(inPlay, msg({ type: "shop", gold: 20, items: [], secondsLeft: 30 })).flow;
    const states: [string, Flow][] = [["lobby", inLobby], ["playing", inPlay], ["shop", inShop]];

    it.each(["bad_bet", "insufficient_balance", "not_shop", "unknown_item", "already_owned", "not_enough_gold", "no_warlock", "bad_mode"])(
      "%s leaves the lobby, playing and shop states intact", (code) => {
        for (const [kind, flow] of states) {
          expect(flow.state.kind).toBe(kind);
          const r = reduce(flow, msg({ type: "error", code, message: "x" }));
          expect(r).toEqual({ flow, send: [], connect: false, close: false });
        }
      });

    it("an unknown code such as room_closed still returns to the menu", () => {
      for (const [, flow] of states) {
        const r = reduce(flow, msg({ type: "error", code: "room_closed", message: "x" }));
        expect(r.flow.state).toEqual({ kind: "menu", error: "room_closed" });
        expect(r.close).toBe(true);
      }
    });
  });
  it("leave closes and returns to menu", () => {
    const c = run(initialFlow(), { type: "action", action: "quickplay" });
    const r = reduce(c.flow, { type: "action", action: "leave" });
    expect(r.flow.state.kind).toBe("menu");
    expect(r.close).toBe(true);
  });
  it("banner shows on reconnecting and clears on open; ping tracked", () => {
    const l = run(initialFlow(), { type: "action", action: "quickplay" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)));
    const r = reduce(l.flow, { type: "status", status: "reconnecting" }).flow;
    expect(showReconnectBanner(r)).toBe(true);
    // a reconnect welcome keeps the state
    expect(reduce(r, msg({ type: "welcome", id: 1, token: "t2" })).flow.state.kind).toBe("lobby");
    const o = reduce(r, { type: "status", status: "open" }).flow;
    expect(showReconnectBanner(o)).toBe(false);
    expect(reduce(o, { type: "ping", rttMs: 42 }).flow.pingMs).toBe(42);
  });
  it("ignores messages and status in the menu, and messages in invalid states", () => {
    const m = initialFlow();
    expect(reduce(m, msg(lobby(1))).flow).toEqual(m);
    expect(reduce(m, { type: "status", status: "reconnecting" }).flow).toEqual(m);
    expect(showReconnectBanner({ ...m, status: "reconnecting" })).toBe(false);
    const c = run(m, { type: "action", action: "quickplay" });
    expect(reduce(c.flow, msg(start)).flow.state.kind).toBe("connecting");
    expect(reduce(c.flow, msg({ type: "end", winner: 1 })).flow.state.kind).toBe("connecting");
    expect(reduce(c.flow, { type: "action", action: "quickplay" }).connect).toBe(false);
  });

  it("bets: stored in lobby, kept across lobby updates, ignored outside lobby, bet event sends", () => {
    const entries = [{ playerId: 1, color: 0, amountLamports: "1000000000", shareBps: 10000 }];
    const bets: ServerMessage = { type: "bets", entries, poolLamports: "1000000000" };
    const connecting = reduce(initialFlow(), { type: "action", action: "quickplay" }).flow;
    expect(reduce(connecting, msg(bets)).flow.state.kind).toBe("connecting");
    const inLobby = reduce(connecting, msg(lobby(1))).flow;
    expect(reduce(inLobby, { type: "bet", amountLamports: "1000000000" }).send).toEqual([{ type: "bet", amountLamports: "1000000000" }]);
    const withBets = reduce(inLobby, msg(bets)).flow;
    expect(withBets.state).toMatchObject({ kind: "lobby", bets: { entries, poolLamports: "1000000000" } });
    expect(reduce(withBets, msg(lobby(1))).flow.state).toMatchObject({ bets: { poolLamports: "1000000000" } });
    expect(reduce(connecting, { type: "bet", amountLamports: "1000000000" }).send).toEqual([]);
  });
});

describe("onlineFlow shop", () => {
  const shop = (gold: number, secondsLeft: number): ServerMessage => ({ type: "shop", gold, items: ["boots"], secondsLeft });
  const playing = () => run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)), msg(start), { type: "action", action: "countdownDone" });
  it("enters and updates the shop on `shop` while playing, then returns on shopDone", () => {
    const a = reduce(playing().flow, msg(shop(20, 30)));
    expect(a.flow.state).toMatchObject({ kind: "shop", gold: 20, items: ["boots"], secondsLeft: 30 });
    const b = reduce(a.flow, msg(shop(10, 29)));
    expect(b.flow.state).toMatchObject({ kind: "shop", gold: 10, secondsLeft: 29 });
    expect(reduce(b.flow, { type: "action", action: "shopDone" }).flow.state.kind).toBe("playing");
  });
  it("ignores `shop` outside a match and shopDone outside the shop", () => {
    const lob = run(initialFlow(), { type: "action", action: "create" }, msg({ type: "welcome", id: 1, token: "t" }), msg(lobby(1)));
    expect(reduce(lob.flow, msg(shop(5, 5))).flow.state.kind).toBe("lobby");
    expect(reduce(playing().flow, { type: "action", action: "shopDone" }).flow.state.kind).toBe("playing");
  });
  it("sends buy only in the shop", () => {
    expect(reduce(playing().flow, { type: "buy", item: "ring" }).send).toEqual([]);
    const a = reduce(playing().flow, msg(shop(20, 30)));
    expect(reduce(a.flow, { type: "buy", item: "ring" }).send).toEqual([{ type: "buy", item: "ring" }]);
  });
  it("sends mode only in the shop", () => {
    expect(reduce(playing().flow, { type: "mode", spell: "lightning", mode: "b" }).send).toEqual([]);
    const a = reduce(playing().flow, msg(shop(20, 30)));
    expect(reduce(a.flow, { type: "mode", spell: "lightning", mode: "b" }).send).toEqual([{ type: "mode", spell: "lightning", mode: "b" }]);
  });
  it("setBots is sent by the host only, in the lobby, and the lobby message sets bots", () => {
    const welcome = msg({ type: "welcome", id: 1, token: "t" });
    const host = run(initialFlow(), { type: "action", action: "create" }, welcome, msg({ ...(lobby(1) as object), bots: 2 } as ServerMessage));
    expect(host.flow.state).toMatchObject({ kind: "lobby", bots: 2, isHost: true });
    expect(reduce(host.flow, { type: "setBots", count: 3 }).send).toEqual([{ type: "setBots", count: 3 }]);
    const guest = run(initialFlow(), { type: "action", action: "create" }, welcome, msg(lobby(2)));
    expect(reduce(guest.flow, { type: "setBots", count: 1 }).send).toEqual([]);
    expect(reduce(initialFlow(), { type: "setBots", count: 1 }).send).toEqual([]);
  });
});

describe("onlineFlow reconnect welcome", () => {
  const welcome = (id: number) => msg({ type: "welcome", id, token: "t" });
  const created = () => run(initialFlow(), { type: "action", action: "create" }, welcome(1), msg(lobby(1))).flow;
  const quick = () => run(initialFlow(), { type: "action", action: "quickplay" }, welcome(1), msg({ ...lobby(1), betMs: 10_000 } as ServerMessage)).flow;
  const dropped = (f: Flow) => run(f, { type: "status", status: "reconnecting" }, { type: "status", status: "open" }).flow;
  const entries = [{ playerId: 1, color: 0, amountLamports: "100000000", shareBps: 10000 }];

  it("sends the intent again while still connecting", () => {
    const cases: [FlowEvent, object][] = [
      [{ type: "action", action: "quickplay" }, { type: "quickplay" }],
      [{ type: "action", action: "create" }, { type: "create" }],
      [{ type: "join", code: "ABCDE" }, { type: "join", code: "ABCDE" }],
    ];
    for (const [ev, sent] of cases) {
      const first = run(initialFlow(), ev, welcome(1));
      const again = reduce(dropped(first.flow), welcome(2));
      expect(again.send).toEqual([sent]);
      expect(again.flow.state.kind).toBe("connecting");
      expect(again.flow.playerId).toBe(2);
    }
  });
  it("rejoins a host-made lobby by code, clears bets and takes the next lobby message", () => {
    const f = run(created(), msg({ type: "bets", entries, poolLamports: "100000000" })).flow;
    const r = reduce(dropped(f), welcome(7));
    expect(r.send).toEqual([{ type: "join", code: "ABCD" }]);
    expect(r.close).toBe(false);
    expect(r.flow.state).toMatchObject({ kind: "lobby", code: "ABCD", bets: { entries: [], poolLamports: "0" } });
    expect(reduce(r.flow, msg(lobby(7))).flow.state).toMatchObject({ kind: "lobby", host: 7, isHost: true });
    expect(reduce(r.flow, msg(lobby(2))).flow.state).toMatchObject({ kind: "lobby", host: 2, isHost: false });
  });
  it("returns to the menu when the rejoin is refused", () => {
    for (const code of ["unknown_room", "room_unavailable"]) {
      const r = run(dropped(created()), welcome(7), msg({ type: "error", code, message: "no" }));
      expect(r.flow.state).toEqual({ kind: "menu", error: code });
      expect(r.close).toBe(true);
    }
  });
  it("queues again from a quick play lobby and takes the next lobby message", () => {
    const r = reduce(dropped(quick()), welcome(7));
    expect(r.send).toEqual([{ type: "quickplay" }]);
    expect(r.flow.state).toEqual({ kind: "connecting", intent: { type: "quickplay" } });
    const l = reduce(r.flow, msg({ ...lobby(7), betMs: 8_000 } as ServerMessage));
    expect(l.flow.state).toMatchObject({ kind: "lobby", betMs: 8_000, isHost: false });
  });

  const inMatch = (): [string, Flow][] => {
    const countdown = run(created(), msg(start)).flow;
    const playing = run(countdown, { type: "action", action: "countdownDone" }).flow;
    const shop = run(playing, msg({ type: "shop", gold: 5, items: [], secondsLeft: 10 })).flow;
    return [["countdown", countdown], ["playing", playing], ["shop", shop]];
  };
  it("leaves with seat_lost when a match welcome has a different id", () => {
    for (const [kind, f] of inMatch()) {
      expect(f.state.kind).toBe(kind);
      const r = reduce(dropped(f), welcome(7));
      expect(r.flow.state).toEqual({ kind: "menu", error: "seat_lost" });
      expect(r.close).toBe(true);
      expect(r.send).toEqual([]);
    }
  });
  it("keeps the match when the same id resumes", () => {
    for (const [kind, f] of inMatch()) {
      const r = reduce(dropped(f), welcome(1));
      expect(r.flow.state).toEqual(f.state);
      expect(r.flow.state.kind).toBe(kind);
      expect(r.close).toBe(false);
      expect(r.send).toEqual([]);
    }
  });
});
