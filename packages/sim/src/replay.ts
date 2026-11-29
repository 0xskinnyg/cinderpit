import { createGame, step } from "./game.js";
import type { PlayerSpec } from "./game.js";
import type { Config, Game, Input } from "./types.js";

/** Everything needed to re-run a finished match. `inputs[t]` is what reached `step` on tick t. */
export interface MatchRecord {
  seed: number;
  cfg: Partial<Config>;
  players: PlayerSpec[];
  inputs: Array<Record<number, Input | undefined>>;
}

/** Re-runs a recorded match and returns the final state. Pure. */
export function replay(record: MatchRecord): Game {
  const g = createGame(record.players, { ...record.cfg, seed: record.seed });
  for (const inputs of record.inputs) step(g, inputs);
  return g;
}
