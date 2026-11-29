// Pure snapshot buffer: interpolates remote warlocks and missiles a fixed delay behind
// the clock and extrapolates (bounded) when snapshots run late. No I/O, no clock: callers
// pass times in ms, all in one timebase (e.g. performance.now() at receipt).
import type { ServerMessage } from "@cinderpit/protocol";

export type Snap = Extract<ServerMessage, { type: "snap" }>;
type WarlockSnap = Snap["warlocks"][number];
type MissileSnap = Snap["missiles"][number];

export const INTERP_DELAY_MS = 100;
export const MAX_EXTRAPOLATE_MS = 250;
const MAX_KEPT = 32;

export interface Sampled {
  warlocks: WarlockSnap[];
  missiles: MissileSnap[];
}

interface Entry { t: number; snap: Snap }

type Body = { id: number; x: number; y: number; vx: number; vy: number };

function blend<T extends Body>(a: T, b: T, k: number): T {
  return { ...b, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, vx: b.vx, vy: b.vy };
}

// Velocities are in world units per second.
function project<T extends Body>(a: T, dtMs: number): T {
  const s = dtMs / 1000;
  return { ...a, x: a.x + a.vx * s, y: a.y + a.vy * s };
}

function sampleList<T extends Body>(
  from: readonly T[], to: readonly T[], k: number,
): T[] {
  const prev = new Map(from.map((e) => [e.id, e]));
  // Entities only in `to` appear at their position; entities only in `from` are gone.
  return to.map((e) => { const p = prev.get(e.id); return p ? blend(p, e, k) : e; });
}

export class SnapshotBuffer {
  private entries: Entry[] = [];

  /** Record a snapshot received at `t` ms. Out-of-order or duplicate times are dropped. */
  add(snap: Snap, t: number): void {
    const last = this.entries[this.entries.length - 1];
    if (last && t <= last.t) return;
    this.entries.push({ t, snap });
    if (this.entries.length > MAX_KEPT) this.entries.shift();
  }

  get size(): number { return this.entries.length; }

  clear(): void { this.entries = []; }

  /** State to render at clock time `now` (ms), or null when nothing has arrived yet. */
  sample(now: number): Sampled | null {
    const n = this.entries.length;
    if (n === 0) return null;
    const rt = now - INTERP_DELAY_MS;
    const newest = this.entries[n - 1]!;
    const oldest = this.entries[0]!;
    if (rt <= oldest.t) return { warlocks: oldest.snap.warlocks, missiles: oldest.snap.missiles };
    if (rt >= newest.t) {
      const dt = Math.min(rt - newest.t, MAX_EXTRAPOLATE_MS);
      return {
        warlocks: newest.snap.warlocks.map((w) => (w.alive ? project(w, dt) : w)),
        missiles: newest.snap.missiles.map((m) => project(m, dt)),
      };
    }
    let i = n - 2;
    while (i > 0 && this.entries[i]!.t > rt) i--;
    const a = this.entries[i]!;
    const b = this.entries[i + 1]!;
    const k = (rt - a.t) / (b.t - a.t);
    return {
      warlocks: sampleList(a.snap.warlocks, b.snap.warlocks, k),
      missiles: sampleList(a.snap.missiles, b.snap.missiles, k),
    };
  }
}
