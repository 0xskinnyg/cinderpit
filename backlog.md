# Cinderpit backlog

Roboto reads this file, in order, to decide what to build next. One task per line:
`- [ ]` open, `- [x]` done, `- [!]` needs a person. `(after: X)` waits for task X.
The executor never edits this file. Add tasks in your own commit; the order is the priority.

Rules for every task: follow CLAUDE.md, one concern per commit, `pnpm typecheck && pnpm test && pnpm build`
must pass, every guard has a test, no real network in tests (loopback 127.0.0.1 is allowed in `apps/server` only).

## Priority now: online PvP in production (SPEC section 7)

- [ ] ASK-2 Error: [STATIC_BUILD_NO_OUT_DIR] No Output Directory named dist found after the Build completed. Configure the Output Directory in your Project Settings. Alternatively, configure vercel.json#outputDirectory.
- [ ] ASK-1 Im deploying Cinderpit to vercel as we speak, so no need to configure from the CLI or wait for human action.
- [x] O1 `packages/protocol`: the wire messages
  New workspace package `@cinderpit/protocol` (no I/O). zod schemas and inferred types for client to server
  `hello {name, token?}`, `create`, `join {code}`, `quickplay`, `ready`, `input {seq, move?, cast?}`, `ping {t}`,
  and server to client `welcome {id, token}`, `lobby {code, players[], host}`, `start {seed, cfg, players[]}`,
  `snap {tick, ack, warlocks[], missiles[], zones[], arena}`, `events {tick, events[]}`, `end {winner}`,
  `pong {t}`, `error {code, message}`. Export `encode(msg)` and `decode(text)` that returns a typed result or a
  typed error (never throws), with a hard size limit of 4 KB per message. Test: round trip for every message,
  rejection of unknown types, bad numbers (NaN, Infinity), oversize and non-JSON input.
- [x] O2 Snapshots from the sim (after: O1)
  In `packages/sim` add `snapshot(game)` returning the minimum state clients need (positions, velocities, hp,
  cooldowns, shield, stun, missiles, zones, arena radius, phase, scores) and `applySnapshot(game, snap)` that
  makes a client-side Game match it. Numbers are rounded to 3 decimals. Test: snapshot then apply on a fresh
  game gives equal render state; snapshot size for 6 warlocks and 20 missiles stays under 2 KB as JSON.
- [x] O3 `Room`: the server's game loop, pure (after: O1, O2)
  In new `apps/server` (workspace `@cinderpit/server`) add a pure `Room` class: players join and leave, a host
  starts, bots fill empty seats, `advance(nowMs)` runs the sim at a fixed 30 Hz catching up at most 5 ticks per
  call, inputs are queued per player and applied on the next tick. Output is a list of messages per player (no
  sockets inside). Validate every input: finite numbers, move target within 40 tiles of the arena centre, one
  cast per tick, unknown spell ignored. Test with a fake clock and fake players: determinism for the same
  inputs, catch-up cap, invalid input is dropped and counted, bots take over a leaving player.
- [x] O4 WebSocket server (after: O3)
  `apps/server/src/main.ts`: Node `ws` server. `PORT`, `MAX_ROOMS`, `ALLOWED_ORIGINS` come from the environment
  (parse and validate with zod, fail fast with a clear message). Room codes are 5 letters from an alphabet
  without lookalikes. `GET /healthz` returns 200 `{ok:true, rooms, players}`. Handle SIGTERM by telling clients
  and closing cleanly. Keep sockets out of `Room`: write a small `Hub` that maps sockets to Room calls.
  Test the Hub with fake sockets; add one loopback test that starts the server on port 0 and plays a full
  2-player bot-assisted round with real `ws` clients.
- [x] O5 Quick play queue (after: O3)
  Pure `Matchmaker`: players wait in a queue; when 4 are waiting, or the oldest has waited 8 s with 2+ waiting,
  a room is formed and bots fill to 4. Test the timing with a fake clock, including a player leaving the queue.
- [x] O6 Client net layer (after: O1)
  `apps/web/src/net.ts` with the transport behind an interface (so tests use a fake): connect, send inputs with
  a sequence number, reconnect with backoff (0.5 s doubling to 8 s) keeping the same token, measure ping.
  Pure `SnapshotBuffer` that interpolates remote warlocks and missiles 100 ms behind the newest snapshot, and
  extrapolates at most 250 ms. Test the buffer and the reconnect schedule.
- [x] O7 Prediction for your own warlock (after: O6, O2)
  The client predicts its own movement and blink using the shared sim step, keeps unacknowledged inputs by `seq`,
  and on each snapshot rewinds to the server state and replays them. Pure module, tested: no drift when the
  server agrees, a smooth correction (over 100 ms) when it disagrees by under 1 tile, a snap when by more.
- [x] O8 Online menu and match flow in the web client (after: O6, O4)
  Menu gets Play Online: Quick Play, Create Room (shows the code), Join by code, name entry stored in
  localStorage. Lobby screen lists players, host presses Start, everyone sees the countdown. HUD shows ping and
  a "reconnecting" banner. Server URL comes from `VITE_SERVER_URL`, defaulting to the page's own host with
  `wss:` when served over https. Single-player vs bots keeps working offline.
## Priority now (2): on-chain PvP on Solana (SPEC section 7.4)

Use only a local validator, devnet or testnet and airdropped test SOL. Never mainnet. Never commit a keypair.
Learn Solana from official docs as you go and write what you learn into `docs/SOLANA.md`. Tests never touch a network.

- [x] C1 `packages/chain`: pure TypeScript core
  New workspace package `@cinderpit/chain` (no I/O, `@solana/web3.js` 1.x types only). Cluster allowlist
  `parseCluster(text)` accepting only `localnet`, `devnet`, `testnet` (mainnet-beta and anything else is a typed
  error). `potAndFee(stake, players, feeBps)` in `bigint`, fee capped at 500 bps, `pot = payout + fee` always.
  `matchAddress(programId, matchId)` PDA. Test: every cluster string, rejection of mainnet, fee rounding, the
  conservation property for many stakes and player counts.
- [x] C2 Plan and docs: `docs/SOLANA.md` (after: C1)
  Write the runbook: tools to install (Rust, Solana CLI, Anchor), how to start `solana-test-validator`, how to
  airdrop, how to switch clusters, the account layout and instruction list from SPEC 7.4, and what is tested where.
  Also add `scripts/check-chain.mjs`: when `apps/chain/Cargo.toml` exists it runs `cargo test` there and fails if
  cargo is missing; when the folder does not exist it prints a line and exits 0. Test the script's decisions with
  a fake runner. A person adds it to `roboto.toml` checks (the file is protected); say so in your notes.
- [x] C3 Anchor program `apps/chain` (after: C1)
  The program from SPEC 7.4 with all instructions and invariants. Rust unit and in-process tests (litesvm or
  program-test) for each invariant: wrong stake, double join, non-member winner, double settle, settle by a
  non-authority, refund before and after the deadline, lamport conservation, leave before and after lock.
  No guard without a test. Needs files outside `src` and `test` (Cargo.toml, Anchor.toml): if the guard
  blocks that, stop and say exactly which files you need.
- [x] C4 Instruction builders and decoders in `packages/chain` (after: C3)
  Build every instruction and decode `Config` and `Match` accounts, matching the program's IDL byte for byte.
  Test with fixture bytes produced by the program tests (commit them under `packages/chain/test/fixtures`).
- [x] C5 `Settler` in the server (after: C4, O3)
  In `apps/server` a `Settler` interface: `openMatch`, `confirmDeposits`, `settle(winner, hash)`, `refund`. A fake
  for tests and a web3.js implementation. The match result hash is a sha256 of the seed, config and inputs.
  The authority key comes from `SETTLE_KEYPAIR_PATH`, validated at start. Test with the fake: paid room waits for
  all deposits, a missing deposit cancels and refunds, settle is called once with the right winner, the hash
  matches a replayed match (use O12 when done).
- [x] C6 Wallet sign-in (after: C1, O4)
  Server sends a nonce, the client signs it (ed25519), the server verifies with `tweetnacl` and binds the session
  token to the public key. Nonces are single use and expire after 60 s. Add the messages to `packages/protocol`.
  Test replayed, expired and wrong-key signatures.
- [x] C7 Wagered rooms in the room flow (after: C5, C6, O8)
  Create Wagered Room with a stake (limits from env, default 0.01 to 1 SOL on devnet), join, deposit, start only
  when all seats are paid. A dropped paid player is replaced by a bot and the pot still goes to the winner of the
  match. Test the state machine with the fake Settler and a fake clock.
- [x] C8 Web wallet (after: C4, O8)
  Wallet Standard adapter, a built-in dev wallet (keypair in localStorage, devnet only, with an Airdrop button),
  `VITE_SOLANA_CLUSTER` defaulting to `localnet`. Menu: Wagered Room with stake, deposit status, explorer link.
  The dev wallet refuses to exist on any cluster other than localnet, devnet or testnet. Test the pure parts.
- [x] C9 Local end to end script (after: C7, C8)
  `apps/chain/scripts/e2e-local.ts`: starts `solana-test-validator`, deploys the program, airdrops three
  wallets, runs a 2-player wagered match against the loopback server with bot-driven clients, and checks the
  winner's balance rose by pot minus fee. Not part of `pnpm test`. Document the command in `docs/SOLANA.md`.
- [!] C10 Devnet runbook and first devnet match (after: C9)
  Roboto: it was not approved after 3 rounds. Last feedback: Nothing changed: the branch has no commits. Make the change and commit it. (branch roboto/c10-devnet-runbook-and-first-devnet-match-11290136)
  A `scripts/devnet.ts` that deploys to devnet with the person's CLI keypair, funds the authority by airdrop (with
  retry and rate-limit messages), and prints the program id. Add the devnet steps and the verified program id to
  `docs/SOLANA.md`. If the airdrop is rate limited, say what to try (the faucet site, waiting) instead of failing.

## Online hardening and deploy (SPEC section 7.2 and 7.3)

- [!] O9 Reconnect and disconnects (after: O4, O6)
  Roboto: the reviewer blocked it: - I ran the checks myself: `pnpm typecheck`, `pnpm test` (310 tests) and `pnpm build` all pass. - The plan assumes O4 delivered a `Hub` in `apps/server/src/hub.ts`. `apps/server/src` has no `hub.ts`, no WebSocket code and no `hello` handling (`grep` for "WebSocket|hello" finds nothing). `backlog.md:32` marks O4 as done anyway. - This contradicts the plan's premise and the backlog. Because of it, the task's core behaviour is not delivered in the running system. That behaviour is that a dropped socket keeps the seat, and the same token reconnects into it and gets a fresh snapshot. The plan's steps 4–5 and `hub.test.ts` were not built. - The plan said to build a token-to-seat map inside `Hub` if one was missing. It did not cover the case where `Hub` itself is missing, so the executor was right to stop rather than invent a whole server. - `apps/server/src/room.ts:76` still sends `welcome` with `token: ""`. The reconnect token is never issued to a client, so the Room-level `reconnect` can't be used end to end yet. - The `Room` code itself looks correct, and I found no bug in it: - `disconnect` and `reconnect` follow the spec. - Expiry runs in both `advance` and `reconnect`. - Reconnecting at exactly 30 s is rejected. - A second disconnect keeps the first time. - A wrong or empty token is refused. - A bot keeps the warlock after expiry. - The tests use a fake clock and cover the listed cases. - Minor: `expireAway` (`room.ts:~120`) removes the member without reassigning `hostId`. This only matters after start, so it is harmless for now. - Minor: after start, `leave` still gives no bot takeover. This is pre-existing and unchanged. The plan said "bots take over a leaving player" from O3 must stay correct, so a human should confirm that claim. - The executor correctly left out the Co-Authored-By trailer, per CLAUDE.md. (branch roboto/o9-reconnect-and-disconnects-11291501)
  A dropped player keeps the seat for 30 s (same token reconnects into it, receiving a fresh snapshot); while
  away a bot controls the warlock. After 30 s the seat is permanently bot-controlled. Test with a fake clock.
- [ ] O10 Abuse protection (after: O4)
  Per-connection limits: 60 messages per second (drop, then close after 3 violations), 4 KB message size, 10
  connections per IP, origin allowlist, idle lobbies closed after 10 minutes, rooms with no humans closed after
  1 minute. All limits configurable through the environment. Test each limit with fake sockets and a fake clock.
- [ ] O11 Serve the game and package for production (after: O4)
  The server also serves `apps/web/dist` (index.html, assets) with correct content types and caching headers
  (immutable for hashed assets). Add a multi-stage `Dockerfile` (build with pnpm, run as a non-root user, only
  production dependencies), `.dockerignore`, a `fly.toml` with a health check on `/healthz`, and `docs/DEPLOY.md`
  (Fly.io and any VPS with Caddy for TLS; environment variables; how to roll back). Structured JSON logs (one line per event:
  room created, match ended, limit hit) and `GET /metrics` with plain-text counters (rooms, players, ticks,
  dropped messages). Test the static handler's path handling, including `../` traversal attempts.
- [x] O12 Match records and replay (after: O3)
  The server writes `{seed, cfg, players, inputs per tick}` for each finished match as one JSON line to a file
  chosen by `REPLAY_DIR` (optional). `packages/sim` gets `replay(record)` that re-runs the match and returns the
  final state. Test that replaying a recorded bot match gives the identical final state.
- [ ] O13 Latency and load check (after: O4)
  A script `apps/server/scripts/load.ts` that starts the server on loopback and runs N=20 rooms of 4 bot clients
  for 60 s, then prints tick-time p50/p99, bytes per second per player and dropped inputs. Add the measured
  numbers to `docs/DEPLOY.md` as the capacity guideline. The script is not part of `pnpm test`.

- [x] D1 CI on every push (after: O1)
  Add `.github/workflows/ci.yml`: on push and pull request, Node 22, pnpm, `pnpm install --frozen-lockfile`,
  `pnpm typecheck`, `pnpm test`, `pnpm build`. Cache the pnpm store. No secrets, no deploy step: Vercel's GitHub
  integration deploys the web client, and the server deploy is O11.

## After online

- [ ] G1 Between-round shop with gold and items (armour, boots, ring)
- [ ] G2 Spell levels 1 to 6 from the map tables
- [ ] G3 Second spell modes: Strike or Ghost, Bounce or Recharge, Entangle or Silence, Link or Hook
- [ ] G4 Ultimates on F (Scourge family)
- [ ] G5 Pillars and terrain types (ice, platform)
- [ ] G6 Sound (WebAudio synth), settings, key rebinding
- [ ] G7 Themes: ember, ice, void, CRT
- [ ] G8 Electron shell with steamworks.js (lobbies, achievements)
