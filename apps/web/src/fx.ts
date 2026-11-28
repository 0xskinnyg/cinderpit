import type { Game, GameEvent } from "@cinderpit/sim";

export const PALETTE = ["#ff5a50", "#5aa8ff", "#66ff7a", "#ffd24a", "#ff66ff", "#4af0e0", "#ffa040", "#c4c4ff"];

export interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; ch: string; col: string }
export interface Flash { x: number; y: number; r: number; life: number; max: number; col: string }

/** Cosmetic effects only. Uses Math.random: never feeds back into the sim. */
export class Fx {
  parts: Particle[] = [];
  flashes: Flash[] = [];
  shake = 0;

  private burst(x: number, y: number, n: number, speed: number, chars: string, cols: string[], life: number): void {
    for (let i = 0; i < n && this.parts.length < 600; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.5 + Math.random() * 0.5), max: life, ch: chars[(Math.random() * chars.length) | 0]!, col: cols[(Math.random() * cols.length) | 0]! });
    }
  }

  events(g: Game, evs: GameEvent[]): void {
    for (const e of evs) {
      switch (e.type) {
        case "hit": this.burst(e.x, e.y, 8, 5, "*+.x", ["#fff", "#ffe080", "#ff9040"], 0.5); this.shake = Math.max(this.shake, 0.25); break;
        case "blast": this.burst(e.x, e.y, 30, 9, "*#%+.", ["#ffd060", "#ff7030", "#fff"], 0.8); this.flashes.push({ x: e.x, y: e.y, r: e.r * 1.4, life: 0.45, max: 0.45, col: "255,220,150" }); this.shake = Math.max(this.shake, 0.5); break;
        case "reflect": this.burst(e.x, e.y, 10, 6, "<>/\\", ["#80f0ff", "#fff"], 0.5); break;
        case "death": {
          const w = g.warlocks.find((v) => v.id === e.id);
          if (w) { this.burst(w.x, w.y, 50, 8, "@#%*+.", [PALETTE[w.color]!, "#fff"], 1.1); this.flashes.push({ x: w.x, y: w.y, r: 3, life: 0.6, max: 0.6, col: "255,120,60" }); }
          this.shake = 0.9; break;
        }
        case "cast": if (e.spell === "blink") { const w = g.warlocks.find((v) => v.id === e.by); if (w) this.burst(w.x, w.y, 14, 4, ":.'", ["#c0e0ff", "#fff"], 0.6); } break;
        default: break;
      }
    }
  }

  update(dt: number, g: Game): void {
    for (const p of this.parts) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.life -= dt; }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const f of this.flashes) f.life -= dt;
    this.flashes = this.flashes.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 2);
    // ambient embers rising from the lava
    if (Math.random() < 0.6 && this.parts.length < 500) {
      const a = Math.random() * Math.PI * 2, d = g.radius + 1 + Math.random() * 9;
      this.parts.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: (Math.random() - 0.5) * 0.6, vy: -(0.6 + Math.random() * 1.4), life: 1.5 + Math.random(), max: 2.5, ch: ".'`,"[(Math.random() * 4) | 0]!, col: Math.random() < 0.5 ? "#ff9a40" : "#ffd070" });
    }
  }
}
