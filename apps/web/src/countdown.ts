// Pure countdown helper. The `start` message has no start-time field, so the caller records the
// local time it entered the countdown and passes `now` in.
export const COUNTDOWN_SECONDS = 3;

/** Whole seconds left (ceil), from COUNTDOWN_SECONDS down to 0. Never negative; a clock that went back counts as just started. */
export function secondsLeft(startedAtMs: number, nowMs: number, total: number = COUNTDOWN_SECONDS): number {
  const elapsed = Math.max(0, nowMs - startedAtMs);
  return Math.max(0, Math.min(total, Math.ceil(total - elapsed / 1000)));
}
