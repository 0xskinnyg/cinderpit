import { mapConfig, mapForSeed, type Config } from "@cinderpit/sim";

/** Terrain for single player: map 0, which matches the online defaults in `apps/server/src/room.ts`. */
export const SOLO_TERRAIN: Partial<Config> = mapConfig(0);

/** Solo picks its map from the seed, so each new game can have a different layout. */
export function soloConfig(seed: number): Partial<Config> {
  return { seed, ...mapConfig(mapForSeed(seed)) };
}
