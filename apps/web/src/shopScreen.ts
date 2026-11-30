// Shop screen: item buttons, gold readout and countdown. Draws into a character grid and takes the
// net sender as an injected dependency, so it is testable with fakes.
import type { ClientMessage } from "@cinderpit/protocol";
import { SHOP_BLURBS, SHOP_LABELS, buyMessage, countdownText, modeMessage, modeRows, shopOpen, shopRows, type ShopState } from "./shopModel.js";
import type { SpellId, SpellMode } from "@cinderpit/sim";
import type { Grid } from "./lobbyScreen.js";

const DIM = "#8a7a70", FG = "#e8dccc", HI = "#ffd24a", BAD = "#ff6a50";

export class ShopScreen {
  state: ShopState | null = null;
  /** Chosen modes, updated optimistically when a `mode` is sent. */
  modes: Partial<Record<SpellId, SpellMode>> = {};

  constructor(private readonly deps: { send(msg: ClientMessage): void }) {}

  /** Latest `shop` message from the server. */
  setState(s: ShopState): void { this.state = s; }
  hide(): void { this.state = null; }
  get visible(): boolean { return shopOpen(this.state); }

  /** Buy item slot `index`; returns whether a `buy` was sent. Nothing is sent outside the shop. */
  buy(index: number): boolean {
    if (!this.visible) return false;
    const m = buyMessage(this.state!, index);
    if (!m) return false;
    this.deps.send(m);
    return true;
  }

  /** Flip the mode of mode-spell slot `index`; returns whether a `mode` was sent. Nothing is sent outside the shop. */
  chooseMode(index: number): boolean {
    if (!this.visible) return false;
    const row = modeRows(this.modes)[index];
    if (!row) return false;
    const m = modeMessage(this.modes, row.spell, row.mode === "a" ? "b" : "a");
    if (!m || m.type !== "mode") return false;
    this.deps.send(m);
    this.modes = { ...this.modes, [m.spell]: m.mode };
    return true;
  }

  draw(g: Grid, cols: number, _rows: number): void {
    if (!this.visible) return;
    const s = this.state!;
    const c0 = Math.max(0, Math.floor(cols / 2) - 20);
    g.put(c0, 4, "SHOP", HI);
    g.put(c0, 6, `GOLD ${s.gold}`, FG);
    g.put(c0, 7, countdownText(s.secondsLeft), s.secondsLeft <= 5 ? BAD : DIM);
    shopRows(s).forEach((r, i) => {
      const tag = r.owned ? "OWNED" : `${r.cost}g`;
      g.put(c0, 10 + i * 2, `[${i + 1}] ${SHOP_LABELS[r.id].padEnd(8)} ${tag.padStart(5)}  ${SHOP_BLURBS[r.id]}`, r.owned ? DIM : r.affordable ? HI : BAD);
    });
    const m0 = 10 + shopRows(s).length * 2 + 1;
    g.put(c0, m0, "MODES", HI);
    modeRows(this.modes).forEach((r, i) => {
      const a = r.mode === "a" ? `<${r.a}>` : r.a, b = r.mode === "b" ? `<${r.b}>` : r.b;
      g.put(c0, m0 + 2 + i * 2, `[${i + 4}] ${r.spell.toUpperCase().padEnd(10)} ${a} / ${b}`, FG);
    });
  }
}
