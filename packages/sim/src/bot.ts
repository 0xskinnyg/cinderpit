import { SPELL_DEFS, aliveWarlocks } from "./game.js";
import { HOOK_PULL } from "./spellModes.js";
import { Rng } from "./rng.js";
import type { Game, Input, Pillar, SpellId, Vec, Warlock } from "./types.js";

export interface Brain { rng: Rng; level: 0 | 1 | 2; next: number; strafe: number }

export function createBrain(seed: number, id: number, level: 0 | 1 | 2 = 1): Brain {
  return { rng: new Rng((seed ^ (id * 2654435761)) >>> 0), level, next: 0, strafe: id % 2 ? 1 : -1 };
}

const THINK = [0.55, 0.35, 0.2];
const AIM_ERR = [1.2, 0.6, 0.25];

/** Lightning zone radius plus a fireball's reach: a Strike closer than this to our own fireball would detonate it. */
const STRIKE_CLEAR = 2.5;
const ATTACKS: SpellId[] = ["fireball", "lightning", "meteor", "boomerang", "gravity"];

/** A foe that could cast an attack right now (not stunned or silenced). */
function hasAttackReady(w: Warlock): boolean {
  return w.stun <= 0 && w.silence <= 0 && ATTACKS.some((s) => ready(w, s));
}

function ready(w: Warlock, s: SpellId): boolean { return w.cd[s] <= 0; }

/** Where a warlock will stop sliding if nothing else hits it. */
function landing(g: Game, w: Warlock): Vec {
  const k = (1 - Math.exp(-g.cfg.friction * 0.9)) / g.cfg.friction;
  return { x: w.x + w.vx * k, y: w.y + w.vy * k };
}

/** True when the straight segment (x0,y0)-(x1,y1) passes within `margin` of any pillar's edge. */
export function segmentBlocked(pillars: Pillar[], x0: number, y0: number, x1: number, y1: number, margin = 0): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  const len2 = dx * dx + dy * dy;
  for (const p of pillars) {
    const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.y - y0) * dy) / len2));
    if (Math.hypot(p.x - (x0 + dx * t), p.y - (y0 + dy * t)) < p.r + margin) return true;
  }
  return false;
}

/**
 * Can a body walk the straight path to (x1,y1) without entering a pillar (clearance `margin`)? A pillar the body already
 * touches or overlaps by the margin does not block a path that leads away from it or along it, so a bot pressed against
 * a pillar can still leave; only a path that heads into it is blocked.
 */
export function pathClear(pillars: Pillar[], x0: number, y0: number, x1: number, y1: number, margin: number): boolean {
  const near = pillars.filter((p) => Math.hypot(p.x - x0, p.y - y0) < p.r + margin - 1e-9);
  const far = pillars.filter((p) => !near.includes(p));
  if (segmentBlocked(far, x0, y0, x1, y1, margin)) return false;
  // distance to a pillar centre is convex along the path, so a non-negative slope at the start means it never shrinks
  return near.every((p) => (x1 - x0) * (x0 - p.x) + (y1 - y0) * (y0 - p.y) >= -1e-9);
}

/** Fireballs and boomerangs stop at pillars; this is the clearance a missile needs on its way to the aim point. */
const SHOT_MARGIN = 0.2;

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
  // Hook drags the foe up to HOOK_PULL toward us but never past touching distance, so under Hook a distant foe is
  // worth more: distance counts half, and a foe inside the full-pull range (HOOK_PULL + touching) is penalised.
  const hookMode = me.modes.fireball === "b";
  const fullPull = HOOK_PULL + g.cfg.bodyRadius * 2;
  for (const f of foes) {
    const fd = Math.hypot(f.x - me.x, f.y - me.y);
    const d = (hookMode ? fd * 0.5 + (fd < fullPull ? 2 : 0) : fd) - (Math.hypot(f.x, f.y) / g.radius) * 3;
    if (d < best) { best = d; tgt = f; }
  }
  const dist = Math.hypot(tgt.x - me.x, tgt.y - me.y);
  const lead = dist / 11;
  const ax = tgt.x + tgt.vx * lead * 0.8 + (b.rng.next() - 0.5) * err * 2;
  const ay = tgt.y + tgt.vy * lead * 0.8 + (b.rng.next() - 0.5) * err * 2;

  // 4. cast
  const roll = b.rng.next();
  const lx = tgt.x + tgt.vx * 0.5, ly = tgt.y + tgt.vy * 0.5;
  // Mode-aware casting. Each rule follows from what the second mode does (see spellModes.ts):
  // - Strike (lightning a) detonates fireballs in its zone, so do not strike where our own fireball is flying.
  //   Ghost (b) passes through them, so it has no such restriction.
  // - Recharge (boomerang b) refunds RECHARGE_REFUND s when caught, so it is cheap to throw: cast whenever ready
  //   and in range, without the usual chance gate.
  // - Silence (gravity b) stops casting, so it is worth it only against a foe with an attack ready, and even in a
  //   1v1. Entangle (a) needs company to be worth the long cooldown.
  const strike = me.modes.lightning !== "b", recharge = me.modes.boomerang === "b", silence = me.modes.gravity === "b";
  const shotClear = !segmentBlocked(g.pillars, me.x, me.y, ax, ay, SHOT_MARGIN);
  const ownFireballNear = g.missiles.some((m) => m.owner === id && m.kind === "fireball" && Math.hypot(m.x - lx, m.y - ly) < STRIKE_CLEAR);
  const caster = silence ? foes.filter((f) => hasAttackReady(f) && Math.hypot(f.x - me.x, f.y - me.y) < 11)
    .sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0] : undefined;
  if (ready(me, "lightning") && dist < SPELL_DEFS.lightning.range && roll < 0.5 && !(strike && ownFireballNear)) out.cast = { spell: "lightning", x: lx, y: ly };
  else if (ready(me, "meteor") && dist < SPELL_DEFS.meteor.range && roll < 0.6) out.cast = { spell: "meteor", x: lx + tgt.vx * 0.3, y: ly + tgt.vy * 0.3 };
  else if (ready(me, "boomerang") && dist < 11 && shotClear && (recharge || roll < 0.7)) out.cast = { spell: "boomerang", x: ax, y: ay };
  else if (ready(me, "gravity") && silence && caster) out.cast = { spell: "gravity", x: caster.x, y: caster.y };
  else if (ready(me, "gravity") && !silence && dist < 11 && foes.length > 1 && roll < 0.8) out.cast = { spell: "gravity", x: tgt.x, y: tgt.y };
  else if (ready(me, "fireball") && dist < 16 && shotClear) out.cast = { spell: "fireball", x: ax, y: ay };

  // 5. move: keep a mid distance, strafe, stay inside the safe ring
  if (b.rng.next() < 0.35) b.strafe = -b.strafe;
  const [ux, uy] = dist < 1e-6 ? [1, 0] : [(tgt.x - me.x) / dist, (tgt.y - me.y) / dist];
  const want = dist > 7 ? 1 : dist < 3.5 ? -1 : 0;
  const aim = (wantV: number, strafeV: number): Vec => {
    let x = me.x + ux * wantV * 2 + -uy * strafeV * 2.5;
    let y = me.y + uy * wantV * 2 + ux * strafeV * 2.5;
    const d = Math.hypot(x, y);
    if (d > safe) { x = (x / d) * safe; y = (y / d) * safe; }
    return { x, y };
  };
  let { x: mx, y: my } = aim(want, b.strafe);
  if (g.pillars.length > 0) {
    // Do not walk into a pillar, and when a pillar blocks our shot at the target, step to where we can see it.
    const clearPath = (c: Vec): boolean => pathClear(g.pillars, me.x, me.y, c.x, c.y, g.cfg.bodyRadius);
    const seesTarget = (c: Vec): boolean => !segmentBlocked(g.pillars, c.x, c.y, tgt.x, tgt.y, SHOT_MARGIN);
    const cands = [[want, b.strafe], [want, -b.strafe], [0, b.strafe], [0, -b.strafe], [1, b.strafe], [1, -b.strafe], [-1, b.strafe], [-1, -b.strafe]]
      .map(([wv, sv]) => aim(wv!, sv!)).filter(clearPath);
    const pick = (shotClear ? cands[0] : cands.find(seesTarget)) ?? cands[0];
    if (pick) ({ x: mx, y: my } = pick);
    else { mx = me.x; my = me.y; }
  }
  out.move = { x: mx, y: my };
  return out;
}
