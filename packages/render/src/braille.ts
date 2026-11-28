/** Dot bitmap with per-dot layers, rendered to Unicode braille (2x4 dots per cell). Pure, no DOM. */

const BIT = [[0x01, 0x08], [0x02, 0x10], [0x04, 0x20], [0x40, 0x80]] as const; // [dy][dx]

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** Ordered-dither test: true for about `density` (0..1) of dots, in a stable pattern. */
export const dither = (x: number, y: number, density: number): boolean => (BAYER[(y & 3) * 4 + (x & 3)]! + 0.5) / 16 < density;

export class Bits {
  readonly layer: Uint8Array;
  constructor(readonly w: number, readonly h: number) { this.layer = new Uint8Array(w * h); }

  get(x: number, y: number): number { return x < 0 || y < 0 || x >= this.w || y >= this.h ? 0 : this.layer[y * this.w + x]!; }
  set(x: number, y: number, l: number): void {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    this.layer[iy * this.w + ix] = l;
  }

  disc(cx: number, cy: number, r: number, l: number, pat?: (x: number, y: number) => boolean): void {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++)
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r && (!pat || pat(x, y))) this.set(x, y, l);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, l: number, pat?: (x: number, y: number) => boolean): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++)
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 && (!pat || pat(x, y))) this.set(x, y, l);
  }

  ring(cx: number, cy: number, rx: number, ry: number, l: number, dash = 1): void {
    const n = Math.ceil(Math.PI * 2 * Math.max(rx, ry) * 2);
    for (let i = 0; i < n; i++) {
      if (dash > 1 && Math.floor(i / dash) % 2) continue;
      const a = (i / n) * Math.PI * 2;
      this.set(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, l);
    }
  }

  line(x0: number, y0: number, x1: number, y1: number, l: number, thick = 1): void {
    const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2) + 1;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      if (thick <= 1) this.set(x, y, l); else this.disc(x, y, thick / 2, l);
    }
  }

  /** Scanline polygon fill. */
  poly(pts: [number, number][], l: number, pat?: (x: number, y: number) => boolean): void {
    const ys = pts.map((p) => p[1]);
    const y0 = Math.floor(Math.min(...ys)), y1 = Math.ceil(Math.max(...ys));
    for (let y = y0; y <= y1; y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i]!, [bx, by] = pts[(i + 1) % pts.length]!;
        if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.round(xs[k]!); x <= Math.round(xs[k + 1]!); x++) if (!pat || pat(x, y)) this.set(x, y, l);
    }
  }

  flipX(): Bits {
    const o = new Bits(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) o.layer[y * this.w + (this.w - 1 - x)] = this.layer[y * this.w + x]!;
    return o;
  }
}

export interface Cells { cols: number; rows: number; chars: string[]; layers: number[][] }

/** Convert to braille. A cell takes the layer with the highest priority among its set dots. */
export function toBraille(b: Bits, prio: readonly number[]): Cells {
  const cols = Math.ceil(b.w / 2), rows = Math.ceil(b.h / 4);
  const chars: string[] = [], layers: number[][] = [];
  for (let cy = 0; cy < rows; cy++) {
    let line = ""; const lr: number[] = [];
    for (let cx = 0; cx < cols; cx++) {
      let bits = 0, best = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) {
        const l = b.get(cx * 2 + dx, cy * 4 + dy);
        if (l) { bits |= BIT[dy]![dx]!; if ((prio[l] ?? 0) > (prio[best] ?? -1)) best = l; }
      }
      line += String.fromCharCode(0x2800 + bits); lr.push(bits ? best : 0);
    }
    chars.push(line); layers.push(lr);
  }
  return { cols, rows, chars, layers };
}
