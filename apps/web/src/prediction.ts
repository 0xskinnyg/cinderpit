// Pure client-side prediction for the local warlock. Runs the shared sim step on a private
// one-warlock game, keeps unacknowledged inputs by seq, and on each snapshot rewinds to the
// server state and replays them. No I/O, no clock: callers pass `nowMs` in.
import { SPELLS, createGame, step } from "@cinderpit/sim";
import type { Config, Game, Input, Warlock } from "@cinderpit/sim";
import type { Snap } from "./snapshotBuffer";

/** Errors at or above this many tiles snap instead of smoothing. */
export const SNAP_DISTANCE = 1;
/** A smaller correction is blended out over this many ms. */
export const SMOOTH_MS = 100;
export const MAX_PENDING = 256;
const EPS = 1e-9;

export interface SeqInput extends Input { seq: number }
export interface Point { x: number; y: number }
export interface PredictorOptions { id: number; cfg?: Partial<Config>; x?: number; y?: number; radius?: number }

export class Predictor {
  private readonly game: Game;
  private readonly me: Warlock;
  private pending: SeqInput[] = [];
  private ackedDest: Point | null = null;
  private lastAck = -1;
  private lastTick = -1;
  private offX = 0;
  private offY = 0;
  private offStart = 0;

  constructor(opts: PredictorOptions) {
    // One player only: the sim never ends the round, and other warlocks do not affect our motion.
    this.game = createGame([{ name: "me" }], opts.cfg);
    this.game.phase = "fight";
    this.game.phaseT = 0;
    if (opts.radius !== undefined) { this.game.radius = opts.radius; this.game.target = opts.radius; }
    this.me = this.game.warlocks[0]!;
    this.me.id = opts.id;
    if (opts.x !== undefined) this.me.x = opts.x;
    if (opts.y !== undefined) this.me.y = opts.y;
  }

  /** Number of inputs still waiting for a server ack. */
  get pendingCount(): number { return this.pending.length; }

  /** Predicted position without the visual correction offset. */
  get position(): Point { return { x: this.me.x, y: this.me.y }; }

  /** Store an input by seq and step the local warlock one tick with it. */
  applyLocalInput(input: SeqInput): void {
    if (input.seq <= this.lastAck) return;
    if (this.pending.some((p) => p.seq === input.seq)) return;
    this.insert(input);
    this.stepOnce(input);
  }

  /**
   * Rewind to the server state in `snap`, replay unacknowledged inputs, and set up the visual
   * correction. Returns false when the snapshot is old or a duplicate and was ignored.
   */
  reconcile(snap: Snap, nowMs: number): boolean {
    if (snap.ack < this.lastAck || snap.tick <= this.lastTick) return false;
    const server = snap.warlocks.find((w) => w.id === this.me.id);
    if (!server) return false;
    this.lastAck = snap.ack;
    this.lastTick = snap.tick;

    const before = this.renderPosition(nowMs);
    const predicted = this.position;

    // Drop acknowledged inputs, remembering where the server was heading.
    const rest: SeqInput[] = [];
    for (const p of this.pending) {
      if (p.seq <= snap.ack) this.trackDest(p);
      else rest.push(p);
    }
    this.pending = rest;

    // Rewind.
    const me = this.me;
    me.x = server.x; me.y = server.y; me.vx = server.vx; me.vy = server.vy;
    me.hp = server.hp; me.alive = server.alive;
    if (server.shield !== undefined) me.shield = server.shield;
    if (server.stun !== undefined) me.stun = server.stun;
    if (server.facing !== undefined) me.facing = server.facing;
    if (server.cd) for (const s of SPELLS) { const c = server.cd[s]; if (c !== undefined) me.cd[s] = c; }
    me.dest = this.ackedDest ? { ...this.ackedDest } : null;
    this.game.radius = snap.arena.radius;
    if (snap.arena.target !== undefined) this.game.target = snap.arena.target;

    // Replay.
    for (const p of this.pending) this.stepOnce(p);

    const err = Math.hypot(me.x - predicted.x, me.y - predicted.y);
    if (err < EPS) return true; // server agrees: keep any offset already decaying
    if (err >= SNAP_DISTANCE) { this.offX = 0; this.offY = 0; return true; }
    this.offX = before.x - me.x;
    this.offY = before.y - me.y;
    this.offStart = nowMs;
    return true;
  }

  /** Predicted position plus the correction offset, which decays linearly to zero. */
  renderPosition(nowMs: number): Point {
    const k = Math.max(0, 1 - (nowMs - this.offStart) / SMOOTH_MS);
    return { x: this.me.x + this.offX * k, y: this.me.y + this.offY * k };
  }

  private insert(input: SeqInput): void {
    let i = this.pending.length;
    while (i > 0 && this.pending[i - 1]!.seq > input.seq) i--;
    this.pending.splice(i, 0, input);
    if (this.pending.length > MAX_PENDING) this.pending.shift();
  }

  private stepOnce(input: Input): void {
    const { move, cast } = input;
    step(this.game, { [this.me.id]: { move, cast } });
    this.game.missiles = [];
    this.game.zones = [];
    this.game.events = [];
  }

  private trackDest(p: Input): void {
    if (p.move) this.ackedDest = { x: p.move.x, y: p.move.y };
    if (p.cast?.spell === "blink") this.ackedDest = null;
  }
}
