/** Pure image-to-glyph conversion. No DOM: takes RGBA bytes, returns chars + colours. */

export const RAMP_STONE = " .:-=+*#%@";
export const RAMP_FIRE = " .,~=+*#%@";

export interface Ascii { cols: number; rows: number; ch: Uint8Array; fg: Uint32Array }

function hash(x: number, y: number, t: number): number {
  let h = (x * 374761393 + y * 668265263 + t * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function isFire(r: number, g: number, b: number): boolean {
  return r > 110 && r > g * 1.35 && r > b * 2;
}

/**
 * Map each pixel to a glyph by luminance. Fire-coloured pixels use a wavier ramp and
 * shimmer over time `t` (integer frames), everything else is steady.
 */
export function asciify(rgba: Uint8ClampedArray | Uint8Array, cols: number, rows: number, t: number): Ascii {
  const ch = new Uint8Array(cols * rows);
  const fg = new Uint32Array(cols * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const p = i * 4;
      const r = rgba[p]!, g = rgba[p + 1]!, b = rgba[p + 2]!;
      let l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const fire = isFire(r, g, b);
      const ramp = fire ? RAMP_FIRE : RAMP_STONE;
      if (fire) l += (hash(x, y, t >> 2) - 0.5) * 0.18;
      l = Math.min(1, Math.max(0, l));
      const idx = Math.min(ramp.length - 1, Math.floor(Math.pow(l, 0.85) * ramp.length));
      ch[i] = ramp.charCodeAt(idx);
      const boost = idx === 0 ? 0 : 1.35;
      const q = (v: number) => Math.min(15, Math.round((Math.min(255, v * boost) / 255) * 15));
      fg[i] = (q(r) * 17 << 16) | (q(g) * 17 << 8) | (q(b) * 17);
    }
  }
  return { cols, rows, ch, fg };
}

export function asciiRows(a: Ascii): string[] {
  const out: string[] = [];
  for (let y = 0; y < a.rows; y++) out.push(String.fromCharCode(...a.ch.subarray(y * a.cols, (y + 1) * a.cols)));
  return out;
}
