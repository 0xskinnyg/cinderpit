import { Bits } from "./braille.js";

export interface PillarShape { x: number; y: number; r: number }
/** Maps sim units to dots: dotX = ox + x * kx, dotY = oy + y * ky. */
export interface DotProjection { ox: number; oy: number; kx: number; ky: number }

/** Layer written for pillar dots. */
export const PILLAR_LAYER = 1;

/** Draw each pillar as a filled disc (an ellipse in dots when the projection is anisotropic). Pure, no I/O. */
export function drawPillars(bits: Bits, pillars: readonly PillarShape[], p: DotProjection): void {
  for (const pl of pillars) bits.ellipse(p.ox + pl.x * p.kx, p.oy + pl.y * p.ky, pl.r * Math.abs(p.kx), pl.r * Math.abs(p.ky), PILLAR_LAYER);
}

const PILLAR_PRIO = [0, 1];
export { PILLAR_PRIO };
