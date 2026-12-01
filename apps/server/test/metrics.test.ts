import { describe, expect, it } from "vitest";
import { Metrics } from "../src/metrics.js";
import { createLogger } from "../src/log.js";
import { routeHttp } from "../src/http.js";

describe("Metrics", () => {
  it("renders gauges and counters as plain text", () => {
    const m = new Metrics();
    m.inc("ticks_total", 5);
    m.inc("dropped_messages_total");
    m.inc("dropped_messages_total");
    const out = m.render({ rooms: 2, players: 7 });
    expect(out).toContain("cinderpit_rooms 2\n");
    expect(out).toContain("cinderpit_players 7\n");
    expect(out).toContain("cinderpit_ticks_total 5\n");
    expect(out).toContain("cinderpit_dropped_messages_total 2\n");
    expect(out).toContain("cinderpit_rooms_created_total 0\n");
    expect(out.endsWith("\n")).toBe(true);
  });
});

describe("createLogger", () => {
  it("writes one JSON line per event with injected time", () => {
    const lines: string[] = [];
    const log = createLogger((l) => lines.push(l), () => 1234);
    log.log("room_created", { code: "ABCD" });
    log.log("limit_hit", { limit: "rate", t: 1, event: "spoof" });
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0]!)).toEqual({ code: "ABCD", t: 1234, event: "room_created" });
    expect(JSON.parse(lines[1]!)).toMatchObject({ t: 1234, event: "limit_hit", limit: "rate" });
    expect(lines.every((l) => !l.includes("\n"))).toBe(true);
  });
});

describe("routeHttp", () => {
  const deps = { metrics: new Metrics(), gauges: () => ({ rooms: 1, players: 3 }), read: () => null };
  it("serves /healthz and /metrics before static files", () => {
    expect(routeHttp("GET", "/healthz", deps).body).toBe("ok\n");
    expect(routeHttp("GET", "/metrics?x=1", deps).body).toContain("cinderpit_players 3");
    expect(routeHttp("GET", "/nothing.js", deps).status).toBe(404);
  });
  it("healthAnywhere: a host that sends only this server's own routes gets ok for any plain request, but /metrics still works", () => {
    const d = { ...deps, healthAnywhere: true };
    expect(routeHttp("GET", "/api/ws", d).body).toBe("ok\n");
    expect(routeHttp("GET", "/anything", d).status).toBe(200);
    expect(routeHttp("GET", "/metrics", d).body).toContain("cinderpit_players 3");
    expect(routeHttp("GET", "/anything", deps).status).toBe(404); // off by default
  });
});
