/** Canvas font stack. Keep in sync with --font-ui in style.css. */
export const UI_FONT = '"Press Start 2P", "DejaVu Sans Mono", "SF Mono", Menlo, Consolas, monospace';
export const PIXEL_FONT_FACE = '16px "Press Start 2P"';

/** Width of one glyph as a fraction of the font size, and the cell height/width ratio of the grid. */
export const CELL_ASPECT = 1.2 / 0.602;

export interface FontSet { load(font: string): Promise<unknown> }

/** Wait for the pixel font before the first canvas draw. A failed load falls back to the monospace stack. */
export async function loadUiFont(fonts: FontSet | undefined): Promise<boolean> {
  if (!fonts) return false;
  try { await fonts.load(PIXEL_FONT_FACE); return true; } catch { return false; }
}

/** Font size so that COLS x ROWS cells fit, for a font whose glyph advance is `ratio` times its size. */
export function fitFontSize(innerW: number, innerH: number, cols: number, rows: number, ratio: number): number {
  return Math.max(6, Math.floor(Math.min(innerW / (cols * ratio), innerH / (rows * CELL_ASPECT * ratio))));
}
