/** Abuse limits. Pure: no clock and no I/O; callers pass `nowMs`. */

export interface LimitsConfig {
  maxMsgsPerSec: number;
  /** Rate violations tolerated before the connection is closed (closes on the Nth). */
  maxViolations: number;
  maxMsgBytes: number;
  maxConnPerIp: number;
  /** An unstarted lobby with no activity for this long is closed. */
  idleLobbyMs: number;
  /** A room with no humans connected for this long is closed. */
  emptyRoomMs: number;
  /** Empty list allows any origin. */
  allowedOrigins: string[];
}

export const DEFAULT_LIMITS: LimitsConfig = {
  maxMsgsPerSec: 60,
  maxViolations: 3,
  maxMsgBytes: 4096,
  maxConnPerIp: 10,
  idleLobbyMs: 10 * 60_000,
  emptyRoomMs: 60_000,
  allowedOrigins: [],
};

export type RateVerdict = "ok" | "drop" | "close";

/** Fixed one-second window per connection. Over the limit: drop; the Nth violation: close. */
export class RateLimiter {
  private windowStart = Number.NEGATIVE_INFINITY;
  private count = 0;
  private violations = 0;

  constructor(private readonly maxPerSec: number, private readonly maxViolations: number) {}

  check(nowMs: number): RateVerdict {
    if (nowMs - this.windowStart >= 1000) {
      this.windowStart = nowMs;
      this.count = 0;
    }
    this.count++;
    if (this.count <= this.maxPerSec) return "ok";
    this.violations++;
    return this.violations >= this.maxViolations ? "close" : "drop";
  }
}

/** Counts open connections per IP. */
export class IpCounter {
  private counts = new Map<string, number>();

  constructor(private readonly max: number) {}

  /** False (and no count taken) when the IP is at its limit. */
  acquire(ip: string): boolean {
    const n = this.counts.get(ip) ?? 0;
    if (n >= this.max) return false;
    this.counts.set(ip, n + 1);
    return true;
  }

  release(ip: string): void {
    const n = this.counts.get(ip) ?? 0;
    if (n <= 1) this.counts.delete(ip);
    else this.counts.set(ip, n - 1);
  }

  count(ip: string): number { return this.counts.get(ip) ?? 0; }
}

/** An empty allowlist allows everything; otherwise the origin must match exactly. */
export function originAllowed(allowed: readonly string[], origin: string | undefined): boolean {
  if (allowed.length === 0) return true;
  return origin !== undefined && allowed.includes(origin);
}

/** True once `lastActivityMs` is at least `idleMs` behind `nowMs`. */
export function idleExpired(lastActivityMs: number, nowMs: number, idleMs: number): boolean {
  return nowMs - lastActivityMs >= idleMs;
}

/** Byte length of a text message as UTF-8. */
export function byteLength(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}
