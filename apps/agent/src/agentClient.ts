// Plays a match over the same protocol as the browser. Pure: the transport and clock are
// injected, there are no timers (pings and inputs are driven by incoming messages).
import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { SPELLS, createGame } from "@cinderpit/sim";
import type { Game, Input } from "@cinderpit/sim";
import type { Brain } from "./brain.js";

export interface AgentTransport {
  send(text: string): void;
  close(): void;
}

export type AgentIntent = { type: "quickplay" } | { type: "create" } | { type: "join"; code: string };
export type AgentStatus = "idle" | "lobby" | "playing" | "ended";

export const AGENT_PING_INTERVAL_MS = 2000;

export interface AgentOptions {
  transport: AgentTransport;
  now: () => number;
  name: string;
  intent: AgentIntent;
  /** Built once the match starts, when the seed and own warlock are known. */
  makeBrain: (seed: number, selfId: number) => Brain;
  token?: string;
  /** Send `ready` after entering a room (the host's `ready` starts the match). Default true. */
  autoReady?: boolean;
  /** Bots the host asks for before `ready` (hosts only; the server no longer fills seats itself). Default 3. */
  bots?: number;
}

type Start = Extract<ServerMessage, { type: "start" }>;
type Snap = Extract<ServerMessage, { type: "snap" }>;

export class AgentClient {
  status: AgentStatus = "idle";
  winner: number | null = null;
  token: string | undefined;
  /** Session id from `welcome`; it identifies the player in lobby messages. */
  playerId: number | null = null;
  /** The agent's warlock index in the game (its lobby colour). */
  selfId: number | null = null;
  game: Game | null = null;

  private seq = 0;
  private lastPing = -Infinity;
  private brain: Brain | null = null;
  private intentSent = false;
  private readySent = false;
  private closed = false;

  constructor(private readonly o: AgentOptions) { this.token = o.token; }

  /** Call when the transport opens: sends `hello`. */
  open(): void {
    this.send({ type: "hello", name: this.o.name, ...(this.token !== undefined ? { token: this.token } : {}) });
  }

  /** Feed one text frame from the server. Frames that fail to decode are dropped. */
  receive(text: string): void {
    if (this.closed) return;
    const r = decode(text);
    if (!r.ok) return;
    const msg = r.msg as ServerMessage | ClientMessage;
    switch (msg.type) {
      case "welcome":
        this.playerId = msg.id;
        if (msg.token !== "") this.token = msg.token;
        if (!this.intentSent) { this.intentSent = true; this.send(this.o.intent); }
        return;
      case "lobby": {
        if (this.status === "idle") this.status = "lobby";
        const me = msg.players.find((p) => p.id === this.playerId);
        if (me?.color !== undefined) this.selfId = me.color;
        if ((this.o.autoReady ?? true) && !this.readySent && this.status === "lobby") {
          this.readySent = true;
          if (msg.host === this.playerId) this.send({ type: "setBots", count: this.o.bots ?? 3 });
          this.send({ type: "ready" });
        }
        return;
      }
      case "start": return this.onStart(msg);
      case "snap": return this.onSnap(msg);
      case "end":
        if (this.status !== "playing") return;
        this.status = "ended";
        this.winner = msg.winner;
        this.close();
        return;
      case "error":
        this.close();
        return;
      default: return; // pong, events, bets, auth*: nothing to do; client-only types are ignored
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.o.transport.close();
  }

  private onStart(m: Start): void {
    if (this.status === "playing" || this.status === "ended") return;
    if (this.selfId === null) return;
    const specs = m.players.map((p) => ({ name: p.name, ...(p.bot ? { bot: true } : {}) }));
    this.game = createGame(specs, { ...m.cfg, seed: m.seed });
    this.brain = this.o.makeBrain(m.seed, this.selfId);
    this.status = "playing";
  }

  private onSnap(s: Snap): void {
    const g = this.game;
    if (this.status !== "playing" || !g || !this.brain || this.selfId === null) return;
    applyWireSnap(g, s);
    const now = this.o.now();
    if (now - this.lastPing >= AGENT_PING_INTERVAL_MS) {
      this.lastPing = now;
      this.send({ type: "ping", t: now });
    }
    const inp: Input = this.brain.decide({ game: g, selfId: this.selfId }, now);
    this.send({
      type: "input", seq: this.seq++,
      ...(inp.move ? { move: inp.move } : {}),
      ...(inp.cast ? { cast: inp.cast } : {}),
    });
  }

  private send(msg: ClientMessage): void {
    if (this.closed) return;
    const e = encode(msg);
    if (e.ok) this.o.transport.send(e.text);
  }
}

/**
 * Mirror a wire `snap` into the agent's game. The wire format carries no phase, so the agent
 * treats any snapshot with a live warlock as the fight (the server ignores early input anyway).
 */
export function applyWireSnap(g: Game, s: Snap): void {
  g.tick = s.tick;
  g.radius = s.arena.radius;
  if (s.arena.target !== undefined) g.target = s.arena.target;
  g.phase = "fight";
  for (const t of s.warlocks) {
    const w = g.warlocks.find((x) => x.id === t.id);
    if (!w) continue;
    w.x = t.x; w.y = t.y; w.vx = t.vx; w.vy = t.vy; w.hp = t.hp; w.alive = t.alive;
    if (t.shield !== undefined) w.shield = t.shield;
    if (t.stun !== undefined) w.stun = t.stun;
    if (t.facing !== undefined) w.facing = t.facing;
    for (const sp of SPELLS) { const c = t.cd?.[sp]; if (c !== undefined) w.cd[sp] = c; }
  }
  const old = new Map(g.missiles.map((m) => [m.id, m]));
  g.missiles = s.missiles.map((m) => ({
    dmg: 0, life: 0, tx: 0, ty: 0, returning: false, hitDone: false, ...old.get(m.id),
    id: m.id, kind: m.kind, owner: m.owner, x: m.x, y: m.y, vx: m.vx, vy: m.vy, r: m.r,
  }));
  g.zones = s.zones.map((z) => ({ id: z.id, kind: z.kind, owner: z.owner, x: z.x, y: z.y, r: z.r, t: z.t, dur: z.dur }));
}
