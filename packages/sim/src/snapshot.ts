import { placeIce, placePillars, startRadius } from "./game.js";
import { ITEM_IDS, type ItemId } from "./items.js";
import { MODE_DEFS } from "./spellModes.js";
import { SPELLS,type Game, type Missile, type MissileKind, type Phase, type Snapshot, type Warlock, type Zone, type ZoneKind } from "./types.js";

const PHASES: Phase[] = ["countdown", "fight", "over", "shop"];
const MISSILE_KINDS: MissileKind[] = ["fireball", "boomerang", "orb"];
const ZONE_KINDS: ZoneKind[] = ["lightning", "meteor", "well"];
const W_FIXED = 14;

/** Owned items as a bitmask over ITEM_IDS order (bit i = ITEM_IDS[i]). */
function itemMask(items: readonly ItemId[]): number {
  let m = 0;
  ITEM_IDS.forEach((id, i) => { if (items.includes(id)) m |= 1 << i; });
  return m;
}

function maskItems(m: number): ItemId[] {
  return ITEM_IDS.filter((_, i) => (m & (1 << i)) !== 0);
}

/** Spell modes as a bitmask over SPELLS order (bit i set = SPELLS[i] is in mode "b"). */
function modeMask(modes: Warlock["modes"]): number {
  let m = 0;
  SPELLS.forEach((s, i) => { if (modes[s] === "b") m |= 1 << i; });
  return m;
}

/** Round to 3 decimals; `|| 0` also normalises -0. */
export function round3(v: number): number {
  return Math.round(v * 1000) / 1000 || 0;
}

/** Minimum state a client needs to render the game. Pure: no clock, no randomness. */
export function snapshot(g: Game): Snapshot {
  return {
    tick: g.tick,
    phase: PHASES.indexOf(g.phase),
    phaseT: round3(g.phaseT),
    round: g.round,
    winner: g.winner,
    matchWinner: g.matchWinner,
    radius: round3(g.radius),
    target: round3(g.target),
    warlocks: g.warlocks.map((w) => [
      w.id, round3(w.x), round3(w.y), round3(w.vx), round3(w.vy), round3(w.hp), w.alive ? 1 : 0,
      round3(w.shield), round3(w.stun), round3(w.facing), w.wins, w.kills,
      w.gold, itemMask(w.items),
      ...SPELLS.map((s) => round3(w.cd[s])),
      modeMask(w.modes),
    ]),
    missiles: g.missiles.map((m) => [
      m.id, MISSILE_KINDS.indexOf(m.kind), m.owner, round3(m.x), round3(m.y), round3(m.vx), round3(m.vy), round3(m.r),
    ]),
    zones: g.zones.map((z) => [
      z.id, ZONE_KINDS.indexOf(z.kind), z.owner, round3(z.x), round3(z.y), round3(z.r), round3(z.t), round3(z.dur),
    ]),
  };
}

/**
 * Overwrite a CLIENT-side game so it matches the snapshot. Never call this on the server's
 * authoritative game: it replaces rendered state and leaves rng/internal timers alone.
 * Warlocks are matched by id; snapshot entries for unknown ids are ignored and game warlocks
 * absent from the snapshot are left untouched. Missiles and zones are replaced wholesale
 * (the lists may be shorter or longer than the game's); local-only fields of a missile with a
 * known id are kept.
 */
export function applySnapshot(g: Game, s: Snapshot): void {
  g.tick = s.tick;
  g.phase = PHASES[s.phase] ?? g.phase;
  g.phaseT = s.phaseT;
  if (s.round !== g.round) {
    g.pillars = placePillars(g.cfg.seed, s.round, g.cfg.pillarCount, g.cfg.pillarRadius, startRadius(g.startPlayers));
    g.terrain = placeIce(g.cfg.seed, s.round, g.cfg.iceCount, g.cfg.iceRadius, startRadius(g.startPlayers), g.pillars);
  }
  g.round = s.round;
  g.winner = s.winner;
  g.matchWinner = s.matchWinner;
  g.radius = s.radius;
  g.target = s.target;

  const byId = new Map<number, Warlock>(g.warlocks.map((w) => [w.id, w]));
  for (const t of s.warlocks) {
    const w = byId.get(t[0]!);
    if (!w || t.length < W_FIXED + SPELLS.length) continue;
    w.x = t[1]!; w.y = t[2]!; w.vx = t[3]!; w.vy = t[4]!; w.hp = t[5]!; w.alive = t[6] === 1;
    w.shield = t[7]!; w.stun = t[8]!; w.facing = t[9]!; w.wins = t[10]!; w.kills = t[11]!;
    w.gold = t[12]!; w.items = maskItems(t[13]!);
    SPELLS.forEach((sp, i) => { w.cd[sp] = t[W_FIXED + i]!; });
    // The mode mask is the last column. Older rows without it leave modes untouched.
    const mask = t[W_FIXED + SPELLS.length];
    if (mask !== undefined) {
      SPELLS.forEach((sp, i) => { w.modes[sp] = MODE_DEFS[sp] && (mask & (1 << i)) !== 0 ? "b" : "a"; });
    }
  }

  const old = new Map<number, Missile>(g.missiles.map((m) => [m.id, m]));
  const missiles: Missile[] = [];
  for (const t of s.missiles) {
    const kind = MISSILE_KINDS[t[1]!];
    if (!kind) continue;
    const prev = old.get(t[0]!);
    missiles.push({
      dmg: 0, life: 0, tx: 0, ty: 0, returning: false, hitDone: false, ...prev,
      id: t[0]!, kind, owner: t[2]!, x: t[3]!, y: t[4]!, vx: t[5]!, vy: t[6]!, r: t[7]!,
    });
  }
  g.missiles = missiles;

  const zones: Zone[] = [];
  for (const t of s.zones) {
    const kind = ZONE_KINDS[t[1]!];
    if (!kind) continue;
    zones.push({ id: t[0]!, kind, owner: t[2]!, x: t[3]!, y: t[4]!, r: t[5]!, t: t[6]!, dur: t[7]! });
  }
  g.zones = zones;
}
