import { asciify } from "@cinderpit/render";
import { botInput, createBrain, createGame, step, SPELL_DEFS, SPELLS, type Brain, type Game, type Input, type SpellId } from "@cinderpit/sim";
import { Fx, PALETTE } from "./fx.js";
import { drawBanner, drawBoard, drawMenu, drawSpells, drawTop, type Screen } from "./hud.js";
import { COLS, ROWS, Scene, makeView, toCellX, toCellY, type View } from "./scene.js";

const NAMES = ["YOU", "IGNIS", "VOLT", "MORTIS", "NYX", "KAEL"];
const BOT_NAMES = ["IGNIS", "VOLT", "MORTIS", "NYX", "KAEL", "ZEPH"];
const KEYS: Record<string, SpellId> = {};
for (const s of SPELLS) KEYS[SPELL_DEFS[s].key.toLowerCase()] = s;
const FONT = '"DejaVu Sans Mono", "SF Mono", Menlo, Consolas, monospace';

const canvas = document.getElementById("screen") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const scene = new Scene();
const fx = new Fx();

let fs = 12, cw = 8, chh = 14, W = 0, H = 0, view: View = makeView(8, 14);
function layout(): void {
  fs = Math.max(6, Math.floor(Math.min(innerWidth / (COLS * 0.602), innerHeight / (ROWS * 1.2))));
  ctx.font = `${fs}px ${FONT}`;
  cw = ctx.measureText("M").width;
  chh = Math.round(fs * 1.2);
  W = cw * COLS; H = chh * ROWS;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view = makeView(cw, chh);
}
addEventListener("resize", layout);

// ---------- game state ----------
type Mode = "menu" | "play";
let mode: Mode = "menu";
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
  game = createGame(specs, { seed });
  brains = game.warlocks.map((w) => createBrain(seed, w.id, level));
  me = human ? 0 : -1;
  pendingMove = null; pendingCast = null; demoWait = 0;
}

// ---------- input ----------
let pendingMove: { x: number; y: number } | null = null;
let pendingCast: Input["cast"] | null = null;
let moveHeld = false, fast = false;
const mouse = { x: 0, y: 0, col: COLS / 2, row: ROWS / 2 };

function updateMouse(e: MouseEvent): void {
  const r = canvas.getBoundingClientRect();
  mouse.col = ((e.clientX - r.left) / r.width) * COLS;
  mouse.row = ((e.clientY - r.top) / r.height) * ROWS;
  mouse.x = (mouse.col - COLS / 2) / view.sx;
  mouse.y = (mouse.row - ROWS / 2) / view.sy;
  if (moveHeld && mode === "play") pendingMove = { x: mouse.x, y: mouse.y };
}
canvas.addEventListener("mousemove", updateMouse);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("mousedown", (e) => {
  updateMouse(e);
  if (mode !== "play") return;
  if (e.button === 2) { moveHeld = true; pendingMove = { x: mouse.x, y: mouse.y }; }
  else if (e.button === 0) pendingCast = { spell: "fireball", x: mouse.x, y: mouse.y };
});
addEventListener("mouseup", (e) => { if (e.button === 2) moveHeld = false; });
addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (k === " ") { fast = true; e.preventDefault(); return; }
  if (mode === "menu") {
    if (k === "enter") { newGame(true); mode = "play"; }
    else if (k >= "2" && k <= "6") { players = Number(k); newGame(false); }
    else if (k === "d") { level = ((level + 1) % 3) as 0 | 1 | 2; newGame(false); }
    return;
  }
  if (k === "escape") { mode = "menu"; newGame(false); return; }
  if (k === "enter" && game.matchWinner >= 0) { newGame(true); return; }
  const sp = KEYS[k];
  if (sp) pendingCast = { spell: sp, x: mouse.x, y: mouse.y };
});
addEventListener("keyup", (e) => { if (e.key === " ") fast = false; });

// ---------- simulation loop ----------
let acc = 0;
function tickOnce(): void {
  const inputs: Record<number, Input> = {};
  for (const w of game.warlocks) {
    if (w.bot || w.id !== me) inputs[w.id] = botInput(game, w.id, brains[w.id]!);
  }
  if (me >= 0) {
    const inp: Input = {};
    if (pendingMove) inp.move = pendingMove;
    if (pendingCast) inp.cast = pendingCast;
    inputs[me] = inp;
    pendingMove = null; pendingCast = null;
  }
  step(game, inputs);
  fx.events(game, game.events);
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
    ctx.font = `bold ${chh * scale}px ${FONT}`;
    ctx.shadowColor = color; ctx.shadowBlur = chh * 1.5;
    ctx.fillStyle = color; ctx.fillText(text, W / 2, (row + 0.5) * chh);
    ctx.restore();
  },
};

let frame = 0;
function render(t: number): void {
  const img = scene.draw(game, view, t, fx, me);
  const a = asciify(img.data, COLS, ROWS, frame);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.fillStyle = "#050302"; ctx.fillRect(0, 0, W, H);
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

  // particles
  for (const p of fx.parts) {
    const col = toCellX(view, p.x), row = toCellY(view, p.y);
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS) continue;
    ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.6); ctx.fillStyle = p.col;
    ctx.fillText(p.ch, (Math.floor(col) + 0.5) * cw, (Math.floor(row) + 0.5) * chh);
  }
  ctx.globalAlpha = 1;

  // warlock sprites
  for (const w of game.warlocks) {
    if (!w.alive) continue;
    const col = Math.round(toCellX(view, w.x)), row = Math.round(toCellY(view, w.y));
    const color = PALETTE[w.color]!;
    screen.plate(col - 4, row - 2, 9, 4, 0.5);
    const nm = (w.id === me ? ">" : "") + w.name.slice(0, 8);
    screen.put(col - Math.floor(nm.length / 2), row - 2, nm, w.id === me ? "#ffffff" : color);
    screen.put(col - 1, row - 1, w.stun > 0 ? " * " : " ^ ", color);
    screen.put(col - 1, row, w.shield > 0 ? "[@]" : "(@)", color);
    const hp = w.hp / game.cfg.maxHp;
    screen.put(col - 3, row + 1, `[${"#".repeat(Math.max(0, Math.ceil(hp * 5)))}${"-".repeat(5 - Math.max(0, Math.ceil(hp * 5)))}]`, hp < 0.3 ? "#ff5040" : "#9fe08a");
  }

  if (mode === "menu") drawMenu(screen, players, level, t);
  else {
    drawBoard(screen, game, me); drawTop(screen, game); drawSpells(screen, game, me); drawBanner(screen, game, me);
    const mw = game.warlocks.find((w) => w.id === me);
    if (mw && !mw.alive && game.phase === "fight") screen.center(5, "YOU FELL - spectating (hold SPACE to fast-forward)", "#ff9a6a");
    if (mw?.dest) screen.put(Math.round(toCellX(view, mw.dest.x)), Math.round(toCellY(view, mw.dest.y)), "x", "#ffffff", 0.7);
    screen.put(Math.round(mouse.col - 0.5), Math.round(mouse.row - 0.5), "+", "#ffffff");
  }
  if (mode === "menu") screen.put(Math.round(mouse.col - 0.5), Math.round(mouse.row - 0.5), "+", "#ffffff");
  frame++;
}

let prev = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.1, (now - prev) / 1000); prev = now;
  const mw = me >= 0 ? game.warlocks[me] : undefined;
  const speed = fast || (mw && !mw.alive && game.phase === "fight") ? 3 : 1;
  acc += dt * speed;
  while (acc >= game.cfg.dt) { tickOnce(); acc -= game.cfg.dt; }
  if (mode === "menu" && game.matchWinner >= 0) { demoWait += dt; if (demoWait > 4) newGame(false); }
  fx.update(dt, game);
  render(now / 1000);
  requestAnimationFrame(loop);
}

layout();
newGame(false);
(window as unknown as { __cp: unknown }).__cp = { get game() { return game; }, get mode() { return mode; } };
requestAnimationFrame(loop);
