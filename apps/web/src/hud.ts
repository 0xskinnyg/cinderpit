import { SPELLS, SPELL_DEFS, type Game } from "@cinderpit/sim";
import { TITLE } from "@cinderpit/render";
import { COLS, ROWS, shrinkIn } from "./scene.js";
import { PALETTE } from "./fx.js";
import { goldLine, spellLabel } from "./shopModel.js";
import type { ResultView } from "./resultModel.js";
import { settingsLines, type SettingsScreenState } from "./settingsScreen.js";

export interface Screen {
  put(col: number, row: number, s: string, color: string, alpha?: number): void;
  center(row: number, s: string, color: string): void;
  plate(col: number, row: number, w: number, h: number, alpha: number): void;
  big(text: string, row: number, scale: number, color: string): void;
}

export const SPELL_NAMES: Record<string, string> = {
  fireball: "FIREBALL", lightning: "LIGHTNING", meteor: "METEOR", blink: "BLINK",
  boomerang: "BOOMERANG", gravity: "DARK MATTER", reflect: "REFLECT", scourge: "SCOURGE",
};

const bar = (frac: number, n: number, on = "#", off = "-") => {
  const k = Math.max(0, Math.min(n, Math.round(frac * n)));
  return on.repeat(k) + off.repeat(n - k);
};

export function drawBoard(s: Screen, g: Game, me: number): void {
  s.plate(0, 0, 23, 2 + g.warlocks.length * 3, 0.55);
  s.put(1, 1, `ROUND ${g.round}  first to ${g.cfg.winsToMatch}`, "#ffd9a0");
  g.warlocks.forEach((w, i) => {
    const r = 3 + i * 3;
    const col = w.alive ? PALETTE[w.color]! : "#6a5a50";
    s.put(1, r, `${w.id === me ? ">" : " "}${w.name.slice(0, 9).padEnd(9)} W${w.wins} K${w.kills}`, col);
    s.put(2, r + 1, w.alive ? `[${bar(w.hp / g.cfg.maxHp, 10)}]` : "  fallen  ", w.alive ? (w.hp < 30 ? "#ff5040" : "#9fe08a") : "#6a5a50");
  });
}

/** Width of one spell slot in the spell bar. SPELLS.length * SPELL_SLOT must fit in COLS. */
export const SPELL_SLOT = 16;

/** Spells that are ultimates. The spell bar marks them "ULT" when ready. */
export const ULTIMATES: readonly string[] = ["scourge"];

export function drawSpells(s: Screen, g: Game, me: number): void {
  const w = g.warlocks.find((v) => v.id === me);
  if (!w) return;
  s.put(2, ROWS - 6, goldLine(w.gold, w.items), "#ffd24a");
  const slot = SPELL_SLOT, x0 = Math.floor((COLS - SPELLS.length * slot) / 2);
  s.plate(x0 - 1, ROWS - 5, SPELLS.length * slot + 2, 4, 0.6);
  SPELLS.forEach((sp, i) => {
    const d = SPELL_DEFS[sp];
    const total = d.cd * g.cfg.cooldownScale, left = w.cd[sp];
    const ready = left <= 0;
    const col = ready ? "#ffe9a8" : "#8a7a68";
    s.put(x0 + i * slot, ROWS - 4, `[${d.key}] ${spellLabel(sp, w.modes, SPELL_NAMES[sp]!, slot - 5)}`, col);
    s.put(x0 + i * slot, ROWS - 3, bar(1 - left / total, 12, "=", "."), ready ? "#ff9a3c" : "#6d5648");
    if (!ready) s.put(x0 + i * slot + 12, ROWS - 3, left.toFixed(1), "#b8a090");
    else if (ULTIMATES.includes(sp)) s.put(x0 + i * slot + 12, ROWS - 3, "ULT", "#ffd24a");
  });
}

export function drawTop(s: Screen, g: Game): void {
  const left = shrinkIn(g);
  const alive = g.warlocks.filter((w) => w.alive).length;
  let line = `ALIVE ${alive}   ARENA ${g.radius.toFixed(1)}`;
  if (g.phase === "fight") line += left < 0 ? "   FINAL RING" : `   SHRINK IN ${Math.ceil(left)}s`;
  s.plate(Math.floor((COLS - line.length) / 2) - 1, 0, line.length + 2, 2, 0.55);
  s.center(1, line, left >= 0 && left < 3 && g.phase === "fight" ? "#ff6a50" : "#ffd9a0");
  if (g.phase === "fight" && left >= 0 && left < 3 && Math.floor(g.tick / 6) % 2 === 0) s.center(3, "!! THE EDGE IS CRUMBLING !!", "#ff5a40");
}

/** How long the FIGHT! banner shows after the fight starts. */
export const FIGHT_BANNER_SECONDS = 3;

export function drawBanner(s: Screen, g: Game, me: number): void {
  if (g.phase === "countdown") {
    const n = Math.ceil(g.cfg.countdown - g.phaseT);
    s.big(String(Math.max(1, n)), ROWS / 2 - 2, 6, "#ffe08a");
    s.center(ROWS / 2 + 4, `ROUND ${g.round}`, "#ffd9a0");
  } else if (g.phase === "fight" && g.phaseT < FIGHT_BANNER_SECONDS) {
    s.big("FIGHT!", ROWS / 2 - 2, 5, "#ff7a3a");
  } else if (g.phase === "over") {
    const w = g.warlocks.find((v) => v.id === g.winner);
    if (g.matchWinner >= 0) {
      const won = g.matchWinner === me;
      s.big(me < 0 ? `${w?.name ?? "?"} WINS` : won ? "VICTORY" : "DEFEAT", ROWS / 2 - 3, 6, won || me < 0 ? "#ffe08a" : "#ff5a40");
      s.center(ROWS / 2 + 4, "[ENTER] play again    [ESC] menu", "#ffd9a0");
    } else {
      s.big(w ? `${w.name.toUpperCase()} WINS THE ROUND` : "NO SURVIVORS", ROWS / 2 - 3, 3, w ? PALETTE[w.color]! : "#ff5a40");
    }
  }
}

const TITLE_COLORS = ["#fff2b0", "#ffd45a", "#ffa030", "#ff7020", "#e04010", "#b02808"];

export function drawMenu(s: Screen, players: number, level: number, t: number): void {
  const x0 = Math.floor((COLS - 66) / 2);
  s.plate(x0 - 12, 6, 90, 34, 0.9);
  TITLE.forEach((ln, i) => s.put(x0, 8 + i, ln, TITLE_COLORS[i]!));
  s.center(15, "~  last warlock standing  ~", "#ffb070");
  s.center(18, "Knock them into the lava. The ground shrinks. Hit hard, then hit harder.", "#e8d4c0");
  const lv = ["EASY", "NORMAL", "HARD"][level]!;
  s.center(22, Math.floor(t * 2) % 2 ? "[ ENTER ]  P L A Y" : "  ENTER   P L A Y", "#ffe08a");
  s.center(23, "[ O ]  PLAY ONLINE", "#9fe08a");
  s.center(25, "[ S ]  SETTINGS", "#9fc8e0");
  s.center(24, `[2-6] warlocks: ${players}      [D] bots: ${lv}`, "#c8b4a0");
  s.center(27, "WASD or RIGHT-CLICK move     Q G E R T Y C F cast at the cursor     LEFT-CLICK fireball", "#c8b4a0");
  const rows = [
    "Q FIREBALL  fast shot            G LIGHTNING  telegraphed strike, pops fireballs",
    "E METEOR    big area blast       R BLINK      short teleport, trims knockback",
    "T BOOMERANG stuns on hit         Y DARK MATTER  pulls foes and missiles inward",
    "C REFLECT   throws missiles back at the sender    F SCOURGE  ultimate",
  ];
  rows.forEach((r, i) => s.put(x0 - 1, 30 + i, r, "#a89684"));
  s.center(36, "The more damage they have taken, the farther they fly.", "#ff9a5a");
}

export function drawSettings(s: Screen, st: SettingsScreenState): void {
  s.plate(Math.floor(COLS / 2) - 30, 8, 60, 26, 0.92);
  s.center(10, "S E T T I N G S", "#ffe08a");
  settingsLines(st, SPELL_NAMES).forEach((l, i) => s.put(Math.floor(COLS / 2) - 26, 13 + i + (i >= 3 ? 1 : 0), l, i === st.cursor ? "#ffe9a8" : "#c8b4a0"));
  if (st.message) s.center(29, st.message, "#ff9a6a");
  s.center(32, "[UP/DOWN] move  [LEFT/RIGHT] volume  [ENTER] change  [ESC] back", "#8a7a70");
}

export interface OnlineView {
  field: "main" | "name" | "code";
  name: string;
  code: string;
  error?: string | undefined;
  /** Status line for a non-menu flow (connecting, lobby, ...). Null shows the entry menu. */
  lines: string[] | null;
}

export function drawOnline(s: Screen, v: OnlineView): void {
  s.plate(Math.floor(COLS / 2) - 40, 8, 80, 28, 0.92);
  s.center(10, "P L A Y   O N L I N E", "#ffe08a");
  if (v.lines) {
    v.lines.forEach((ln, i) => s.center(15 + i, ln, i === 0 ? "#ffd9a0" : "#c8b4a0"));
    s.center(33, "[ESC] leave", "#a89684");
    return;
  }
  s.center(14, `NAME: ${v.name}${v.field === "name" ? "_" : ""}`, v.field === "name" ? "#ffffff" : "#e8d4c0");
  s.center(17, "[Q] quick play     [C] create room", "#ffe08a");
  s.center(19, `[J] join by code: ${v.code.padEnd(5, ".")}${v.field === "code" ? "_" : ""}`, v.field === "code" ? "#ffffff" : "#ffe08a");
  s.center(21, "[N] edit name", "#ffe08a");
  if (v.field === "name") s.center(24, "type a name, [ENTER] save, [ESC] back", "#a89684");
  else if (v.field === "code") s.center(24, "type the 5-letter code, [ENTER] join, [ESC] back", "#a89684");
  else s.center(24, "[ESC] back to the menu", "#a89684");
  if (v.error) s.center(28, ERRORS[v.error] ?? `error: ${v.error}`, "#ff5a40");
}

const ERRORS: Record<string, string> = {
  bad_code: "That is not a valid room code.",
  steam_unavailable: "Steam is not available.",
  unknown_lobby: "That Steam lobby could not be joined.",
  unknown_room: "That room no longer exists.",
  room_unavailable: "That room is full or has already started.",
  seat_lost: "Connection lost: your seat in the match is gone.",
  bad_server_url: "The server address is not valid.",
  no_server_configured: "ONLINE SERVER NOT CONFIGURED",
};

export function drawResult(s: Screen, r: ResultView): void {
  s.plate(Math.floor(COLS / 2) - 40, 8, 80, 28, 0.92);
  s.center(10, "M A T C H   O V E R", "#ffd9a0");
  const col = !r.spectator && !r.won ? "#ff5a40" : r.spectator && r.winnerColor !== null ? PALETTE[r.winnerColor] ?? "#ffe08a" : "#ffe08a";
  s.big(r.headline, 14, 5, col);
  r.lines.forEach((ln, i) => s.center(24 + i * 2, ln, "#e8d4c0"));
  s.center(33, r.hint, "#ffe08a");
}
