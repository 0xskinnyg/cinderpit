import { describe, expect, it } from "vitest";
import { Hub } from "../src/hub.js";
import type { HubEvent, HubSocket } from "../src/hub.js";

const sock = (): HubSocket => ({ send: () => {}, close: () => {} });

describe("Hub events", () => {
  it("reports room creation, oversize drops and origin refusals", () => {
    const events: HubEvent[] = [];
    let n = 0;
    const hub = new Hub({ maxRooms: 2, rand: () => ((n = (n + 0.137) % 1), n), onEvent: (e) => events.push(e), limits: { maxMsgBytes: 50, allowedOrigins: ["https://ok"] } });
    hub.connect(sock(), { origin: "https://bad" });
    const c = hub.connect(sock(), { origin: "https://ok" });
    c.message(JSON.stringify({ type: "hello", name: "ann" }));
    c.message(JSON.stringify({ type: "create" }));
    c.message("x".repeat(100));
    expect(events.map((e) => e.type)).toEqual(["limit_hit", "room_created", "limit_hit", "message_dropped"]);
    expect(events[0]).toEqual({ type: "limit_hit", limit: "origin" });
    expect(events[2]).toEqual({ type: "limit_hit", limit: "too_large" });
  });
});
