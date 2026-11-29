export const GROUP_SIZE = 4;
export const MAX_WAIT_MS = 8000;
export const MIN_PLAYERS = 2;

export interface MatchGroup {
  playerIds: number[];
  botSeats: number;
}

/** Pure quick-play queue. Time is passed in; nothing here reads a clock. */
export class Matchmaker {
  private queue: { playerId: number; since: number }[] = [];

  /** Adds a player; a player already queued keeps their original wait. */
  enqueue(playerId: number, nowMs: number): void {
    if (this.queue.some((q) => q.playerId === playerId)) return;
    this.queue.push({ playerId, since: nowMs });
  }

  /** Removes a player; returns whether they were queued. */
  leave(playerId: number): boolean {
    const i = this.queue.findIndex((q) => q.playerId === playerId);
    if (i < 0) return false;
    this.queue.splice(i, 1);
    return true;
  }

  size(): number {
    return this.queue.length;
  }

  /** Forms every group that is ready at `nowMs`. */
  poll(nowMs: number): MatchGroup[] {
    const groups: MatchGroup[] = [];
    for (;;) {
      const oldest = this.queue[0];
      if (!oldest) break;
      const full = this.queue.length >= GROUP_SIZE;
      const timedOut =
        this.queue.length >= MIN_PLAYERS && nowMs - oldest.since >= MAX_WAIT_MS;
      if (!full && !timedOut) break;
      const taken = this.queue.splice(0, GROUP_SIZE);
      groups.push({
        playerIds: taken.map((q) => q.playerId),
        botSeats: GROUP_SIZE - taken.length,
      });
    }
    return groups;
  }
}
