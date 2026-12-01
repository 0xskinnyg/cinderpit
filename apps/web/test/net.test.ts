import { describe, expect, it } from "vitest";
import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { NetClient, PING_INTERVAL_MS, reconnectDelay } from "../src/net";
import type { Timers, Transport } from "../src/net";

class FakeTransport implements Transport {
  sent: ClientMessage[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((t: string) => void) | null = null;
  onclose: (() => void) | null = null;
  send(text: string) { const r = decode(text); if (r.ok) this.sent.push(r.msg as ClientMessage); }
  close() { this.closed = true; }
  serve(msg: ServerMessage) { const r = encode(msg); if (r.ok) this.onmessage?.(r.text); }
}

class FakeTimers implements Timers {
  t = 1000;
  private next = 1;
  private pending = new Map<number, { at: number; fn: () => void }>();
  now() { return this.t; }
  setTimeout(fn: () => void, ms: number) { const id = this.next++; this.pending.set(id, { at: this.t + ms, fn }); return id; }
  clearTimeout(h: unknown) { this.pending.delete(h as number); }
  get count() { return this.pending.size; }
  advance(ms: number) {
    const end = this.t + ms;
    for (;;) {
      let best: [number, { at: number; fn: () => void }] | undefined;
      for (const e of this.pending) if (e[1].at <= end && (!best || e[1].at < best[1].at)) best = e;
      if (!best) break;
      this.pending.delete(best[0]);
      this.t = best[1].at;
      best[1].fn();
    }
    this.t = end;
  }
}

function setup() {
  const transports: FakeTransport[] = [];
  const timers = new FakeTimers();
  const got: ServerMessage[] = [];
  const statuses: string[] = [];
  const client = new NetClient(() => { const t = new FakeTransport(); transports.push(t); return t; }, timers, "ann",
    { onMessage: (m) => got.push(m), onStatus: (s) => statuses.push(s) });
  return { transports, timers, got, statuses, client };
}
const last = <T,>(a: T[]) => a[a.length - 1]!;

describe("reconnectDelay", () => {
  it("doubles from 0.5 s to a cap of 8 s", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 40].map(reconnectDelay)).toEqual([500, 1000, 2000, 4000, 8000, 8000, 8000, 8000]);
  });
  it("treats negative or fractional attempts safely", () => {
    expect(reconnectDelay(-3)).toBe(500);
    expect(reconnectDelay(1.9)).toBe(1000);
  });
});

describe("NetClient", () => {
  it("sends hello without a token on first connect and stores the welcome token", () => {
    const { transports, client } = setup();
    client.connect();
    transports[0]!.onopen?.();
    expect(transports[0]!.sent[0]).toEqual({ type: "hello", name: "ann" });
    transports[0]!.serve({ type: "welcome", id: 3, token: "tok" });
    expect(client.token).toBe("tok");
    expect(client.playerId).toBe(3);
  });

  it("reconnects with backoff 0.5,1,2,4,8,8 and reuses the same token", () => {
    const { transports, timers, client } = setup();
    client.connect();
    transports[0]!.onopen?.();
    transports[0]!.serve({ type: "welcome", id: 1, token: "tok" });
    transports[0]!.onclose?.();
    for (const d of [500, 1000, 2000, 4000, 8000, 8000]) {
      const n = transports.length;
      timers.advance(d - 1);
      expect(transports.length).toBe(n); // not yet
      timers.advance(1);
      expect(transports.length).toBe(n + 1);
      last(transports).onclose?.(); // fails before opening
    }
    timers.advance(8000);
    last(transports).onopen?.();
    expect(last(transports).sent[0]).toEqual({ type: "hello", name: "ann", token: "tok" });
  });

  it("resets the backoff after a successful welcome", () => {
    const { transports, timers, client } = setup();
    client.connect();
    transports[0]!.onclose?.();
    timers.advance(500);
    transports[1]!.onclose?.();
    timers.advance(1000);
    transports[2]!.onopen?.();
    transports[2]!.serve({ type: "welcome", id: 1, token: "t2" });
    transports[2]!.onclose?.();
    timers.advance(499);
    expect(transports.length).toBe(3);
    timers.advance(1);
    expect(transports.length).toBe(4);
  });

  it("does not reconnect after close()", () => {
    const { transports, timers, client, statuses } = setup();
    client.connect();
    transports[0]!.onopen?.();
    client.close();
    expect(transports[0]!.closed).toBe(true);
    transports[0]!.onclose?.();
    timers.advance(20000);
    expect(transports.length).toBe(1);
    expect(last(statuses)).toBe("closed");
    expect(timers.count).toBe(0);
  });

  it("numbers inputs with an incrementing seq and refuses while offline", () => {
    const { transports, client } = setup();
    client.connect();
    expect(client.sendInput({ move: { x: 1, y: 0 } })).toBeNull();
    transports[0]!.onopen?.();
    expect(client.sendInput({ move: { x: 1, y: 0 } })).toBe(0);
    expect(client.sendInput({ cast: { spell: "fireball", x: 2, y: 3 } })).toBe(1);
    const inputs = transports[0]!.sent.filter((m) => m.type === "input");
    expect(inputs.map((m) => (m as { seq: number }).seq)).toEqual([0, 1]);
  });

  it("measures ping RTT from pong using the injected clock", () => {
    const { transports, timers, client } = setup();
    client.connect();
    transports[0]!.onopen?.();
    const ping = transports[0]!.sent.find((m) => m.type === "ping") as { t: number };
    expect(ping.t).toBe(1000);
    timers.advance(42);
    transports[0]!.serve({ type: "pong", t: ping.t });
    expect(client.rtt).toBe(42);
    timers.advance(PING_INTERVAL_MS);
    expect(transports[0]!.sent.filter((m) => m.type === "ping").length).toBe(2);
  });

  it("drops malformed and oversized messages and forwards valid ones", () => {
    const { transports, got, client } = setup();
    client.connect();
    transports[0]!.onopen?.();
    transports[0]!.onmessage?.("not json");
    transports[0]!.onmessage?.(JSON.stringify({ type: "snap", tick: "x" }));
    transports[0]!.onmessage?.("x".repeat(5000));
    expect(got).toEqual([]);
    transports[0]!.serve({ type: "end", winner: 2 });
    expect(got).toEqual([{ type: "end", winner: 2 }]);
  });

  it("closes the first transport when connect() is called twice and ignores its events", () => {
    const { transports, timers, got, statuses, client } = setup();
    client.connect();
    transports[0]!.onopen?.();
    client.connect();
    expect(transports.length).toBe(2);
    expect(transports[0]!.closed).toBe(true);
    expect(transports[1]!.closed).toBe(false);
    const n = statuses.length;
    transports[0]!.serve({ type: "end", winner: 1 });
    transports[0]!.onclose?.();
    expect(got).toEqual([]);
    expect(statuses.length).toBe(n);
    timers.advance(20000);
    expect(transports.length).toBe(2);
    transports[1]!.onopen?.();
    expect(client.sendInput({ move: { x: 1, y: 0 } })).toBe(0);
    expect(transports[1]!.sent.filter((m) => m.type === "input").length).toBe(1);
  });

  it("cancels a pending reconnect when connect() is called again", () => {
    const { transports, timers, client } = setup();
    client.connect();
    transports[0]!.onclose?.(); // schedules a reconnect
    expect(timers.count).toBe(1);
    client.connect();
    expect(transports.length).toBe(2);
    timers.advance(20000);
    expect(transports.length).toBe(2);
  });

  it("ignores events from a stale transport", () => {
    const { transports, timers, got, client } = setup();
    client.connect();
    transports[0]!.onclose?.();
    timers.advance(500);
    transports[0]!.serve({ type: "end", winner: 1 });
    expect(got).toEqual([]);
  });
});
