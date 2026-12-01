/** Maps a theme to the colors the scene draws with, plus the CRT scanline model. Pure, no I/O. */
import type { Theme } from "./theme.js";

export type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

function mix(a: string, b: string, k: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  const c = (i: 0 | 1 | 2) => Math.round(x[i] + (y[i] - x[i]) * k);
  return `rgb(${c(0)},${c(1)},${c(2)})`;
}

export interface SceneColors {
  background: string;
  discInner: string;
  discMid: string;
  discOuter: string;
  /** Stone seams and rings. */
  seam: string;
  rim: string;
  rimGlow: string;
  /** Base lava color; the lava field scales it by noise. */
  lava: Rgb;
}

export function sceneColors(theme: Theme): SceneColors {
  return {
    background: theme.background,
    discInner: mix(theme.arenaFloor, theme.border, 0.35),
    discMid: mix(theme.arenaFloor, theme.border, 0.15),
    discOuter: theme.arenaFloor,
    seam: rgba(theme.background, 0.45),
    rim: theme.text,
    rimGlow: rgba(theme.accent, 0.55),
    lava: hexToRgb(theme.lava),
  };
}

/**
 * RGB of one lava cell for noise value n in 0..1. Per-channel shape matches the
 * original ember look (r 55+200n, g 6+130n², b 5+14n) when the base is #ff8813.
 */
export function lavaPixel(lava: Rgb, n: number): Rgb {
  return [
    Math.round(lava[0] * (0.216 + 0.784 * n)),
    Math.round(lava[1] * (0.044 + 0.956 * n * n)),
    Math.round(lava[2] * (0.26 + 0.74 * n)),
  ];
}

export interface ScanlineParams {
  enabled: boolean;
  /** Darkness 0..1 of each dark line. */
  strength: number;
  /** Pixels between dark lines. */
  period: number;
}

export function scanlineParams(theme: Theme): ScanlineParams {
  return { enabled: theme.scanlines && theme.scanlineStrength > 0, strength: theme.scanlineStrength, period: 3 };
}
