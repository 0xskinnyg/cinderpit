/** Plain-text counters in the Prometheus exposition style. Pure: no clock, no I/O. */

export type CounterName = "rooms_created_total" | "matches_ended_total" | "ticks_total" | "dropped_messages_total" | "limit_hits_total";

const COUNTERS: Record<CounterName, string> = {
  rooms_created_total: "Rooms created since start.",
  matches_ended_total: "Matches finished since start.",
  ticks_total: "Server loop ticks since start.",
  dropped_messages_total: "Client messages dropped by abuse limits.",
  limit_hits_total: "Abuse limits hit (rate, size, IP, origin, idle rooms).",
};

export interface Gauges {
  rooms: number;
  players: number;
}

export class Metrics {
  private counts: Record<CounterName, number> = {
    rooms_created_total: 0,
    matches_ended_total: 0,
    ticks_total: 0,
    dropped_messages_total: 0,
    limit_hits_total: 0,
  };

  inc(name: CounterName, by = 1): void {
    this.counts[name] += by;
  }

  get(name: CounterName): number {
    return this.counts[name];
  }

  render(g: Gauges): string {
    const lines: string[] = [];
    const gauge = (name: string, help: string, v: number) => {
      lines.push(`# HELP cinderpit_${name} ${help}`, `# TYPE cinderpit_${name} gauge`, `cinderpit_${name} ${v}`);
    };
    gauge("rooms", "Rooms currently open.", g.rooms);
    gauge("players", "Players currently connected.", g.players);
    for (const name of Object.keys(COUNTERS) as CounterName[]) {
      lines.push(`# HELP cinderpit_${name} ${COUNTERS[name]}`, `# TYPE cinderpit_${name} counter`, `cinderpit_${name} ${this.counts[name]}`);
    }
    return lines.join("\n") + "\n";
  }
}
