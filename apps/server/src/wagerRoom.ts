import type { Settler } from "./settler.js";

export const LAMPORTS_PER_SOL = 1_000_000_000n;

export interface StakeLimits {
  minLamports: bigint;
  maxLamports: bigint;
}

/** Default limits: 0.01 to 1 SOL. */
export const DEFAULT_STAKE_LIMITS: StakeLimits = {
  minLamports: LAMPORTS_PER_SOL / 100n,
  maxLamports: LAMPORTS_PER_SOL,
};

export type WagerPhase = "Open" | "Depositing" | "Ready" | "Playing" | "Settled" | "Refunded";

export interface WageredRoomOptions {
  settler: Settler;
  matchId: string;
  stakeLamports: bigint;
  limits: StakeLimits;
  /** Total seats; every seat is a paid human. 2 to 6, like the on-chain Match. */
  seats: number;
  depositTimeoutMs: number;
}

/**
 * State machine for a wagered room. Pure: no clock (callers pass `nowMs`), no I/O (all on-chain work
 * goes through the injected Settler). The Hub wiring and the web menu are not part of this module.
 */
export class WageredRoom {
  private ph: WagerPhase = "Open";
  private wallets: string[] = [];
  private paid = new Set<string>();
  private botSeats = new Set<string>();
  private deadline = 0;
  private inFlight: Promise<WagerPhase> | null = null;
  private readonly o: WageredRoomOptions;

  private constructor(o: WageredRoomOptions) {
    this.o = o;
  }

  /** Creates a room. Rejects a stake outside the limits, and invalid limits or seat counts. */
  static createWagered(o: WageredRoomOptions): WageredRoom {
    const { minLamports: min, maxLamports: max } = o.limits;
    if (min <= 0n || max < min) throw new Error("createWagered: invalid stake limits");
    if (o.stakeLamports < min) throw new Error(`createWagered: stake ${o.stakeLamports} is below the minimum ${min}`);
    if (o.stakeLamports > max) throw new Error(`createWagered: stake ${o.stakeLamports} is above the maximum ${max}`);
    if (!Number.isInteger(o.seats) || o.seats < 2 || o.seats > 6) throw new Error("createWagered: seats must be 2 to 6");
    if (!Number.isSafeInteger(Number(o.stakeLamports))) throw new Error("createWagered: stake is too large for the Settler");
    return new WageredRoom(o);
  }

  get phase(): WagerPhase { return this.ph; }
  get players(): string[] { return [...this.wallets]; }
  get paidPlayers(): string[] { return this.wallets.filter((w) => this.paid.has(w)); }
  /** Wallets whose seat is now played by a bot. */
  get botReplaced(): string[] { return [...this.botSeats]; }

  /** Adds a wallet. When the last seat fills, the match is opened on chain and deposits start. */
  async join(wallet: string, nowMs: number): Promise<void> {
    if (this.ph !== "Open") throw new Error(`join: room is ${this.ph}`);
    if (this.wallets.includes(wallet)) throw new Error("join: wallet already in the room");
    if (this.wallets.length >= this.o.seats) throw new Error("join: room is full");
    this.wallets.push(wallet);
    if (this.wallets.length < this.o.seats) return;
    this.ph = "Depositing";
    this.deadline = nowMs + this.o.depositTimeoutMs;
    await this.o.settler.openMatch(this.o.matchId, Number(this.o.stakeLamports), [...this.wallets]);
  }

  /** Checks deposits. All paid: Ready. Past the deadline with a seat unpaid: refund and Refunded. */
  confirmDeposits(nowMs: number): Promise<WagerPhase> {
    // Concurrent checks share one run, so a refund can never be sent twice.
    if (this.inFlight) return this.inFlight;
    const p = this.confirmOnce(nowMs).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = p;
    return p;
  }

  private async confirmOnce(nowMs: number): Promise<WagerPhase> {
    if (this.ph !== "Depositing") return this.ph;
    const got = new Set(await this.o.settler.confirmDeposits(this.o.matchId));
    for (const w of this.wallets) if (got.has(w)) this.paid.add(w);
    if (this.wallets.every((w) => this.paid.has(w))) {
      this.ph = "Ready";
    } else if (nowMs >= this.deadline) {
      this.ph = "Refunded";
      await this.o.settler.refund(this.o.matchId);
    }
    return this.ph;
  }

  /** Starts the match. Only when every seat is paid. */
  start(): void {
    if (this.ph !== "Ready") throw new Error(`start: room is ${this.ph}`);
    if (!this.wallets.every((w) => this.paid.has(w))) throw new Error("start: a seat is unpaid");
    this.ph = "Playing";
  }

  /**
   * A player leaves. Open: the seat is freed. Ready or Playing: the paid seat is taken over by a bot, and
   * its stake stays in the pot. Depositing: ignored, the deposit deadline decides. Returns whether it changed anything.
   */
  drop(wallet: string): boolean {
    if (!this.wallets.includes(wallet)) return false;
    if (this.ph === "Open") {
      this.wallets = this.wallets.filter((w) => w !== wallet);
      return true;
    }
    if ((this.ph === "Ready" || this.ph === "Playing") && this.paid.has(wallet) && !this.botSeats.has(wallet)) {
      this.botSeats.add(wallet);
      return true;
    }
    return false;
  }

  /**
   * Pays the pot to the match winner, once. The winner must be a paid wallet of this room; a bot never has a
   * wallet of its own, so a bot win is reported as the wallet whose seat it holds. Later calls are no-ops.
   * If `settler.settle` rejects, the room stays Settled and does not retry; the real Settler owns retries.
   */
  async settle(winner: string, hash: string): Promise<boolean> {
    if (this.ph !== "Playing") return false;
    if (!this.paid.has(winner)) throw new Error(`settle: ${winner} is not a paid player`);
    this.ph = "Settled";
    await this.o.settler.settle(this.o.matchId, winner, hash);
    return true;
  }
}
