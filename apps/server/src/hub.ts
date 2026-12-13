import { decode, encode } from "@cinderpit/protocol";
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import { Room } from "./room.js";
import { Matchmaker } from "./matchmaker.js";
import { makeRoomCode } from "./roomCode.js";
import { DEFAULT_LIMITS, IpCounter, RateLimiter, byteLength, idleExpired, originAllowed } from "./limits.js";
import type { LimitsConfig } from "./limits.js";

/** The only thing the Hub needs from a socket. The `ws` adapter lives in main.ts. */
export interface HubSocket {
  send(text: string): void;
  close(code: number, reason: string): void;
}

/** Handlers the transport calls for one connected socket. */
export interface HubConnection {
  message(text: string): void;
  close(): void;
}

/** Things worth logging or counting. The Hub only reports; main.ts decides what to do. */
export type HubEvent =
  | { type: "room_created"; code: string }
  | { type: "match_ended"; code: string }
  | { type: "limit_hit"; limit: "origin" | "ip" | "rate" | "rate_close" | "too_large" | "idle_lobby" | "empty_room" }
  | { type: "message_dropped"; reason: "rate" | "too_large" };

export interface HubOptions {
  /** Called for each HubEvent. */
  onEvent?: (e: HubEvent) => void;
  maxRooms: number;
  /** Float in [0, 1), like Math.random. Used for room codes, seeds and tokens. */
  rand: () => number;
  /** Abuse limits; any field left out takes its default from DEFAULT_LIMITS. */
  limits?: Partial<LimitsConfig>;
  /** How long a quick-play group has to bet before its match starts. Default DEFAULT_QUICKPLAY_BET_MS. */
  quickplayBetMs?: number;
}

export const DEFAULT_QUICKPLAY_BET_MS = 10_000;

/** What the transport knows about a connecting client. */
export interface ConnectInfo {
  ip?: string;
  origin?: string;
}

interface Session {
  id: number;
  socket: HubSocket;
  name: string | null;
  token: string;
  room: Room | null;
  queued: boolean;
  rate: RateLimiter;
  ip: string | null;
}

/** A seat in a started match, kept by token so a dropped player can come back. */
interface Seat {
  room: Room;
  playerId: number;
  name: string;
}

const TOKEN_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const TOKEN_LENGTH = 24;
const CODE_ATTEMPTS = 50;

/** Maps sockets to Room calls. No timers and no clock: the caller drives `advance(nowMs)`. */
export class Hub {
  private sessions = new Map<number, Session>();
  private rooms = new Map<string, Room>();
  private matchmaker = new Matchmaker();
  private seats = new Map<string, Seat>();
  private closing = false;
  private nextId = 1;
  /** Time of the latest `advance`; quick-play waits are measured from it. */
  private lastNow = 0;
  private clockSeen = false;
  private readonly limits: LimitsConfig;
  private readonly ips: IpCounter;
  /** Last time a member sent a valid non-ping message in each room; used for idle lobbies. */
  private activity = new Map<Room, number>();
  /** When a room last lost its final connected human. */
  private emptySince = new Map<Room, number>();
  /** Start time of each quick-play room still in its betting window. */
  private quickplayStarts = new Map<Room, number>();

  constructor(private readonly opts: HubOptions) {
    this.limits = { ...DEFAULT_LIMITS, ...opts.limits };
    this.ips = new IpCounter(this.limits.maxConnPerIp);
  }

  private emit(e: HubEvent): void { this.opts.onEvent?.(e); }

  get roomCount(): number { return this.rooms.size; }
  get playerCount(): number { return this.sessions.size; }

  /** A refused connection (bad origin, too many from one IP) is closed and gets inert handlers. */
  connect(socket: HubSocket, info: ConnectInfo = {}): HubConnection {
    if (!originAllowed(this.limits.allowedOrigins, info.origin)) {
      this.emit({ type: "limit_hit", limit: "origin" });
      socket.close(1008, "origin not allowed");
      return { message: () => {}, close: () => {} };
    }
    const ip = info.ip ?? null;
    if (ip !== null && !this.ips.acquire(ip)) {
      this.emit({ type: "limit_hit", limit: "ip" });
      socket.close(1008, "too many connections from this address");
      return { message: () => {}, close: () => {} };
    }
    const rate = new RateLimiter(this.limits.maxMsgsPerSec, this.limits.maxViolations);
    const s: Session = { id: this.nextId++, socket, name: null, token: this.makeToken(), room: null, queued: false, rate, ip };
    this.sessions.set(s.id, s);
    return {
      message: (text) => this.onMessage(s, text),
      close: () => this.onClose(s),
    };
  }

  /** Forms quick-play groups, runs every room and delivers what they produced. */
  advance(nowMs: number): void {
    if (!this.clockSeen) {
      // Rooms made before the first tick were stamped with the placeholder clock (0); restamp them so a real
      // wall-clock `nowMs` does not read as a lobby idle since the epoch.
      this.clockSeen = true;
      for (const room of this.activity.keys()) this.activity.set(room, nowMs);
    }
    this.lastNow = nowMs;
    for (const g of this.matchmaker.poll(nowMs)) this.openQuickplayRoom(g.playerIds);
    for (const [code, room] of this.rooms) {
      const startAt = this.quickplayStarts.get(room);
      if (startAt !== undefined) {
        room.setBetMs(startAt - nowMs);
        if (nowMs >= startAt || room.allBet) this.startQuickplayRoom(room);
      }
      this.deliver(room.advance(nowMs));
      if (room.record !== null) {
        this.emit({ type: "match_ended", code });
        this.dropRoom(code, room);
      } else if (room.started && room.playerIds.length === 0) this.dropRoom(code, room);
      else if (this.expired(room, nowMs)) this.closeRoom(code, room);
    }
  }

  /** Idle lobby (no activity for idleLobbyMs) or a room with no humans connected for emptyRoomMs. */
  private expired(room: Room, nowMs: number): boolean {
    const hit = (limit: "idle_lobby" | "empty_room"): true => {
      this.emit({ type: "limit_hit", limit });
      return true;
    };
    let humans = 0;
    for (const s of this.sessions.values()) if (s.room === room) humans++;
    if (humans === 0) {
      const since = this.emptySince.get(room) ?? nowMs;
      this.emptySince.set(room, since);
      if (idleExpired(since, nowMs, this.limits.emptyRoomMs)) return hit("empty_room");
    } else {
      this.emptySince.delete(room);
    }
    if (!room.started) {
      const last = this.activity.get(room) ?? nowMs;
      this.activity.set(room, last);
      if (idleExpired(last, nowMs, this.limits.idleLobbyMs)) return hit("idle_lobby");
    }
    return false;
  }

  private closeRoom(code: string, room: Room): void {
    for (const s of [...this.sessions.values()]) {
      if (s.room !== room) continue;
      this.sendTo(s, { type: "error", code: "room_closed", message: "room closed for inactivity" });
      s.socket.close(1000, "room closed");
      this.onClose(s);
    }
    this.dropRoom(code, room);
  }

  /** Tells every client the server is going away and closes their sockets. */
  shutdown(): void {
    this.closing = true;
    for (const s of [...this.sessions.values()]) {
      this.sendTo(s, { type: "error", code: "shutting_down", message: "server is shutting down" });
      s.socket.close(1001, "server shutting down");
      this.onClose(s);
    }
  }

  private makeToken(): string {
    let t = "";
    for (let i = 0; i < TOKEN_LENGTH; i++) {
      t += TOKEN_ALPHABET[Math.min(TOKEN_ALPHABET.length - 1, Math.floor(this.opts.rand() * TOKEN_ALPHABET.length))];
    }
    return t;
  }

  private sendTo(s: Session, m: ServerMessage): void {
    const e = encode(m);
    if (e.ok) s.socket.send(e.text);
  }

  private fail(s: Session, code: string, message: string): void {
    this.sendTo(s, { type: "error", code, message });
  }

  private deliver(out: Map<number, ServerMessage[]>): void {
    for (const [id, msgs] of out) {
      const s = this.sessions.get(id);
      if (!s) continue;
      // The Hub already sent `welcome` (with the token) on hello.
      for (const m of msgs) if (m.type !== "welcome") this.sendTo(s, m);
    }
  }

  private onMessage(s: Session, text: string): void {
    if (!this.sessions.has(s.id)) return;
    const verdict = s.rate.check(this.lastNow);
    if (verdict !== "ok") this.emit({ type: "message_dropped", reason: "rate" });
    if (verdict === "close") {
      this.emit({ type: "limit_hit", limit: "rate_close" });
      this.fail(s, "rate_limited", "too many messages");
      s.socket.close(1008, "rate limit exceeded");
      this.onClose(s);
      return;
    }
    if (verdict === "drop") {
      this.emit({ type: "limit_hit", limit: "rate" });
      return;
    }
    if (byteLength(text) > this.limits.maxMsgBytes) {
      this.emit({ type: "limit_hit", limit: "too_large" });
      this.emit({ type: "message_dropped", reason: "too_large" });
      this.fail(s, "too_large", "message exceeds the size limit");
      return;
    }
    const d = decode(text);
    if (!d.ok) {
      this.fail(s, d.error.code, d.error.message);
      return;
    }
    // The client pings on its own, so a ping is not lobby activity.
    if (s.room && d.msg.type !== "ping") this.activity.set(s.room, this.lastNow);
    this.handle(s, d.msg as ClientMessage);
  }

  private handle(s: Session, m: ClientMessage): void {
    if (m.type === "ping") {
      this.sendTo(s, { type: "pong", t: m.t });
      return;
    }
    if (m.type === "hello") {
      if (s.name !== null) return this.fail(s, "already_hello", "hello already received");
      const seat = m.token !== undefined ? this.findSeat(m.token) : undefined;
      if (seat && this.resume(s, m.token!, seat, m.name)) return;
      s.name = m.name;
      this.sendTo(s, { type: "welcome", id: s.id, token: s.token });
      return;
    }
    if (s.name === null) return this.fail(s, "no_hello", "send hello first");
    switch (m.type) {
      case "create": {
        if (s.room || s.queued) return this.fail(s, "already_in_room", "already in a room or queue");
        const room = this.openRoom();
        if (!room) return this.fail(s, "server_full", "no free rooms");
        this.seat(room, s);
        return;
      }
      case "join": {
        if (s.room || s.queued) return this.fail(s, "already_in_room", "already in a room or queue");
        const room = this.rooms.get(m.code.toUpperCase());
        if (!room) return this.fail(s, "unknown_room", "no room with that code");
        if (this.quickplayStarts.has(room) || !this.seat(room, s)) this.fail(s, "room_unavailable", "room is full or already started");
        return;
      }
      case "quickplay": {
        if (s.room || s.queued) return this.fail(s, "already_in_room", "already in a room or queue");
        s.queued = true;
        this.matchmaker.enqueue(s.id, this.lastNow);
        return;
      }
      case "setBots": {
        if (!s.room) return this.fail(s, "not_in_room", "not in a room");
        if (this.quickplayStarts.has(s.room)) return this.refuseQuickplayControl(s);
        s.room.setBots(s.id, m.count);
        this.deliver(s.room.drain());
        return;
      }
      case "ready": {
        if (!s.room) return this.fail(s, "not_in_room", "not in a room");
        if (this.quickplayStarts.has(s.room)) return this.refuseQuickplayControl(s);
        s.room.start(s.id);
        this.deliver(s.room.drain());
        return;
      }
      case "bet": {
        if (!s.room) return this.fail(s, "not_in_room", "not in a room");
        s.room.bet(s.id, m.amountLamports);
        this.deliver(s.room.drain());
        return;
      }
      case "input": {
        s.room?.queueInput(s.id, m.seq, {
          ...(m.move ? { move: m.move } : {}),
          ...(m.cast ? { cast: m.cast } : {}),
        });
        return;
      }
      case "buy": {
        if (!s.room) return this.fail(s, "not_in_room", "not in a room");
        s.room.buy(s.id, m.item);
        return;
      }
      case "mode": {
        if (!s.room) return this.fail(s, "not_in_room", "not in a room");
        s.room.chooseMode(s.id, m.spell, m.mode);
        return;
      }
      default:
        this.fail(s, "unsupported", "message not supported");
    }
  }

  private findSeat(token: string): Seat | undefined {
    const kept = this.seats.get(token);
    if (kept) return kept;
    for (const x of this.sessions.values()) {
      if (x.token === token && x.room?.started) return { room: x.room, playerId: x.id, name: x.name ?? "" };
    }
    return undefined;
  }

  /** Rebinds a new socket to an away seat. False when the seat is gone, which makes this a new session. */
  private resume(s: Session, token: string, seat: Seat, name: string): boolean {
    const away = seat.room.isAway(seat.playerId);
    const old = this.sessions.get(seat.playerId);
    if (!away && !old) {
      this.seats.delete(token);
      return false;
    }
    if (old) {
      // The old socket is still open: the new one replaces it.
      this.sessions.delete(old.id);
      if (old.ip !== null) this.ips.release(old.ip);
      old.socket.close(4000, "replaced by a new connection");
      seat.room.disconnect(seat.playerId, this.lastNow);
    }
    if (!seat.room.reconnect(seat.playerId, this.lastNow)) {
      this.seats.delete(token);
      return false;
    }
    this.sessions.delete(s.id);
    s.id = seat.playerId;
    s.name = name;
    s.token = token;
    s.room = seat.room;
    this.sessions.set(s.id, s);
    this.sendTo(s, { type: "welcome", id: s.id, token });
    this.deliver(seat.room.drain());
    return true;
  }

  private openRoom(): Room | null {
    if (this.rooms.size >= this.opts.maxRooms) return null;
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      const code = makeRoomCode(this.opts.rand);
      if (this.rooms.has(code)) continue;
      const room = new Room({ seed: Math.floor(this.opts.rand() * 0x7fffffff), code });
      this.rooms.set(code, room);
      this.emit({ type: "room_created", code });
      this.activity.set(room, this.lastNow);
      return room;
    }
    return null;
  }

  private seat(room: Room, s: Session): boolean {
    if (!room.join(s.id, s.name ?? "")) return false;
    s.room = room;
    this.deliver(room.drain());
    return true;
  }

  /** No player controls a quick-play start. `not_host` is a code the web client treats as non-fatal. */
  private refuseQuickplayControl(s: Session): void {
    this.fail(s, "not_host", "quick play starts on its own");
  }

  /** Seats the group in a lobby; `advance` starts the match when the betting window closes. */
  private openQuickplayRoom(ids: number[]): void {
    const members = ids.map((id) => this.sessions.get(id)).filter((x): x is Session => x !== undefined);
    if (members.length === 0) return;
    const room = this.openRoom();
    for (const s of members) s.queued = false;
    if (!room) {
      for (const s of members) this.fail(s, "server_full", "no free rooms");
      return;
    }
    const betMs = this.opts.quickplayBetMs ?? DEFAULT_QUICKPLAY_BET_MS;
    room.setBetMs(betMs); // before seating, so the first lobby message carries it
    for (const s of members) this.seat(room, s);
    this.quickplayStarts.set(room, this.lastNow + betMs);
  }

  /** Fills the empty seats with bots and starts. The current host is used: the first one may have left. */
  private startQuickplayRoom(room: Room): void {
    this.quickplayStarts.delete(room);
    room.setBots(room.host, room.seats - room.playerIds.length);
    room.start(room.host);
  }

  private dropRoom(code: string, room: Room): void {
    this.rooms.delete(code);
    this.activity.delete(room);
    this.emptySince.delete(room);
    this.quickplayStarts.delete(room);
    for (const [t, seat] of this.seats) if (seat.room === room) this.seats.delete(t);
    for (const s of this.sessions.values()) if (s.room === room) s.room = null;
  }

  private onClose(s: Session): void {
    if (this.sessions.get(s.id) !== s) return;
    this.sessions.delete(s.id);
    if (s.ip !== null) this.ips.release(s.ip);
    if (s.queued) this.matchmaker.leave(s.id);
    const room = s.room;
    if (room && room.started && !this.closing) {
      room.disconnect(s.id, this.lastNow);
      this.seats.set(s.token, { room, playerId: s.id, name: s.name ?? "" });
    } else if (room) {
      room.leave(s.id);
      this.deliver(room.drain());
      if (room.playerIds.length === 0) this.dropRoom(room.code, room);
    }
  }
}
