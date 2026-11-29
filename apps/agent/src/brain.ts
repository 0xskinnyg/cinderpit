// The agent's decision layer. `Brain` is the seam where an LLM brain can replace the bot later.
import { botInput, createBrain } from "@cinderpit/sim";
import type { Game, Input } from "@cinderpit/sim";

/** What a brain sees each tick: the agent's mirror of the game and which warlock is its own. */
export interface BrainView { game: Game; selfId: number }

export interface Brain {
  /** Pure given the view and its own state; `nowMs` is the injected clock, never read here. */
  decide(view: BrainView, nowMs: number): Input;
}

/** The sim's bot logic behind the `Brain` interface. */
export function botBrain(seed: number, selfId: number, level: 0 | 1 | 2 = 1): Brain {
  const state = createBrain(seed, selfId, level);
  return { decide: (view) => botInput(view.game, view.selfId, state) };
}
