import { describe, expect, it } from "vitest";
import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { Hub } from "../../server/src/hub.js";
import type { HubConnection } from "../../server/src/hub.js";
import { TICK_MS } from "../../server/src/room.js";
import { AgentClient, botBrain } from "../src/index.js";
import type { AgentIntent, AgentTransport } from "../src/index.js";

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
}

/** Wires an AgentClient to a Hub with in-memory sockets and records both directions. */
function connect(hub: Hub, clock: { now: number }, name: string, intent: AgentIntent) {
  const toServer: ClientMessage[] = [];
  const toAgent: ServerMessage[] = [];
  let conn!: HubConnection;
  let agentClosed = false;
  const transport: AgentTransport = {
    send: (text) => { const d = decode(text); if (d.ok) toServer.push(d.msg as ClientMessage); conn.message(text); },
    close: () => { agentClosed = true; conn.close(); },
  };
  const agent = new AgentClient({ transport, now: () => clock.now, name, intent, makeBrain: (seed, id) => botBrain(seed, id) });
  conn = hub.connect({
    send: (text) => { const d = decode(text); if (d.ok) toAgent.push(d.msg as ServerMessage); agent.receive(text); },
    close: () => {},
  });
  agent.open();
  return { agent, toServer, toAgent, closed: () => agentClosed };
}

function setup() {
  const clock = { now: 0 };
  const hub = new Hub({ maxRooms: 2, rand: lcg(9) });
  const run = (maxTicks: number, until: () => boolean) => {
    for (let i = 0; i < maxTicks && !until(); i++) { clock.now += TICK_MS; hub.advance(clock.now); }
  };
  return { clock, hub, run };
}

describe("AgentClient against the Hub", () => {
  it("plays a full match with valid inputs and receives end", () => {
    const { clock, hub, run } = setup();
    const a = connect(hub, clock, "agent", { type: "create" });
    run(30 * 60 * 10, () => a.agent.status === "ended");
    expect(a.agent.status).toBe("ended");
    const end = a.toAgent.find((m) => m.type === "end");
    expect(end).toBeDefined();
    expect(a.agent.winner).toBe((end as { winner: number }).winner);
    expect(a.toServer.filter((m) => m.type === "input").length).toBeGreaterThan(10);
    expect(a.toServer.slice(0, 4).map((m) => m.type)).toEqual(["hello", "create", "setBots", "ready"]);
    expect(a.toServer[0]).toMatchObject({ type: "hello", name: "agent" });
    expect(a.closed()).toBe(true);
    // the hub never rejected anything the agent sent
    expect(a.toAgent.filter((m) => m.type === "error")).toEqual([]);
  }, 20000);

  it("sends strictly increasing seq starting at 0", () => {
    const { clock, hub, run } = setup();
    const a = connect(hub, clock, "agent", { type: "create" });
    run(300, () => false);
    const seqs = a.toServer.flatMap((m) => (m.type === "input" ? [m.seq] : []));
    expect(seqs.length).toBeGreaterThan(5);
    expect(seqs[0]).toBe(0);
    for (let i = 1; i < seqs.length; i++) expect(seqs[i]).toBe(seqs[i - 1]! + 1);
  });

  it("sends nothing after end", () => {
    const { clock, hub, run } = setup();
    const a = connect(hub, clock, "agent", { type: "create" });
    run(30 * 60 * 10, () => a.agent.status === "ended");
    expect(a.agent.status).toBe("ended");
    const n = a.toServer.length;
    run(60, () => false);
    a.agent.receive(JSON.stringify({ type: "pong", t: 1 }));
    expect(a.toServer.length).toBe(n);
  });

  it("pings at the interval", () => {
    const { clock, hub, run } = setup();
    const a = connect(hub, clock, "agent", { type: "create" });
    run(30 * 7, () => false);
    expect(a.toServer.filter((m) => m.type === "ping").length).toBeGreaterThanOrEqual(3);
  });
});

describe("AgentClient guards (scripted server)", () => {
  function scripted() {
    const sent: ClientMessage[] = [];
    const agent = new AgentClient({
      transport: { send: (t) => { const d = decode(t); if (d.ok) sent.push(d.msg as ClientMessage); }, close: () => {} },
      now: () => 0, name: "agent", intent: { type: "create" }, makeBrain: (s, id) => botBrain(s, id),
    });
    const say = (m: ServerMessage) => { const e = encode(m); if (e.ok) agent.receive(e.text); };
    return { sent, agent, say };
  }
  const snap: ServerMessage = {
    type: "snap", tick: 1, ack: 0, warlocks: [], missiles: [], zones: [], arena: { radius: 10 },
  };
  const lobby: ServerMessage = { type: "lobby", code: "ABCDE", players: [{ id: 1, name: "agent", color: 0 }], host: 1, bots: 0 };

  it("drops malformed frames without changing state or sending", () => {
    const { sent, agent } = scripted();
    agent.receive("not json");
    agent.receive(JSON.stringify({ type: "welcome", id: "x" }));
    agent.receive("{".repeat(5000));
    expect(agent.playerId).toBeNull();
    expect(sent).toEqual([]);
  });

  it("never sends input before start, even when snaps arrive", () => {
    const { sent, say, agent } = scripted();
    agent.open();
    say({ type: "welcome", id: 1, token: "t" });
    say(lobby);
    say(snap);
    expect(sent.map((m) => m.type)).toEqual(["hello", "create", "setBots", "ready"]);
  });

  it("sends intent and ready only once", () => {
    const { sent, say } = scripted();
    say({ type: "welcome", id: 1, token: "t" });
    say({ type: "welcome", id: 1, token: "t" });
    say(lobby); say(lobby);
    expect(sent.filter((m) => m.type === "create")).toHaveLength(1);
    expect(sent.filter((m) => m.type === "ready")).toHaveLength(1);
  });

  it("ignores end before the match started, and stops on error", () => {
    const { agent, say } = scripted();
    say({ type: "end", winner: 0 });
    expect(agent.status).toBe("idle");
    say({ type: "error", code: "x", message: "m" });
    say({ type: "welcome", id: 1, token: "t" });
    expect(agent.playerId).toBeNull();
  });
});
