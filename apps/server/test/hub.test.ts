import { describe, expect, it } from "vitest";
import { decode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { Hub } from "../src/hub.js";
import type { HubConnection, HubSocket } from "../src/hub.js";
import { TICK_MS } from "../src/room.js";

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

class FakeSocket implements HubSocket {
  sent: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  conn!: HubConnection;
  send(text: string): void {
    const d = decode(text);
    if (!d.ok) throw new Error("hub sent undecodable text");
    this.sent.push(d.msg as ServerMessage);
  }
  close(code: number, reason: string): void { this.closed = { code, reason }; }
  say(m: ClientMessage | string): void { this.conn.message(typeof m === "string" ? m : JSON.stringify(m)); }
  of<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.sent.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }
  last(): ServerMessage | undefined { return this.sent[this.sent.length - 1]; }
}

function setup(maxRooms = 4, quickplayBetMs?: number) {
  const hub = new Hub({ maxRooms, rand: lcg(5), ...(quickplayBetMs !== undefined ? { quickplayBetMs } : {}) });
  const client = (name?: string): FakeSocket => {
    const s = new FakeSocket();
    s.conn = hub.connect(s);
    if (name) s.say({ type: "hello", name });
    return s;
  };
  return { hub, client };
}

describe("Hub", () => {
  it("answers hello with a welcome carrying id and a token", () => {
    const { client } = setup();
    const a = client("ann");
    const b = client("bob");
    const wa = a.of("welcome")[0]!;
    expect(wa.token.length).toBeGreaterThan(0);
    expect(wa.id).not.toBe(b.of("welcome")[0]!.id);
    expect(wa.token).not.toBe(b.of("welcome")[0]!.token);
  });

  it("does not repeat welcome with an empty token when joining a room", () => {
    const { client } = setup();
    const a = client("ann");
    a.say({ type: "create" });
    expect(a.of("welcome")).toHaveLength(1);
    expect(a.of("welcome")[0]!.token).not.toBe("");
  });

  it("rejects a second hello and any message before hello", () => {
    const { client } = setup();
    const a = client();
    a.say({ type: "create" });
    expect(a.last()).toMatchObject({ type: "error", code: "no_hello" });
    a.say({ type: "hello", name: "ann" });
    a.say({ type: "hello", name: "ann2" });
    expect(a.last()).toMatchObject({ type: "error", code: "already_hello" });
  });

  it("create returns a lobby with a 5-letter code", () => {
    const { hub, client } = setup();
    const a = client("ann");
    a.say({ type: "create" });
    const lobby = a.of("lobby")[0]!;
    expect(lobby.code).toMatch(/^[A-Z]{5}$/);
    expect(lobby.players.map((p) => p.name)).toEqual(["ann"]);
    expect(hub.roomCount).toBe(1);
    a.say({ type: "create" });
    expect(a.last()).toMatchObject({ type: "error", code: "already_in_room" });
  });

  it("join by code (any case) puts both players in the lobby", () => {
    const { client } = setup();
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    const code = a.of("lobby")[0]!.code;
    b.say({ type: "join", code: code.toLowerCase() });
    expect(b.of("lobby").at(-1)!.players).toHaveLength(2);
    expect(a.of("lobby").at(-1)!.players).toHaveLength(2);
  });

  it("answers an unknown code with an error", () => {
    const { client } = setup();
    const b = client("bob");
    b.say({ type: "join", code: "ZZZZZ" });
    expect(b.last()).toMatchObject({ type: "error", code: "unknown_room" });
  });

  it("refuses a full room", () => {
    const { client } = setup();
    const host = client("h");
    host.say({ type: "create" });
    const code = host.of("lobby")[0]!.code;
    for (let i = 0; i < 3; i++) client(`p${i}`).say({ type: "join", code });
    const late = client("late");
    late.say({ type: "join", code });
    expect(late.last()).toMatchObject({ type: "error", code: "room_unavailable" });
  });

  it("refuses create when MAX_ROOMS is reached, and frees the slot when the room empties", () => {
    const { hub, client } = setup(1);
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    b.say({ type: "create" });
    expect(b.last()).toMatchObject({ type: "error", code: "server_full" });
    a.conn.close();
    expect(hub.roomCount).toBe(0);
    b.say({ type: "create" });
    expect(b.of("lobby")).toHaveLength(1);
  });

  it("drops malformed messages with an error and keeps working", () => {
    const { client } = setup();
    const a = client("ann");
    a.say("not json {");
    expect(a.last()).toMatchObject({ type: "error", code: "not_json" });
    a.say({ type: "join" } as unknown as ClientMessage);
    expect(a.last()).toMatchObject({ type: "error", code: "invalid" });
    a.say("x".repeat(5000));
    expect(a.last()).toMatchObject({ type: "error", code: "too_large" });
    a.say({ type: "ping", t: 3 });
    expect(a.last()).toEqual({ type: "pong", t: 3 });
  });

  it("answers ping with pong, even before hello", () => {
    const { client } = setup();
    const a = client();
    a.say({ type: "ping", t: 42 });
    expect(a.last()).toEqual({ type: "pong", t: 42 });
  });

  it("only the host can start; start sends snapshots on advance", () => {
    const { hub, client } = setup();
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    b.say({ type: "join", code: a.of("lobby")[0]!.code });
    b.say({ type: "ready" });
    expect(b.last()).toMatchObject({ type: "error", code: "not_host" });
    a.say({ type: "ready" });
    expect(a.of("start")).toHaveLength(1);
    expect(b.of("start")).toHaveLength(1);
    a.say({ type: "input", seq: 1, move: { x: 1, y: 0 } });
    hub.advance(0);
    hub.advance(TICK_MS * 2);
    expect(a.of("snap").length).toBeGreaterThan(0);
    expect(b.of("snap").length).toBeGreaterThan(0);
    expect(a.of("snap").at(-1)!.ack).toBe(1);
  });

  it("routes mode to the room: error outside a room, error before the match, accepted once started", () => {
    const { hub, client } = setup();
    const solo = client("sam");
    solo.say({ type: "mode", spell: "lightning", mode: "b" });
    expect(solo.last()).toMatchObject({ type: "error", code: "not_in_room" });
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    b.say({ type: "join", code: a.of("lobby")[0]!.code });
    b.say({ type: "mode", spell: "lightning", mode: "b" });
    hub.advance(0);
    expect(b.of("error").at(-1)).toMatchObject({ type: "error", code: "not_shop" });
    a.say({ type: "ready" });
    const n = a.sent.length;
    a.say({ type: "mode", spell: "lightning", mode: "b" });
    hub.advance(0);
    expect(a.sent.slice(n).filter((m) => m.type === "error")).toHaveLength(0);
  });

  it("ready or input outside a room: error or ignored", () => {
    const { client } = setup();
    const a = client("ann");
    a.say({ type: "ready" });
    expect(a.last()).toMatchObject({ type: "error", code: "not_in_room" });
    const n = a.sent.length;
    a.say({ type: "input", seq: 1 });
    expect(a.sent).toHaveLength(n);
  });

  it("cleans up when a socket closes: leaves the room, updates the lobby, ignores later messages", () => {
    const { hub, client } = setup();
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    b.say({ type: "join", code: a.of("lobby")[0]!.code });
    expect(hub.playerCount).toBe(2);
    b.conn.close();
    expect(hub.playerCount).toBe(1);
    expect(a.of("lobby").at(-1)!.players).toHaveLength(1);
    const n = b.sent.length;
    b.say({ type: "ping", t: 1 });
    b.conn.close();
    expect(b.sent).toHaveLength(n);
  });

  it("a lobby created before the first tick is not closed as idle when the first tick carries a wall-clock time", () => {
    const { hub, client } = setup();
    const a = client("ann");
    a.say({ type: "create" });
    hub.advance(1_800_000_000_000);
    expect(a.of("error").filter((e) => e.code === "room_closed")).toHaveLength(0);
  });

  it("quickplay groups waiting players after the wait and fills with bots", () => {
    const { hub, client } = setup();
    const a = client("ann");
    const b = client("bob");
    hub.advance(1000);
    a.say({ type: "quickplay" });
    b.say({ type: "quickplay" });
    a.say({ type: "quickplay" });
    expect(a.last()).toMatchObject({ type: "error", code: "already_in_room" });
    hub.advance(5000);
    expect(a.of("start")).toHaveLength(0);
    hub.advance(9000);
    expect(a.of("lobby").at(-1)!.players).toHaveLength(2);
    expect(a.of("start")).toHaveLength(0);
    hub.advance(19000);
    const start = a.of("start")[0]!;
    expect(start.players).toHaveLength(4);
    expect(start.players.filter((p) => p.bot)).toHaveLength(2);
    expect(b.of("start")).toHaveLength(1);
  });

  it("a player who leaves the quickplay queue is not grouped", () => {
    const { hub, client } = setup();
    const a = client("ann");
    const b = client("bob");
    hub.advance(0);
    a.say({ type: "quickplay" });
    b.say({ type: "quickplay" });
    b.conn.close();
    hub.advance(20000);
    expect(a.of("start")).toHaveLength(0);
  });

  it("quickplay reports server_full when no room is free", () => {
    const { hub, client } = setup(0);
    const a = client("ann");
    const b = client("bob");
    hub.advance(0);
    a.say({ type: "quickplay" });
    b.say({ type: "quickplay" });
    hub.advance(9000);
    expect(a.last()).toMatchObject({ type: "error", code: "server_full" });
  });

  describe("quickplay betting window", () => {
    /** Two players queued at 0, grouped at 8000, so the default window closes at 18000. */
    const grouped = (betMs?: number) => {
      const { hub, client } = setup(4, betMs);
      const a = client("ann");
      const b = client("bob");
      hub.advance(0);
      a.say({ type: "quickplay" });
      b.say({ type: "quickplay" });
      hub.advance(8000);
      return { hub, client, a, b, code: a.of("lobby")[0]!.code };
    };

    it("starts at the deadline and not before", () => {
      const { hub, a, b } = grouped();
      hub.advance(17_999);
      for (const s of [a, b]) expect(s.of("start")).toHaveLength(0);
      hub.advance(18_000);
      for (const s of [a, b]) expect(s.of("start")).toHaveLength(1);
      hub.advance(18_000 + TICK_MS * 2);
      expect(a.of("start")).toHaveLength(1);
      expect(a.of("snap").length).toBeGreaterThan(0);
    });

    it("tells the lobby how long is left to bet, also on a later rebroadcast", () => {
      const { hub, a, b } = grouped();
      for (const s of [a, b]) for (const l of s.of("lobby")) expect(l.betMs).toBe(10_000);
      hub.advance(12_000);
      a.conn.close();
      expect(b.of("lobby").at(-1)!.betMs).toBe(6000);
    });

    it("sends no betMs to a private room", () => {
      const { hub, client } = setup();
      const a = client("ann");
      a.say({ type: "create" });
      hub.advance(1000);
      client("bob").say({ type: "join", code: a.of("lobby")[0]!.code });
      expect(a.of("lobby")).toHaveLength(2);
      for (const l of a.of("lobby")) expect(l).not.toHaveProperty("betMs");
    });

    it("accepts a bet just before the deadline and rejects one once the match has started", () => {
      const { hub, a, b } = grouped();
      hub.advance(17_999);
      a.say({ type: "bet", amountLamports: "500000000" });
      expect(a.of("bets").at(-1)!.poolLamports).toBe("500000000");
      hub.advance(18_000);
      expect(b.of("start")).toHaveLength(1);
      b.say({ type: "bet", amountLamports: "500000000" });
      expect(b.last()).toMatchObject({ type: "error", code: "bets_locked" });
      expect(b.of("bets").at(-1)!.poolLamports).toBe("500000000");
    });

    it("starts early once every human has bet, and not while one has not", () => {
      const { hub, a, b } = grouped();
      a.say({ type: "bet", amountLamports: "500000000" });
      hub.advance(9000);
      for (const s of [a, b]) expect(s.of("start")).toHaveLength(0);
      b.say({ type: "bet", amountLamports: "500000000" });
      hub.advance(9500);
      for (const s of [a, b]) expect(s.of("start")).toHaveLength(1);
      expect(a.of("start")[0]!.players.filter((p) => p.bot)).toHaveLength(2);
    });

    it("takes the window length from the options", () => {
      const { hub, a } = grouped(500);
      hub.advance(8499);
      expect(a.of("start")).toHaveLength(0);
      hub.advance(8500);
      expect(a.of("start")).toHaveLength(1);
    });

    it("refuses ready and setBots from the host and from others", () => {
      const { hub, a, b } = grouped();
      for (const s of [a, b]) {
        for (const m of [{ type: "ready" }, { type: "setBots", count: 2 }] as const) {
          const n = s.sent.length;
          s.say(m);
          expect(s.sent.slice(n)).toEqual([{ type: "error", code: "not_host", message: "quick play starts on its own" }]);
        }
      }
      hub.advance(9000);
      expect(a.of("start")).toHaveLength(0);
      expect(a.of("lobby").at(-1)!.bots).toBe(0);
    });

    it("refuses join by code", () => {
      const { client, a, code } = grouped();
      const c = client("cat");
      c.say({ type: "join", code });
      expect(c.last()).toMatchObject({ type: "error", code: "room_unavailable" });
      expect(a.of("lobby").at(-1)!.players).toHaveLength(2);
    });

    it("still starts when the host leaves during the window", () => {
      const { hub, a, b } = grouped();
      a.conn.close();
      expect(b.of("lobby").at(-1)!.host).toBe(b.of("welcome")[0]!.id);
      hub.advance(18_000);
      expect(b.of("start")[0]!.players.filter((p) => p.bot)).toHaveLength(3);
      expect(a.of("start")).toHaveLength(0);
    });

    it("drops the room without starting when everyone leaves", () => {
      const { hub, a, b } = grouped();
      a.conn.close();
      b.conn.close();
      expect(hub.roomCount).toBe(0);
      hub.advance(18_000);
      for (const s of [a, b]) expect(s.of("start")).toHaveLength(0);
    });

    it("takes two players through bets to a finished match, then drops the room", () => {
      const { hub, a, b } = grouped();
      a.say({ type: "bet", amountLamports: "500000000" });
      b.say({ type: "bet", amountLamports: "1000000000" });
      let t = 18_000;
      hub.advance(t);
      for (const s of [a, b]) {
        const types = s.sent.map((m) => m.type);
        expect(types).toContain("start");
        expect(types.lastIndexOf("bets")).toBeLessThan(types.indexOf("start"));
        expect(s.of("bets").at(-1)!.poolLamports).toBe("1500000000");
        expect(s.of("start")[0]!.players.filter((p) => p.bot)).toHaveLength(2);
      }
      b.say({ type: "bet", amountLamports: "100000000" });
      expect(b.last()).toMatchObject({ type: "error", code: "bets_locked" });

      for (let i = 0; i < 30 * 60 * 40 && hub.roomCount > 0; i++) hub.advance((t += TICK_MS));
      for (const s of [a, b]) expect(s.of("end")).toHaveLength(1);
      expect(a.of("end")).toEqual(b.of("end"));
      expect(hub.roomCount).toBe(0);
    }, 30000);
  });

  it("drops a room once its match has ended", () => {
    const { hub, client } = setup();
    const a = client("ann");
    a.say({ type: "create" });
    a.say({ type: "setBots", count: 3 });
    a.say({ type: "ready" });
    let t = 0;
    for (let i = 0; i < 30 * 60 * 40 && hub.roomCount > 0; i++) hub.advance((t += TICK_MS));
    expect(a.of("end")).toHaveLength(1);
    expect(hub.roomCount).toBe(0);
    a.say({ type: "create" });
    expect(a.of("lobby").at(-1)!.players).toHaveLength(1);
  }, 30000);

  it("shutdown tells every client and closes the sockets", () => {
    const { hub, client } = setup();
    const a = client("ann");
    const b = client("bob");
    a.say({ type: "create" });
    hub.shutdown();
    for (const s of [a, b]) {
      expect(s.sent.some((m) => m.type === "error" && m.code === "shutting_down")).toBe(true);
      expect(s.closed?.code).toBe(1001);
    }
    expect(hub.playerCount).toBe(0);
    expect(hub.roomCount).toBe(0);
  });

  describe("bet", () => {
    const lobby = () => {
      const { hub, client } = setup();
      const a = client("ann");
      const b = client("bob");
      a.say({ type: "create" });
      b.say({ type: "join", code: a.of("lobby")[0]!.code });
      return { hub, client, a, b, aid: a.of("welcome")[0]!.id, bid: b.of("welcome")[0]!.id };
    };

    it("sends both players the same bets, shares and pool", () => {
      const { a, b, aid, bid } = lobby();
      a.say({ type: "bet", amountLamports: "500000000" });
      b.say({ type: "bet", amountLamports: "1000000000" });
      const expected = {
        type: "bets",
        entries: [
          { playerId: aid, color: 0, amountLamports: "500000000", shareBps: 3333 },
          { playerId: bid, color: 1, amountLamports: "1000000000", shareBps: 6667 },
        ],
        poolLamports: "1500000000",
      };
      expect(a.of("bets").at(-1)).toEqual(expected);
      expect(b.of("bets").at(-1)).toEqual(expected);
    });

    it("a second bet from the same player replaces the first", () => {
      const { a, b, aid } = lobby();
      a.say({ type: "bet", amountLamports: "500000000" });
      a.say({ type: "bet", amountLamports: "100000000" });
      for (const s of [a, b]) {
        expect(s.of("bets").at(-1)).toMatchObject({
          entries: [{ playerId: aid, amountLamports: "100000000", shareBps: 10000 }],
          poolLamports: "100000000",
        });
      }
    });

    it("refuses a bet before hello or outside a room", () => {
      const { client } = setup();
      const x = client();
      x.say({ type: "bet", amountLamports: "100000000" });
      expect(x.last()).toMatchObject({ type: "error", code: "no_hello" });
      x.say({ type: "hello", name: "x" });
      x.say({ type: "bet", amountLamports: "100000000" });
      expect(x.last()).toMatchObject({ type: "error", code: "not_in_room" });
    });

    it("a non-preset amount is refused by the decoder and leaves the pool unchanged", () => {
      const { a, b } = lobby();
      a.say({ type: "bet", amountLamports: "500000000" });
      const n = b.of("bets").length;
      a.say({ type: "bet", amountLamports: "123" });
      expect(a.last()).toMatchObject({ type: "error", code: "invalid" });
      expect(b.of("bets")).toHaveLength(n);
      b.say({ type: "bet", amountLamports: "100000000" });
      expect(b.of("bets").at(-1)!.poolLamports).toBe("600000000");
    });

    it("locks bets once the match starts and delivers the rejection", () => {
      const { a, b } = lobby();
      a.say({ type: "bet", amountLamports: "500000000" });
      a.say({ type: "ready" });
      const n = b.of("bets").length;
      a.say({ type: "bet", amountLamports: "1000000000" });
      expect(a.last()).toMatchObject({ type: "error", code: "bets_locked" });
      expect(b.of("bets")).toHaveLength(n);
    });

    it("takes two players from lobby through bets to a finished match, then drops the room", () => {
      const { hub, client, a, b, aid, bid } = lobby();
      const code = a.of("lobby")[0]!.code;
      hub.advance(0);
      a.say({ type: "bet", amountLamports: "500000000" });
      b.say({ type: "bet", amountLamports: "1000000000" });
      a.say({ type: "ready" });

      for (const s of [a, b]) {
        const types = s.sent.map((m) => m.type);
        expect(types).toContain("start");
        expect(types.lastIndexOf("bets")).toBeLessThan(types.indexOf("start"));
        expect(s.of("bets").at(-1)).toMatchObject({
          entries: [{ playerId: aid, color: 0 }, { playerId: bid, color: 1 }],
          poolLamports: "1500000000",
        });
        expect(s.of("start")[0]!.players.filter((p) => p.bot)).toEqual([]);
      }
      expect(a.of("bets").at(-1)).toEqual(b.of("bets").at(-1));

      const betCounts = [a.of("bets").length, b.of("bets").length];
      b.say({ type: "bet", amountLamports: "100000000" });
      expect(b.last()).toMatchObject({ type: "error", code: "bets_locked" });
      expect([a.of("bets").length, b.of("bets").length]).toEqual(betCounts);

      // ann keeps walking out into the lava every round; bob stands still, so bob (colour 1) takes the match.
      let t = 0;
      for (let i = 0; i < 6000 && a.of("end").length === 0; i++) {
        if (i % 30 === 0) a.say({ type: "input", seq: i, move: { x: 1000, y: 0 } });
        t += TICK_MS;
        hub.advance(t);
      }
      hub.advance(t + TICK_MS);

      const winner = b.of("start")[0]!.players.find((p) => p.name === "bob")!;
      expect(winner.color).toBe(1);
      for (const s of [a, b]) expect(s.of("end")).toEqual([{ type: "end", winner: winner.id }]);

      expect(hub.roomCount).toBe(0);
      for (const s of [a, b]) {
        s.say({ type: "bet", amountLamports: "100000000" });
        expect(s.last()).toMatchObject({ type: "error", code: "not_in_room" });
      }
      const late = client("cat");
      late.say({ type: "join", code });
      expect(late.last()).toMatchObject({ type: "error", code: "unknown_room" });
    });
  });

  describe("reconnect", () => {
    const match = () => {
      const { hub, client } = setup();
      const a = client("ann");
      const b = client("bob");
      a.say({ type: "create" });
      b.say({ type: "join", code: a.of("lobby")[0]!.code });
      a.say({ type: "ready" });
      hub.advance(0);
      return { hub, client, a, b, token: b.of("welcome")[0]!.token, bid: b.of("welcome")[0]!.id };
    };
    const back = (client: (n?: string) => FakeSocket, token: string): FakeSocket => {
      const s = client();
      s.say({ type: "hello", name: "bob", token });
      return s;
    };

    it("same token rebinds into the seat: welcome, then a fresh snap, then play continues", () => {
      const { hub, client, b, token, bid } = match();
      b.conn.close();
      hub.advance(10_000);
      const b2 = back(client, token);
      expect(b2.sent.map((m) => m.type).slice(0, 2)).toEqual(["welcome", "snap"]);
      expect(b2.of("welcome")[0]).toMatchObject({ id: bid, token });
      const n = b2.sent.length;
      hub.advance(10_000 + TICK_MS * 3);
      expect(b2.sent.length).toBeGreaterThan(n);
      expect(hub.playerCount).toBe(2);
    });

    it("a token whose 30 s ran out is a new session and the seat stays a bot", () => {
      const { hub, client, b, token } = match();
      b.conn.close();
      hub.advance(31_000);
      const b2 = back(client, token);
      expect(b2.of("welcome")[0]!.id).not.toBe(b.of("welcome")[0]!.id);
      expect(b2.of("snap")).toHaveLength(0);
      hub.advance(31_000 + TICK_MS * 3);
      expect(b2.of("snap")).toHaveLength(0);
    });

    it("a wrong token cannot take the seat", () => {
      const { hub, client, b } = match();
      b.conn.close();
      const x = back(client, "nottherealtoken");
      expect(x.of("welcome")[0]!.id).not.toBe(b.of("welcome")[0]!.id);
      hub.advance(TICK_MS * 3);
      expect(x.of("snap")).toHaveLength(0);
    });

    it("a reconnect while the old socket is open replaces it", () => {
      const { hub, client, b, token, bid } = match();
      const b2 = back(client, token);
      expect(b.closed?.code).toBe(4000);
      expect(b2.of("welcome")[0]!.id).toBe(bid);
      b.conn.close(); // late close of the replaced socket must not drop the new one
      const n = b2.sent.length;
      hub.advance(TICK_MS * 3);
      expect(b2.sent.length).toBeGreaterThan(n);
    });

    it("a double close does not restart the timer", () => {
      const { hub, client, b, token } = match();
      b.conn.close();
      hub.advance(20_000);
      b.conn.close();
      hub.advance(30_000);
      const b2 = back(client, token);
      expect(b2.of("snap")).toHaveLength(0);
    });
  });
});
