import { describe, expect, it } from "vitest";
import { checkHealthz, formatResult, httpBase, runSmoke, siteOrigin } from "./smokeProd";
import type { SmokeDeps, SocketLike } from "./smokeProd";

class FakeSocket implements SocketLike {
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(private script: (s: FakeSocket) => void) {}
  send(t: string): void { this.sent.push(t); }
  close(): void { this.closed = true; }
  start(): void { queueMicrotask(() => this.script(this)); }
  /** Opens now and runs `rest` one macrotask later, after the runner has attached its message handlers. */
  openThen(rest: () => void): void { this.onopen?.(); setTimeout(rest, 0); }
}

interface Opts {
  status?: number; body?: string; fetchThrows?: boolean; fetchHangs?: boolean;
  script?: (s: FakeSocket) => void; openThrows?: boolean; fireTimers?: boolean;
}

function make(o: Opts) {
  const timers: (() => void)[] = [];
  const sock = new FakeSocket(o.script ?? ((s) => {
    s.openThen(() => {
      s.onmessage?.({ data: JSON.stringify({ type: "welcome", id: 0, token: "" }) });
      s.onmessage?.({ data: JSON.stringify({ type: "lobby", code: "ABCD", players: [], host: 0 }) });
      s.onmessage?.({ data: JSON.stringify({ type: "snap", tick: 1 }) });
    });
  }));
  const seen: { url?: string; origin?: string; fetched?: string } = {};
  const deps: SmokeDeps = {
    fetch: (url) => {
      seen.fetched = url;
      if (o.fetchThrows) return Promise.reject(new Error("ECONNREFUSED"));
      if (o.fetchHangs) return new Promise(() => {});
      return Promise.resolve({ status: o.status ?? 200, text: () => Promise.resolve(o.body ?? "ok\n") });
    },
    openSocket: (url, origin) => {
      if (o.openThrows) throw new Error("bad url");
      seen.url = url; seen.origin = origin;
      sock.start();
      return sock;
    },
    setTimer: (fn) => { timers.push(fn); return () => {}; },
  };
  return { deps, sock, seen, timers };
}

const run = (o: Opts, site = "https://game.example.com/x") => {
  const m = make(o);
  return { m, p: runSmoke("wss://srv.example.com", site, m.deps) };
};

describe("smoke-prod helpers", () => {
  it("maps ws urls to http", () => {
    expect(httpBase("wss://a.b/")).toBe("https://a.b");
    expect(httpBase("ws://a.b:8080")).toBe("http://a.b:8080");
  });
  it("derives the site origin and rejects non-http urls", () => {
    expect(siteOrigin("https://game.example.com/x?y")).toBe("https://game.example.com");
    expect(siteOrigin("not a url")).toBeNull();
    expect(siteOrigin("ftp://x.y")).toBeNull();
  });
  it("formats PASS and FAIL lines", () => {
    expect(formatResult({ step: "healthz", ok: true })).toBe("PASS healthz");
    expect(formatResult({ step: "healthz", ok: false, reason: "x" })).toBe("FAIL healthz: x");
  });
});

describe("runSmoke", () => {
  it("passes all steps and sends hello, create, ready with the site origin", async () => {
    const { m, p } = run({});
    const r = await p;
    expect(r.map(formatResult)).toEqual(["PASS healthz", "PASS websocket", "PASS snapshot"]);
    expect(m.seen.fetched).toBe("https://srv.example.com/healthz");
    expect(m.seen.origin).toBe("https://game.example.com");
    expect(m.sock.sent.map((s) => (JSON.parse(s) as { type: string }).type)).toEqual(["hello", "create", "setBots", "ready"]);
    expect(m.sock.closed).toBe(true);
  });
  it("fails on a bad site url without any request", async () => {
    const { m, p } = run({}, "nope");
    expect((await p).map(formatResult)[0]).toMatch(/^FAIL site-url/);
    expect(m.seen.fetched).toBeUndefined();
  });
  it("fails healthz on a non-200 and stops", async () => {
    const r = await run({ status: 503 }).p;
    expect(r).toEqual([{ step: "healthz", ok: false, reason: "status 503, expected 200" }]);
  });
  it("fails healthz on an unexpected body", async () => {
    const r = await run({ body: "<html>" }).p;
    expect(r[0]).toMatchObject({ ok: false, step: "healthz" });
  });
  it("fails healthz when the request throws", async () => {
    const r = await run({ fetchThrows: true }).p;
    expect(formatResult(r[0]!)).toContain("ECONNREFUSED");
  });
  it("fails healthz on timeout", async () => {
    const { m, p } = run({ fetchHangs: true });
    await Promise.resolve();
    m.timers[0]!();
    expect(formatResult((await p)[0]!)).toMatch(/^FAIL healthz: no response/);
  });
  it("fails websocket on error", async () => {
    const r = await run({ script: (s) => s.onerror?.() }).p;
    expect(formatResult(r[1]!)).toMatch(/^FAIL websocket: connection error/);
  });
  it("fails websocket when closed before open (origin refused)", async () => {
    const r = await run({ script: (s) => s.onclose?.() }).p;
    expect(formatResult(r[1]!)).toMatch(/^FAIL websocket: closed before open/);
  });
  it("fails websocket when the socket cannot be created", async () => {
    const r = await run({ openThrows: true }).p;
    expect(formatResult(r[1]!)).toMatch(/^FAIL websocket: could not open: bad url/);
  });
  it("fails websocket on open timeout", async () => {
    const { m, p } = run({ script: () => {} });
    await new Promise((r) => setTimeout(r, 0));
    m.timers[1]!();
    expect(formatResult((await p)[1]!)).toMatch(/^FAIL websocket: no open/);
  });
  it("fails snapshot on a malformed reply", async () => {
    const r = await run({ script: (s) => s.openThen(() => { s.onmessage?.({ data: "{nope" }); }) }).p;
    expect(formatResult(r[2]!)).toMatch(/^FAIL snapshot: malformed reply/);
  });
  it("fails snapshot on a reply without a type", async () => {
    const r = await run({ script: (s) => s.openThen(() => { s.onmessage?.({ data: "{}" }); }) }).p;
    expect(formatResult(r[2]!)).toMatch(/^FAIL snapshot: malformed reply \(no type\)/);
  });
  it("fails snapshot on a binary reply", async () => {
    const r = await run({ script: (s) => s.openThen(() => { s.onmessage?.({ data: new Uint8Array(1) }); }) }).p;
    expect(formatResult(r[2]!)).toMatch(/^FAIL snapshot: non-text/);
  });
  it("fails snapshot on a server error", async () => {
    const r = await run({ script: (s) => s.openThen(() => { s.onmessage?.({ data: JSON.stringify({ type: "error", code: "x", message: "no" }) }); }) }).p;
    expect(formatResult(r[2]!)).toBe("FAIL snapshot: server error x: no");
  });
  it("fails snapshot when the socket closes or errors after open", async () => {
    expect(formatResult((await run({ script: (s) => s.openThen(() => { s.onclose?.(); }) }).p)[2]!)).toMatch(/closed before a snapshot/);
    expect(formatResult((await run({ script: (s) => s.openThen(() => { s.onerror?.(); }) }).p)[2]!)).toMatch(/socket error/);
  });
  it("fails snapshot on timeout", async () => {
    const { m, p } = run({ script: (s) => s.onopen?.() });
    await new Promise((r) => setTimeout(r, 0));
    m.timers[m.timers.length - 1]!();
    expect(formatResult((await p)[2]!)).toMatch(/^FAIL snapshot: no snapshot/);
  });
});

describe("the health check asks the origin, whatever path the socket URL has", () => {
  it("wss://host/ws is checked at https://host/healthz, not /ws/healthz", async () => {
    const asked: string[] = [];
    const r = await checkHealthz("wss://srv.example.com/ws", { fetch: async (u) => (asked.push(u), { status: 200, text: async () => "ok\n" }), openSocket: () => { throw new Error("unused"); }, setTimer: () => () => {} });
    expect(r).toEqual({ step: "healthz", ok: true });
    expect(asked).toEqual(["https://srv.example.com/healthz"]);
  });
});
