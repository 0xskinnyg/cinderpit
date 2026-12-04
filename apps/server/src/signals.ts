import type { Running } from "./main.js";

/** Fly sends SIGINT by default; Docker and most other hosts send SIGTERM. */
export const SHUTDOWN_SIGNALS = ["SIGTERM", "SIGINT"] as const;

/** Kept inside Fly's default 5 s kill timeout. */
export const SHUTDOWN_TIMEOUT_MS = 3000;

export interface ShutdownDeps {
  on(signal: (typeof SHUTDOWN_SIGNALS)[number], handler: () => void): void;
  exit(code: number): void;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/**
 * On the first shutdown signal, closes the server and exits 0 once it has closed, or after SHUTDOWN_TIMEOUT_MS if it
 * has not. Later signals are ignored.
 */
export function shutdownOnSignal(running: Pick<Running, "close">, deps: ShutdownDeps): void {
  let closing = false;
  let exited = false;
  const onSignal = (): void => {
    if (closing) return;
    closing = true;
    const exit = (): void => {
      if (exited) return;
      exited = true;
      deps.clearTimeout(timer);
      deps.exit(0);
    };
    const timer = deps.setTimeout(exit, SHUTDOWN_TIMEOUT_MS);
    running.close(exit);
  };
  for (const signal of SHUTDOWN_SIGNALS) deps.on(signal, onSignal);
}
