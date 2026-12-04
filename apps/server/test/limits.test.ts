import { describe, expect, it } from "vitest";
import { decode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { Hub } from "../src/hub.js";
import type { ConnectInfo, HubConnection, HubSocket } from "../src/hub.js";
import type { LimitsConfig } from "../src/limits.js";
import { DEFAULT_LIMITS, IpCounter, RateLimiter, byteLength, idleExpired, originAllowed } from "../src/limits.js";

class FakeSocket implements HubSocket {
  sent: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
  conn!: HubConnection;
  send(text: string): void {
    const d = decode(text);
    if (d.ok) this.sent.push(d.msg as ServerMessage);
  }
  close(code: number, reason: string): void { this.closed = { code, reason }; }
  say(m: ClientMessage | string): void { this.conn.message(typeof m === "string" ? m : JSON.stringify(m)); }
  errors(): string[] { return this.sent.flatMap((m) => (m.type === "error" ? [m.code] : [])); }
}

function setup(limits: Partial<LimitsConfig> = {}) {
  let n = 0;
  const hub = new Hub({ maxRooms: 8, rand: () => ((n = (n * 7 + 3) % 97) / 97), limits });
  const client = (info: ConnectInfo = {}, name?: string): FakeSocket => {
    const s = new FakeSocket();
    s.conn = hub.connect(s, info);
    if (name) s.say({ type: "hello", name });
    return s;
  };
  return { hub, client };
}

describe("limits primitives", () => {
  it("rate limiter drops over the limit, closes on the 3rd violation, and resets each second", () => {
    const r = new RateLimiter(2, 3);
    expect([r.check(0), r.check(10), r.check(20), r.check(30)]).toEqual(["ok", "ok", "drop", "drop"]);
    expect(r.check(1000)).toBe("ok");
    expect(r.check(1001)).toBe("ok");
    expect(r.check(1002)).toBe("close");
  });
  it("IP counter caps, releases and cleans up", () => {
    const c = new IpCounter(2);
    expect([c.acquire("a"), c.acquire("a"), c.acquire("a"), c.acquire("b")]).toEqual([true, true, false, true]);
    c.release("a");
    expect(c.acquire("a")).toBe(true);
    c.release("b");
    expect(c.count("b")).toBe(0);
  });
  it("origin allowlist", () => {
    expect(originAllowed([], undefined)).toBe(true);
    expect(originAllowed(["https://a"], "https://a")).toBe(true);
    expect(originAllowed(["https://a"], "https://b")).toBe(false);
    expect(originAllowed(["https://a"], undefined)).toBe(false);
  });
  it("idleExpired and byteLength", () => {
    expect(idleExpired(0, 999, 1000)).toBe(false);
    expect(idleExpired(0, 1000, 1000)).toBe(true);
    expect(byteLength("aé€😀")).toBe(1 + 2 + 3 + 4);
  });
});

describe("Hub abuse limits", () => {
  it("drops messages over the rate limit and closes after 3 violations", () => {
    const { hub, client } = setup({ maxMsgsPerSec: 2 });
    hub.advance(0);
    const a = client({}, "ann"); // message 1
    a.say({ type: "ping", t: 1 }); // 2
    a.say({ type: "ping", t: 2 }); // violation 1, dropped
    a.say({ type: "ping", t: 3 }); // violation 2
    expect(a.sent.filter((m) => m.type === "pong")).toHaveLength(1);
    expect(a.closed).toBeNull();
    a.say({ type: "ping", t: 4 }); // violation 3
    expect(a.closed?.code).toBe(1008);
    expect(hub.playerCount).toBe(0);
    hub.advance(1000);
    const b = client({}, "bob");
    b.say({ type: "ping", t: 1 });
    expect(b.closed).toBeNull();
  });

  it("rejects messages over the size limit without closing", () => {
    const { client } = setup({ maxMsgBytes: 50 });
    const a = client({}, "ann");
    a.say(JSON.stringify({ type: "hello", name: "x".repeat(100) }));
    expect(a.errors()).toEqual(["too_large"]);
    expect(a.closed).toBeNull();
  });

  it("counts oversize messages toward the rate limit and closes on the 3rd violation", () => {
    const { hub, client } = setup({ maxMsgsPerSec: 2, maxMsgBytes: 50 });
    hub.advance(0);
    const a = client();
    const big = "x".repeat(100);
    a.say(big); // 1: within the rate, rejected as too large
    a.say(big); // 2: same
    expect(a.errors()).toEqual(["too_large", "too_large"]);
    a.say(big); // violation 1: dropped silently
    a.say(big); // violation 2: dropped silently
    expect(a.errors()).toEqual(["too_large", "too_large"]);
    expect(a.closed).toBeNull();
    a.say(big); // violation 3: closed
    expect(a.closed?.code).toBe(1008);
    expect(a.errors()).toEqual(["too_large", "too_large", "rate_limited"]);
    expect(hub.playerCount).toBe(0);
  });

  it("refuses the 11th connection from one IP and frees the slot on close", () => {
    const { hub, client } = setup();
    const socks = Array.from({ length: 10 }, () => client({ ip: "1.2.3.4" }));
    const eleventh = client({ ip: "1.2.3.4" });
    expect(eleventh.closed?.code).toBe(1008);
    expect(hub.playerCount).toBe(10);
    expect(client({ ip: "5.6.7.8" }).closed).toBeNull();
    socks[0]!.conn.close();
    expect(client({ ip: "1.2.3.4" }).closed).toBeNull();
  });

  it("refuses a bad origin and accepts an allowed one", () => {
    const { hub, client } = setup({ allowedOrigins: ["https://play.example"] });
    expect(client({ origin: "https://evil.example" }).closed?.code).toBe(1008);
    expect(client({}).closed?.code).toBe(1008);
    expect(client({ origin: "https://play.example" }).closed).toBeNull();
    expect(hub.playerCount).toBe(1);
  });

  const lobby = () => {
    const { hub, client } = setup({ emptyRoomMs: 10 ** 9 });
    hub.advance(0);
    const a = client({}, "ann");
    a.say({ type: "create" });
    return { hub, a };
  };

  it("closes a lobby that only receives pings after idleLobbyMs", () => {
    const { hub, a } = lobby();
    for (let t = 60_000; t < DEFAULT_LIMITS.idleLobbyMs; t += 60_000) {
      hub.advance(t);
      a.say({ type: "ping", t });
    }
    hub.advance(DEFAULT_LIMITS.idleLobbyMs - 1);
    a.say({ type: "ping", t: 1 });
    expect(hub.roomCount).toBe(1);
    hub.advance(DEFAULT_LIMITS.idleLobbyMs);
    expect(hub.roomCount).toBe(0);
    expect(a.errors()).toContain("room_closed");
    expect(a.closed?.code).toBe(1000);
  });

  it.each<[string, ClientMessage]>([
    ["setBots", { type: "setBots", count: 1 }],
    ["bet", { type: "bet", amountLamports: "100000000" }],
  ])("resets the idle-lobby clock on %s", (_name, action) => {
    const { hub, a } = lobby();
    hub.advance(9 * 60_000);
    a.say(action);
    expect(a.errors()).toEqual([]);
    hub.advance(19 * 60_000 - 1);
    expect(hub.roomCount).toBe(1);
    hub.advance(19 * 60_000);
    expect(hub.roomCount).toBe(0);
  });

  it.each([
    ["an undecodable", "not json", "not_json"],
    ["an oversized", "x".repeat(DEFAULT_LIMITS.maxMsgBytes + 1), "too_large"],
  ])("does not reset the idle-lobby clock on %s message", (_name, text, code) => {
    const { hub, a } = lobby();
    hub.advance(9 * 60_000);
    a.say(text);
    expect(a.errors()).toEqual([code]);
    hub.advance(10 * 60_000);
    expect(hub.roomCount).toBe(0);
  });

  it("closes a started room with no humans once the empty-room timeout passes", () => {
    // A short timeout: a started match would otherwise end on its own within a minute of catch-up.
    const { hub, client } = setup({ emptyRoomMs: 1000 });
    hub.advance(0);
    const a = client({}, "ann");
    a.say({ type: "create" });
    a.say({ type: "setBots", count: 3 });
    a.say({ type: "ready" });
    hub.advance(50);
    a.conn.close();
    hub.advance(100); // room notices it is empty
    expect(hub.roomCount).toBe(1);
    hub.advance(1099);
    expect(hub.roomCount).toBe(1);
    hub.advance(1100);
    expect(hub.roomCount).toBe(0);
  });

  it("defaults are 10 minutes for lobbies and 1 minute for empty rooms", () => {
    expect(DEFAULT_LIMITS.idleLobbyMs).toBe(600_000);
    expect(DEFAULT_LIMITS.emptyRoomMs).toBe(60_000);
  });
});
