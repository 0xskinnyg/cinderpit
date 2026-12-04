import type { ServerMessage } from "@cinderpit/protocol";
import { createAudioContext, createSynth, type Synth } from "./audio.js";
import { loadSettings, saveSettings } from "./settingsStore.js";
import { openSettings, settingsKey, type SettingsScreenState } from "./settingsScreen.js";
import { sfxForEvents } from "./sfxEvents.js";
import { spellForKey } from "./keymap.js";
import { ShopScreen } from "./shopScreen.js";
import { asciify, Bits, THEMES, warlockTint, drawIce, drawPillars, drawPlatforms, ICE_PRIO, PILLAR_PRIO, PLATFORM_PRIO, toBraille, warlockCells, type Cells } from "@cinderpit/render";
import { botInput, createBrain, createGame, step, SPELL_DEFS, SPELLS, type Brain, type Game, type Input, type SpellId } from "@cinderpit/sim";
import { Fx, PALETTE } from "./fx.js";
import { drawBanner, drawBoard, drawMenu, drawOnline, drawResult, drawSettings, drawSpells, drawTop, type OnlineView, type Screen } from "./hud.js";
import { OnlineSession } from "./onlineConnect.js";
import { menuKey, openMenu, type OnlineMenu } from "./onlineMenu.js";
import { announceRoom, lobbyIdFromSearch, resolveSteamJoin } from "./steamLobby.js";
import { showReconnectBanner, type FlowState } from "./onlineFlow.js";
import { loadName, saveName } from "./playerName.js";
import { LobbyScreen } from "./lobbyScreen.js";
import { lobbyKey } from "./lobbyKeys.js";
import { betSecondsLeft, botControls } from "./lobbyModel.js";
import { COUNTDOWN_SECONDS, secondsLeft } from "./countdown.js";
import { loadSkin, saveSkin } from "./skin.js";
import { resolveServerUrl } from "./serverUrl.js";
import { webSocketFactory } from "./net.js";
import { buildResult } from "./resultModel.js";
import { OnlineMatch, matchOverlay, warlockIdFor } from "./onlineMatch.js";
import { injectAnalytics } from "./analytics.js";
import { soloConfig } from "./soloConfig.js";
import { createMatchReporter } from "./matchReport.js";
import { drawScanlines } from "./scanlines.js";
import "./style.css";
import { UI_FONT, CELL_ASPECT, fitFontSize, loadUiFont } from "./font.js";
import { COLS, ROWS, Scene, makeView, toCellX, toCellY, type View } from "./scene.js";

const NAMES = ["YOU", "IGNIS", "VOLT", "MORTIS", "NYX", "KAEL"];
const BOT_NAMES = ["IGNIS", "VOLT", "MORTIS", "NYX", "KAEL", "ZEPH"];
const FONT = UI_FONT;

const canvas = document.getElementById("screen") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const scene = new Scene();
const fx = new Fx();

let fs = 12, cw = 8, chh = 14, W = 0, H = 0, view: View = makeView(8, 14);
function layout(): void {
  ctx.font = `100px ${FONT}`;
  const ratio = ctx.measureText("M").width / 100;
  fs = fitFontSize(innerWidth, innerHeight, COLS, ROWS, ratio);
  ctx.font = `${fs}px ${FONT}`;
  cw = ctx.measureText("M").width;
  chh = Math.round(cw * CELL_ASPECT);
  W = cw * COLS; H = chh * ROWS;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view = makeView(cw, chh);
}
addEventListener("resize", layout);

// ---------- settings and sound ----------
let settings = loadSettings(localStorage);
let settingsView: SettingsScreenState = openSettings(settings);
scene.setTheme(settings.theme);
/** The audio context is created on the first key or click, since browsers block audio before a gesture. */
let synth: Synth | null = null;
let audioTried = false;
function ensureAudio(): void {
  if (audioTried) return;
  audioTried = true;
  try {
    const actx = createAudioContext();
    if (actx) synth = createSynth(actx, () => settings);
  } catch { /* no audio */ }
}
addEventListener("keydown", ensureAudio, { once: true });
addEventListener("mousedown", ensureAudio, { once: true });
function playSfx(events: Parameters<typeof sfxForEvents>[0]): void {
  if (!synth) return;
  for (const n of sfxForEvents(events)) synth.play(n);
}

// ---------- game state ----------
type Mode = "menu" | "play" | "online" | "settings";
let mode: Mode = "menu";
/** True once the current online match result has been sent to the desktop shell. */
let resultReported = false;
/** Single-player match results, sent once per match (resets in newGame). */
const soloReporter = createMatchReporter((r) => window.cinderpit?.steam.reportMatch(r));
let game!: Game;
let brains: Brain[] = [];
let me = -1;
let players = 4, level: 0 | 1 | 2 = 1;
let demoWait = 0;

function newGame(human: boolean): void {
  const seed = (Date.now() ^ (Math.random() * 1e9)) >>> 0;
  const specs = Array.from({ length: players }, (_, i) => human
    ? { name: i === 0 ? NAMES[0]! : BOT_NAMES[(i - 1) % BOT_NAMES.length]!, bot: i !== 0 }
    : { name: BOT_NAMES[i % BOT_NAMES.length]!, bot: true });
  game = createGame(specs, soloConfig(seed));
  brains = game.warlocks.map((w) => createBrain(seed, w.id, level));
  me = human ? 0 : -1;
  pendingMove = null; pendingCast = null; demoWait = 0;
  soloReporter.reset();
}

// ---------- online ----------
// The menu and connection flow only; the lobby UI and match drive come in later tasks.
let onlineMenu: OnlineMenu = openMenu(loadName(localStorage));
let session: OnlineSession | null = null;
const NET_TIMERS = { now: () => performance.now(), setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (h: unknown) => clearTimeout(h as number) };
let serverError: string | undefined;

let lobby: LobbyScreen | null = null;
/** Set when we pressed Create Room: the next lobby state gets a Steam lobby (when Steam is there). */
let announcePending = false;
let countdownStartedAt: number | null = null;
let lastBeep = -1;
/** Fake wallet: approves every bet. A real wallet implements the same `Wallet` interface later. */
const fakeWallet = { confirm: (_amountLamports: string): Promise<boolean> => Promise.resolve(true) };
function makeLobby(): LobbyScreen {
  return new LobbyScreen({
    send: (msg) => { if (msg.type === "bet") session?.dispatch({ type: "bet", amountLamports: msg.amountLamports }); },
    wallet: fakeWallet,
    saveSkin: (skin) => { saveSkin(localStorage, skin); },
    playerId: () => session?.flow.playerId ?? null,
  }, loadSkin(localStorage));
}
/** Keeps the lobby screen and countdown timer in step with the flow state. Called every frame. */
function syncOnline(nowMs: number): void {
  const st = session?.flow.state;
  if (st?.kind === "lobby" && announcePending) { announcePending = false; announceRoom(window.cinderpit?.steam, st.code); }
  if (st?.kind === "lobby") { lobby ??= makeLobby(); lobby.setBets({ entries: st.bets.entries, poolLamports: st.bets.poolLamports }); }
  else lobby = null;
  if (st?.kind === "countdown") {
    countdownStartedAt ??= nowMs;
    const left = secondsLeft(countdownStartedAt, nowMs);
    if (left !== lastBeep) { lastBeep = left; if (left > 0) synth?.play("countdown"); }
    if (secondsLeft(countdownStartedAt, nowMs) === 0) session?.dispatch({ type: "action", action: "countdownDone" });
  } else { countdownStartedAt = null; lastBeep = -1; }
  if (st?.kind === "shop") { shopItems = st.items; match?.setItems(st.items); }
  if (st?.kind === "shop") shopScreen.setState({ gold: st.gold, items: st.items, secondsLeft: st.secondsLeft }); else shopScreen.hide();
  if (match && st?.kind !== "countdown" && st?.kind !== "playing" && st?.kind !== "shop") dropMatch();
}

// Shop between rounds: keys 1-4 buy items, 5-8 flip a spell's mode. Modes reset when a match starts.
const shopScreen = new ShopScreen({
  send: (m) => { if (m.type === "buy") session?.dispatch({ type: "buy", item: m.item }); else if (m.type === "mode") session?.dispatch({ type: "mode", spell: m.spell, mode: m.mode }); },
});

function openOnline(): void {
  const r = resolveServerUrl({ envUrl: import.meta.env.VITE_SERVER_URL as string | undefined, location });
  serverError = r.ok ? undefined : "bad_server_url";
  onlineMenu = openMenu(onlineMenu.name);
  lobby = null; countdownStartedAt = null;
  session = r.ok ? new OnlineSession(webSocketFactory(r.url), NET_TIMERS, () => onlineMenu.name, () => {}, onServerMessage) : null;
  mode = "online";
  joinSteamLobbyOnce();
}
/** A Steam invite puts `?lobby=<id>` in the URL. The first time online opens, resolve it to a room code and join. */
let steamLobbyId = lobbyIdFromSearch(location.search);
function joinSteamLobbyOnce(): void {
  if (steamLobbyId === undefined || !session) return;
  const j = resolveSteamJoin(window.cinderpit?.steam, steamLobbyId);
  steamLobbyId = undefined;
  if (j.ok) session.dispatch({ type: "join", code: j.code });
  else onlineMenu = { ...onlineMenu, error: j.error };
}
function leaveOnline(): void { announcePending = false; session?.dispatch({ type: "action", action: "leave" }); session = null; lobby = null; countdownStartedAt = null; dropMatch(); mode = "menu"; }

// The live online match, from `start` until the match ends or we leave. Snapshots feed it as they arrive.
let match: OnlineMatch | null = null;
/** Items from the latest shop state: they decide whether an online F cast is predicted. */
let shopItems: readonly string[] = [];
/** Latest lobby roster: it maps our session id to the warlock seat (colour) the server gives us at `start`. */
let lobbyPlayers: { id: number; color?: number }[] = [];
/** When the latest lobby message arrived: the quick-play betting countdown runs from here. */
let lobbyReceivedAt = 0;
function onServerMessage(msg: ServerMessage): void {
  if (msg.type === "lobby") { lobbyPlayers = msg.players; lobbyReceivedAt = performance.now(); }
  else if (msg.type === "start") { shopScreen.modes = {}; const id = session?.flow.playerId; if (id != null) match = new OnlineMatch(msg, warlockIdFor(id, lobbyPlayers), shopItems); }
  else if (msg.type === "snap") match?.onSnap(msg, performance.now());
  else if (msg.type === "events" && match) { fx.events(match.game, msg.events); playSfx(msg.events); }
}
function dropMatch(): void { shopItems = []; if (match) { match = null; newGame(false); } }
/** True while an online match is being played: input goes to the server and the sim is not stepped. */
function inMatch(): boolean { return mode === "online" && match !== null && session?.flow.state.kind === "playing"; }

function describe(st: FlowState): string[] {
  switch (st.kind) {
    case "connecting": return ["CONNECTING..."];
    case "lobby": return [];
    case "countdown": return ["MATCH STARTING", "", String(countdownStartedAt === null ? COUNTDOWN_SECONDS : secondsLeft(countdownStartedAt, performance.now()))];
    case "playing": return [];
    case "shop": return ["SHOP"];
    case "ended": return ["MATCH OVER", "", "[ENTER] back"];
    case "menu": return [];
  }
}

function onlineKey(e: KeyboardEvent): void {
  if (e.ctrlKey) return;
  const handled = e.key.length === 1 || e.key === "Escape" || e.key === "Enter" || e.key === "Backspace";
  if (handled) e.preventDefault();
  const f = session?.flow;
  if (!session || !f) { if (e.code === "Escape") mode = "menu"; return; }
  if (f.state.kind === "menu") {
    const r = menuKey(onlineMenu, e.key);
    onlineMenu = r.menu;
    const a = r.action;
    if (!a) return;
    if (a.type === "cancel") leaveOnline();
    else if (a.type === "saveName") onlineMenu = { ...onlineMenu, name: saveName(localStorage, a.name) };
    else if (a.type === "quickplay") session.dispatch({ type: "action", action: "quickplay" });
    else if (a.type === "create") { announcePending = true; session.dispatch({ type: "action", action: "create" }); }
    else session.dispatch({ type: "join", code: a.code });
    return;
  }
  if (f.state.kind === "lobby" && lobby) {
    const a = lobbyKey(e.key, { isHost: f.state.isHost, hasSelection: lobby.selected !== null });
    if (!a) return;
    if (a.type === "leave") leaveOnline();
    else if (a.type === "skin") lobby.nextSkin(a.dir);
    else if (a.type === "select") lobby.select(a.index);
    else if (a.type === "confirm") void lobby.confirm();
    else if (a.type === "bots") {
      const c = botControls(f.state.isHost, f.state.players.length, f.state.bots);
      if (a.delta > 0 ? c.canAdd : c.canRemove) session.dispatch({ type: "setBots", count: f.state.bots + a.delta });
    } else session.dispatch({ type: "action", action: "start" });
    return;
  }
  const digit = /^(Digit|Numpad)([1-9])$/.exec(e.code);
  if (f.state.kind === "shop" && digit) {
    const n = Number(digit[2]);
    if (n <= 4) shopScreen.buy(n - 1); else shopScreen.chooseMode(n - 5);
    return;
  }
  if (e.code === "Escape") leaveOnline();
  else if (e.code === "Enter") session.dispatch({ type: "action", action: f.state.kind === "ended" ? "back" : "start" });
}

// ---------- input ----------
let pendingMove: { x: number; y: number } | null = null;
let pendingCast: Input["cast"] | null = null;
let moveHeld = false, fast = false;
const held = new Set<string>();
let wasMoving = false;
let helpT = 0;
const mouse = { x: 0, y: 0, col: COLS / 2, row: ROWS / 2 };

function updateMouse(e: MouseEvent): void {
  const r = canvas.getBoundingClientRect();
  mouse.col = ((e.clientX - r.left) / r.width) * COLS;
  mouse.row = ((e.clientY - r.top) / r.height) * ROWS;
  mouse.x = (mouse.col - COLS / 2) / view.sx;
  mouse.y = (mouse.row - ROWS / 2) / view.sy;
  if (moveHeld && (mode === "play" || inMatch())) pendingMove = { x: mouse.x, y: mouse.y };
}
canvas.addEventListener("mousemove", updateMouse);
canvas.addEventListener("contextmenu", (e) => { e.preventDefault(); updateMouse(e); if (mode === "play" || inMatch()) pendingMove = { x: mouse.x, y: mouse.y }; });
canvas.addEventListener("mousedown", (e) => {
  updateMouse(e);
  if (mode !== "play" && !inMatch()) return;
  if (e.button === 2 || (e.button === 0 && e.ctrlKey)) { moveHeld = true; pendingMove = { x: mouse.x, y: mouse.y }; }
  else if (e.button === 0) pendingCast = { spell: "fireball", x: mouse.x, y: mouse.y };
});
addEventListener("mouseup", () => { moveHeld = false; });
const MOVE_CODES: Record<string, string> = { KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d", ArrowUp: "w", ArrowLeft: "a", ArrowDown: "s", ArrowRight: "d" };
addEventListener("keydown", (e) => {
  if (e.metaKey || e.altKey) return;
  if (mode === "online") {
    if (!inMatch()) { onlineKey(e); return; }
    if (e.code === "Escape") { e.preventDefault(); leaveOnline(); return; }
  }
  if (mode === "settings") {
    e.preventDefault();
    const r = settingsKey(settingsView, e.code);
    settingsView = r.state; settings = r.state.settings; scene.setTheme(settings.theme);
    if (r.changed) saveSettings(localStorage, settings);
    if (r.close) mode = "menu";
    return;
  }
  if (e.code === "Space") { fast = true; e.preventDefault(); return; }
  const mv = MOVE_CODES[e.code];
  if ((mode === "play" || inMatch()) && mv) { held.add(mv); e.preventDefault(); return; }
  if (mode === "menu") {
    if (e.code === "KeyO") openOnline();
    else if (e.code === "KeyS") { settingsView = openSettings(settings); mode = "settings"; }
    else if (e.code === "Enter" || e.code === "NumpadEnter") { newGame(true); mode = "play"; helpT = 8; }
    else if (/^(Digit|Numpad)[2-6]$/.test(e.code)) { players = Number(e.code.slice(-1)); newGame(false); }
    else if (e.code === "KeyD") { level = ((level + 1) % 3) as 0 | 1 | 2; newGame(false); }
    return;
  }
  if (e.code === "Escape") { mode = "menu"; newGame(false); return; }
  if ((e.code === "Enter" || e.code === "NumpadEnter") && game.matchWinner >= 0) { newGame(true); helpT = 8; return; }
  const sp = spellForKey(e.code, e.key, settings.bindings);
  if (sp) { pendingCast = { spell: sp, x: mouse.x, y: mouse.y }; e.preventDefault(); }
});
addEventListener("keyup", (e) => { if (e.code === "Space") fast = false; const mv = MOVE_CODES[e.code]; if (mv) held.delete(mv); });
addEventListener("blur", () => held.clear());

// ---------- simulation loop ----------
let acc = 0;
const hurtUntil = new Map<number, number>();
function humanInput(mw: Game["warlocks"][number]): Input {
  const inp: Input = {};
  const dx = (held.has("d") ? 1 : 0) - (held.has("a") ? 1 : 0), dy = (held.has("s") ? 1 : 0) - (held.has("w") ? 1 : 0);
  if (dx || dy) { const l = Math.hypot(dx, dy); inp.move = { x: mw.x + (dx / l) * 2, y: mw.y + (dy / l) * 2 }; wasMoving = true; pendingMove = null; }
  else if (wasMoving) { inp.move = { x: mw.x, y: mw.y }; wasMoving = false; }
  if (pendingMove) inp.move = pendingMove;
  if (pendingCast) inp.cast = pendingCast;
  pendingMove = null; pendingCast = null;
  return inp;
}
/** One online input per sim tick: sent to the server and fed to prediction under the same seq. */
function onlineInputTick(): void {
  const mw = match?.game.warlocks.find((w) => w.id === match!.myId);
  if (match && mw) match.sendInput((i) => session?.sendInput(i) ?? null, humanInput(mw));
}
function tickOnce(): void {
  const inputs: Record<number, Input> = {};
  for (const w of game.warlocks) {
    if (w.bot || w.id !== me) inputs[w.id] = botInput(game, w.id, brains[w.id]!);
  }
  if (me >= 0) { inputs[me] = humanInput(game.warlocks[me]!); }
  step(game, inputs);
  soloReporter.check(game, me);
  for (const e of game.events) if (e.type === "hit" && e.dmg >= 1) hurtUntil.set(e.target, performance.now() + 140);
  fx.events(game, game.events);
  if (me >= 0) playSfx(game.events);
}

// ---------- drawing ----------
const colorCache = new Map<number, string>();
const hex = (n: number) => { let c = colorCache.get(n); if (!c) { c = "#" + n.toString(16).padStart(6, "0"); colorCache.set(n, c); } return c; };

const screen: Screen = {
  put(col, row, s, color, alpha = 1) {
    ctx.globalAlpha = alpha; ctx.fillStyle = color;
    for (let i = 0; i < s.length; i++) { const c = s[i]!; if (c !== " ") ctx.fillText(c, (col + i + 0.5) * cw, (row + 0.5) * chh); }
    ctx.globalAlpha = 1;
  },
  center(row, s, color) { this.put(Math.floor((COLS - s.length) / 2), row, s, color); },
  plate(col, row, w, h, alpha) { ctx.fillStyle = `rgba(6,3,2,${alpha})`; ctx.fillRect(col * cw, row * chh, w * cw, h * chh); },
  big(text, row, scale, color) {
    ctx.save();
    // scaled so the text keeps its old width whatever the glyph advance is
    ctx.font = `${chh * scale * 0.602 * fs / cw}px ${FONT}`;
    ctx.shadowColor = color; ctx.shadowBlur = chh * 1.5;
    ctx.fillStyle = color; ctx.fillText(text, W / 2, (row + 0.5) * chh);
    ctx.restore();
  },
};

const SPRITE_K = 0.55;
const spriteCache = new Map<string, Cells>();
function spriteFor(left: boolean, f: number, shield: boolean, stun: boolean, hurt: boolean): Cells {
  const key = `${+left}${f}${+shield}${+stun}${+hurt}`;
  let c = spriteCache.get(key);
  if (!c) { c = warlockCells({ left, frame: f, shield, stun, hurt }); spriteCache.set(key, c); }
  return c;
}
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${q((n >> 16) & 255)},${q((n >> 8) & 255)},${q(n & 255)})`;
}
function layerColor(l: number, color: string, f: number): string {
  switch (l) {
    case 1: return shade(color, 0.62);            // robe
    case 2: return shade(color, 1.0);             // hat
    case 3: return "#e2dccf";                     // beard
    case 4: return "#b89a78";                     // face
    case 5: return "#fff27a";                     // eyes
    case 6: return "#a87848";                     // staff
    case 7: return f % 2 ? "#ffd060" : "#ff9a3c"; // orb
    case 8: return "#6fe0ff";                     // magic
    case 9: return "#8ff0ff";                     // shield
    case 10: return "#fff27a";                    // stun stars
    case 11: return "#e8c860";                    // trim
    default: return color;
  }
}
/** Draw one warlock as a braille blackwork figure at a finer grid than the main picture. */
function drawWarlock(w: Game["warlocks"][number], cx: number, cy: number, color: string, f: number, hurt: boolean): { top: number; bottom: number } {
  const left = Math.cos(w.facing) < 0;
  const sp = spriteFor(left, f % 4, w.shield > 0, w.stun > 0, hurt);
  const k = SPRITE_K, cwk = cw * k, chk = chh * k;
  const ox = (cx + 0.5) * cw - (sp.cols * cwk) / 2;
  const oy = (cy + 1.4) * chh - sp.rows * chk;
  ctx.fillStyle = "rgba(6,3,2,0.6)";
  for (let r = 0; r < sp.rows; r++) for (let c = 0; c < sp.cols; c++) if (sp.layers[r]![c]) ctx.fillRect(ox + (c - 0.3) * cwk, oy + (r - 0.3) * chk, cwk * 1.6, chk * 1.6);
  ctx.font = `bold ${fs * k}px ${FONT}`;
  for (let r = 0; r < sp.rows; r++) {
    for (let c = 0; c < sp.cols; c++) {
      const l = sp.layers[r]![c]!;
      if (!l) continue;
      ctx.fillStyle = hurt ? "#ffffff" : layerColor(l, color, f);
      ctx.fillText(sp.chars[r]![c]!, ox + (c + 0.5) * cwk, oy + (r + 0.5) * chk);
    }
  }
  ctx.font = `${fs}px ${FONT}`;
  return { top: Math.floor(oy / chh), bottom: Math.ceil((oy + sp.rows * chk) / chh) };
}

let frame = 0;
function render(t: number): void {
  if (match && inMatch()) { game = match.view(performance.now()); me = match.myId; }
  const img = scene.draw(game, view, t, fx, me);
  const a = asciify(img.data, COLS, ROWS, frame);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.fillStyle = THEMES[settings.theme].background; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.38; ctx.imageSmoothingEnabled = true;
  ctx.drawImage(scene.canvas, 0, 0, W, H);
  ctx.globalAlpha = 1;
  ctx.font = `${fs}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";

  let last = -1;
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const i = y * COLS + x, c = a.ch[i]!;
      if (c === 32) continue;
      const f = a.fg[i]!;
      if (f !== last) { ctx.fillStyle = hex(f); last = f; }
      ctx.fillText(String.fromCharCode(c), (x + 0.5) * cw, (y + 0.5) * chh);
    }
  }

  // ice and platforms: under pillars, particles and warlocks
  if (game.terrain.length) {
    const bits = new Bits(COLS * 2, ROWS * 4);
    drawIce(bits, game.terrain, { ox: COLS, oy: ROWS * 2, kx: view.sx * 2, ky: view.sy * 4 });
    const ic = toBraille(bits, ICE_PRIO);
    ctx.fillStyle = "#a8d8ee";
    for (let r = 0; r < ic.rows; r++) for (let c = 0; c < ic.cols; c++) if (ic.layers[r]![c]) ctx.fillText(ic.chars[r]![c]!, (c + 0.5) * cw, (r + 0.5) * chh);
    const pbits = new Bits(COLS * 2, ROWS * 4);
    drawPlatforms(pbits, game.terrain, { ox: COLS, oy: ROWS * 2, kx: view.sx * 2, ky: view.sy * 4 });
    const pl = toBraille(pbits, PLATFORM_PRIO);
    ctx.fillStyle = "#c9a96a";
    for (let r = 0; r < pl.rows; r++) for (let c = 0; c < pl.cols; c++) if (pl.layers[r]![c]) ctx.fillText(pl.chars[r]![c]!, (c + 0.5) * cw, (r + 0.5) * chh);
  }

  // pillars: after the arena, before the warlocks
  if (game.pillars.length) {
    const bits = new Bits(COLS * 2, ROWS * 4);
    drawPillars(bits, game.pillars, { ox: COLS, oy: ROWS * 2, kx: view.sx * 2, ky: view.sy * 4 });
    const pc = toBraille(bits, PILLAR_PRIO);
    ctx.fillStyle = "#8a7f72";
    for (let r = 0; r < pc.rows; r++) for (let c = 0; c < pc.cols; c++) if (pc.layers[r]![c]) ctx.fillText(pc.chars[r]![c]!, (c + 0.5) * cw, (r + 0.5) * chh);
  }

  // particles
  for (const p of fx.parts) {
    const col = toCellX(view, p.x), row = toCellY(view, p.y);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) continue;
    ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6); ctx.fillStyle = p.col;
    ctx.fillText(p.ch, (Math.floor(col) + 0.5) * cw, (Math.floor(row) + 0.5) * chh);
  }
  ctx.globalAlpha = 1;

  // warlock sprites, back to front
  const order = [...game.warlocks].filter((w) => w.alive).sort((p, q) => p.y - q.y);
  for (const w of order) {
    const col = Math.round(toCellX(view, w.x)), row = Math.round(toCellY(view, w.y));
    const color = warlockTint(PALETTE[w.color]!, w.id, me);
    const hurt = (hurtUntil.get(w.id) ?? 0) > performance.now();
    const ext = drawWarlock(w, col, row, color, Math.floor(frame / 6), hurt);
    const nm = (w.id === me ? ">" : "") + w.name.slice(0, 8);
    screen.plate(col - Math.floor(nm.length / 2) - 1, ext.top - 1, nm.length + 2, 1, 0.6);
    screen.put(col - Math.floor(nm.length / 2), ext.top - 1, nm, w.id === me ? "#ffffff" : color);
    const hp = w.hp / game.cfg.maxHp, k = Math.max(0, Math.ceil(hp * 8));
    screen.plate(col - 5, row + 2, 10, 1, 0.6);
    screen.put(col - 5, row + 2, `[${"#".repeat(k)}${"-".repeat(8 - k)}]`, hp < 0.3 ? "#ff5040" : "#9fe08a");
  }

  if (mode === "settings") drawSettings(screen, settingsView);
  else if (mode === "menu") drawMenu(screen, players, level, t);
  else if (mode === "online") {
    const f = session?.flow;
    const inMenu = !f || f.state.kind === "menu";
    syncOnline(performance.now());
    const lines = inMenu ? null : describe(f.state);
    if (lines && f && showReconnectBanner(f)) lines.push("", "RECONNECTING...");
    if (lines && f?.pingMs != null) lines.push(`ping ${Math.round(f.pingMs)} ms`);
    const err = serverError ?? (f && f.state.kind === "menu" ? f.state.error : undefined) ?? onlineMenu.error;
    const view: OnlineView = { field: onlineMenu.field, name: onlineMenu.name, code: onlineMenu.code, error: err, lines };
    if (match && f && inMatch()) {
      drawBoard(screen, game, me); drawTop(screen, game); drawSpells(screen, game, me); drawBanner(screen, game, me);
      matchOverlay(f).forEach((l, i) => screen.put(2, 2 + i, l, l.startsWith("RECON") ? "#ff9a6a" : "#8a7a70"));
    } else if (f?.state.kind === "shop") {
      shopScreen.draw(screen, COLS, ROWS);
    } else if (lobby && f?.state.kind === "lobby") {
      lobby.draw(screen, COLS, ROWS);
      const hint = f.state.betMs !== undefined ? `match starts in ${betSecondsLeft(f.state.betMs, lobbyReceivedAt, performance.now())}s, place your bet`
        : f.state.isHost ? "[+/-] bots  [S] start" : "waiting for the host";
      screen.put(2, ROWS - 3, `ROOM ${f.state.code}   ${f.state.players.length} in lobby, ${f.state.bots} bot${f.state.bots === 1 ? "" : "s"}   ${hint}   [ESC] leave`, "#e8dccc");
      if (lines && lines.length) screen.put(2, ROWS - 2, lines.join(" "), "#8a7a70");
    } else if (f?.state.kind === "ended") {
      const result = buildResult(f.state.winner, f.locked.players, f.locked.bets, f.playerId, lobbyPlayers);
      drawResult(screen, result);
      // Draw runs every frame; report once per match. Kills and deaths are not tracked online yet.
      if (!resultReported) {
        resultReported = true;
        if (!result.spectator) window.cinderpit?.steam.reportMatch({ won: result.won });
      }
    } else drawOnline(screen, view);
    if (f?.state.kind !== "ended") resultReported = false;
  } else {
    drawBoard(screen, game, me); drawTop(screen, game); drawSpells(screen, game, me); drawBanner(screen, game, me);
    if (helpT > 0) screen.center(ROWS - 7, "MOVE: WASD / arrows / right-click     CAST: Q G E R T Y C F toward the cursor     LEFT-CLICK: fireball", "#ffe9a8");
    const mw = game.warlocks.find((w) => w.id === me);
    if (mw && !mw.alive && game.phase === "fight") screen.center(5, "YOU FELL - spectating (hold SPACE to fast-forward)", "#ff9a6a");
    if (mw?.dest) screen.put(Math.round(toCellX(view, mw.dest.x)), Math.round(toCellY(view, mw.dest.y)), "x", "#ffffff", 0.7);
    screen.put(Math.round(mouse.col - 0.5), Math.round(mouse.row - 0.5), "+", "#ffffff");
  }
  if (mode !== "play") screen.put(Math.round(mouse.col - 0.5), Math.round(mouse.row - 0.5), "+", "#ffffff");
  drawScanlines(ctx, THEMES[settings.theme], W, H);
  frame++;
}

let prev = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  const mw = me >= 0 ? game.warlocks.find((w) => w.id === me) : undefined;
  const speed = !inMatch() && (fast || (mw && !mw.alive && game.phase === "fight")) ? 3 : 1;
  acc += dt * speed;
  while (acc >= game.cfg.dt) { if (inMatch()) onlineInputTick(); else tickOnce(); acc -= game.cfg.dt; }
  if (mode !== "play" && game.matchWinner >= 0) { demoWait += dt; if (demoWait > 4) newGame(false); }
  fx.update(dt, game);
  if (helpT > 0 && game.phase === "fight") helpT -= dt;
  render(now / 1000);
  requestAnimationFrame(loop);
}

injectAnalytics(document, window as unknown as { va?: unknown }, location);
newGame(false);
(window as unknown as { __cp: unknown }).__cp = { get game() { return game; }, get mode() { return mode; } };
// Wait for the pixel font so the grid is measured with its real glyph width.
void loadUiFont(document.fonts).then(() => { layout(); requestAnimationFrame(loop); });
