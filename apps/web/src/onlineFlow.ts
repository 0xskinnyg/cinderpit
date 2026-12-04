// Pure online flow state machine. It consumes NetClient events (messages, status, ping) and UI
// actions, and returns the next state plus messages to send. No DOM, no I/O.
import type { ClientMessage, ServerMessage } from "@cinderpit/protocol";
import type { SpellId, SpellMode } from "@cinderpit/sim";

type PlayerInfo = Extract<ServerMessage, { type: "lobby" }>["players"][number];
type StartMsg = Extract<ServerMessage, { type: "start" }>;
type BetsMsg = Extract<ServerMessage, { type: "bets" }>;
export interface BetsState { entries: BetsMsg["entries"]; poolLamports: string }
export const NO_BETS: BetsState = { entries: [], poolLamports: "0" };
export type NetStatus = "connecting" | "open" | "reconnecting" | "closed";

export type FlowState =
  | { kind: "menu"; error?: string }
  | { kind: "connecting"; intent: Intent }
  | { kind: "lobby"; code: string; players: PlayerInfo[]; host: number; isHost: boolean; bots: number; bets: BetsState; betMs?: number }
  | { kind: "countdown"; start: StartMsg }
  | { kind: "playing"; start: StartMsg }
  | { kind: "shop"; start: StartMsg; gold: number; items: string[]; secondsLeft: number }
  | { kind: "ended"; winner: number };

export type Intent = { type: "quickplay" } | { type: "create" } | { type: "join"; code: string };

export interface Flow {
  state: FlowState;
  playerId: number | null;
  /** Last connection status; "reconnecting" shows the banner while online. */
  status: NetStatus;
  pingMs: number | null;
  /** Intent waiting for `welcome` before it can be sent. */
  pending: Intent | null;
  /** Bets and roster locked at `start`, kept so the result screen can show the payout. */
  locked: { bets: BetsState; players: PlayerInfo[] };
}

export type FlowEvent =
  | { type: "action"; action: "quickplay" | "create" | "leave" | "start" | "countdownDone" | "shopDone" | "back" }
  | { type: "setBots"; count: number }
  | { type: "bet"; amountLamports: string }
  | { type: "buy"; item: "armour" | "boots" | "ring" | "scourge" }
  | { type: "mode"; spell: SpellId; mode: SpellMode }
  | { type: "join"; code: string }
  | { type: "message"; msg: ServerMessage }
  | { type: "status"; status: NetStatus }
  | { type: "ping"; rttMs: number };

export interface FlowResult {
  flow: Flow;
  /** Messages to send now over the open connection. */
  send: ClientMessage[];
  /** True when the caller should open the connection (NetClient.connect). */
  connect: boolean;
  /** True when the caller should close the connection (NetClient.close). */
  close: boolean;
}

// Copied from apps/server/src/roomCode.ts (the web bundle must not import from apps/server).
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ";
export const ROOM_CODE_LENGTH = 5;
/** Server errors that leave the session intact; every other error code is fatal. */
export const NON_FATAL_ERRORS: ReadonlySet<string> = new Set([
  "not_host", "too_few_players", "already_started", "bets_locked",
  // Refused bets, purchases and mode choices: the player stays seated.
  "bad_bet", "insufficient_balance", "not_shop", "unknown_item", "already_owned", "not_enough_gold", "no_warlock", "bad_mode",
]);

const validCode = (c: string): boolean =>
  c.length === ROOM_CODE_LENGTH && [...c].every((ch) => ROOM_CODE_ALPHABET.includes(ch));

export const initialFlow = (): Flow => ({ state: { kind: "menu" }, playerId: null, status: "closed", pingMs: null, pending: null, locked: { bets: NO_BETS, players: [] } });

export const showReconnectBanner = (f: Flow): boolean => f.status === "reconnecting" && f.state.kind !== "menu";

const res = (flow: Flow, extra: Partial<Omit<FlowResult, "flow">> = {}): FlowResult =>
  ({ flow, send: [], connect: false, close: false, ...extra });

const toMenu = (f: Flow, error?: string): FlowResult =>
  res({ ...f, state: error === undefined ? { kind: "menu" } : { kind: "menu", error }, pending: null, status: "closed", pingMs: null, playerId: null, locked: { bets: NO_BETS, players: [] } }, { close: true });

const intentMessage = (i: Intent): ClientMessage => (i.type === "join" ? { type: "join", code: i.code } : { type: i.type });

export function reduce(f: Flow, ev: FlowEvent): FlowResult {
  const s = f.state;
  switch (ev.type) {
    case "ping": return res({ ...f, pingMs: ev.rttMs });
    case "status": {
      if (s.kind === "menu") return res(f); // stale event after leaving
      if (ev.status === "closed") return res({ ...f, status: "closed" });
      return res({ ...f, status: ev.status });
    }
    case "join": {
      if (s.kind !== "menu") return res(f);
      const code = ev.code.trim().toUpperCase();
      if (!validCode(code)) return res({ ...f, state: { kind: "menu", error: "bad_code" } });
      return startConnect(f, { type: "join", code });
    }
    case "setBots": return s.kind === "lobby" && s.isHost ? res(f, { send: [{ type: "setBots", count: ev.count }] }) : res(f);
    case "bet": return s.kind === "lobby" ? res(f, { send: [{ type: "bet", amountLamports: ev.amountLamports } as ClientMessage] }) : res(f);
    case "buy": return s.kind === "shop" ? res(f, { send: [{ type: "buy", item: ev.item }] }) : res(f);
    case "mode": return s.kind === "shop" ? res(f, { send: [{ type: "mode", spell: ev.spell, mode: ev.mode }] }) : res(f);
    case "action": return onAction(f, ev.action);
    case "message": return onMessage(f, ev.msg);
  }
}

function startConnect(f: Flow, intent: Intent): FlowResult {
  return res({ ...f, state: { kind: "connecting", intent }, pending: intent, status: "connecting", playerId: null }, { connect: true });
}

function onAction(f: Flow, a: Extract<FlowEvent, { type: "action" }>["action"]): FlowResult {
  const s = f.state;
  switch (a) {
    case "quickplay": return s.kind === "menu" ? startConnect(f, { type: "quickplay" }) : res(f);
    case "create": return s.kind === "menu" ? startConnect(f, { type: "create" }) : res(f);
    case "leave": return s.kind === "menu" ? res(f) : toMenu(f);
    case "back": return s.kind === "ended" ? toMenu(f) : res(f);
    case "start":
      // The protocol's `ready` is the host's start press (and non-hosts' ready-up).
      return s.kind === "lobby" && s.isHost ? res(f, { send: [{ type: "ready" }] }) : res(f);
    case "countdownDone": return s.kind === "countdown" ? res({ ...f, state: { kind: "playing", start: s.start } }) : res(f);
    // The wire snapshot carries no phase, so the UI reports when the shop countdown runs out.
    case "shopDone": return s.kind === "shop" ? res({ ...f, state: { kind: "playing", start: s.start } }) : res(f);
  }
}

/**
 * The first welcome, or one after a reconnect. The server only keeps seats in started matches, so
 * before a match the player has to ask again, and during one a new id means the seat is gone.
 */
function onWelcome(f: Flow, id: number): FlowResult {
  const s = f.state;
  const next = { ...f, playerId: id };
  switch (s.kind) {
    case "connecting": return res({ ...next, pending: null }, { send: [intentMessage(s.intent)] });
    case "lobby": {
      if (s.betMs !== undefined) return res({ ...next, state: { kind: "connecting", intent: { type: "quickplay" } } }, { send: [{ type: "quickplay" }] });
      // Stay in the lobby so the `lobby` reply is accepted; a failed join arrives as a fatal error.
      return res({ ...next, state: { ...s, bets: NO_BETS } }, { send: [{ type: "join", code: s.code }] });
    }
    case "countdown": case "playing": case "shop":
      return f.playerId !== null && f.playerId !== id ? toMenu(f, "seat_lost") : res(next);
    default: return res(next);
  }
}

function onMessage(f: Flow, msg: ServerMessage): FlowResult {
  const s = f.state;
  if (s.kind === "menu") return res(f);
  switch (msg.type) {
    case "welcome": return onWelcome(f, msg.id);
    case "lobby": {
      if (s.kind !== "connecting" && s.kind !== "lobby") return res(f);
      // `betMs` marks a quick-play lobby: the server starts it, so nobody gets the host controls.
      const isHost = msg.betMs === undefined && f.playerId !== null && f.playerId === msg.host;
      return res({ ...f, state: { kind: "lobby", code: msg.code, players: msg.players, host: msg.host, isHost, bots: msg.bots, bets: s.kind === "lobby" ? s.bets : NO_BETS, ...(msg.betMs !== undefined ? { betMs: msg.betMs } : {}) } });
    }
    case "bets": return s.kind === "lobby" ? res({ ...f, state: { ...s, bets: { entries: msg.entries, poolLamports: msg.poolLamports } } }) : res(f);
    case "start": return s.kind === "lobby" ? res({ ...f, locked: { bets: s.bets, players: msg.players }, state: { kind: "countdown", start: msg } }) : res(f);
    case "shop":
      if (s.kind !== "playing" && s.kind !== "shop") return res(f);
      return res({ ...f, state: { kind: "shop", start: s.start, gold: msg.gold, items: [...msg.items], secondsLeft: msg.secondsLeft } });
    case "end": return s.kind === "countdown" || s.kind === "shop" || s.kind === "playing" ? res({ ...f, state: { kind: "ended", winner: msg.winner } }) : res(f);
    case "error": return NON_FATAL_ERRORS.has(msg.code) ? res(f) : toMenu(f, msg.code);
    default: return res(f); // snap, events, pong handled elsewhere
  }
}
