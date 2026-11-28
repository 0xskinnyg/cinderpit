import { Bits, dither, toBraille, type Cells } from "./braille.js";

export const L = { NONE: 0, ROBE: 1, HAT: 2, BEARD: 3, FACE: 4, EYES: 5, STAFF: 6, ORB: 7, MAGIC: 8, SHIELD: 9, STAR: 10, TRIM: 11 } as const;
const PRIO = [0, 1, 3, 2, 2, 9, 4, 8, 7, 10, 8, 5];

export const SPRITE_W = 40;
export const SPRITE_H = 48;
const S = 40 / 24;

export interface Pose { left: boolean; frame: number; shield: boolean; stun: boolean; hurt: boolean }

type Pat = (x: number, y: number) => boolean;

/** Blackwork-style hooded warlock: bent hat, glowing eyes, long beard, layered robe, orb staff. Drawn in a 24-wide design space and scaled up. */
export function warlockBits(p: Pose): Bits {
  const b = new Bits(SPRITE_W, SPRITE_H);
  const X = (x: number) => (x + 1) * S, Y = (y: number) => y * S;
  const poly = (pts: [number, number][], l: number, pat?: Pat) => b.poly(pts.map(([x, y]) => [X(x), Y(y)] as [number, number]), l, pat);
  const line = (x0: number, y0: number, x1: number, y1: number, l: number, t = 1) => b.line(X(x0), Y(y0), X(x1), Y(y1), l, t * S * 0.75);
  const disc = (x: number, y: number, r: number, l: number, pat?: Pat) => b.disc(X(x), Y(y), r * S, l, pat);
  const ell = (x: number, y: number, rx: number, ry: number, l: number, pat?: Pat) => b.ellipse(X(x), Y(y), rx * S, ry * S, l, pat);
  const dot = (x: number, y: number, l: number) => b.set(X(x), Y(y), l);
  const f = ((p.frame % 4) + 4) % 4;

  // staff behind everything
  line(19, 4, 18.5, 27, L.STAFF, 1.2);
  // robe body, collar mantle
  poly([[6, 13], [15, 13], [19, 20], [21, 27], [1, 27], [4, 20]], L.ROBE);
  ell(10.5, 13.2, 6.2, 1.9, L.ROBE);
  // cloth: folds, far-side shading, hatching on the near side, hem scallops
  line(9.5, 17, 8.5, 26.5, L.NONE, 0.7); line(13, 17, 15, 26.5, L.NONE, 0.7); line(5, 21, 4, 26, L.NONE, 0.7); line(17, 21, 18.5, 26, L.NONE, 0.7);
  poly([[13, 18], [19, 22], [21, 27], [14, 27]], L.NONE, (x, y) => !dither(x, y, 0.5));
  poly([[3, 21], [9, 21], [8, 27], [1, 27]], L.NONE, (x, y) => (x + y) % 4 === 0);
  for (const hx of [3, 7, 11, 15, 19]) disc(hx, 27.6, 1.3, L.NONE);
  // rune trim along the hem and collar
  for (let hx = 3; hx < 20; hx += 2) dot(hx, 25.3, L.TRIM);
  line(5, 12.6, 16, 12.6, L.TRIM, 0.5);
  // belt, buckle, hanging cord
  line(5, 19, 17, 20.5, L.TRIM, 0.9);
  disc(10.5, 19.7, 1.3, L.TRIM); disc(10.5, 19.7, 0.5, L.NONE);
  line(12, 20.5, 12.6, 24, L.TRIM, 0.4);
  // staff arm with wide sleeve, hand
  line(14, 14.5, 18.5, 12.6, L.ROBE, 2.2);
  disc(18.6, 12.3, 1.1, L.FACE);
  // casting arm with sleeve cuff and hand
  line(7, 15, 2.8, 18.3, L.ROBE, 2.4);
  line(3.6, 17.5, 2.6, 19, L.NONE, 0.5);
  disc(2, 18.8, 1.15, L.FACE);
  // beard over robe: dithered body plus strand cuts
  poly([[7.4, 12], [13.6, 12], [14.2, 16], [10.5, 22.5], [7.2, 16]], L.BEARD, (x, y) => dither(x, y, 0.8));
  line(9.2, 14, 9.9, 21, L.NONE, 0.4); line(11.8, 14, 11, 20, L.NONE, 0.4); line(8.4, 15, 9, 19, L.NONE, 0.35); line(12.8, 15, 12.1, 18.5, L.NONE, 0.35);
  // face in shadow under the brim
  ell(10.5, 11.4, 3.2, 2.2, L.FACE, (x, y) => dither(x, y, 0.4));
  // eyes (blink on frame 3)
  const ey = p.hurt ? 11 : 11.2;
  if (f !== 3) { for (const ex of [8.9, 9.5, 11.6, 12.2]) { dot(ex, ey, L.EYES); dot(ex, ey + 0.35, L.EYES); } }
  else { dot(9, ey, L.EYES); dot(12, ey, L.EYES); }
  // hat: bent tip, wide brim, band, charm
  poly([[5, 0.5], [10, 3.5], [14.5, 9], [4.5, 9], [7, 5]], L.HAT);
  ell(10, 9.6, 8, 1.7, L.HAT);
  line(6, 8, 14, 8.3, L.TRIM, 0.8);
  line(9, 3.5, 10.5, 7.2, L.NONE, 0.5); line(7.6, 6, 8, 8, L.NONE, 0.4);
  dot(5, 0.2, L.HAT); disc(10.4, 5.6, 0.7, L.TRIM);
  ell(10, 10.9, 7.4, 0.7, L.NONE, (x, y) => dither(x, y, 0.6));
  // orb with flicker
  disc(19.5, 3, 2.4, L.ORB); disc(19.5, 3, 1.3, L.NONE); dot(19.5, 3, L.ORB);
  const sp: [number, number][] = [[-3.2, -1], [3.2, -2], [2.4, 4], [-2.4, 4]];
  const s = sp[f]!; dot(19.5 + s[0], 3 + s[1], L.ORB);
  // magic wisps off the casting hand
  dot(0, 16 + (f % 2), L.MAGIC); dot(1, 15 - (f % 2), L.MAGIC); dot(0.5, 20 - (f >> 1), L.MAGIC); dot(-0.2, 18, L.MAGIC);
  if (p.stun) { for (const [sx, sy] of [[5, 0], [9, f % 2], [14, 1], [12, 0]] as const) { dot(sx, sy, L.STAR); dot(sx + 0.5, sy, L.STAR); dot(sx, sy + 0.4, L.STAR); } }
  if (p.shield) b.ring(X(11.5), Y(14), 11.8 * S, 14.5 * S * 0.95, L.SHIELD, 3);
  return p.left ? b.flipX() : b;
}

export function warlockCells(p: Pose): Cells { return toBraille(warlockBits(p), PRIO); }
