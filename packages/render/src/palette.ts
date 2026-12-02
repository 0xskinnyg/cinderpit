/** Muted warlock palette and color math for the calmer look. Pure, no I/O. */
import { hexToRgb } from "./themeScene.js";

/** Low-saturation warlock colors, indexed by warlock color id. */
export const WARLOCK_PALETTE: readonly string[] = ["#d98880", "#8fb0d9", "#97c9a0", "#d9c68a", "#c99ac9", "#8ccfc8", "#d9a97a", "#b5b5d9"];

/** The local player's color: the brightest, highest-contrast element on screen. */
export const PLAYER_COLOR = "#ffffff";

/** HSV saturation of a #rrggbb color, 0..1. */
export function saturation(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/** WCAG relative luminance of a #rrggbb color, 0..1. */
export function luminance(hex: string): number {
  const lin = (v: number): number => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two #rrggbb colors, 1..21. */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Sprite tint for a warlock: the local player is bright white, everyone else keeps their (muted) seat color. An unknown local id highlights nobody. */
export function warlockTint(seatColor: string, id: number, meId: number | null | undefined): string {
  return meId != null && id === meId ? PLAYER_COLOR : seatColor;
}
