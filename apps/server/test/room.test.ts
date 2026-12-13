import { describe, expect, it } from "vitest";
import { createGame } from "@cinderpit/sim";
import { MAX_BET_MS, ServerMessage } from "@cinderpit/protocol";
import { Room, MAX_CATCHUP_TICKS, TICK_MS } from "../src/room.js";

function run(seed: number): string {
  const r = new Room({ seed });
  r.join(1, "a"); r.join(2, "b");
  r.setBots(1, 3); r.start(1);
  const log: unknown[] = [];
  let t = 0;
  for (let i = 0; i < 300; i++) {
    t += TICK_MS;
    if (i % 7 === 0) r.queueInput(1, i, { move: { x: i % 5, y: 3 }, cast: { spell: "fireball", x: 1, y: 1 } });
    log.push([...r.advance(t)]);
  }
  return JSON.stringify(log);
}

describe("Room", () => {
  const startMsg = (r: Room) => {
    const m = [...r.drain().get(1)!].find((x) => x.type === "start");
    return m as Extract<ServerMessage, { type: "start" }>;
  };

  it("sends the pillar config in start and builds the game with the same pillars", () => {
    const r = new Room({ seed: 5 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    const m = startMsg(r);
    expect(m.cfg.pillarCount).toBe(3);
    expect(m.cfg.pillarRadius).toBe(r.game!.cfg.pillarRadius);
    expect(r.game!.pillars).toHaveLength(3);
    const client = createGame([{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }], { ...m.cfg, seed: m.seed });
    expect(client.pillars).toEqual(r.game!.pillars);
  });

  it("sends the ice config in start and builds the game with the same ice", () => {
    const r = new Room({ seed: 5 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    const m = startMsg(r);
    expect(m.cfg.iceCount).toBe(2);
    expect(m.cfg.iceRadius).toBe(r.game!.cfg.iceRadius);
    expect(r.game!.terrain.length).toBeGreaterThan(0);
    const client = createGame([{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }], { ...m.cfg, seed: m.seed });
    expect(client.terrain).toEqual(r.game!.terrain);
  });

  it("sends every terrain key in start, so a client can rebuild platforms from the seed", () => {
    const r = new Room({ seed: 5 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    const m = startMsg(r);
    for (const k of ["pillarCount", "pillarRadius", "iceCount", "iceRadius", "platformCount", "platformRadius"]) {
      expect(typeof m.cfg[k]).toBe("number");
    }
    const specs = [{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }];
    expect(m.cfg.platformCount).toBe(2);
    const a = createGame(specs, { ...m.cfg, seed: m.seed });
    expect(a.terrain).toEqual(r.game!.terrain);
    expect(a.pillars).toEqual(r.game!.pillars);
  });

  it("honours a platformCount option, including 0", () => {
    const r = new Room({ seed: 5, platformCount: 0, iceCount: 0 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    expect(startMsg(r).cfg.platformCount).toBe(0);
    expect(r.game!.terrain).toEqual([]);
  });

  it("honours an iceCount option, including 0", () => {
    const r = new Room({ seed: 5, iceCount: 0, platformCount: 0 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    expect(startMsg(r).cfg.iceCount).toBe(0);
    expect(r.game!.terrain).toEqual([]);
  });

  it("honours a pillarCount option, including 0", () => {
    const r = new Room({ seed: 5, pillarCount: 0 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    expect(startMsg(r).cfg.pillarCount).toBe(0);
    expect(r.game!.pillars).toEqual([]);
  });

  it("is deterministic for the same seed and inputs", () => {
    expect(run(7)).toBe(run(7));
  });

  it("runs at 30 Hz", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    r.advance(0);
    for (let i = 1; i <= 30; i++) r.advance(i * TICK_MS);
    expect(r.game!.tick).toBe(30);
  });

  it("catches up at most 5 ticks after a stall", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    r.advance(0);
    r.advance(10_000);
    expect(r.game!.tick).toBe(MAX_CATCHUP_TICKS);
    r.advance(10_000 + TICK_MS);
    expect(r.game!.tick).toBe(MAX_CATCHUP_TICKS + 1);
  });

  it("rejects start from a non-host", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    expect(r.start(2)).toBe(false);
    expect(r.started).toBe(false);
    expect(r.drain().get(2)!.some((m) => m.type === "error")).toBe(true);
    expect(r.start(1)).toBe(true);
  });

  it("frees the seat on leave before start and hands over host", () => {
    const r = new Room({ seed: 1, seats: 2 });
    r.join(1, "a"); r.join(2, "b");
    expect(r.join(3, "c")).toBe(false);
    r.leave(1);
    expect(r.host).toBe(2);
    expect(r.join(3, "c")).toBe(true);
  });

  it("starts with only the chosen bot count, not filled up to 4 seats", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.setBots(1, 1);
    expect(r.start(1)).toBe(true);
    expect(r.game!.warlocks.map((w) => w.bot)).toEqual([false, true]);
  });

  it("refuses to start alone with 0 bots, and with 1 human and 0 bots plus a second human it starts with 2 warlocks", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.setBots(1, 0);
    expect(r.start(1)).toBe(false);
    expect(r.game).toBeNull();
    r.join(2, "b");
    expect(r.start(1)).toBe(true);
    expect(r.game!.warlocks).toHaveLength(2);
    expect(r.game!.warlocks.some((w) => w.bot)).toBe(false);
  });

  it("seats the chosen bots and queues input for the next tick", () => {
    const r = new Room({ seed: 1, seats: 3 });
    r.join(1, "a");
    r.setBots(1, 3); r.start(1);
    expect(r.game!.warlocks.map((w) => w.bot)).toEqual([false, true, true]);
    r.advance(0);
    r.queueInput(1, 5, { move: { x: 3, y: 0 } });
    expect(r.game!.warlocks[0]!.dest).toBeNull();
    const out = r.advance(TICK_MS + 1);
    const snap = out.get(1)!.find((m) => m.type === "snap");
    expect(snap && snap.type === "snap" && snap.ack).toBe(5);
  });

  it("input from a session whose id differs from its seat moves that seat's warlock, and bots keep their own brains", () => {
    const r = new Room({ seed: 1, seats: 3 });
    r.join(8, "a");
    r.join(9, "b");
    r.setBots(8, 3); r.start(8);
    const out0 = r.advance(0);
    const startMsg = out0.get(8)!.find((m) => m.type === "start");
    // The seat is the lobby colour, not the session id: start carries warlock ids 0..2.
    expect(startMsg && startMsg.type === "start" && startMsg.players.map((p) => p.id)).toEqual([0, 1, 2]);
    r.game!.phase = "fight"; // input is ignored during the countdown
    r.queueInput(9, 3, { move: { x: 4, y: 0 } });
    r.advance(TICK_MS + 1);
    const w = r.game!.warlocks;
    expect(w[1]!.dest).not.toBeNull();
    expect(w[0]!.dest).toBeNull();
    expect(w[2]!.bot).toBe(true);
  });

  it("a blink survives a later move-only input in the same tick, moves the warlock and starts its cooldown", () => {
    const r = new Room({ seed: 1, seats: 3 });
    r.join(1, "a");
    r.setBots(1, 3); r.start(1);
    r.advance(0);
    r.game!.phase = "fight";
    const w = r.game!.warlocks[0]!;
    const x0 = w.x, y0 = w.y;
    r.queueInput(1, 1, { cast: { spell: "blink", x: x0 + 4, y: y0 } });
    r.queueInput(1, 2, { move: { x: x0, y: y0 } }); // arrives before the tick; must not erase the cast
    r.advance(TICK_MS + 1);
    expect(w.x).toBeGreaterThan(x0 + 3);
    expect(w.cd.blink).toBeGreaterThan(0);
    // a second blink during the cooldown is rejected
    const x1 = w.x;
    r.queueInput(1, 3, { cast: { spell: "blink", x: x1 + 4, y: y0 } });
    r.advance(2 * TICK_MS + 2);
    expect(w.x).toBeLessThan(x1 + 1);
  });

  it("a later cast does not erase an earlier unapplied move", () => {
    const r = new Room({ seed: 1, seats: 3 });
    r.join(1, "a");
    r.setBots(1, 3); r.start(1);
    r.advance(0);
    r.game!.phase = "fight";
    r.queueInput(1, 1, { move: { x: 5, y: 5 } });
    r.queueInput(1, 2, { cast: { spell: "fireball", x: 1, y: 1 } });
    r.advance(TICK_MS + 1);
    expect(r.game!.warlocks[0]!.dest).not.toBeNull();
    expect(r.game!.warlocks[0]!.cd.fireball).toBeGreaterThan(0);
  });

  it("drops the backlog after a stall: the next tick-length advance runs exactly one tick", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    r.advance(0);
    r.advance(10_000);
    const before = r.game!.tick;
    r.advance(10_000 + TICK_MS);
    expect(r.game!.tick).toBe(before + 1);
  });

  it("ignores queueInput before start and from unknown players", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.queueInput(1, 3, { move: { x: 1, y: 1 } });
    r.setBots(1, 3); r.start(1);
    r.queueInput(99, 4, { move: { x: 1, y: 1 } });
    r.advance(0);
    const out = r.advance(TICK_MS + 1);
    const snap = out.get(1)!.find((m) => m.type === "snap");
    expect(snap && snap.type === "snap" && snap.ack).toBe(0);
    expect(r.game!.warlocks[0]!.dest).toBeNull();
  });

  it("rejects join after start and duplicate join", () => {
    const r = new Room({ seed: 1, seats: 4 });
    expect(r.join(1, "a")).toBe(true);
    expect(r.join(1, "again")).toBe(false);
    expect(r.playerIds).toEqual([1]);
    r.setBots(1, 3); r.start(1);
    expect(r.join(2, "b")).toBe(false);
    expect(r.playerIds).toEqual([1]);
  });

  it("sends end exactly once when the match is won", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    r.advance(0);
    r.game!.matchWinner = 0;
    const ends = (o: Map<number, ServerMessage[]>) => o.get(1)!.filter((m) => m.type === "end");
    expect(ends(r.advance(TICK_MS + 1))).toEqual([{ type: "end", winner: 0 }]);
    expect(ends(r.advance(2 * TICK_MS + 2))).toEqual([]);
  });

  it("plays a 1 human + bots match to its end: one end, winner is a seated warlock, sent to a player who died", () => {
    const r = new Room({ seed: 7 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    let t = 0;
    const ends: ServerMessage[] = [];
    for (let i = 0; i < 60000 && ends.length === 0; i++) {
      t += TICK_MS;
      for (const m of r.advance(t).get(1) ?? []) if (m.type === "end") ends.push(m);
    }
    for (let i = 0; i < 100; i++) { t += TICK_MS; for (const m of r.advance(t).get(1) ?? []) if (m.type === "end") ends.push(m); }
    expect(ends).toHaveLength(1);
    const w = (ends[0] as { winner: number }).winner;
    expect(r.game!.warlocks.some((x) => x.id === w)).toBe(true);
  });

  it("emits messages that satisfy the protocol schema, including events", () => {
    const r = new Room({ seed: 3, seats: 3 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    let t = 0;
    let sawEvents = false;
    for (let i = 0; i < 600; i++) {
      t += TICK_MS;
      for (const msgs of r.advance(t).values()) {
        for (const m of msgs) {
          expect(ServerMessage.safeParse(m).success).toBe(true);
          if (m.type === "events") sawEvents = true;
        }
      }
    }
    expect(sawEvents).toBe(true);
  });
});

describe("Room betting lobby", () => {
  const SOL = 1_000_000_000n;
  const bets = (r: Room, id: number) => r.drain().get(id)!.filter((m) => m.type === "bets");
  const lastBets = (r: Room, id: number) => {
    const l = bets(r, id);
    const m = l[l.length - 1];
    if (!m || m.type !== "bets") throw new Error("no bets message");
    return m;
  };
  const errs = (r: Room, id: number) => (r.drain().get(id) ?? []).filter((m) => m.type === "error").map((m) => (m as { code: string }).code);

  it("broadcasts a valid bet to every player", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b"); r.drain();
    expect(r.bet(1, "500000000")).toBe(true);
    const out = r.drain();
    for (const id of [1, 2]) {
      const m = out.get(id)!.find((x) => x.type === "bets");
      expect(m).toEqual({ type: "bets", poolLamports: "500000000", entries: [{ playerId: 1, color: 0, amountLamports: "500000000", shareBps: 10000 }] });
    }
  });

  it("rejects a bet over the fake balance", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a", 1n * SOL); r.drain();
    expect(r.bet(1, "5000000000")).toBe(false);
    expect(errs(r, 1)).toEqual(["insufficient_balance"]);
    expect(r.pool).toBe(0n);
  });

  it("rejects a non-preset amount", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.drain();
    expect(r.bet(1, "123")).toBe(false);
    expect(r.bet(1, "-1")).toBe(false);
    expect(errs(r, 1)).toEqual(["bad_bet", "bad_bet"]);
  });

  it("rejects a bet from a non-member", () => {
    const r = new Room({ seed: 1 });
    expect(r.bet(9, "500000000")).toBe(false);
  });

  it("rejects a bet after the match starts and keeps the pool locked", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    r.bet(1, "1000000000");
    r.setBots(1, 3); r.start(1); r.drain();
    expect(r.bet(2, "500000000")).toBe(false);
    expect(errs(r, 2)).toEqual(["bets_locked"]);
    expect(r.pool).toBe(SOL);
  });

  it("shares add up to 10000 bps, remainder to the largest bet", () => {
    const r = new Room({ seed: 1, seats: 4 });
    r.join(1, "a"); r.join(2, "b"); r.join(3, "c"); r.drain();
    r.bet(1, "100000000"); r.bet(2, "100000000"); r.bet(3, "100000000");
    const m = lastBets(r, 1);
    expect(m.entries.map((e) => e.shareBps)).toEqual([3334, 3333, 3333]);
    expect(m.entries.reduce((s, e) => s + e.shareBps, 0)).toBe(10000);
    r.bet(2, "25000000000");
    const m2 = lastBets(r, 1);
    expect(m2.entries.reduce((s, e) => s + e.shareBps, 0)).toBe(10000);
    expect(m2.entries[1]!.shareBps).toBeGreaterThan(m2.entries[0]!.shareBps);
    expect(m2.poolLamports).toBe("25200000000");
  });

  it("a replaced bet counts once", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.bet(1, "100000000"); r.bet(1, "1000000000");
    expect(r.pool).toBe(SOL);
  });

  it("removes a leaving player's bet and rebroadcasts", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    r.bet(1, "1000000000"); r.bet(2, "1000000000"); r.drain();
    r.leave(2);
    expect(r.pool).toBe(SOL);
    const m = lastBets(r, 1);
    expect(m.entries).toEqual([{ playerId: 1, color: 0, amountLamports: "1000000000", shareBps: 10000 }]);
  });

  it("settlement payouts plus fees equal the pool", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b"); r.join(3, "c");
    r.bet(1, "100000000"); r.bet(2, "500000000"); r.bet(3, "10000000000");
    r.setBots(1, 3); r.start(1);
    const s = r.settle([2]);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    expect(s.pool).toBe(r.pool);
    expect(s.payouts.reduce((a, p) => a + p.lamports, 0n) + s.fee + s.revShare).toBe(s.pool);
    expect(r.settle([99]).ok).toBe(false);
  });

  it("sends current bets to a player who joins later", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.bet(1, "1000000000"); r.drain();
    r.join(2, "b");
    const m = lastBets(r, 2);
    expect(m.entries).toEqual([{ playerId: 1, color: 0, amountLamports: "1000000000", shareBps: 10000 }]);
  });

  it("keeps bet colors stable when a player leaves", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b"); r.join(3, "c");
    for (const id of [1, 2, 3]) r.bet(id, "1000000000");
    const before = new Map(lastBets(r, 2).entries.map((e) => [e.playerId, e.color]));
    r.leave(1);
    const after = lastBets(r, 2);
    expect(after.entries.map((e) => [e.playerId, e.color])).toEqual([[2, before.get(2)], [3, before.get(3)]]);
    r.drain();
    r.join(4, "d");
    const l = r.drain().get(2)!.filter((m) => m.type === "lobby").pop();
    if (!l || l.type !== "lobby") throw new Error("no lobby");
    const col = new Map(l.players.map((p) => [p.id, p.color]));
    expect(col.get(2)).toBe(before.get(2));
    expect(col.get(3)).toBe(before.get(3));
    expect(col.get(4)).toBe(before.get(1));
  });

  it("uses the lobby and bet colour in start.players", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b"); r.join(3, "c");
    for (const id of [1, 2, 3]) r.bet(id, "1000000000");
    r.leave(1);
    const msgs = r.drain();
    const betsFor = (id: number) => {
      const l = msgs.get(id)!.filter((m) => m.type === "bets");
      const m = l[l.length - 1];
      if (!m || m.type !== "bets") throw new Error("no bets");
      return m;
    };
    const colors = new Map(betsFor(3).entries.map((e) => [e.playerId, e.color]));
    r.setBots(2, 3); r.start(2);
    const start = r.drain().get(3)!.find((m) => m.type === "start");
    if (!start || start.type !== "start") throw new Error("no start");
    expect(start.players.length).toBe(4);
    for (const [pid, color] of colors) {
      const name = pid === 2 ? "b" : "c";
      const p = start.players.find((x) => x.name === name)!;
      expect(p.color).toBe(color);
      expect(p.id).toBe(color); // warlock id, not player id
      expect(p.bot).toBeUndefined();
    }
    expect(start.players.filter((p) => p.bot).length).toBe(2);
    expect(new Set(start.players.map((p) => p.color)).size).toBe(4);
  });

  describe("disconnects", () => {
    const started = (grace?: number) => {
      const r = new Room({ seed: 3, ...(grace !== undefined ? { reconnectGraceMs: grace } : {}) });
      r.join(1, "a"); r.join(2, "b"); r.setBots(1, 3); r.start(1);
      r.advance(0);
      return r;
    };
    const posOf = (r: Room, w: number) => { const x = r.game!.warlocks[w]!; return [x.x, x.y]; };

    it("a bot plays the away warlock and the player gets no snapshots", () => {
      const r = started();
      const w = 1; // player 2 sits at colour 1
      r.disconnect(2, 0);
      expect(r.isAway(2)).toBe(true);
      const before = posOf(r, w);
      let t = 0;
      let toAway = 0;
      for (let i = 0; i < 600; i++) { t += TICK_MS; toAway += (r.advance(t).get(2) ?? []).length; }
      expect(toAway).toBe(0);
      expect(posOf(r, w)).not.toEqual(before);
    });

    it("queued input from an away player is ignored", () => {
      const r = started();
      r.disconnect(2, 0);
      r.queueInput(2, 9, { move: { x: 1, y: 1 } });
      r.reconnect(2, 1000);
      const snap = r.drain().get(2)!.find((m) => m.type === "snap");
      expect(snap && snap.type === "snap" && snap.ack).toBe(9);
    });

    it("reconnecting at 29 s regains control and queues a fresh snapshot", () => {
      const r = started();
      r.disconnect(2, 1000);
      r.advance(1000 + TICK_MS);
      r.drain();
      expect(r.reconnect(2, 30_000)).toBe(true);
      expect(r.isAway(2)).toBe(false);
      const msgs = r.drain().get(2)!;
      expect(msgs.map((m) => m.type)).toEqual(["snap"]);
      // Control is back: ticks reach the player again and the brain is gone.
      r.advance(31_000);
      expect((r.advance(31_000 + TICK_MS).get(2) ?? []).some((m) => m.type === "snap")).toBe(true);
    });

    it("reconnecting at 31 s is refused and the seat stays a bot", () => {
      const r = started();
      r.disconnect(2, 0);
      expect(r.reconnect(2, 31_000)).toBe(false);
      expect(r.playerIds).toEqual([1]);
      expect(r.reconnect(2, 31_001)).toBe(false);
      const before = posOf(r, 1);
      let t = 0;
      for (let i = 0; i < 600; i++) { t += TICK_MS; r.advance(t); }
      expect(posOf(r, 1)).not.toEqual(before);
    });

    it("advance expires the seat after the grace period", () => {
      const r = started(5000);
      r.disconnect(2, 0);
      r.advance(4999);
      expect(r.playerIds).toEqual([1, 2]);
      r.advance(5000);
      expect(r.playerIds).toEqual([1]);
      expect(r.reconnect(2, 5001)).toBe(false);
    });

    it("a second disconnect does not restart the timer", () => {
      const r = started(5000);
      r.disconnect(2, 0);
      r.disconnect(2, 4000);
      r.advance(5000);
      expect(r.playerIds).toEqual([1]);
    });

    it("reconnect needs an away seat, and unknown players cannot take one", () => {
      const r = started();
      expect(r.reconnect(1, 10)).toBe(false);
      r.disconnect(2, 0);
      expect(r.reconnect(99, 10)).toBe(false);
      r.disconnect(99, 0);
    });

    it("a disconnect before start frees the seat", () => {
      const r = new Room({ seed: 1 });
      r.join(1, "a"); r.join(2, "b");
      r.disconnect(2, 0);
      expect(r.playerIds).toEqual([1]);
    });
  });

  describe("ultimate (scourge)", () => {
    function fighting(): Room {
      const r = new Room({ seed: 1, seats: 2 });
      r.join(1, "a"); r.join(2, "b");
      r.setBots(1, 3); r.start(1);
      let t = 0;
      r.advance(t);
      while (r.game!.phase !== "fight") r.advance((t += TICK_MS));
      const [a, b] = r.game!.warlocks;
      a!.x = 0; a!.y = 0; b!.x = 2; b!.y = 0;
      for (const w of r.game!.warlocks) { w.vx = 0; w.vy = 0; w.dest = null; }
      (r as unknown as { t: number }).t = t;
      a!.items.push("scourge");
      return r;
    }
    const tickOnce = (r: Room): Map<number, ServerMessage[]> => {
      const x = r as unknown as { t: number };
      return r.advance((x.t += TICK_MS));
    };
    const scourgeCasts = (out: Map<number, ServerMessage[]>): number =>
      (out.get(1) ?? []).flatMap((m) => (m.type === "events" ? m.events : []))
        .filter((e) => e.type === "cast" && e.spell === "scourge").length;

    it("reaches the sim and knocks back a foe in range", () => {
      const r = fighting();
      const foe = r.game!.warlocks[1]!;
      r.queueInput(1, 1, { cast: { spell: "scourge", x: 0, y: 0 } });
      tickOnce(r);
      expect(foe.hp).toBeLessThan(100);
      expect(foe.vx).toBeGreaterThan(0);
      expect(r.game!.warlocks[0]!.cd.scourge).toBeGreaterThan(0);
    });

    it("drops a scourge cast from a player who has not bought it", () => {
      const r = fighting();
      r.game!.warlocks[0]!.items.length = 0;
      r.queueInput(1, 1, { cast: { spell: "scourge", x: 0, y: 0 } });
      expect(scourgeCasts(tickOnce(r))).toBe(0);
      expect(r.game!.warlocks[1]!.hp).toBe(100);
      expect(r.game!.warlocks[0]!.cd.scourge).toBe(0);
    });

    it("does not apply the ultimate guard to a non-ultimate cast without the item", () => {
      const r = fighting();
      r.game!.warlocks[0]!.items.length = 0;
      r.queueInput(1, 1, { cast: { spell: "fireball", x: 5, y: 0 } });
      const casts = (tickOnce(r).get(1) ?? [])
        .flatMap((m) => (m.type === "events" ? m.events : []))
        .filter((e) => e.type === "cast");
      expect(casts).toHaveLength(1);
      expect(casts[0]).toMatchObject({ type: "cast", spell: "fireball", by: 0 });
    });

    it("drops a scourge cast when the member's warlock is missing", () => {
      const r = fighting();
      const members = (r as unknown as { members: { id: number; warlock: number }[] }).members;
      const member = members.find((m) => m.id === 1) as unknown as { warlock: number; pending?: { cast?: unknown } };
      member.warlock = 999;
      r.queueInput(1, 1, { cast: { spell: "scourge", x: 0, y: 0 } });
      expect(member.pending).toBeDefined();
      expect(member.pending!.cast).toBeUndefined();
    });

    it("drops an unknown spell id without effect", () => {
      const r = fighting();
      r.queueInput(1, 1, { cast: { spell: "doom" as never, x: 0, y: 0 } });
      expect(scourgeCasts(tickOnce(r))).toBe(0);
      expect(r.game!.warlocks[1]!.hp).toBe(100);
    });

    it("two different casts queued in one tick: only the last one takes effect", () => {
      const r = fighting();
      r.queueInput(1, 1, { cast: { spell: "scourge", x: 0, y: 0 } });
      r.queueInput(1, 2, { cast: { spell: "fireball", x: 5, y: 0 } });
      const casts = (tickOnce(r).get(1) ?? [])
        .flatMap((m) => (m.type === "events" ? m.events : []))
        .filter((e) => e.type === "cast");
      expect(casts).toHaveLength(1);
      expect(casts[0]).toMatchObject({ type: "cast", spell: "fireball", by: 0 });
      expect(r.game!.warlocks[0]!.cd.scourge).toBe(0);
      expect(r.game!.warlocks[1]!.hp).toBe(100);
    });

    it("blocks a second cast while the sim cooldown runs", () => {
      const r = fighting();
      r.queueInput(1, 1, { cast: { spell: "scourge", x: 0, y: 0 } });
      tickOnce(r);
      r.queueInput(1, 2, { cast: { spell: "scourge", x: 0, y: 0 } });
      expect(scourgeCasts(tickOnce(r))).toBe(0);
    });
  });
});

describe("Room bots", () => {
  const lobbyBots = (r: Room, id: number): number | undefined =>
    (r.drain().get(id) ?? []).filter((m) => m.type === "lobby").map((m) => (m as { bots: number }).bots).at(-1);
  const botsIn = (r: Room): number => r.game!.warlocks.filter((w) => w.name.startsWith("Bot")).length;

  it("defaults to no bots and refuses a solo start", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.drain();
    expect(r.bots).toBe(0);
    expect(r.start(1)).toBe(false);
    expect(r.started).toBe(false);
    expect(r.drain().get(1)).toContainEqual(expect.objectContaining({ type: "error", code: "too_few_players" }));
  });

  it("starts with exactly N bots", () => {
    for (const n of [1, 2, 3]) {
      const r = new Room({ seed: 1 });
      r.join(1, "a");
      expect(r.setBots(1, n)).toBe(true);
      expect(lobbyBots(r, 1)).toBe(n);
      expect(r.start(1)).toBe(true);
      expect(r.game!.warlocks).toHaveLength(1 + n);
      expect(botsIn(r)).toBe(n);
    }
  });

  it("two humans and no bots can start a 2-seat match", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    expect(r.start(1)).toBe(true);
    expect(r.game!.warlocks).toHaveLength(2);
    expect(botsIn(r)).toBe(0);
  });

  it("rejects setBots from a non-host and after start", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b"); r.drain();
    expect(r.setBots(2, 1)).toBe(false);
    expect(r.bots).toBe(0);
    expect(r.drain().get(2)).toContainEqual(expect.objectContaining({ type: "error", code: "not_host" }));
    r.setBots(1, 1);
    r.start(1);
    r.drain();
    expect(r.setBots(1, 2)).toBe(false);
    expect(r.bots).toBe(1);
    expect(r.drain().get(1)).toContainEqual(expect.objectContaining({ type: "error", code: "already_started" }));
  });

  it("clamps the count to the free seats and to zero", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a"); r.join(2, "b");
    r.setBots(1, 3);
    expect(r.bots).toBe(2);
    r.setBots(1, -5);
    expect(r.bots).toBe(0);
  });

  it("trims bots when a human joins a full room", () => {
    const r = new Room({ seed: 1 });
    r.join(1, "a");
    r.setBots(1, 3);
    r.join(2, "b");
    expect(r.bots).toBe(2);
    expect(lobbyBots(r, 1)).toBe(2);
    r.join(3, "c"); r.join(4, "d");
    expect(r.bots).toBe(0);
  });
});

describe("Room map", () => {
  it("sends the map id and its terrain in start, and a client rebuilds the same layout", () => {
    const r = new Room({ seed: 5, map: 2 });
    r.join(1, "a"); r.setBots(1, 3); r.start(1);
    const m = [...r.drain().get(1)!].find((x) => x.type === "start") as Extract<ServerMessage, { type: "start" }>;
    expect(m.cfg.map).toBe(2);
    expect(m.cfg.pillarCount).toBe(6);
    const client = createGame([{ name: "a" }, { name: "b" }, { name: "c" }, { name: "d" }], { ...m.cfg, seed: m.seed });
    expect(client.pillars).toEqual(r.game!.pillars);
    expect(client.terrain).toEqual(r.game!.terrain);
  });
});

describe("Room betting time", () => {
  it("rounds up and clamps betMs to what the wire accepts", () => {
    const sent = (ms: number) => {
      const room = new Room({ seed: 1 });
      room.setBetMs(ms);
      room.join(1, "ann");
      const lobby = room.drain().get(1)!.find((m) => m.type === "lobby")!;
      return lobby.type === "lobby" ? lobby.betMs : undefined;
    };
    expect(sent(1.2)).toBe(2);
    expect(sent(-5)).toBe(0);
    expect(sent(MAX_BET_MS + 1)).toBe(MAX_BET_MS);
  });
});
