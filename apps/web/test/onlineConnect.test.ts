import { describe, expect, it } from "vitest";
import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { OnlineSession } from "../src/onlineConnect";
import type { Timers, Transport } from "../src/net";

class FakeTransport implements Transport {
  sent: ClientMessage[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((t: string) => void) | null = null;
  onclose: (() => void) | null = null;
  send(text: string): void { const r = decode(text); if (r.ok) this.sent.push(r.msg as ClientMessage); }
  close(): void { this.closed = true; }
  recv(msg: ServerMessage): void { const r = encode(msg); if (r.ok) this.onmessage?.(r.text); }
}
const timers: Timers = { now: () => 0, setTimeout: () => 1, clearTimeout: () => {} };
const setup = (name = () => "Ann") => {
  const ts: FakeTransport[] = [];
  const s = new OnlineSession(() => { const t = new FakeTransport(); ts.push(t); return t; }, timers, name);
  return { s, ts };
};
const welcome: ServerMessage = { type: "welcome", id: 3, token: "" } as ServerMessage;

describe("OnlineSession", () => {
  it("sends hello then the intent after welcome", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "action", action: "create" });
    ts[0]!.onopen?.();
    expect(ts[0]!.sent[0]).toMatchObject({ type: "hello", name: "Ann" });
    ts[0]!.recv(welcome);
    expect(ts[0]!.sent.some((m) => m.type === "create")).toBe(true);
    expect(s.flow.state.kind).toBe("connecting");
  });
  it("joins with the code", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "join", code: "abcde" });
    ts[0]!.onopen?.();
    ts[0]!.recv(welcome);
    expect(ts[0]!.sent).toContainEqual({ type: "join", code: "ABCDE" });
  });
  it("a double click opens only one transport", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "action", action: "quickplay" });
    s.dispatch({ type: "action", action: "quickplay" });
    s.dispatch({ type: "action", action: "create" });
    expect(ts).toHaveLength(1);
  });
  it("a malformed code opens nothing", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "join", code: "nope" });
    expect(ts).toHaveLength(0);
    expect(s.flow.state).toEqual({ kind: "menu", error: "bad_code" });
  });
  it("leave closes the transport and allows a fresh connect", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "action", action: "quickplay" });
    s.dispatch({ type: "action", action: "leave" });
    expect(ts[0]!.closed).toBe(true);
    s.dispatch({ type: "action", action: "create" });
    expect(ts).toHaveLength(2);
  });
  it("a fatal server error returns to the menu with the code", () => {
    const { s, ts } = setup();
    s.dispatch({ type: "action", action: "quickplay" });
    ts[0]!.onopen?.();
    ts[0]!.recv({ type: "error", code: "room_full", message: "full" } as ServerMessage);
    expect(s.flow.state).toEqual({ kind: "menu", error: "room_full" });
    expect(ts[0]!.closed).toBe(true);
  });
  it("hello never carries an empty or whitespace name", () => {
    for (const raw of ["", "   ", "\t\n"]) {
      const { s, ts } = setup(() => raw);
      s.dispatch({ type: "action", action: "quickplay" });
      ts[0]!.onopen?.();
      expect(ts[0]!.sent[0]).toMatchObject({ type: "hello", name: "Warlock" });
    }
  });
});
