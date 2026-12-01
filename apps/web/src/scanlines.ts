import { scanlineParams, type Theme } from "@cinderpit/render";

/** The few canvas members the scanline pass uses, so tests can pass a stub. */
export interface ScanlineCtx {
  globalAlpha: number;
  fillStyle: string | CanvasGradient | CanvasPattern;
  fillRect(x: number, y: number, w: number, h: number): void;
}

/**
 * Draws dark horizontal lines over the finished frame when the theme has scanlines.
 * `w`, `h`, the line height (1) and the period are in logical units, the same
 * units as the context transform in `main.ts` (canvas px / dpr), so spacing looks
 * the same at any device pixel ratio. Returns the number of lines drawn.
 */
export function drawScanlines(c: ScanlineCtx, theme: Theme, w: number, h: number): number {
  const p = scanlineParams(theme);
  if (!p.enabled) return 0;
  c.globalAlpha = 1;
  c.fillStyle = `rgba(0,0,0,${p.strength})`;
  let n = 0;
  for (let y = 0; y < h; y += p.period) { c.fillRect(0, y, w, 1); n++; }
  return n;
}
