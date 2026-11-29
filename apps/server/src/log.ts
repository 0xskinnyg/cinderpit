/** Structured logs: one JSON object per line. The clock and the sink are injected. */

export type LogFields = Record<string, string | number | boolean | null>;

export interface Logger {
  log(event: string, fields?: LogFields): void;
}

export function createLogger(write: (line: string) => void, nowMs: () => number): Logger {
  return {
    log(event, fields = {}) {
      // Reserved keys come last so a field can never overwrite them.
      write(JSON.stringify({ ...fields, t: nowMs(), event }));
    },
  };
}
