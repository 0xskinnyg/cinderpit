import { Rng } from "./rng.js";
import { emptyLevels, spellCooldown, spellDamage } from "./spellLevels.js";
import { GHOST_DAMAGE_MUL, HOOK_PULL, RECHARGE_REFUND, SILENCE_SECONDS, botModes, emptyModes } from "./spellModes.js";
import {
  SPELLS,
  type Config, type Game, type Input, type Missile, type Pillar, type SpellDef, type SpellId, type Terrain, type Warlock, type Zone,
} from "./types.js";
import {
  ARMOUR_DAMAGE_MUL, BOOTS_SPEED_MUL, GOLD_PER_ROUND, ITEM_IDS, RING_COOLDOWN_MUL, SHOP_FIRST_SECONDS, SHOP_NEXT_SECONDS,
  START_GOLD, buy, hasItem, type BuyResult,
} from "./items.js";

export const SPELL_DEFS: Record<SpellId, SpellDef> = {
  fireball: { key: "Q", cd: 4.8, range: 30 },
  lightning: { key: "G", cd: 16, range: 14 },
  meteor: { key: "E", cd: 20, range: 14 },
  blink: { key: "R", cd: 16, range: 6 },
  boomerang: { key: "T", cd: 20, range: 12 },
  gravity: { key: "Y", cd: 21, range: 12 },
  reflect: { key: "C", cd: 25, range: 0 },
  scourge: { key: "F", cd: 60, range: 0 },
};

export const DEFAULT_CONFIG: Config = {
  seed: 1,
  dt: 1 / 30,
  moveSpeed: 2.6,
  bodyRadius: 0.45,
  maxHp: 100,
  kb: 0.55,
  friction: 2.2,
  lavaDps: 18,
  shrinkBase: 7,
  shrinkSpeed: 0.6,
  minRadius: 2.5,
  cooldownScale: 0.6,
  countdown: 3,
  winsToMatch: 3,
  pillarCount: 4,
  pillarRadius: 0.8,
  iceCount: 2,
  iceRadius: 2,
  platformCount: 2,
  platformRadius: 2,
  map: 0,
};

export interface MapDef {
  name: string;
  pillarCount: number; pillarRadius: number;
  iceCount: number; iceRadius: number;
  platformCount: number; platformRadius: number;
}

/** Terrain presets. Map 0 is the original layout. Placement stays seeded, so a map id plus a seed fixes the layout. */
export const MAPS: readonly MapDef[] = [
  { name: "Cinderpit", pillarCount: 3, pillarRadius: 0.8, iceCount: 2, iceRadius: 2, platformCount: 2, platformRadius: 2 },
  { name: "Frostfield", pillarCount: 2, pillarRadius: 0.7, iceCount: 4, iceRadius: 2.2, platformCount: 1, platformRadius: 2.2 },
  { name: "Ruins", pillarCount: 6, pillarRadius: 0.9, iceCount: 0, iceRadius: 2, platformCount: 3, platformRadius: 1.6 },
];

/** Deterministic map for a seed. Unknown ids fall back to map 0. */
export function mapForSeed(seed: number): number {
  return (seed >>> 0) % MAPS.length;
}

/** Config fields for a map id (terrain counts and radii plus the id itself). */
export function mapConfig(map: number): Partial<Config> {
  const id = Number.isInteger(map) && map >= 0 && map < MAPS.length ? map : 0;
  const { name: _name, ...rest } = MAPS[id]!;
  return { ...rest, map: id };
}

export const PLAYER_COLORS = 8;
/** Friction on ice is this fraction of normal friction, so warlocks keep sliding. */
export const ICE_FRICTION_MUL = 0.2;
const LAVA_CREDIT_SECONDS = 8;
const ROUND_END_SECONDS = 3;
/** Scourge ultimate: a blast centred on the caster. Never hurts the caster (blast skips the owner). */
export const SCOURGE_RADIUS = 5;
export const SCOURGE_DAMAGE = 14;
export const SCOURGE_KB = 2.2;

function emptyCd(): Record<SpellId, number> {
  const cd = {} as Record<SpellId, number>;
  for (const s of SPELLS) cd[s] = 0;
  return cd;
}

export interface PlayerSpec { name: string; bot?: boolean }

export function startRadius(players: number): number {
  return 1.3 * (9 + Math.sqrt(players));
}

export function createGame(players: PlayerSpec[], cfg: Partial<Config> = {}): Game {
  const c: Config = { ...DEFAULT_CONFIG, ...cfg };
  const g: Game = {
    cfg: c, tick: 0, rng: c.seed >>> 0, phase: "countdown", phaseT: 0, round: 1,
    winner: -1, matchWinner: -1,
    radius: startRadius(players.length), target: startRadius(players.length),
    shrinkT: 0, warned: false, startPlayers: players.length, nextId: 1,
    warlocks: [], missiles: [], zones: [], pillars: [], terrain: [], events: [],
  };
  players.forEach((p, i) => {
    g.warlocks.push({
      id: i, name: p.name, color: i % PLAYER_COLORS, bot: !!p.bot,
      x: 0, y: 0, vx: 0, vy: 0, dest: null, hp: c.maxHp, taken: 0, alive: true,
      cd: emptyCd(), levels: emptyLevels(), modes: p.bot ? botModes(c.seed, i) : emptyModes(), shield: 0, stun: 0, silence: 0, immortal: 0, lastHitBy: -1, lastHitTick: -1000,
      facing: 0, wins: 0, kills: 0, gold: START_GOLD, items: [],
    });
  });
  resetRound(g);
  return g;
}

/** Pillars sit on a ring well inside the spawn ring, evenly spread from a seeded start angle. Uses its own Rng, so g.rng is untouched. */
export function placePillars(seed: number, round: number, count: number, radius: number, arenaRadius: number): Pillar[] {
  const out: Pillar[] = [];
  if (count <= 0) return out;
  const rng = new Rng((seed + Math.imul(round, 0x9e3779b1)) >>> 0);
  const a0 = rng.range(0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const a = a0 + (i / count) * Math.PI * 2;
    const d = arenaRadius * rng.range(0.2, 0.4);
    out.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: radius });
  }
  return out;
}

export interface Spawn { x: number; y: number }

/** Where warlock i of n starts a round: evenly spread on a ring at 60% of the arena radius. */
export function spawnPoint(i: number, n: number, arenaRadius: number): Spawn {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  return { x: Math.cos(a) * arenaRadius * 0.6, y: Math.sin(a) * arenaRadius * 0.6 };
}

/** True when a terrain circle at (x, y) would cover a spawn point, with a body-sized margin so nobody starts on the edge. */
function hitsSpawn(spawns: Spawn[], x: number, y: number, radius: number): boolean {
  return spawns.some((s) => Math.hypot(s.x - x, s.y - y) < radius + DEFAULT_CONFIG.bodyRadius);
}

/** Ice patches sit between the pillar ring and the spawn ring and never overlap a pillar. Own Rng (different salt), so g.rng is untouched. */
export function placeIce(seed: number, round: number, count: number, radius: number, arenaRadius: number, pillars: Pillar[], spawns: Spawn[] = []): Terrain[] {
  const out: Terrain[] = [];
  if (count <= 0) return out;
  const rng = new Rng((seed + Math.imul(round, 0x9e3779b1) + 0x7f4a7c15) >>> 0);
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const d = arenaRadius * rng.range(0.3, 0.5);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + radius)) continue;
      if (hitsSpawn(spawns, x, y, radius)) continue;
      out.push({ kind: "ice", x, y, r: radius });
      break;
    }
  }
  return out;
}

/** Platforms sit toward the rim (so they matter once the disc shrinks) and never overlap a pillar or an ice patch. Own Rng (own salt), so g.rng is untouched. */
export function placePlatforms(seed: number, round: number, count: number, radius: number, arenaRadius: number, pillars: Pillar[], ice: Terrain[], spawns: Spawn[] = []): Terrain[] {
  const out: Terrain[] = [];
  if (count <= 0) return out;
  const rng = new Rng((seed + Math.imul(round, 0x9e3779b1) + 0x3c6ef372) >>> 0);
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const d = arenaRadius * rng.range(0.55, 0.85);
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      if (pillars.some((p) => Math.hypot(p.x - x, p.y - y) < p.r + radius)) continue;
      if (ice.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + radius)) continue;
      if (hitsSpawn(spawns, x, y, radius)) continue;
      if (out.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + radius)) continue;
      out.push({ kind: "platform", x, y, r: radius });
      break;
    }
  }
  return out;
}

/** Ice patches plus platforms for a round. */
export function placeTerrain(cfg: Config, round: number, arenaRadius: number, pillars: Pillar[], players: number): Terrain[] {
  const spawns = Array.from({ length: players }, (_, i) => spawnPoint(i, players, arenaRadius));
  const ice = placeIce(cfg.seed, round, cfg.iceCount, cfg.iceRadius, arenaRadius, pillars, spawns);
  return [...ice, ...placePlatforms(cfg.seed, round, cfg.platformCount, cfg.platformRadius, arenaRadius, pillars, ice, spawns)];
}

export function onIce(g: Game, x: number, y: number): boolean {
  return g.terrain.some((t) => t.kind === "ice" && Math.hypot(t.x - x, t.y - y) < t.r);
}

/** A warlock on a platform is safe from lava. Spells still hurt it. */
export function onPlatform(g: Game, x: number, y: number): boolean {
  return g.terrain.some((t) => t.kind === "platform" && Math.hypot(t.x - x, t.y - y) < t.r);
}

export function resetRound(g: Game): void {
  const n = g.warlocks.length;
  const r0 = startRadius(g.startPlayers);
  g.radius = r0; g.target = r0; g.shrinkT = 0; g.warned = false;
  g.missiles = []; g.zones = []; g.winner = -1;
  g.pillars = placePillars(g.cfg.seed, g.round, g.cfg.pillarCount, g.cfg.pillarRadius, r0);
  g.terrain = placeTerrain(g.cfg, g.round, r0, g.pillars, n);
  g.phase = "countdown"; g.phaseT = 0;
  g.warlocks.forEach((w, i) => {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2;
    const sp = spawnPoint(i, n, r0);
    w.x = sp.x; w.y = sp.y;
    w.vx = 0; w.vy = 0; w.dest = null; w.hp = g.cfg.maxHp; w.taken = 0; w.alive = true;
    w.cd = emptyCd(); w.shield = 0; w.stun = 0; w.silence = 0; w.immortal = 0;
    w.lastHitBy = -1; w.lastHitTick = -1000; w.facing = a + Math.PI;
  });
}

export function aliveWarlocks(g: Game): Warlock[] {
  return g.warlocks.filter((w) => w.alive);
}

function nrm(dx: number, dy: number): [number, number] {
  const d = Math.hypot(dx, dy);
  return d < 1e-6 ? [1, 0] : [dx / d, dy / d];
}

/** Apply damage and knockback. Knockback grows with damage already taken. */
export function damage(g: Game, t: Warlock, by: number, dmg: number, dx: number, dy: number, kbMul = 1): void {
  if (!t.alive || t.immortal > 0) return;
  if (hasItem(t, "armour")) dmg *= ARMOUR_DAMAGE_MUL;
  const [ux, uy] = nrm(dx, dy);
  const k = dmg * g.cfg.kb * kbMul * (1 + t.taken / 45);
  t.vx += ux * k; t.vy += uy * k;
  t.hp -= dmg; t.taken += dmg;
  if (by !== t.id && by >= 0) { t.lastHitBy = by; t.lastHitTick = g.tick; }
  g.events.push({ type: "hit", target: t.id, by, dmg, x: t.x, y: t.y });
  if (t.hp <= 0) kill(g, t, by, false);
}

function kill(g: Game, t: Warlock, by: number, lava: boolean): void {
  if (!t.alive) return;
  t.alive = false; t.hp = 0;
  const killer = g.warlocks.find((w) => w.id === by);
  if (killer && killer.id !== t.id) killer.kills++;
  g.events.push({ type: "death", id: t.id, by: killer && killer.id !== t.id ? killer.id : -1, lava });
}

function spawnMissile(g: Game, m: Omit<Missile, "id" | "returning" | "hitDone">): Missile {
  const full: Missile = { ...m, id: g.nextId++, returning: false, hitDone: false };
  g.missiles.push(full);
  return full;
}

function spawnZone(g: Game, z: Omit<Zone, "id" | "t">): void {
  g.zones.push({ ...z, id: g.nextId++, t: 0 });
}

export function castSpell(g: Game, w: Warlock, spell: SpellId, tx: number, ty: number): boolean {
  if (!w.alive || w.stun > 0 || w.silence > 0 || g.phase !== "fight") return false;
  if (!(spell in SPELL_DEFS) || w.cd[spell] > 0) return false;
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return false;
  const def = SPELL_DEFS[spell];
  const [ux, uy] = nrm(tx - w.x, ty - w.y);
  const dist = Math.hypot(tx - w.x, ty - w.y);
  const reach = Math.min(dist, def.range);
  const px = w.x + ux * reach, py = w.y + uy * reach;
  w.facing = Math.atan2(uy, ux);
  w.cd[spell] = spellCooldown(spell, def.cd, w.levels[spell]) * g.cfg.cooldownScale * (hasItem(w, "ring") ? RING_COOLDOWN_MUL : 1);
  g.events.push({ type: "cast", spell, by: w.id, x: px, y: py });
  switch (spell) {
    case "fireball":
      spawnMissile(g, { kind: "fireball", owner: w.id, x: w.x + ux * 0.7, y: w.y + uy * 0.7, vx: ux * 11, vy: uy * 11, r: 0.4, dmg: spellDamage(spell, 7, w.levels[spell]), life: 1.6, tx: px, ty: py });
      break;
    case "lightning":
      spawnZone(g, { kind: "lightning", owner: w.id, x: px, y: py, r: 1.1, dur: 0.55 });
      break;
    case "meteor":
      spawnZone(g, { kind: "meteor", owner: w.id, x: px, y: py, r: 1.76, dur: 1.2 });
      break;
    case "blink":
      w.x += ux * reach; w.y += uy * reach; w.vx *= 0.8; w.vy *= 0.8; w.dest = null;
      break;
    case "boomerang":
      spawnMissile(g, { kind: "boomerang", owner: w.id, x: w.x + ux * 0.7, y: w.y + uy * 0.7, vx: ux * 9, vy: uy * 9, r: 0.45, dmg: spellDamage(spell, 6.6, w.levels[spell]), life: 6, tx: px, ty: py });
      break;
    case "gravity":
      spawnMissile(g, { kind: "orb", owner: w.id, x: w.x + ux * 0.7, y: w.y + uy * 0.7, vx: ux * 6, vy: uy * 6, r: 0.3, dmg: 0, life: 4, tx: px, ty: py });
      break;
    case "reflect":
      w.shield = 2.2;
      break;
    case "scourge":
      blast(g, w.x, w.y, SCOURGE_RADIUS, w.id, (d) => SCOURGE_DAMAGE * (1 - 0.4 * Math.min(1, d / SCOURGE_RADIUS)), SCOURGE_KB);
      break;
  }
  return true;
}

function applyInput(g: Game, w: Warlock, inp: Input | undefined): void {
  if (!inp || !w.alive) return;
  if (inp.move && Number.isFinite(inp.move.x) && Number.isFinite(inp.move.y) && w.stun <= 0) {
    w.dest = { x: inp.move.x, y: inp.move.y };
  }
  if (inp.cast) castSpell(g, w, inp.cast.spell, inp.cast.x, inp.cast.y);
}

function blast(g: Game, x: number, y: number, r: number, owner: number, dmgAt: (d: number) => number, kbMul: number): void {
  g.events.push({ type: "blast", x, y, r });
  for (const t of g.warlocks) {
    if (!t.alive || t.id === owner) continue;
    const d = Math.hypot(t.x - x, t.y - y);
    if (d <= r + g.cfg.bodyRadius) damage(g, t, owner, dmgAt(d), t.x - x, t.y - y, kbMul);
  }
}

/** Hook fireball: drag the target toward the owner, stopping at touching distance. */
function hook(g: Game, t: Warlock, ownerId: number): void {
  const o = g.warlocks.find((w) => w.id === ownerId && w.alive);
  if (!o || o.modes.fireball !== "b" || !t.alive) return;
  const d = Math.hypot(o.x - t.x, o.y - t.y);
  const step = Math.min(HOOK_PULL, d - g.cfg.bodyRadius * 2);
  if (!(step > 0)) return;
  t.x += ((o.x - t.x) / d) * step; t.y += ((o.y - t.y) / d) * step;
}

function stepMissiles(g: Game): void {
  const dt = g.cfg.dt;
  const keep: Missile[] = [];
  for (const m of g.missiles) {
    m.life -= dt;
    if (m.life <= 0) continue;
    let gone = false;
    if (m.kind === "boomerang" && m.returning) {
      const o = g.warlocks.find((w) => w.id === m.owner && w.alive);
      if (!o) continue;
      const [ux, uy] = nrm(o.x - m.x, o.y - m.y);
      m.vx = ux * 10; m.vy = uy * 10;
      if (Math.hypot(o.x - m.x, o.y - m.y) < 0.6) {
        if (o.modes.boomerang === "b") o.cd.boomerang = Math.max(0, o.cd.boomerang - RECHARGE_REFUND);
        continue;
      }
    }
    // gravity wells bend enemy missiles
    for (const z of g.zones) {
      if (z.kind !== "well" || z.owner === m.owner || m.kind === "orb") continue;
      const d = Math.hypot(z.x - m.x, z.y - m.y);
      if (d < z.r) { const [ux, uy] = nrm(z.x - m.x, z.y - m.y); m.vx += ux * 14 * dt; m.vy += uy * 14 * dt; }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
    // pillars stop fireballs and boomerangs; orbs (gravity) and lightning (from the sky) pass over
    if (m.kind !== "orb" && g.pillars.some((p) => Math.hypot(p.x - m.x, p.y - m.y) < p.r)) continue;
    if (m.kind === "orb" && Math.hypot(m.tx - m.x, m.ty - m.y) < 0.35) {
      spawnZone(g, { kind: "well", owner: m.owner, x: m.tx, y: m.ty, r: 3.2, dur: 2.4 });
      continue;
    }
    if (m.kind === "boomerang" && !m.returning && Math.hypot(m.tx - m.x, m.ty - m.y) < 0.4) m.returning = true;
    if (m.kind !== "orb") {
      for (const t of g.warlocks) {
        if (!t.alive || t.id === m.owner) continue;
        if (Math.hypot(t.x - m.x, t.y - m.y) > m.r + g.cfg.bodyRadius) continue;
        if (t.shield > 0) {
          m.owner = t.id; m.vx = -m.vx; m.vy = -m.vy; m.returning = false; m.hitDone = false;
          m.tx = m.x + m.vx * 1.2; m.ty = m.y + m.vy * 1.2; m.life = Math.max(m.life, 1.2);
          g.events.push({ type: "reflect", x: m.x, y: m.y });
          break;
        }
        if (m.kind === "boomerang") {
          if (m.hitDone) continue;
          m.hitDone = true; m.returning = true; t.stun = 0.8;
        } else gone = true;
        damage(g, t, m.owner, m.dmg, m.vx, m.vy);
        if (m.kind === "fireball") hook(g, t, m.owner);
        break;
      }
    }
    if (!gone) keep.push(m);
  }
  g.missiles = keep;
}

function stepZones(g: Game): void {
  const dt = g.cfg.dt;
  const keep: Zone[] = [];
  for (const z of g.zones) {
    z.t += dt;
    if (z.kind === "well") {
      const silencing = g.warlocks.find((w) => w.id === z.owner)?.modes.gravity === "b";
      for (const t of g.warlocks) {
        if (!t.alive || t.id === z.owner) continue;
        const d = Math.hypot(z.x - t.x, z.y - t.y);
        if (d >= z.r) continue;
        if (silencing) { t.silence = SILENCE_SECONDS; continue; }
        const [ux, uy] = nrm(z.x - t.x, z.y - t.y);
        t.vx += ux * 9 * dt; t.vy += uy * 9 * dt;
        damage(g, t, z.owner, 0.3 * dt, 0, 0, 0);
      }
      if (z.t < z.dur) keep.push(z);
      continue;
    }
    if (z.t < z.dur) { keep.push(z); continue; }
    if (z.kind === "lightning") {
      g.events.push({ type: "blast", x: z.x, y: z.y, r: z.r });
      let best: Warlock | undefined; let bd = Infinity;
      for (const t of g.warlocks) {
        if (!t.alive || t.id === z.owner) continue;
        const d = Math.hypot(t.x - z.x, t.y - z.y);
        if (d <= z.r + g.cfg.bodyRadius && d < bd) { best = t; bd = d; }
      }
      if (best) {
        const o = g.warlocks.find((w) => w.id === z.owner);
        const fx = bd < 0.05 && o ? best.x - o.x : best.x - z.x;
        const fy = bd < 0.05 && o ? best.y - o.y : best.y - z.y;
        const ghost = o?.modes.lightning === "b";
        damage(g, best, z.owner, spellDamage("lightning", 7, o?.levels.lightning) * (ghost ? GHOST_DAMAGE_MUL : 1), fx, fy, 1.6);
      }
      // detonate fireballs caught in the strike
      const rest: Missile[] = [];
      const ghostBolt = g.warlocks.find((w) => w.id === z.owner)?.modes.lightning === "b";
      for (const m of g.missiles) {
        if (!ghostBolt && m.kind === "fireball" && Math.hypot(m.x - z.x, m.y - z.y) <= 1.4) blast(g, m.x, m.y, 1.9, m.owner, () => 5, 1);
        else rest.push(m);
      }
      g.missiles = rest;
    } else if (z.kind === "meteor") {
      const lv = g.warlocks.find((w) => w.id === z.owner)?.levels.meteor;
      blast(g, z.x, z.y, z.r, z.owner, (d) => spellDamage("meteor", 6 + 5 * Math.max(0, 1 - d / z.r), lv), 1.2);
    }
  }
  g.zones = keep;
}

function stepMotion(g: Game): void {
  const { dt, moveSpeed, friction, bodyRadius } = g.cfg;
  const decay = Math.exp(-friction * dt);
  const iceDecay = Math.exp(-friction * ICE_FRICTION_MUL * dt);
  for (const w of g.warlocks) {
    if (!w.alive) continue;
    if (w.stun <= 0 && w.dest) {
      const dx = w.dest.x - w.x, dy = w.dest.y - w.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.08) w.dest = null;
      else { const s = Math.min(moveSpeed * (hasItem(w, "boots") ? BOOTS_SPEED_MUL : 1) * dt, d); w.x += (dx / d) * s; w.y += (dy / d) * s; w.facing = Math.atan2(dy, dx); }
    }
    w.x += w.vx * dt; w.y += w.vy * dt;
    const k = g.terrain.length > 0 && onIce(g, w.x, w.y) ? iceDecay : decay;
    w.vx *= k; w.vy *= k;
  }
  const a = aliveWarlocks(g);
  for (let i = 0; i < a.length; i++) {
    for (let j = i + 1; j < a.length; j++) {
      const p = a[i]!, q = a[j]!;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bodyRadius * 2) {
        const [ux, uy] = nrm(q.x - p.x, q.y - p.y);
        const push = (bodyRadius * 2 - d) / 2;
        p.x -= ux * push; p.y -= uy * push; q.x += ux * push; q.y += uy * push;
      }
    }
  }
  for (const w of a) {
    for (const p of g.pillars) {
      const d = Math.hypot(w.x - p.x, w.y - p.y);
      const min = p.r + bodyRadius;
      if (d >= min) continue;
      const [ux, uy] = d > 1e-9 ? [(w.x - p.x) / d, (w.y - p.y) / d] : [1, 0];
      w.x = p.x + ux * min; w.y = p.y + uy * min;
      const vn = w.vx * ux + w.vy * uy;
      if (vn < 0) { w.vx -= vn * ux; w.vy -= vn * uy; }
    }
  }
}

function stepArena(g: Game): void {
  const { dt } = g.cfg;
  const alive = aliveWarlocks(g).length;
  g.shrinkT += dt;
  const interval = g.cfg.shrinkBase * Math.sqrt(Math.max(1, alive));
  if (g.target > g.cfg.minRadius) {
    if (!g.warned && g.shrinkT >= interval - 3) { g.warned = true; g.events.push({ type: "warn", radius: Math.max(g.cfg.minRadius, g.target - 1) }); }
    if (g.shrinkT >= interval) {
      g.target = Math.max(g.cfg.minRadius, g.target - 1);
      g.shrinkT = 0; g.warned = false;
      g.events.push({ type: "shrink", radius: g.target });
    }
  }
  if (g.radius > g.target) g.radius = Math.max(g.target, g.radius - g.cfg.shrinkSpeed * dt);
  for (const w of g.warlocks) {
    if (!w.alive) continue;
    if (Math.hypot(w.x, w.y) > g.radius && w.immortal <= 0 && !onPlatform(g, w.x, w.y)) {
      w.hp -= g.cfg.lavaDps * dt;
      if (w.hp <= 0) {
        const credit = g.tick - w.lastHitTick <= LAVA_CREDIT_SECONDS / dt ? w.lastHitBy : -1;
        kill(g, w, credit, true);
      }
    }
  }
}

function checkRoundEnd(g: Game): void {
  if (g.startPlayers < 2) return;
  const a = aliveWarlocks(g);
  if (a.length > 1) return;
  g.phase = "over"; g.phaseT = 0;
  const w = a[0];
  g.winner = w ? w.id : -1;
  if (w) {
    w.wins++;
    if (w.wins >= g.cfg.winsToMatch) { g.matchWinner = w.id; g.events.push({ type: "match", winner: w.id }); }
  }
  g.events.push({ type: "round", winner: g.winner });
}

/** Shop length: the shop after round 1 is longer than the later ones. */
export function shopSeconds(g: Game): number {
  return g.round <= 1 ? SHOP_FIRST_SECONDS : SHOP_NEXT_SECONDS;
}

/** Bots buy every item they can afford, in a fixed order. Deterministic, no rng. */
function botShop(w: Warlock): void {
  for (const id of ITEM_IDS) buy(w, id);
}

/** Buy an item for a warlock. Only allowed while the game is in the shop phase. */
export function shopBuy(g: Game, warlockId: number, itemId: string): BuyResult | { ok: false; reason: "not_shop" | "no_warlock" } {
  if (g.phase !== "shop") return { ok: false, reason: "not_shop" };
  const w = g.warlocks.find((x) => x.id === warlockId);
  if (!w) return { ok: false, reason: "no_warlock" };
  return buy(w, itemId);
}

/** Advance one fixed tick. Mutates and returns `g`. `inputs` is keyed by warlock id. */
export function step(g: Game, inputs: Record<number, Input | undefined> = {}): Game {
  const dt = g.cfg.dt;
  g.events = [];
  g.tick++;
  g.phaseT += dt;
  if (g.phase === "countdown") {
    if (g.phaseT >= g.cfg.countdown) { g.phase = "fight"; g.phaseT = 0; g.shrinkT = 0; }
    return g;
  }
  if (g.phase === "over") {
    if (g.matchWinner < 0 && g.phaseT >= ROUND_END_SECONDS) {
      for (const w of g.warlocks) w.gold += GOLD_PER_ROUND;
      g.phase = "shop"; g.phaseT = 0;
      for (const w of g.warlocks) if (w.bot) botShop(w);
    }
    stepMotion(g);
    return g;
  }
  if (g.phase === "shop") {
    if (g.phaseT >= shopSeconds(g)) { g.round++; resetRound(g); }
    return g;
  }
  for (const w of g.warlocks) applyInput(g, w, inputs[w.id]);
  for (const w of g.warlocks) {
    for (const s of SPELLS) w.cd[s] = Math.max(0, w.cd[s] - dt);
    w.shield = Math.max(0, w.shield - dt);
    w.stun = Math.max(0, w.stun - dt);
    w.silence = Math.max(0, w.silence - dt);
    w.immortal = Math.max(0, w.immortal - dt);
  }
  stepMissiles(g);
  stepZones(g);
  stepMotion(g);
  stepArena(g);
  checkRoundEnd(g);
  return g;
}
