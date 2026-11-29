// Shop screen: item buttons, gold readout and countdown. Draws into a character grid and takes the
// net sender as an injected dependency, so it is testable with fakes.
import type { ClientMessage } from "@cinderpit/protocol";
import { SHOP_BLURBS, SHOP_LABELS, buyMessage, countdownText, shopOpen, shopRows, type ShopState } from "./shopModel.js";
import type { Grid } from "./lobbyScreen.js";

const DIM = "#8a7a70", FG = "#e8dccc", HI = "#ffd24a", BAD = "#ff6a50";

export class ShopScreen {
  state: ShopState | null = null;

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
  }
}
