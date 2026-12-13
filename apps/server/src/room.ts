import { botInput, createBrain, createGame, mapConfig, hasItem, shopBuy, setMode, shopSeconds, snapshot, step, SPELLS } from "@cinderpit/sim";
import type { Brain, Game, Input, MatchRecord, PlayerSpec, Snapshot, SpellId, SpellMode } from "@cinderpit/sim";
import { BET_PRESET_LAMPORTS, MAX_BET_MS } from "@cinderpit/protocol";
import type { ServerMessage } from "@cinderpit/protocol";
import { computePayouts } from "@cinderpit/chain";
import type { PayoutResult } from "@cinderpit/chain";
import { MatchRecorder } from "./matchRecord.js";

export const TICK_HZ = 30;
export const TICK_MS = 1000 / TICK_HZ;
export const MAX_CATCHUP_TICKS = 5;

type PlayerInfo = { id: number; name: string; color?: number; bot?: boolean };
type Member = { id: number; name: string; warlock: number; seq: number; pending: Input | null; awaySince: number | null; color: number; balance: bigint; bet: bigint | null };

/** Default fake balance for a joining player: 100 SOL. */
export const DEFAULT_FAKE_BALANCE = 100_000_000_000n;
const BET_PRESETS = new Set<string>(BET_PRESET_LAMPORTS);

export interface RoomOptions {
  seed: number;
  /** Total seats (humans + bots) once the match starts. */
  seats?: number;
  code?: string;
  /** How long a dropped player keeps the seat, in ms. After that the seat is permanently a bot. Default 30000. */
  reconnectGraceMs?: number;
  /** Map id (see MAPS in the sim). Default 0. Explicit counts below override the map. */
  map?: number;
  /** Pillars per round. Sent to clients in `start` so both sims match. Default ONLINE_PILLAR_COUNT. */
  pillarCount?: number;
  /** Ice patches per round. Sent to clients in `start`. Default ONLINE_ICE_COUNT. */
  iceCount?: number;
  /** Platforms per round. Sent to clients in `start`. Default ONLINE_PLATFORM_COUNT. */
  platformCount?: number;
}

export const ONLINE_PILLAR_COUNT = 3;
export const ONLINE_ICE_COUNT = 2;
export const ONLINE_PLATFORM_COUNT = 2;

export const DEFAULT_RECONNECT_GRACE_MS = 30_000;

const MISSILE_KINDS = ["fireball", "boomerang", "orb"] as const;
const ZONE_KINDS = ["lightning", "meteor", "well"] as const;

/** The server's game loop. Pure: no sockets, clock or randomness; the caller passes `nowMs`. */
export class Room {
  readonly seed: number;
  readonly seats: number;
  readonly code: string;
  readonly reconnectGraceMs: number;
  readonly map: number;
  readonly pillarCount: number;
  readonly iceCount: number;
  readonly platformCount: number;
  game: Game | null = null;
  private members: Member[] = [];
  private hostId = -1;
  /** Bots the host asked for; only these fill seats at start. */
  private botCount = 0;
  /** Time left in a quick-play betting window, sent with each lobby message. The caller keeps it current. */
  private betMs: number | undefined;
  private brains = new Map<number, Brain>();
  private outbox = new Map<number, ServerMessage[]>();
  private lastMs: number | null = null;
  private acc = 0;
  private ended = false;
  private recorder: MatchRecorder | null = null;
  /** Whole seconds of the current shop phase already announced; -1 outside the shop. */
  private shopSec = -1;

  constructor(opts: RoomOptions) {
    this.seed = opts.seed;
    this.seats = opts.seats ?? 4;
    this.code = opts.code ?? "ROOM";
    this.reconnectGraceMs = opts.reconnectGraceMs ?? DEFAULT_RECONNECT_GRACE_MS;
    const m = mapConfig(opts.map ?? 0);
    this.map = m.map!;
    this.pillarCount = opts.pillarCount ?? m.pillarCount ?? ONLINE_PILLAR_COUNT;
    this.iceCount = opts.iceCount ?? m.iceCount ?? ONLINE_ICE_COUNT;
    this.platformCount = opts.platformCount ?? m.platformCount ?? ONLINE_PLATFORM_COUNT;
  }

  /** The finished match record, or null while the match is not over. */
  get record(): MatchRecord | null { return this.ended && this.recorder ? this.recorder.record() : null; }

  get started(): boolean { return this.game !== null; }
  get host(): number { return this.hostId; }
  get bots(): number { return this.botCount; }
  get playerIds(): number[] { return this.members.map((m) => m.id); }

  /** Sets the remaining betting time without broadcasting. Rounded up and clamped to what the wire accepts. */
  setBetMs(ms: number): void {
    this.betMs = Math.max(0, Math.min(MAX_BET_MS, Math.ceil(ms)));
  }

  private send(id: number, m: ServerMessage): void {
    const l = this.outbox.get(id);
    if (l) l.push(m); else this.outbox.set(id, [m]);
  }

  private infos(): PlayerInfo[] {
    return this.members.map((m) => ({ id: m.id, name: m.name, color: m.color }));
  }

  private broadcastLobby(): void {
    const msg: ServerMessage = { type: "lobby", code: this.code, players: this.infos(), host: this.hostId, bots: this.botCount, ...(this.betMs !== undefined ? { betMs: this.betMs } : {}) };
    for (const m of this.members) this.send(m.id, msg);
  }

  /** Add a player before the match starts. The first joiner is the host. */
  join(playerId: number, name: string, fakeBalance: bigint = DEFAULT_FAKE_BALANCE): boolean {
    if (this.started || this.members.length >= this.seats || this.members.some((m) => m.id === playerId)) return false;
    if (this.members.length + this.botCount >= this.seats) this.botCount = Math.max(0, this.seats - this.members.length - 1);
    this.members.push({ id: playerId, name, warlock: -1, seq: 0, pending: null, awaySince: null, color: this.freeColor(), balance: fakeBalance, bet: null });
    if (this.hostId < 0) this.hostId = playerId;
    this.send(playerId, { type: "welcome", id: playerId, token: "" });
    this.broadcastLobby();
    this.broadcastBets();
    return true;
  }

  /** Lowest colour index no current member holds, so colours stay put when someone leaves. */
  private freeColor(): number {
    const used = new Set(this.members.map((m) => m.color));
    let c = 0;
    while (used.has(c)) c++;
    return c;
  }

  /** Remove a player. Before start this frees the seat; after start the warlock simply stops getting input. */
  leave(playerId: number): void {
    const i = this.members.findIndex((m) => m.id === playerId);
    if (i < 0) return;
    this.members.splice(i, 1);
    this.outbox.delete(playerId);
    if (this.hostId === playerId) this.hostId = this.members[0]?.id ?? -1;
    if (!this.started) { this.broadcastLobby(); this.broadcastBets(); }
  }

  /** True when the player holds a seat in a started match and is currently away (a bot plays the warlock). */
  isAway(playerId: number): boolean {
    return this.members.find((m) => m.id === playerId)?.awaySince != null;
  }

  /**
   * A player's connection dropped. Before start the seat is freed. After start the seat is kept for the grace
   * period and a bot plays the warlock. A repeat call does not restart the timer.
   */
  disconnect(playerId: number, nowMs: number): void {
    const m = this.members.find((x) => x.id === playerId);
    if (!m) return;
    if (!this.started) return this.leave(playerId);
    if (m.awaySince !== null) return;
    m.awaySince = nowMs;
    m.pending = null;
    this.outbox.delete(playerId);
    this.brains.set(m.warlock, createBrain(this.seed, m.warlock));
  }

  /**
   * Gives the seat back to an away player and queues a fresh snapshot for them. Returns false when the player
   * is not away, or when the grace period has run out (the seat then stays a bot).
   */
  reconnect(playerId: number, nowMs: number): boolean {
    const g = this.game;
    const m = this.members.find((x) => x.id === playerId);
    if (!g || !m || m.awaySince === null) return false;
    if (nowMs - m.awaySince >= this.reconnectGraceMs) {
      this.expire(m);
      return false;
    }
    m.awaySince = null;
    this.brains.delete(m.warlock);
    this.send(m.id, toSnapMessage(snapshot(g), m.seq));
    return true;
  }

  /** The away seat becomes permanently bot-controlled: the member goes, the bot brain stays. */
  private expire(m: Member): void {
    this.members = this.members.filter((x) => x !== m);
    this.outbox.delete(m.id);
    if (this.hostId === m.id) this.hostId = this.members[0]?.id ?? -1;
  }

  private reject(playerId: number, code: string, message: string): false {
    this.send(playerId, { type: "error", code, message });
    return false;
  }

  /** Bets in lobby order, with shares in bps that always sum to 10000 (remainder to the largest bet). */
  private betEntries(): { playerId: number; color: number; amountLamports: string; shareBps: number }[] {
    const bets = this.members.filter((m) => m.bet !== null).map((m) => ({ m, color: m.color }));
    const pool = bets.reduce((s, x) => s + x.m.bet!, 0n);
    const shares = bets.map((x) => Number((x.m.bet! * 10000n) / pool));
    if (bets.length > 0) {
      let largest = 0;
      bets.forEach((x, i) => { if (x.m.bet! > bets[largest]!.m.bet!) largest = i; });
      shares[largest]! += 10000 - shares.reduce((a, b) => a + b, 0);
    }
    return bets.map((x, i) => ({ playerId: x.m.id, color: x.color, amountLamports: x.m.bet!.toString(), shareBps: shares[i]! }));
  }

  /** Sum of all bets in lamports. */
  get pool(): bigint { return this.members.reduce((s, m) => s + (m.bet ?? 0n), 0n); }

  /** True when the lobby has players and every one of them has placed a bet. */
  get allBet(): boolean { return this.members.length > 0 && this.members.every((m) => m.bet !== null); }

  private broadcastBets(): void {
    const msg: ServerMessage = { type: "bets", entries: this.betEntries(), poolLamports: this.pool.toString() };
    for (const m of this.members) this.send(m.id, msg);
  }

  /** Place or replace a player's fake bet. Lobby only, presets only, and never above the fake balance. */
  bet(playerId: number, amountLamports: string): boolean {
    const m = this.members.find((x) => x.id === playerId);
    if (!m) return false;
    if (this.started) return this.reject(playerId, "bets_locked", "bets are locked once the match starts");
    if (!BET_PRESETS.has(amountLamports)) return this.reject(playerId, "bad_bet", "amount is not a preset");
    const amount = BigInt(amountLamports);
    if (amount > m.balance) return this.reject(playerId, "insufficient_balance", "bet exceeds balance");
    m.bet = amount;
    this.broadcastBets();
    return true;
  }

  /** Settlement figures for the given winning players, from the bets locked at start. */
  settle(winnerPlayerIds: readonly number[]): PayoutResult {
    const bets = this.members.filter((m) => m.bet !== null).map((m) => ({ playerId: String(m.id), lamports: m.bet! }));
    return computePayouts(bets, winnerPlayerIds.map(String));
  }

  /** Host only, lobby only. Sets the bot count, clamped so humans plus bots fit in the seats. */
  setBots(playerId: number, count: number): boolean {
    if (this.started) return this.reject(playerId, "already_started", "the match has started");
    if (playerId !== this.hostId) return this.reject(playerId, "not_host", "only the host can set bots");
    this.botCount = Math.max(0, Math.min(Math.floor(count), this.seats - this.members.length));
    this.broadcastLobby();
    return true;
  }

  /** Host only. Seats the humans plus the chosen bots and creates the game. Needs at least 2 seats. */
  start(playerId: number): boolean {
    if (this.started) return false;
    if (playerId !== this.hostId) {
      this.send(playerId, { type: "error", code: "not_host", message: "only the host can start" });
      return false;
    }
    if (this.members.length + this.botCount < 2) {
      this.send(playerId, { type: "error", code: "too_few_players", message: "add a bot or wait for another player" });
      return false;
    }
    // Seat each member at the warlock index equal to their lobby colour (the sim colours by index), bots in the gaps.
    const seatCount = Math.max(this.members.length + this.botCount, ...this.members.map((m) => m.color + 1));
    const seatOf: (Member | null)[] = Array.from({ length: seatCount }, () => null);
    for (const m of this.members) seatOf[m.color] = m;
    let botNo = 0;
    const specs: PlayerSpec[] = seatOf.map((m) => (m ? { name: m.name } : { name: `Bot ${++botNo}`, bot: true }));
    const g = createGame(specs, { ...mapConfig(this.map), seed: this.seed, pillarCount: this.pillarCount, iceCount: this.iceCount, platformCount: this.platformCount });
    this.game = g;
    this.recorder = new MatchRecorder(this.seed, specs, { ...mapConfig(this.map), pillarCount: this.pillarCount, iceCount: this.iceCount, platformCount: this.platformCount });
    for (const m of this.members) m.warlock = m.color;
    seatOf.forEach((m, i) => { if (!m) this.brains.set(i, createBrain(this.seed, i)); });
    const players: PlayerInfo[] = g.warlocks.map((w) => {
      const m = this.members.find((x) => x.warlock === w.id);
      return m ? { id: w.id, name: w.name, color: w.color } : { id: w.id, name: w.name, color: w.color, bot: true };
    });
    const cfg: Record<string, number> = {};
    for (const [k, v] of Object.entries(g.cfg)) if (typeof v === "number") cfg[k] = v;
    for (const m of this.members) this.send(m.id, { type: "start", seed: this.seed, cfg, players });
    return true;
  }

  /** Store the latest input for a player; it is applied on the next tick. */
  queueInput(playerId: number, seq: number, input: Input): void {
    const m = this.members.find((x) => x.id === playerId);
    if (!m || !this.started) return;
    m.seq = seq;
    const cast = input.cast && !this.lacksUltimate(m, input.cast.spell) ? input.cast : undefined;
    // Several inputs can arrive between two ticks. A later move-only input must not erase an earlier cast
    // (or move) that no tick has applied yet, or the cast is lost and its cooldown never starts.
    const prev = m.pending;
    const move = input.move ?? prev?.move;
    const merged: Input = {};
    if (move) merged.move = move;
    const c = cast ?? prev?.cast;
    if (c) merged.cast = c;
    m.pending = merged;
  }

  /** True when `spell` is an ultimate sold in the shop that this player has not bought. */
  private lacksUltimate(m: Member, spell: SpellId): boolean {
    if (spell !== "scourge") return false;
    const w = this.game?.warlocks.find((x) => x.id === m.warlock);
    return !w || !hasItem(w, "scourge");
  }

  /** Buy an item for a player. Only valid in the shop phase; failures send an `error` to that player. */
  buy(playerId: number, itemId: string): boolean {
    const g = this.game;
    const m = this.members.find((x) => x.id === playerId);
    if (!m) return false;
    if (!g) return this.reject(playerId, "not_shop", "the shop is closed");
    const r = shopBuy(g, m.warlock, itemId);
    if (!r.ok) return this.reject(playerId, r.reason, `cannot buy: ${r.reason}`);
    this.sendShop(g, m);
    return true;
  }

  /** Choose a spell mode for a player. Valid in the shop and countdown phases; failures send an `error`. */
  chooseMode(playerId: number, spell: SpellId, mode: SpellMode): boolean {
    const g = this.game;
    const m = this.members.find((x) => x.id === playerId);
    if (!m) return false;
    if (!g) return this.reject(playerId, "not_shop", "modes can only be chosen in the shop");
    if (!setMode(g, m.warlock, spell, mode)) return this.reject(playerId, "bad_mode", "cannot choose that mode now");
    return true;
  }

  private sendShop(g: Game, m: Member): void {
    const w = g.warlocks.find((x) => x.id === m.warlock);
    if (!w) return;
    this.send(m.id, { type: "shop", gold: w.gold, items: [...w.items], secondsLeft: Math.max(0, shopSeconds(g) - g.phaseT) });
  }

  /** Shop state on entering the shop and then about once per second. */
  private shopTick(g: Game): void {
    if (g.phase !== "shop") { this.shopSec = -1; return; }
    const sec = Math.floor(g.phaseT + 1e-9);
    if (sec === this.shopSec) return;
    this.shopSec = sec;
    for (const m of this.members) if (m.awaySince === null) this.sendShop(g, m);
  }

  /** Messages produced outside a tick (lobby, start, errors), without running the sim. */
  drain(): Map<number, ServerMessage[]> {
    const out = this.outbox;
    this.outbox = new Map();
    return out;
  }

  /** Run as many 30 Hz ticks as `nowMs` allows, at most MAX_CATCHUP_TICKS. */
  advance(nowMs: number): Map<number, ServerMessage[]> {
    const g = this.game;
    if (g) {
      for (const m of [...this.members]) {
        if (m.awaySince !== null && nowMs - m.awaySince >= this.reconnectGraceMs) this.expire(m);
      }
      if (this.lastMs === null) this.lastMs = nowMs;
      this.acc += Math.max(0, nowMs - this.lastMs);
      this.lastMs = nowMs;
      let n = Math.min(Math.floor(this.acc / TICK_MS + 1e-9), MAX_CATCHUP_TICKS);
      this.acc -= n * TICK_MS;
      if (this.acc >= TICK_MS) this.acc = 0; // stalled past the cap: drop the backlog
      for (; n > 0; n--) this.tick(g);
    }
    return this.drain();
  }

  private tick(g: Game): void {
    const inputs: Record<number, Input | undefined> = {};
    for (const m of this.members) {
      if (m.awaySince !== null) continue;
      if (m.pending) inputs[m.warlock] = m.pending;
      m.pending = null;
    }
    for (const [id, brain] of this.brains) inputs[id] = botInput(g, id, brain);
    this.recorder?.tick(inputs);
    step(g, inputs);
    this.shopTick(g);
    const snap = snapshot(g);
    for (const m of this.members) {
      if (m.awaySince !== null) continue;
      this.send(m.id, toSnapMessage(snap, m.seq));
      if (g.events.length > 0) this.send(m.id, { type: "events", tick: g.tick, events: g.events });
      if (g.matchWinner >= 0 && !this.ended) this.send(m.id, { type: "end", winner: g.matchWinner });
    }
    if (g.matchWinner >= 0) this.ended = true;
  }
}

function toSnapMessage(s: Snapshot, ack: number): ServerMessage {
  return {
    type: "snap", tick: s.tick, ack,
    warlocks: s.warlocks.map((t) => {
      const cd: Record<string, number> = {};
      SPELLS.forEach((sp, i) => { cd[sp] = t[12 + i]!; });
      return {
        id: t[0]!, x: t[1]!, y: t[2]!, vx: t[3]!, vy: t[4]!, hp: t[5]!, alive: t[6] === 1,
        shield: t[7]!, stun: t[8]!, facing: t[9]!, cd,
      };
    }),
    missiles: s.missiles.map((t) => ({
      id: t[0]!, kind: MISSILE_KINDS[t[1]!] ?? "fireball", owner: t[2]!, x: t[3]!, y: t[4]!, vx: t[5]!, vy: t[6]!, r: t[7]!,
    })),
    zones: s.zones.map((t) => ({
      id: t[0]!, kind: ZONE_KINDS[t[1]!] ?? "lightning", owner: t[2]!, x: t[3]!, y: t[4]!, r: t[5]!, t: t[6]!, dur: t[7]!,
    })),
    arena: { radius: s.radius, target: s.target },
  };
}
