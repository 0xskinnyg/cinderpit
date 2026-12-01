import type { Config } from "@cinderpit/sim";

/** Terrain for single player. Matches the online defaults in `apps/server/src/room.ts`. */
export const SOLO_TERRAIN: Partial<Config> = { pillarCount: 3, iceCount: 2, platformCount: 2 };

export function soloConfig(seed: number): Partial<Config> {
  return { seed, ...SOLO_TERRAIN };
}
