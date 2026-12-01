import type { Game } from "@cinderpit/sim";
import { DEFAULT_THEME, PLAYER_COLOR, THEMES, lavaPixel, sceneColors, type SceneColors, type ThemeId } from "@cinderpit/render";
import { PALETTE, type Fx } from "./fx.js";

export const COLS = 132;
export const ROWS = 56;
export const VIEW_TILES_Y = 32;

export interface View { cw: number; ch: number; sx: number; sy: number }

export function makeView(cw: number, ch: number): View {
  const sy = ROWS / VIEW_TILES_Y;
  return { cw, ch, sy, sx: (sy * ch) / cw };
}

export const toCellX = (v: View, x: number) => COLS / 2 + x * v.sx;
export const toCellY = (v: View, y: number) => ROWS / 2 + y * v.sy;

export function shrinkInterval(g: Game): number {
  const alive = Math.max(1, g.warlocks.filter((w) => w.alive).length);
  return g.cfg.shrinkBase * Math.sqrt(alive);
}

/** Seconds until the next shrink, or -1 when the arena is at its minimum. */
export function shrinkIn(g: Game): number {
  return g.target <= g.cfg.minRadius ? -1 : Math.max(0, shrinkInterval(g) - g.shrinkT);
}

export class Scene {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  private lava: ImageData;
  private colors: SceneColors = sceneColors(THEMES[DEFAULT_THEME]);

  setTheme(id: ThemeId): void { this.colors = sceneColors(THEMES[id]); }

  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.width = COLS;
    this.canvas.height = ROWS;
    this.ctx = this.canvas.getContext("2d", { willReadFrequently: true })!;
    this.lava = this.ctx.createImageData(COLS, ROWS);
  }

  private paintLava(g: Game, v: View, t: number): void {
    const d = this.lava.data;
    for (let cy = 0; cy < ROWS; cy++) {
      for (let cx = 0; cx < COLS; cx++) {
        const wx = (cx + 0.5 - COLS / 2) / v.sx, wy = (cy + 0.5 - ROWS / 2) / v.sy;
        let n = 0.5 + 0.28 * Math.sin(wx * 1.1 + t * 0.7 + Math.sin(wy * 0.8 + t * 0.4) * 1.7) + 0.22 * Math.sin(wy * 1.6 - t * 0.55 + Math.sin(wx * 0.7 - t * 0.2) * 2.1);
        const dist = Math.hypot(wx, wy);
        n += Math.max(0, 1 - (dist - g.radius) / 3) * 0.28;
        n = Math.min(1, Math.max(0, n));
        const i = (cy * COLS + cx) * 4;
        const px = lavaPixel(this.colors.lava, n);
        d[i] = px[0]; d[i + 1] = px[1]; d[i + 2] = px[2]; d[i + 3] = 255;
      }
    }
    this.ctx.putImageData(this.lava, 0, 0);
  }

  draw(g: Game, v: View, t: number, fx: Fx, me: number): ImageData {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    this.paintLava(g, v, t);
    const sh = fx.shake;
    c.setTransform(v.sx, 0, 0, v.sy, COLS / 2 + (Math.random() - 0.5) * sh * 2, ROWS / 2 + (Math.random() - 0.5) * sh * 1.2);

    // stone disc
    const R = g.radius;
    const grad = c.createRadialGradient(0, 0, 0, 0, 0, R);
    const col = this.colors;
    grad.addColorStop(0, col.discInner); grad.addColorStop(0.8, col.discMid); grad.addColorStop(1, col.discOuter);
    c.fillStyle = grad;
    c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.fill();
    c.strokeStyle = col.seam; c.lineWidth = 0.07;
    for (let r = 2; r < R; r += 2) { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.stroke(); }
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2 + 0.2; c.beginPath(); c.moveTo(Math.cos(a) * 1, Math.sin(a) * 1); c.lineTo(Math.cos(a) * R, Math.sin(a) * R); c.stroke(); }
    c.strokeStyle = col.rim; c.lineWidth = 0.45;
    c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = col.rimGlow; c.lineWidth = 0.9;
    c.beginPath(); c.arc(0, 0, R + 0.6, 0, Math.PI * 2); c.stroke();

    // shrink warning
    const left = shrinkIn(g);
    if (g.phase === "fight" && left >= 0 && left < 3) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 14);
      c.fillStyle = `rgba(255,50,30,${0.12 + 0.18 * pulse})`;
      c.beginPath(); c.arc(0, 0, R, 0, Math.PI * 2); c.arc(0, 0, Math.max(g.cfg.minRadius, g.target - 1), 0, Math.PI * 2, true); c.fill("evenodd");
      c.strokeStyle = `rgba(255,90,60,${0.5 + 0.4 * pulse})`; c.lineWidth = 0.3; c.setLineDash([0.6, 0.45]);
      c.beginPath(); c.arc(0, 0, Math.max(g.cfg.minRadius, g.target - 1), 0, Math.PI * 2); c.stroke(); c.setLineDash([]);
    }

    // zones
    for (const z of g.zones) {
      const p = Math.min(1, z.t / z.dur);
      if (z.kind === "lightning") {
        c.strokeStyle = `rgba(255,255,160,${0.5 + 0.4 * Math.sin(t * 30)})`; c.lineWidth = 0.22;
        c.beginPath(); c.arc(z.x, z.y, z.r * (1.7 - 0.7 * p), 0, Math.PI * 2); c.stroke();
        c.fillStyle = `rgba(255,255,200,${0.1 + 0.25 * p})`; c.beginPath(); c.arc(z.x, z.y, z.r, 0, Math.PI * 2); c.fill();
        if (p > 0.7) {
          c.strokeStyle = "rgba(255,255,255,0.9)"; c.lineWidth = 0.35; c.beginPath(); c.moveTo(z.x, z.y);
          for (let k = 1; k <= 8; k++) c.lineTo(z.x + (Math.random() - 0.5) * 0.9, z.y - k * 2.2);
          c.stroke();
        }
      } else if (z.kind === "meteor") {
        c.strokeStyle = "rgba(220,130,100,0.8)"; c.lineWidth = 0.3;
        c.beginPath(); c.arc(z.x, z.y, z.r, 0, Math.PI * 2); c.stroke();
        c.fillStyle = `rgba(210,110,80,${0.12 + 0.3 * p})`; c.beginPath(); c.arc(z.x, z.y, z.r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "rgba(255,200,120,0.8)"; c.lineWidth = 0.18;
        c.beginPath(); c.arc(z.x, z.y, z.r * (1 - p), 0, Math.PI * 2); c.stroke();
        const mx = z.x - (1 - p) * 9, my = z.y - (1 - p) * 16;
        const mg = c.createRadialGradient(mx, my, 0, mx, my, 1.5);
        mg.addColorStop(0, "rgba(255,255,230,1)"); mg.addColorStop(0.35, "rgba(255,190,70,0.95)"); mg.addColorStop(1, "rgba(210,110,80,0)");
        c.fillStyle = mg; c.beginPath(); c.arc(mx, my, 1.5, 0, Math.PI * 2); c.fill();
      } else {
        const wg = c.createRadialGradient(z.x, z.y, 0, z.x, z.y, z.r);
        wg.addColorStop(0, "rgba(10,0,25,0.95)"); wg.addColorStop(0.6, "rgba(90,40,160,0.55)"); wg.addColorStop(1, "rgba(150,90,255,0)");
        c.fillStyle = wg; c.beginPath(); c.arc(z.x, z.y, z.r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = "rgba(190,150,255,0.8)"; c.lineWidth = 0.18;
        for (let k = 0; k < 3; k++) { const a = t * 4 + (k * Math.PI * 2) / 3; c.beginPath(); c.arc(z.x, z.y, z.r * 0.7, a, a + 1.2); c.stroke(); c.beginPath(); c.arc(z.x, z.y, z.r * 0.4, -a, -a + 1.1); c.stroke(); }
      }
    }

    // warlock auras
    for (const w of g.warlocks) {
      if (!w.alive) continue;
      const col = w.id === me ? PLAYER_COLOR : PALETTE[w.color]!;
      const ag = c.createRadialGradient(w.x, w.y, 0, w.x, w.y, 1.15);
      ag.addColorStop(0, col + "ee"); ag.addColorStop(0.5, col + "66"); ag.addColorStop(1, col + "00");
      c.fillStyle = ag; c.beginPath(); c.arc(w.x, w.y, 1.15, 0, Math.PI * 2); c.fill();
      if (w.id === me) { c.strokeStyle = "rgba(255,255,255,0.95)"; c.lineWidth = 0.14; c.beginPath(); c.arc(w.x, w.y, 0.8, 0, Math.PI * 2); c.stroke(); }
      if (w.shield > 0) { c.strokeStyle = `rgba(130,240,255,${0.6 + 0.3 * Math.sin(t * 25)})`; c.lineWidth = 0.3; c.beginPath(); c.arc(w.x, w.y, 1.0, 0, Math.PI * 2); c.stroke(); }
      if (w.stun > 0) { c.strokeStyle = "rgba(255,240,90,0.9)"; c.lineWidth = 0.2; c.setLineDash([0.3, 0.3]); c.beginPath(); c.arc(w.x, w.y, 1.0, t * 8, t * 8 + Math.PI * 2); c.stroke(); c.setLineDash([]); }
    }

    // missiles
    for (const m of g.missiles) {
      if (m.kind === "fireball") {
        for (let i = 5; i >= 1; i--) {
          const k = i * 0.035;
          c.fillStyle = `rgba(255,${120 + 20 * i},40,${0.5 - i * 0.07})`;
          c.beginPath(); c.arc(m.x - m.vx * k, m.y - m.vy * k, 0.5 - i * 0.05, 0, Math.PI * 2); c.fill();
        }
        const fg = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, 0.85);
        fg.addColorStop(0, "rgba(255,255,255,1)"); fg.addColorStop(0.35, "rgba(235,215,150,1)"); fg.addColorStop(1, "rgba(210,120,80,0)");
        c.fillStyle = fg; c.beginPath(); c.arc(m.x, m.y, 0.85, 0, Math.PI * 2); c.fill();
      } else if (m.kind === "boomerang") {
        const bg = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, 0.8);
        bg.addColorStop(0, "rgba(255,255,255,1)"); bg.addColorStop(0.5, "rgba(150,205,225,0.8)"); bg.addColorStop(1, "rgba(130,175,215,0)");
        c.fillStyle = bg; c.beginPath(); c.arc(m.x, m.y, 0.8, 0, Math.PI * 2); c.fill();
        const a = t * 18; c.strokeStyle = "rgba(220,250,255,0.95)"; c.lineWidth = 0.18;
        c.beginPath(); c.moveTo(m.x + Math.cos(a) * 0.8, m.y + Math.sin(a) * 0.8); c.lineTo(m.x - Math.cos(a) * 0.8, m.y - Math.sin(a) * 0.8); c.stroke();
      } else {
        const og = c.createRadialGradient(m.x, m.y, 0, m.x, m.y, 0.7);
        og.addColorStop(0, "rgba(255,230,255,1)"); og.addColorStop(0.5, "rgba(180,150,215,0.8)"); og.addColorStop(1, "rgba(130,100,170,0)");
        c.fillStyle = og; c.beginPath(); c.arc(m.x, m.y, 0.7, 0, Math.PI * 2); c.fill();
      }
    }

    // shock rings
    for (const f of fx.flashes) {
      const p = 1 - f.life / f.max;
      c.strokeStyle = `rgba(${f.col},${1 - p})`; c.lineWidth = 0.5 * (1 - p) + 0.1;
      c.beginPath(); c.arc(f.x, f.y, f.r * (0.3 + 0.9 * p), 0, Math.PI * 2); c.stroke();
      c.fillStyle = `rgba(${f.col},${0.35 * (1 - p)})`; c.beginPath(); c.arc(f.x, f.y, f.r * (0.3 + 0.9 * p), 0, Math.PI * 2); c.fill();
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    return c.getImageData(0, 0, COLS, ROWS);
  }
}
