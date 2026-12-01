// Pure glue for an online match: server snapshots go into a SnapshotBuffer and a Predictor, and
// `view` turns them into a render-ready Game mirror. The mirror is never stepped. No I/O, no
// clock: callers pass `nowMs` (one timebase) in.
import { createGame, type Config, type Game, type Input, type Missile } from "@cinderpit/sim";
import type { ServerMessage } from "@cinderpit/protocol";
import { ULTIMATES } from "./hud.js";
import { showReconnectBanner, type Flow } from "./onlineFlow.js";
import { Predictor } from "./prediction.js";
import { SnapshotBuffer, type Snap } from "./snapshotBuffer.js";

type StartMsg = Extract<ServerMessage, { type: "start" }>;

/** Sends one input over the wire and returns the seq it used, or null when it was not sent. */
export type InputSender = (input: Input) => number | null;

/** Drop the cast from `input` when it is an ultimate the player has not bought; the server would drop it too. */
export function withoutUnownedUltimate(input: Input, items: readonly string[]): Input {
  const c = input.cast;
  if (!c || !ULTIMATES.includes(c.spell) || items.includes(c.spell)) return input;
  return { ...input, cast: undefined };
}

export class OnlineMatch {
  /** Render mirror: filled from snapshots by `view`, never stepped. */
  readonly game: Game;
  private readonly buffer = new SnapshotBuffer();
  private readonly predictor: Predictor;
  private last: Snap | null = null;
  private startMs: number | null = null;

  constructor(start: StartMsg, readonly myId: number, private items: readonly string[] = []) {
    const specs = start.players.map((p) => ({ name: p.name, bot: p.bot ?? false }));
    this.game = createGame(specs, { ...start.cfg, seed: start.seed } as Partial<Config>);
    start.players.forEach((p, i) => {
      const w = this.game.warlocks[i]!;
      w.id = p.id;
      if (p.color !== undefined) w.color = p.color;
    });
    this.game.phase = "fight";
    this.predictor = new Predictor({ id: myId, cfg: { ...start.cfg, seed: start.seed } as Partial<Config> });
  }

  /** Replace the owned items; a later shop can change what `sendInput` lets through. */
  setItems(items: readonly string[]): void { this.items = items; }

  /** Record a server snapshot received at `nowMs` and reconcile prediction against it. */
  onSnap(snap: Snap, nowMs: number): void {
    this.buffer.add(snap, nowMs);
    this.predictor.reconcile(snap, nowMs);
    this.last = snap;
  }

  /** Send `input` through `send`; when it went out, feed the same input (same seq) to prediction. */
  sendInput(send: InputSender, input: Input): number | null {
    const allowed = withoutUnownedUltimate(input, this.items);
    const seq = send(allowed);
    if (seq !== null) this.predictor.applyLocalInput({ ...allowed, seq });
    return seq;
  }

  /** The game to draw at `nowMs`: remote state interpolated, own warlock predicted. */
  view(nowMs: number): Game {
    this.startMs ??= nowMs;
    const g = this.game;
    g.phaseT = Math.max(0, (nowMs - this.startMs) / 1000);
    const s = this.buffer.sample(nowMs);
    if (!s || !this.last) return g;
    for (const ws of s.warlocks) {
      const w = g.warlocks.find((x) => x.id === ws.id);
      if (!w) continue;
      w.x = ws.x; w.y = ws.y; w.vx = ws.vx; w.vy = ws.vy; w.hp = ws.hp; w.alive = ws.alive;
      if (ws.shield !== undefined) w.shield = ws.shield;
      if (ws.stun !== undefined) w.stun = ws.stun;
      if (ws.facing !== undefined) w.facing = ws.facing;
      if (ws.cd) for (const k of Object.keys(ws.cd)) (w.cd as Record<string, number>)[k] = ws.cd[k]!;
      if (w.id === this.myId && ws.alive) { const p = this.predictor.renderPosition(nowMs); w.x = p.x; w.y = p.y; }
    }
    g.missiles = s.missiles.map((m): Missile => ({ ...m, dmg: 0, life: 0, tx: 0, ty: 0, returning: false, hitDone: false }));
    g.zones = this.last.zones.map((z) => ({ ...z }));
    g.radius = this.last.arena.radius;
    if (this.last.arena.target !== undefined) g.target = this.last.arena.target;
    g.tick = this.last.tick;
    return g;
  }
}

/** HUD overlay lines for an online match: ping, and the reconnecting banner only while reconnecting. */
export function matchOverlay(f: Flow): string[] {
  const out: string[] = [];
  if (showReconnectBanner(f)) out.push("RECONNECTING...");
  if (f.pingMs !== null) out.push(`ping ${Math.round(f.pingMs)} ms`);
  return out;
}

/**
 * The warlock id a player controls. The server seats each human at the warlock index equal to their lobby
 * colour, which is not the session id from `welcome`. Falls back to the session id when the lobby is unknown.
 */
export function warlockIdFor(playerId: number, lobbyPlayers: readonly { id: number; color?: number }[]): number {
  return lobbyPlayers.find((p) => p.id === playerId)?.color ?? playerId;
}
