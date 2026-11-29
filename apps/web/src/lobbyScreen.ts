// Lobby screen: left half = character setup (skin picker + ASCII preview), right half = jackpot
// roulette (wheel, per-player bets, pool, presets, Confirm). Draws into a character grid and takes
// the net sender and wallet as injected dependencies, so it is testable with fakes.
import type { ClientMessage } from "@cinderpit/protocol";
import { PALETTE } from "./fx.js";
import { PRESETS, buildSlices, formatPercent, formatSol, sliceAt, type BetLike } from "./lobbyModel.js";
import { SKINS, type SkinId } from "./skin.js";

export interface Grid { put(col: number, row: number, s: string, color: string): void }
/** Fake wallet now; a real Solana wallet implements the same interface later. */
export interface Wallet { confirm(amountLamports: string): Promise<boolean> }

export interface BetsView { entries: (BetLike & { shareBps: number })[]; poolLamports: string }
export interface LobbyDeps {
  send(msg: ClientMessage): void;
  wallet: Wallet;
  saveSkin(skin: SkinId): void;
  playerId: () => number | null;
}

const SKIN_ART: Record<SkinId, string[]> = {
  ember: ["  /^\\  ", " (o.o) ", " /|#|\\ ", "  / \\  "],
  frost: ["  /*\\  ", " (o.o) ", " /|~|\\ ", "  / \\  "],
  venom: ["  /v\\  ", " (o.o) ", " /|%|\\ ", "  / \\  "],
  storm: ["  /z\\  ", " (o.o) ", " /|=|\\ ", "  / \\  "],
  shade: ["  /.\\  ", " (-.-) ", " /|:|\\ ", "  / \\  "],
};
const DIM = "#8a7a70", FG = "#e8dccc", HI = "#ffd24a";
const color = (c: number): string => PALETTE[c % PALETTE.length]!;

export class LobbyScreen {
  skin: SkinId;
  /** Preset index picked but not yet confirmed. */
  selected: number | null = null;
  bets: BetsView = { entries: [], poolLamports: "0" };
  /** True while the wallet confirm is pending. */
  confirming = false;
  private seq = 0;

  constructor(private readonly deps: LobbyDeps, skin: SkinId) { this.skin = skin; }

  setBets(b: BetsView): void { this.bets = b; }

  nextSkin(dir: 1 | -1): void {
    const i = SKINS.indexOf(this.skin);
    this.skin = SKINS[(i + dir + SKINS.length) % SKINS.length]!;
    this.deps.saveSkin(this.skin);
  }

  select(i: number): void {
    if (i >= 0 && i < PRESETS.length && !this.confirming) this.selected = i;
  }

  /** Confirm step: asks the wallet, and only then sends `bet`. Returns whether a bet was sent. */
  async confirm(): Promise<boolean> {
    if (this.selected === null || this.confirming) return false;
    const lamports = PRESETS[this.selected]!.lamports;
    const ticket = ++this.seq;
    this.confirming = true;
    let ok = false;
    try { ok = await this.deps.wallet.confirm(lamports); } catch { ok = false; }
    if (ticket !== this.seq) return false;
    this.confirming = false;
    if (!ok) return false;
    this.deps.send({ type: "bet", amountLamports: lamports } as ClientMessage);
    this.selected = null;
    return true;
  }

  draw(g: Grid, cols: number, rows: number): void {
    const half = Math.floor(cols / 2);
    this.drawLeft(g, 2, 2);
    for (let r = 1; r < rows - 1; r++) g.put(half, r, "|", DIM);
    this.drawRight(g, half + 3, 2, rows);
  }

  private drawLeft(g: Grid, c0: number, r0: number): void {
    g.put(c0, r0, "CHARACTER", HI);
    g.put(c0, r0 + 2, `< ${this.skin.toUpperCase()} >`, FG);
    SKIN_ART[this.skin].forEach((line, i) => g.put(c0 + 2, r0 + 4 + i, line, color(this.deps.playerId() ?? 0)));
    g.put(c0, r0 + 10, "[A/D] change skin", DIM);
  }

  private drawRight(g: Grid, c0: number, r0: number, rows: number): void {
    g.put(c0, r0, "JACKPOT ROULETTE", HI);
    const slices = buildSlices(this.bets.entries);
    // Wheel: ASCII disc, each cell coloured by the slice at its angle (y stretched for cell aspect).
    const R = 5;
    for (let y = -R; y <= R; y++) {
      for (let x = -R * 2; x <= R * 2; x++) {
        const d = Math.hypot(x / 2, y);
        if (d > R) continue;
        const deg = (Math.atan2(x / 2, -y) * 180) / Math.PI;
        const si = sliceAt(slices, deg);
        g.put(c0 + R * 2 + x, r0 + 2 + R + y, si < 0 ? "." : "#", si < 0 ? DIM : color(slices[si]!.color));
      }
    }
    const top = r0 + 2 * R + 4;
    this.bets.entries.forEach((e, i) => {
      const me = e.playerId === this.deps.playerId() ? ">" : " ";
      g.put(c0, top + i, `${me}P${e.playerId} ${formatSol(e.amountLamports).padStart(6)} SOL ${formatPercent(e.shareBps).padStart(6)}`, color(e.color));
    });
    const poolRow = Math.min(rows - 5, top + Math.max(this.bets.entries.length, 1) + 1);
    g.put(c0, poolRow, `POOL ${formatSol(this.bets.poolLamports)} SOL`, FG);
    PRESETS.forEach((p, i) => g.put(c0 + i * 7, poolRow + 1, `[${i + 1}]${p.sol}`, this.selected === i ? HI : DIM));
    const label = this.confirming ? "CONFIRMING..." : this.selected === null ? "pick an amount" : `[ENTER] CONFIRM ${PRESETS[this.selected]!.sol} SOL`;
    g.put(c0, poolRow + 3, label, this.selected === null ? DIM : HI);
  }
}
