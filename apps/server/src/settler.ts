/** On-chain settlement for paid rooms. Real I/O lives behind this interface. */
export interface Settler {
  openMatch(matchId: string, stakeLamports: number, players: string[]): Promise<void>;
  /** Wallets whose deposit has landed so far. */
  confirmDeposits(matchId: string): Promise<string[]>;
  settle(matchId: string, winner: string, hash: string): Promise<void>;
  refund(matchId: string): Promise<void>;
}

export type SettlerCall =
  | { op: "openMatch"; matchId: string; stakeLamports: number; players: string[] }
  | { op: "settle"; matchId: string; winner: string; hash: string }
  | { op: "refund"; matchId: string };

/** In-memory Settler for tests: records calls, deposits are set by the test. */
export class FakeSettler implements Settler {
  readonly calls: SettlerCall[] = [];
  private deposits = new Map<string, Set<string>>();

  deposit(matchId: string, wallet: string): void {
    let s = this.deposits.get(matchId);
    if (!s) this.deposits.set(matchId, (s = new Set()));
    s.add(wallet);
  }

  async openMatch(matchId: string, stakeLamports: number, players: string[]): Promise<void> {
    this.calls.push({ op: "openMatch", matchId, stakeLamports, players: [...players] });
  }
  async confirmDeposits(matchId: string): Promise<string[]> {
    return [...(this.deposits.get(matchId) ?? [])];
  }
  async settle(matchId: string, winner: string, hash: string): Promise<void> {
    this.calls.push({ op: "settle", matchId, winner, hash });
  }
  async refund(matchId: string): Promise<void> {
    this.calls.push({ op: "refund", matchId });
  }
}

export type GateState = "idle" | "waiting" | "ready" | "cancelled" | "settled";

export interface PaidRoomGateOptions {
  settler: Settler;
  matchId: string;
  stakeLamports: number;
  players: string[];
  depositTimeoutMs: number;
}

/** Pure-ish deposit gate for a paid room. Time is passed in; no clock is read. */
export class PaidRoomGate {
  private st: GateState = "idle";
  private deadline = 0;
  private settleDone = false;
  private inFlight: Promise<GateState> | null = null;

  constructor(private readonly o: PaidRoomGateOptions) {}

  get state(): GateState {
    return this.st;
  }

  async open(nowMs: number): Promise<void> {
    if (this.st !== "idle") return;
    this.st = "waiting";
    this.deadline = nowMs + this.o.depositTimeoutMs;
    await this.o.settler.openMatch(this.o.matchId, this.o.stakeLamports, this.o.players);
  }

  /** Checks deposits. All in: ready. Past the deadline with one missing: refund and cancel. */
  poll(nowMs: number): Promise<GateState> {
    // Concurrent polls share one check, so a refund can never be sent twice.
    if (this.inFlight) return this.inFlight;
    const p = this.pollOnce(nowMs).finally(() => {
      this.inFlight = null;
    });
    this.inFlight = p;
    return p;
  }

  private async pollOnce(nowMs: number): Promise<GateState> {
    if (this.st !== "waiting") return this.st;
    const got = new Set(await this.o.settler.confirmDeposits(this.o.matchId));
    if (this.o.players.every((p) => got.has(p))) {
      this.st = "ready";
    } else if (nowMs >= this.deadline) {
      this.st = "cancelled";
      await this.o.settler.refund(this.o.matchId);
    }
    return this.st;
  }

  /**
   * Settles once, for a winner who is a player. Later calls are no-ops. Returns whether it settled now.
   * If `settler.settle` rejects, the gate stays "settled" and does not retry; the
   * real (web3.js) Settler must handle retries or failure itself.
   */
  async settle(winner: string, hash: string): Promise<boolean> {
    if (this.st !== "ready" || this.settleDone) return false;
    if (!this.o.players.includes(winner)) throw new Error(`settle: ${winner} is not a player`);
    this.settleDone = true;
    this.st = "settled";
    await this.o.settler.settle(this.o.matchId, winner, hash);
    return true;
  }
}
