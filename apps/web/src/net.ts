// Client net layer. The transport sits behind an interface so tests use a fake; the clock
// and timers are injected so nothing here reads Date.now or calls setTimeout directly.
import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";

export interface Transport {
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((text: string) => void) | null;
  onclose: (() => void) | null;
}
/** Opens a fresh connection each call. */
export type TransportFactory = () => Transport;

export interface Timers {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export const RECONNECT_BASE_MS = 500;
export const RECONNECT_MAX_MS = 8000;
export const PING_INTERVAL_MS = 2000;

/** Delay before reconnect attempt `attempt` (0-based): 500, 1000, 2000, 4000, 8000, 8000... */
export function reconnectDelay(attempt: number): number {
  const a = Math.max(0, Math.floor(attempt));
  return Math.min(RECONNECT_BASE_MS * 2 ** Math.min(a, 16), RECONNECT_MAX_MS);
}

type InputMessage = Extract<ClientMessage, { type: "input" }>;

export interface NetHandlers {
  onMessage?(msg: ServerMessage): void;
  onStatus?(status: "connecting" | "open" | "reconnecting" | "closed"): void;
  onPing?(rttMs: number): void;
}

/** WebSocket-backed transport. Kept tiny and out of tests. */
export function webSocketFactory(url: string): TransportFactory {
  return () => {
    const ws = new WebSocket(url);
    const t: Transport = {
      send: (text) => ws.send(text),
      close: () => ws.close(),
      onopen: null, onmessage: null, onclose: null,
    };
    ws.onopen = () => t.onopen?.();
    ws.onmessage = (e) => { if (typeof e.data === "string") t.onmessage?.(e.data); };
    ws.onclose = () => t.onclose?.();
    return t;
  };
}

export class NetClient {
  token: string | undefined;
  playerId: number | undefined;
  rtt: number | null = null;

  private transport: Transport | null = null;
  private seq = 0;
  private attempt = 0;
  private wanted = false;
  private reconnecting = false;
  private open = false;
  private reconnectTimer: unknown = null;
  private pingTimer: unknown = null;

  constructor(
    private readonly factory: TransportFactory,
    private readonly timers: Timers,
    private readonly name: string,
    private readonly handlers: NetHandlers = {},
    token?: string,
  ) { this.token = token; }

  connect(): void {
    this.wanted = true;
    this.reconnecting = false;
    this.attempt = 0;
    // Detach and close any current transport so it cannot leak or fire stale events.
    this.clearTimers();
    const old = this.transport;
    this.transport = null;
    this.open = false;
    old?.close();
    this.open_();
  }

  close(): void {
    this.wanted = false;
    this.clearTimers();
    const t = this.transport;
    this.transport = null;
    this.open = false;
    t?.close();
    this.handlers.onStatus?.("closed");
  }

  /** Send a typed message; returns false if not connected or it fails to encode. */
  send(msg: ClientMessage): boolean {
    if (!this.open || !this.transport) return false;
    const r = encode(msg);
    if (!r.ok) return false;
    this.transport.send(r.text);
    return true;
  }

  /** Send an input with the next sequence number. Returns the seq used, or null if not sent. */
  sendInput(input: Omit<InputMessage, "type" | "seq">): number | null {
    const seq = this.seq;
    if (!this.send({ type: "input", seq, ...input })) return null;
    this.seq++;
    return seq;
  }

  private open_(): void {
    this.handlers.onStatus?.(this.reconnecting ? "reconnecting" : "connecting");
    const t = this.factory();
    this.transport = t;
    t.onopen = () => {
      if (this.transport !== t) return;
      this.open = true;
      this.handlers.onStatus?.("open");
      this.send({ type: "hello", name: this.name, ...(this.token !== undefined ? { token: this.token } : {}) });
      this.schedulePing();
    };
    t.onmessage = (text) => { if (this.transport === t) this.receive(text); };
    t.onclose = () => { if (this.transport === t) this.dropped(); };
  }

  private receive(text: string): void {
    const r = decode(text);
    if (!r.ok) return; // drop bad messages
    const msg = r.msg as ServerMessage | ClientMessage;
    switch (msg.type) {
      case "welcome":
        this.token = msg.token;
        this.playerId = msg.id;
        this.attempt = 0;
        this.handlers.onMessage?.(msg);
        return;
      case "pong":
        this.rtt = Math.max(0, this.timers.now() - msg.t);
        this.handlers.onPing?.(this.rtt);
        return;
      case "lobby": case "start": case "snap": case "events": case "end": case "error":
        this.handlers.onMessage?.(msg);
        return;
      default:
        return; // client-only message types from the server are ignored
    }
  }

  private dropped(): void {
    this.open = false;
    this.transport = null;
    this.clearTimers();
    if (!this.wanted) return;
    this.reconnecting = true;
    this.handlers.onStatus?.("reconnecting");
    const delay = reconnectDelay(this.attempt++);
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = null;
      if (this.wanted) this.open_();
    }, delay);
  }

  private schedulePing(): void {
    this.send({ type: "ping", t: this.timers.now() });
    this.pingTimer = this.timers.setTimeout(() => {
      this.pingTimer = null;
      if (this.open) this.schedulePing();
    }, PING_INTERVAL_MS);
  }

  private clearTimers(): void {
    if (this.reconnectTimer !== null) this.timers.clearTimeout(this.reconnectTimer);
    if (this.pingTimer !== null) this.timers.clearTimeout(this.pingTimer);
    this.reconnectTimer = null;
    this.pingTimer = null;
  }
}
