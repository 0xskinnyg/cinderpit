import type { GameEvent } from "@cinderpit/sim";

/** Sound names (see audio.ts) for a batch of sim events, in order. Hits below 1 damage are silent. */
export function sfxForEvents(events: readonly GameEvent[]): string[] {
  const out: string[] = [];
  for (const e of events) {
    if (e.type === "cast") out.push(`cast_${e.spell}`);
    else if (e.type === "hit" && e.dmg >= 1) out.push("hit");
    else if (e.type === "death") out.push("death");
    else if (e.type === "reflect") out.push("shield");
  }
  return out;
}
