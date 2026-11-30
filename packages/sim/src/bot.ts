import { SPELL_DEFS, aliveWarlocks } from "./game.js";
import { Rng } from "./rng.js";
import type { Game, Input, SpellId, Vec, Warlock } from "./types.js";

export interface Brain { rng: Rng; level: 0 | 1 | 2; next: number; strafe: number }

export function createBrain(seed: number, id: number, level: 0 | 1 | 2 = 1): Brain {
  return { rng: new Rng((seed ^ (id * 2654435761)) >>> 0), level, next: 0, strafe: id % 2 ? 1 : -1 };
}

const THINK = [0.55, 0.35, 0.2];
const AIM_ERR = [1.2, 0.6, 0.25];

function ready(w: Warlock, s: SpellId): boolean { return w.cd[s] <= 0; }

/** Where a warlock will stop sliding if nothing else hits it. */
function landing(g: Game, w: Warlock): Vec {
  const k = (1 - Math.exp(-g.cfg.friction * 0.9)) / g.cfg.friction;
  return { x: w.x + w.vx * k, y: w.y + w.vy * k };
}

/** Decide what a bot does this tick. Pure given (game, brain). */
export function botInput(g: Game, id: number, b: Brain): Input {
  const me = g.warlocks.find((w) => w.id === id);
  if (!me || !me.alive || g.phase !== "fight") return {};
  if (g.tick < b.next) return {};
  b.next = g.tick + Math.round((THINK[b.level]! * (0.7 + b.rng.next() * 0.6)) / g.cfg.dt);
  const foes = aliveWarlocks(g).filter((w) => w.id !== id);
  if (foes.length === 0) return {};
  const err = AIM_ERR[b.level]!;
  const out: Input = {};
  const safe = Math.max(g.target - 1.8, 1.5);

  // 1. do not die: blink out of lava or away from a fatal slide
  const land = landing(g, me);
  const mine = Math.hypot(me.x, me.y);
  if ((mine > g.radius - 0.2 || Math.hypot(land.x, land.y) > g.radius - 0.4) && ready(me, "blink")) {
    const [cx, cy] = [-me.x, -me.y];
    out.cast = { spell: "blink", x: me.x + cx, y: me.y + cy };
    out.move = { x: 0, y: 0 };
    return out;
  }
  // 2. reflect incoming missiles
  if (ready(me, "reflect")) {
    for (const m of g.missiles) {
      if (m.owner === id || m.kind === "orb") continue;
      const d = Math.hypot(m.x - me.x, m.y - me.y);
      const toward = (me.x - m.x) * m.vx + (me.y - m.y) * m.vy > 0;
      if (toward && d < 4.5 && b.rng.next() < 0.5 + 0.2 * b.level) { out.cast = { spell: "reflect", x: me.x, y: me.y }; return out; }
    }
  }
  // 3. target: nearest foe, prefer ones closer to the edge
  let tgt = foes[0]!; let best = Infinity;
  for (const f of foes) {
    const d = Math.hypot(f.x - me.x, f.y - me.y) - (Math.hypot(f.x, f.y) / g.radius) * 3;
    if (d < best) { best = d; tgt = f; }
  }
  const dist = Math.hypot(tgt.x - me.x, tgt.y - me.y);
  const lead = dist / 11;
  const ax = tgt.x + tgt.vx * lead * 0.8 + (b.rng.next() - 0.5) * err * 2;
  const ay = tgt.y + tgt.vy * lead * 0.8 + (b.rng.next() - 0.5) * err * 2;

  // 4. cast
  const roll = b.rng.next();
  const lx = tgt.x + tgt.vx * 0.5, ly = tgt.y + tgt.vy * 0.5;
  // modes: Ghost lightning and Recharge boomerang are cast more eagerly; Silence gravity also works one-on-one
  const ghost = me.modes.lightning === "b", recharge = me.modes.boomerang === "b", silence = me.modes.gravity === "b";
  if (ready(me, "lightning") && dist < SPELL_DEFS.lightning.range && roll < (ghost ? 0.6 : 0.5)) out.cast = { spell: "lightning", x: lx, y: ly };
  else if (ready(me, "meteor") && dist < SPELL_DEFS.meteor.range && roll < 0.6) out.cast = { spell: "meteor", x: lx + tgt.vx * 0.3, y: ly + tgt.vy * 0.3 };
  else if (ready(me, "boomerang") && dist < 11 && roll < (recharge ? 0.85 : 0.7)) out.cast = { spell: "boomerang", x: ax, y: ay };
  else if (ready(me, "gravity") && dist < 11 && (foes.length > 1 || silence) && roll < (silence ? 0.9 : 0.8)) out.cast = { spell: "gravity", x: tgt.x, y: tgt.y };
  else if (ready(me, "fireball") && dist < 16) out.cast = { spell: "fireball", x: ax, y: ay };

  // 5. move: keep a mid distance, strafe, stay inside the safe ring
  if (b.rng.next() < 0.35) b.strafe = -b.strafe;
  const [ux, uy] = dist < 1e-6 ? [1, 0] : [(tgt.x - me.x) / dist, (tgt.y - me.y) / dist];
  const want = dist > 7 ? 1 : dist < 3.5 ? -1 : 0;
  let mx = me.x + ux * want * 2 + -uy * b.strafe * 2.5;
  let my = me.y + uy * want * 2 + ux * b.strafe * 2.5;
  const md = Math.hypot(mx, my);
  if (md > safe) { mx = (mx / md) * safe; my = (my / md) * safe; }
  out.move = { x: mx, y: my };
  return out;
}
