import { Bits } from "./braille.js";
import type { DotProjection } from "./pillars.js";

export interface TerrainShape { kind: string; x: number; y: number; r: number }

/** Layer written for ice dots. */
export const ICE_LAYER = 1;
export const ICE_PRIO = [0, 1];

/** Draw each `kind: "ice"` patch as a filled disc. Pure, no I/O. Other kinds are ignored. */
export function drawIce(bits: Bits, terrain: readonly TerrainShape[], p: DotProjection): void {
  for (const t of terrain) {
    if (t.kind !== "ice") continue;
    bits.ellipse(p.ox + t.x * p.kx, p.oy + t.y * p.ky, t.r * Math.abs(p.kx), t.r * Math.abs(p.ky), ICE_LAYER);
  }
}

/** Layer written for platform dots. */
export const PLATFORM_LAYER = 1;
export const PLATFORM_PRIO = [0, 1];

/** Draw each `kind: "platform"` patch as a solid ring with a checkered fill, so it reads differently from ice. Pure, no I/O. */
export function drawPlatforms(bits: Bits, terrain: readonly TerrainShape[], p: DotProjection): void {
  for (const t of terrain) {
    if (t.kind !== "platform") continue;
    const cx = p.ox + t.x * p.kx, cy = p.oy + t.y * p.ky, rx = t.r * Math.abs(p.kx), ry = t.r * Math.abs(p.ky);
    bits.ellipse(cx, cy, rx, ry, PLATFORM_LAYER, (x, y) => (x + y) % 2 === 0);
    bits.ring(cx, cy, rx, ry, PLATFORM_LAYER);
  }
}
