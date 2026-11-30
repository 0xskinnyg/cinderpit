import type { Config, Input, MatchRecord, PlayerSpec } from "@cinderpit/sim";

/** Collects the inputs that reach `step`, tick by tick. Pure: no I/O. */
export class MatchRecorder {
  private readonly inputs: MatchRecord["inputs"] = [];

  constructor(private readonly seed: number, private readonly players: PlayerSpec[], private readonly cfg: Partial<Config> = {}) {}

  /** Call once per tick with exactly the inputs passed to `step`. */
  tick(inputs: Record<number, Input | undefined>): void {
    this.inputs.push(JSON.parse(JSON.stringify(inputs)) as Record<number, Input | undefined>);
  }

  get ticks(): number { return this.inputs.length; }

  record(): MatchRecord {
    return { seed: this.seed, cfg: { ...this.cfg, seed: this.seed }, players: this.players.map((p) => ({ ...p })), inputs: this.inputs.slice() };
  }
}

/** One JSON line, newline terminated. */
export function toJsonLine(record: MatchRecord): string {
  return JSON.stringify(record) + "\n";
}

export function fromJsonLine(line: string): MatchRecord {
  return JSON.parse(line) as MatchRecord;
}
