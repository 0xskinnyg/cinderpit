import { BET_PRESET_LAMPORTS } from "@cinderpit/protocol";
import { describe, expect, it } from "vitest";
import {
  balanceReader,
  buildMatchStepDeps,
  checkPayout,
  expectedWinnerDelta,
  makeWebSocketBots,
  notImplemented,
  playWagerMatch,
  prepareLocalnet,
  requireLocalnet,
  runMatchStep,
  waitForHealth,
  type BotSocket,
  type MatchBot,
  type MatchStepDeps,
  type Runner,
  type RunResult,
  type WagerMatchDeps,
} from "../scripts/e2e-lib.js";

describe("expectedWinnerDelta", () => {
  it("is pot minus fee", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 250n)).toEqual({ ok: true, delta: 1_950_000n });
  });
  it("fee 0 pays the whole pot", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 0n)).toEqual({ ok: true, delta: 2_000_000n });
  });
  it("fee 500 bps takes 5%", () => {
    expect(expectedWinnerDelta(1_000_000n, 2, 500n)).toEqual({ ok: true, delta: 1_900_000n });
  });
  it("reports bad input", () => {
    expect(expectedWinnerDelta(1n, 0, 0n).ok).toBe(false);
  });
});

describe("checkPayout", () => {
  it("accepts an exact rise", () => {
    expect(checkPayout(10n, 1_950_010n, 1_950_000n)).toEqual({ ok: true, delta: 1_950_000n });
  });
  it("rejects off by one in both directions", () => {
    expect(checkPayout(10n, 1_950_011n, 1_950_000n).ok).toBe(false);
    expect(checkPayout(10n, 1_950_009n, 1_950_000n).ok).toBe(false);
  });
});

describe("requireLocalnet", () => {
  it("allows localnet", () => expect(() => requireLocalnet("localnet")).not.toThrow());
  it("refuses other clusters and garbage", () => {
    for (const c of ["devnet", "testnet", "mainnet-beta", "Localnet", ""]) {
      expect(() => requireLocalnet(c)).toThrow();
    }
  });
});

function fakeRunner(failOn?: (cmd: string, args: string[]) => boolean, readyAfter = 0) {
  const calls: string[] = [];
  let stopped = 0;
  let versionCalls = 0;
  const runner: Runner = {
    async run(cmd, args): Promise<RunResult> {
      calls.push([cmd, ...args].join(" "));
      let bad = failOn?.(cmd, args) ?? false;
      if (args[0] === "cluster-version") bad = versionCalls++ < readyAfter;
      return { code: bad ? 1 : 0, stdout: "", stderr: bad ? "boom" : "" };
    },
    start(cmd, args) {
      calls.push(`start ${cmd} ${args.join(" ")}`);
      return { stop: async () => void stopped++ };
    },
  };
  return { runner, calls, stopped: () => stopped };
}

const base = { chainDir: "/c", ledgerDir: "/l", soPath: "/c/p.so", wallets: ["A", "B", "C"], airdropSol: 5, sleep: async () => {} };

describe("prepareLocalnet", () => {
  it("builds, starts, waits, airdrops to every wallet", async () => {
    const f = fakeRunner(undefined, 2);
    await prepareLocalnet({ ...base, runner: f.runner });
    expect(f.calls[0]).toBe("cargo build-sbf");
    expect(f.calls[1]).toContain("start solana-test-validator --reset");
    expect(f.calls[1]).toContain("--bpf-program");
    expect(f.calls.filter((c) => c.startsWith("solana airdrop"))).toHaveLength(3);
    expect(f.stopped()).toBe(0);
  });
  it("fails on build error without starting a validator", async () => {
    const f = fakeRunner((c) => c === "cargo");
    await expect(prepareLocalnet({ ...base, runner: f.runner })).rejects.toThrow("build-sbf");
    expect(f.calls.some((c) => c.startsWith("start"))).toBe(false);
  });
  it("stops the validator when it never becomes ready", async () => {
    const f = fakeRunner(undefined, 1000);
    await expect(prepareLocalnet({ ...base, runner: f.runner, maxReadyChecks: 3 })).rejects.toThrow("ready");
    expect(f.stopped()).toBe(1);
  });
  it("stops the validator when an airdrop fails", async () => {
    const f = fakeRunner((_c, a) => a[0] === "airdrop");
    await expect(prepareLocalnet({ ...base, runner: f.runner })).rejects.toThrow("airdrop");
    expect(f.stopped()).toBe(1);
  });
});

function matchDeps(balances: Record<string, bigint | null>[], over: Partial<MatchStepDeps> = {}) {
  // balances[0] is read at join, balances[1] after settle.
  let phase = 0;
  const log: string[] = [];
  const deps: MatchStepDeps = {
    async startServer() {
      log.push("start");
      return { stop: async () => void log.push("stop") };
    },
    async playMatch(onJoined) {
      await onJoined();
      phase = 1;
      return { winner: "A" };
    },
    async getBalance(a) {
      return balances[phase]![a] ?? null;
    },
    stake: 1_000_000n,
    players: ["A", "B"],
    feeBps: 250n,
    ...over,
  };
  return { deps, log };
}

describe("runMatchStep", () => {
  it("passes when the winner rises by pot minus fee", async () => {
    const { deps, log } = matchDeps([{ A: 100n, B: 100n }, { A: 1_950_100n, B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(true);
    expect(log).toEqual(["start", "stop"]);
  });
  it("fails on a wrong winner delta and names it", async () => {
    const { deps } = matchDeps([{ A: 100n, B: 100n }, { A: 2_000_100n, B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("expected 1950000");
  });
  it("fails when a balance is missing after settle", async () => {
    const { deps, log } = matchDeps([{ A: 100n, B: 100n }, { B: 100n }]);
    const r = await runMatchStep(deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("missing");
    expect(log).toContain("stop");
  });
  it("fails when a balance is missing at join", async () => {
    const { deps } = matchDeps([{ A: 100n }, { A: 1_950_100n }]);
    expect((await runMatchStep(deps)).ok).toBe(false);
  });
  it("fails on bad parameters, a stranger winner, and a thrown error", async () => {
    const b = [{ A: 1n, B: 1n }, { A: 1n, B: 1n }];
    expect((await runMatchStep(matchDeps(b, { players: [] }).deps)).ok).toBe(false);
    expect((await runMatchStep(matchDeps(b, { playMatch: async (j) => (await j(), { winner: "Z" }) }).deps)).ok).toBe(false);
    const t = matchDeps(b, { playMatch: async () => { throw new Error("boom"); } });
    const r = await runMatchStep(t.deps);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("boom");
    expect(t.log).toContain("stop");
  });
});

type Op = "join" | "deposit" | "result" | "release" | "settle" | "onJoined";

/** `fail` throws from that operation, `hang` never resolves it. Bot operations are keyed like "join:B". */
function wagerFakes(o: { fail?: string; hang?: string; winners?: string[]; addresses?: string[] } = {}) {
  const log: string[] = [];
  let fire: (() => void) | undefined;
  let cancelled = 0;
  const op = async (name: Op, who?: string): Promise<void> => {
    const key = who ? `${name}:${who}` : name;
    log.push(key);
    if (o.fail === key) throw new Error("boom");
    if (o.hang === key) {
      // Fire the match timeout once everything else has had its turn.
      queueMicrotask(() => fire!());
      await new Promise<never>(() => {});
    }
  };
  const bots: MatchBot[] = (o.addresses ?? ["A", "B"]).map((address, i) => ({
    address,
    join: () => op("join", address),
    confirmDeposit: () => op("deposit", address),
    result: async () => {
      await op("result", address);
      return { winner: o.winners?.[i] ?? "A" };
    },
    close: async () => void log.push(`close:${address}`),
  }));
  const deps: WagerMatchDeps = {
    bots,
    release: () => op("release"),
    confirmSettlement: (w) => op("settle", w),
    setTimer(fn) {
      fire = fn;
      return () => void cancelled++;
    },
    timeoutMs: 5000,
  };
  const onJoined = () => op("onJoined");
  const closed = () => log.filter((l) => l.startsWith("close:"));
  return { deps, log, onJoined, closed, cancelled: () => cancelled };
}

describe("playWagerMatch", () => {
  it("joins, confirms, snapshots, releases, then settles", async () => {
    const f = wagerFakes();
    expect(await playWagerMatch(f.deps, f.onJoined)).toEqual({ winner: "A" });
    expect(f.log).toEqual([
      "join:A", "join:B", "deposit:A", "deposit:B", "onJoined",
      "result:A", "result:B", "release", "settle:A", "close:A", "close:B",
    ]);
    expect(f.cancelled()).toBe(1);
  });

  it("does not release until onJoined resolves", async () => {
    const f = wagerFakes();
    let resolve!: () => void;
    let called!: () => void;
    const entered = new Promise<void>((r) => (called = r));
    const done = playWagerMatch(f.deps, () => {
      called();
      return new Promise<void>((r) => (resolve = r));
    });
    await entered;
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(f.log).not.toContain("release");
    resolve();
    await done;
    expect(f.log).toContain("release");
  });

  it.each([[["A"]], [["A", "B", "C"]]])("refuses player list %j", async (addresses) => {
    const f = wagerFakes({ addresses });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow("needs 2 players");
    expect(f.log).toEqual(addresses.map((a) => `close:${a}`));
  });

  it("refuses duplicate addresses", async () => {
    const f = wagerFakes({ addresses: ["A", "A"] });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow("duplicate player address A");
    expect(f.log).toEqual(["close:A", "close:A"]);
  });

  it.each([
    ["join:B", "join of B failed: boom", "deposit:A"],
    ["deposit:B", "deposit of B failed: boom", "onJoined"],
    ["onJoined", "join snapshot failed: boom", "release"],
    ["release", "match release failed: boom", "settle:A"],
    ["result:B", "result for B failed: boom", "settle:A"],
    ["settle:A", "settlement failed: boom", undefined],
  ])("stops and closes both bots when %s fails", async (fail, message, never) => {
    const f = wagerFakes({ fail });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow(message);
    if (never) expect(f.log).not.toContain(never);
    expect(f.closed()).toEqual(["close:A", "close:B"]);
  });

  it.each([
    ["join:B", "deposit:A"],
    ["deposit:B", "onJoined"],
    ["onJoined", "release"],
    ["release", "settle:A"],
    ["result:B", "settle:A"],
    ["settle:A", undefined],
  ])("times out when %s hangs", async (hang, never) => {
    const f = wagerFakes({ hang });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow("timed out after 5000 ms");
    if (never) expect(f.log).not.toContain(never);
    expect(f.closed()).toEqual(["close:A", "close:B"]);
    expect(f.cancelled()).toBe(1);
  });

  it("rejects bots that disagree on the winner", async () => {
    const f = wagerFakes({ winners: ["A", "B"] });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow("different winners: A, B");
    expect(f.log.some((l) => l.startsWith("settle"))).toBe(false);
    expect(f.closed()).toHaveLength(2);
  });

  it("rejects a winner who is not a player", async () => {
    const f = wagerFakes({ winners: ["Z", "Z"] });
    await expect(playWagerMatch(f.deps, f.onJoined)).rejects.toThrow("winner Z is not a player");
    expect(f.log).not.toContain("settle:Z");
    expect(f.closed()).toHaveLength(2);
  });

  it("closes the other bot and keeps the result when one close fails", async () => {
    const f = wagerFakes();
    f.deps.bots[0]!.close = () => {
      throw new Error("close failed");
    };
    expect(await playWagerMatch(f.deps, f.onJoined)).toEqual({ winner: "A" });
    expect(f.closed()).toEqual(["close:B"]);
  });

  it("gives runMatchStep a passing payout", async () => {
    const f = wagerFakes();
    // The winner is paid only once the settlement is confirmed.
    const { deps } = matchDeps([], {
      playMatch: (onJoined) => playWagerMatch(f.deps, onJoined),
      getBalance: async () => (f.log.includes("settle:A") ? 1_950_100n : 100n),
    });
    expect(await runMatchStep(deps)).toEqual({ ok: true, message: "winner A balance rose by 1950000" });
  });
});

describe("balanceReader", () => {
  it("returns the balance as a bigint", async () => {
    const read = balanceReader({ getBalance: async () => 42, accountExists: async () => true });
    expect(await read("A")).toBe(42n);
  });
  it("returns null for a missing account", async () => {
    const read = balanceReader({ getBalance: async () => 0, accountExists: async () => false });
    expect(await read("A")).toBeNull();
  });
});

describe("waitForHealth", () => {
  it("retries until the server answers", async () => {
    let n = 0;
    const sleeps: number[] = [];
    await waitForHealth(async () => ++n >= 3, "u", async (ms) => void sleeps.push(ms));
    expect(n).toBe(3);
    expect(sleeps).toHaveLength(2);
  });
  it("treats a throwing fetch as not ready, then gives up", async () => {
    await expect(
      waitForHealth(async () => { throw new Error("refused"); }, "http://x", async () => {}, 3),
    ).rejects.toThrow("server did not become healthy at http://x");
  });
});

describe("buildMatchStepDeps", () => {
  it("plays through playWagerMatch with bots made for the players, and the payout check runs", async () => {
    const f = wagerFakes();
    const made: string[][] = [];
    const bal = new Map<string, bigint>([["A", 1_000n], ["B", 1_000n]]);
    const d = buildMatchStepDeps({
      startServer: async () => ({ stop: async () => {} }),
      makeBots: (players) => {
        made.push(players);
        return f.deps.bots;
      },
      wager: { release: f.deps.release, confirmSettlement: async (w) => { await f.deps.confirmSettlement(w); bal.set(w, 1_000n + 1_950_000n); }, setTimer: f.deps.setTimer, timeoutMs: 5000 },
      getBalance: async (a) => bal.get(a) ?? null,
      stake: 1_000_000n,
      players: ["A", "B"],
      feeBps: 250n,
    });
    expect(await runMatchStep(d)).toEqual({ ok: true, message: "winner A balance rose by 1950000" });
    expect(made).toEqual([["A", "B"]]);
  });

  it("fails with the mismatch when the winner is paid the wrong amount", async () => {
    const f = wagerFakes();
    const bal = new Map<string, bigint>([["A", 1_000n], ["B", 1_000n]]);
    const d = buildMatchStepDeps({
      startServer: async () => ({ stop: async () => {} }),
      makeBots: () => f.deps.bots,
      wager: { ...f.deps, confirmSettlement: async (w) => { bal.set(w, 1_000n + 1_000n); } },
      getBalance: async (a) => bal.get(a) ?? null,
      stake: 1_000_000n,
      players: ["A", "B"],
      feeBps: 250n,
    });
    const r = await runMatchStep(d);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("expected 1950000");
  });

  it("fails when a balance is missing", async () => {
    const f = wagerFakes();
    const d = buildMatchStepDeps({
      startServer: async () => ({ stop: async () => {} }),
      makeBots: () => f.deps.bots,
      wager: f.deps,
      getBalance: async () => null,
      stake: 1_000_000n,
      players: ["A", "B"],
      feeBps: 250n,
    });
    const r = await runMatchStep(d);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("balance missing");
  });
});

describe("notImplemented match parts", () => {
  it("fails the match step, names the missing part and stops the server", async () => {
    const log: string[] = [];
    const missing = notImplemented("no wager rooms");
    const d = buildMatchStepDeps({
      startServer: async () => ({ stop: async () => void log.push("stop") }),
      makeBots: missing,
      wager: { release: missing, confirmSettlement: missing, setTimer: () => () => {}, timeoutMs: 1000 },
      getBalance: async () => 1n,
      stake: 1_000_000n,
      players: ["A", "B"],
      feeBps: 250n,
    });
    const r = await runMatchStep(d);
    expect(r.ok).toBe(false);
    expect(r.message).toContain("match step not implemented: no wager rooms");
    expect(log).toEqual(["stop"]);
  });
});

const BET = BET_PRESET_LAMPORTS[0];

/** A fake Hub: answers hello, quickplay and bet like the real one, and ends the match once both have bet. */
function fakeHub(opts: { silent?: boolean; winnerId?: number } = {}) {
  const sent: Array<{ who: number; msg: Record<string, unknown> }> = [];
  const sockets: Array<BotSocket & { closed: boolean; reply(m: object): void }> = [];
  const timers: Array<{ fn: () => void; ms: number; live: boolean }> = [];
  const bets: Array<{ playerId: number; color: number; amountLamports: string; shareBps: number }> = [];
  const names: string[] = [];
  const openSocket = (): BotSocket => {
    const who = sockets.length;
    const sock = {
      closed: false,
      onopen: null as (() => void) | null,
      onmessage: null as ((t: string) => void) | null,
      onclose: null as (() => void) | null,
      reply(m: object) { sock.onmessage?.(JSON.stringify(m)); },
      close() { sock.closed = true; },
      send(text: string) {
        const msg = JSON.parse(text) as Record<string, unknown>;
        sent.push({ who, msg });
        if (opts.silent) return;
        if (msg.type === "hello") {
          names[who] = msg.name as string;
          sock.reply({ type: "welcome", id: who + 1, token: "t" });
        } else if (msg.type === "quickplay") {
          sock.reply({ type: "lobby", code: "Q", players: [], host: 1, bots: 0 });
        } else if (msg.type === "bet") {
          bets.push({ playerId: who + 1, color: who, amountLamports: msg.amountLamports as string, shareBps: 5000 });
          if (bets.length === 2) {
            for (const s of sockets) {
              s.reply({ type: "bets", entries: bets, poolLamports: "200000000" });
              s.reply({ type: "start", seed: 1, cfg: {}, players: names.map((name, i) => ({ id: i + 1, name })) });
              s.reply({ type: "end", winner: opts.winnerId ?? 1 });
            }
          }
        }
      },
    };
    sockets.push(sock);
    queueMicrotask(() => sock.onopen?.());
    return sock;
  };
  const setTimer = (fn: () => void, ms: number) => {
    const t = { fn, ms, live: true };
    timers.push(t);
    return () => { t.live = false; };
  };
  return { sent, sockets, timers, openSocket, setTimer };
}

describe("makeWebSocketBots", () => {
  it("refuses a bet that is not a preset", () => {
    const h = fakeHub();
    expect(() => makeWebSocketBots({ openSocket: h.openSocket, setTimer: h.setTimer, waitMs: 1000, betLamports: "123" })).toThrow(/not a preset/);
  });

  function build(h: ReturnType<typeof fakeHub>, bal: Map<string, bigint>, payout: bigint) {
    const makeBots = makeWebSocketBots({ openSocket: h.openSocket, setTimer: h.setTimer, waitMs: 1000, betLamports: BET });
    return buildMatchStepDeps({
      startServer: async () => ({ stop: async () => {} }),
      makeBots,
      wager: {
        release: async () => {},
        confirmSettlement: async (w) => { bal.set(w, (bal.get(w) ?? 0n) + payout); },
        setTimer: h.setTimer,
        timeoutMs: 5000,
      },
      getBalance: async (a) => bal.get(a) ?? null,
      stake: 1_000_000n,
      players: ["A", "B"],
      feeBps: 250n,
    });
  }

  it("joins with preset bets, and a matching payout passes", async () => {
    const h = fakeHub();
    const bal = new Map<string, bigint>([["A", 5_000n], ["B", 5_000n]]);
    const r = await runMatchStep(build(h, bal, 1_950_000n));
    expect(r).toEqual({ ok: true, message: "winner A balance rose by 1950000" });
    expect(h.sent.filter((s) => s.msg.type === "hello").map((s) => s.msg.name)).toEqual(["A", "B"]);
    expect(h.sent.filter((s) => s.msg.type === "bet").map((s) => s.msg.amountLamports)).toEqual([BET, BET]);
    expect(h.sockets.every((s) => s.closed)).toBe(true);
  });

  it("fails on a wrong winner delta and names it", async () => {
    const h = fakeHub();
    const bal = new Map<string, bigint>([["A", 5_000n], ["B", 5_000n]]);
    const r = await runMatchStep(build(h, bal, 1_900_000n));
    expect(r).toEqual({ ok: false, message: "winner balance rose by 1900000, expected 1950000" });
  });

  it("fails when a balance is missing", async () => {
    const h = fakeHub();
    const bal = new Map<string, bigint>([["A", 5_000n]]);
    const r = await runMatchStep(build(h, bal, 1_950_000n));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("balance missing for B");
  });

  it("fails when the winner id is not in the roster", async () => {
    const h = fakeHub({ winnerId: 9 });
    const bal = new Map<string, bigint>([["A", 5_000n], ["B", 5_000n]]);
    const r = await runMatchStep(build(h, bal, 1_950_000n));
    expect(r.ok).toBe(false);
    expect(r.message).toContain("winner id 9 is not in the start roster");
  });

  it("times out when the server never answers, and closes the sockets", async () => {
    const h = fakeHub({ silent: true });
    const bal = new Map<string, bigint>([["A", 5_000n], ["B", 5_000n]]);
    const p = runMatchStep(build(h, bal, 0n));
    await new Promise((r) => setTimeout(r, 0));
    for (const t of h.timers) if (t.live && t.ms === 1000) t.fn();
    const r = await p;
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/no welcome within 1000 ms/);
    expect(h.sockets.every((s) => s.closed)).toBe(true);
  });

  it("fails when the socket closes mid match", async () => {
    const h = fakeHub({ silent: true });
    const bal = new Map<string, bigint>([["A", 5_000n], ["B", 5_000n]]);
    const p = runMatchStep(build(h, bal, 0n));
    await new Promise((r) => setTimeout(r, 0));
    h.sockets[0]!.onclose?.();
    const r = await p;
    expect(r.ok).toBe(false);
    expect(r.message).toContain("closed");
  });
});
