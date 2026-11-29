// Glue between onlineFlow and NetClient. Holds the flow and applies each result's side effects.
// NetClient and the factory are injected, so tests use fakes.
import type { ServerMessage } from "@cinderpit/protocol";
import { NetClient, type NetHandlers, type Timers, type TransportFactory } from "./net.js";
import { sanitizeName } from "./playerName.js";
import { initialFlow, reduce, type Flow, type FlowEvent } from "./onlineFlow.js";

export class OnlineSession {
  flow: Flow = initialFlow();
  private net: NetClient | null = null;

  constructor(
    private readonly factory: TransportFactory,
    private readonly timers: Timers,
    private readonly getName: () => string,
    private readonly onChange: () => void = () => {},
    private readonly onMessage: (msg: ServerMessage) => void = () => {},
  ) {}

  dispatch(ev: FlowEvent): void {
    const r = reduce(this.flow, ev);
    this.flow = r.flow;
    if (r.close) this.dropNet();
    // Never open a second NetClient over a live one: connect() twice would leak the transport.
    if (r.connect && this.net === null) {
      const handlers: NetHandlers = {
        onMessage: (msg) => { this.onMessage(msg); this.dispatch({ type: "message", msg }); },
        onStatus: (status) => this.dispatch({ type: "status", status }),
        onPing: (rttMs) => this.dispatch({ type: "ping", rttMs }),
      };
      const net = new NetClient(this.factory, this.timers, sanitizeName(this.getName()), handlers);
      this.net = net;
      net.connect();
    }
    for (const m of r.send) this.net?.send(m);
    this.onChange();
  }

  /** Send an input with the next seq; returns the seq, or null when not connected. */
  sendInput(input: Parameters<NetClient["sendInput"]>[0]): number | null {
    return this.net?.sendInput(input) ?? null;
  }

  private dropNet(): void {
    const n = this.net;
    this.net = null;
    n?.close();
  }
}
