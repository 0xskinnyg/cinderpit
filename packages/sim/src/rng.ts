/** mulberry32. State is a plain number so it can live in the game state. */
export function nextRand(state: number): [number, number] {
  let t = (state + 0x6d2b79f5) >>> 0;
  let r = Math.imul(t ^ (t >>> 15), t | 1);
  r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
  return [((r ^ (r >>> 14)) >>> 0) / 4294967296, t];
}

export class Rng {
  constructor(public s: number) {}
  next(): number { const [v, s] = nextRand(this.s); this.s = s; return v; }
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
}
