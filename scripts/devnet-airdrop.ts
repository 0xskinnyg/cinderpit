// Pure airdrop retry logic for scripts/devnet.ts. No I/O: the runner and sleep are injected.

export const FAUCET_URL = "https://faucet.solana.com";
export const MAX_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 2000;
export const MAX_BACKOFF_MS = 30000;

export type AirdropFailureKind = "rate_limited" | "other";

export type PlanAirdrop =
  | { retry: true; delayMs: number; kind: AirdropFailureKind; message: string }
  | { retry: false; kind: AirdropFailureKind; message: string };

export function isRateLimited(error: string): boolean {
  return /429|rate.?limit|too many requests|airdrop limit|faucet has run dry|limit reached/i.test(error);
}

/** Decide what to do after failed attempt number `attempt` (1-based). */
export function planAirdrop(attempt: number, error: string, maxAttempts: number = MAX_ATTEMPTS): PlanAirdrop {
  const kind: AirdropFailureKind = isRateLimited(error) ? "rate_limited" : "other";
  const delayMs = Math.min(BASE_BACKOFF_MS * 2 ** Math.max(0, attempt - 1), MAX_BACKOFF_MS);
  if (attempt < maxAttempts) {
    const why = kind === "rate_limited" ? "rate limited by the devnet faucet" : `airdrop failed (${error})`;
    return { retry: true, delayMs, kind, message: `Attempt ${attempt}/${maxAttempts}: ${why}; retrying in ${delayMs / 1000}s.` };
  }
  const advice =
    kind === "rate_limited"
      ? `Devnet airdrop is rate limited. Try the faucet site ${FAUCET_URL} (send test SOL to the authority address), or wait a while and run the script again.`
      : `Devnet airdrop failed after ${maxAttempts} attempts (${error}). Wait and retry, or use the faucet site ${FAUCET_URL}.`;
  return { retry: false, kind, message: advice };
}

export type AirdropAttempt = { ok: true } | { ok: false; error: string };

export type AirdropDeps = {
  /** Requests one airdrop. Must not throw; report failures as { ok: false }. */
  request(): Promise<AirdropAttempt>;
  sleep(ms: number): Promise<void>;
  log(line: string): void;
};

export type AirdropOutcome = { funded: true; attempts: number } | { funded: false; attempts: number; kind: AirdropFailureKind };

/** Never throws on rate limit or give-up: prints advice and returns funded: false. */
export async function runAirdrop(deps: AirdropDeps, maxAttempts: number = MAX_ATTEMPTS): Promise<AirdropOutcome> {
  for (let attempt = 1; ; attempt++) {
    const r = await deps.request();
    if (r.ok) return { funded: true, attempts: attempt };
    const plan = planAirdrop(attempt, r.error, maxAttempts);
    deps.log(plan.message);
    if (!plan.retry) return { funded: false, attempts: attempt, kind: plan.kind };
    await deps.sleep(plan.delayMs);
  }
}
