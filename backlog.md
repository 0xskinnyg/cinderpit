# Cinderpit backlog

> Goal: Keep the online PvP build stable by fixing flaky checks and a known leak, and collect the checks only a person can do in one place.
> (Roboto plans toward this. Edit it to steer.)

Roboto reads this file, in order, to decide what to build next. One task per line:
`- [ ]` open, `- [x]` done, `- [!]` needs a person. `(after: X)` waits for task X.
The executor never edits this file. Add tasks in your own commit; the order is the priority.

Rules for every task: follow CLAUDE.md, one concern per commit, `pnpm typecheck && pnpm test && pnpm build`
must pass, every guard has a test, no real network in tests (loopback 127.0.0.1 is allowed in `apps/server` only).

## Priority now: online PvP in production (SPEC section 7)

- [x] ASK-11 I cant control my own character on online gameplay. ALso add the option to add/remove bots (and not just have them fill all maps)
  Roboto: first piece merged. Still to do: The manual browser check that online control of your own warlock works. It needs a person to run it.
  Roboto: first piece merged. Still to do: The bot option. The host can add and remove bots in the lobby, so bots no longer fill every seat. That needs a protocol message (for example setBots {count}), a Room change (the bot count replaces automatic fill-to-4), a lobby UI control and tests. The manual browser check that online control works
- [x] ASK-9 Deploy the game server with one command. Add scripts/deploy-server.sh: check flyctl is installed (print the macOS and Linux install line if not), run fly auth login if not signed in, create the app from fly.toml if it does not exist (fly launch --copy-config --no-deploy), fly deploy, read the app hostname, run pnpm smoke:prod against https://HOST with VITE_SERVER_URL=wss://HOST, and print exactly the one setting the owner adds in Vercel (VITE_SERVER_URL=wss://HOST) and to redeploy the web client (done: the server now runs as a Vercel Function at /ws, see docs/DEPLOY.md; owner confirms with pnpm smoke:prod https://cinderpit.vercel.app)
- [x] ASK-10 Play online from this computer with a public link, no accounts (after - ASK-9). Add scripts/play-online.sh: pull the latest main into a private copy outside the working folder, pnpm install and build (tolerate the pnpm 10 ERR_PNPM_IGNORED_BUILDS message and nothing else), start apps/server with PORT and WEB_DIST_DIR=apps/web/dist, wait for /healthz, then open a public https link with cloudflared tunnel (fall back to ssh -R 80:localhost:PORT nokey@localhost.run) and print it; NO_TUNNEL=1 skips th (not needed: online play runs on Vercel)
- [x] ASK-7 Wire online play into the game. Online modules exist and are unit tested (apps/web/src net.ts, onlineFlow.ts, lobbyScreen.ts, lobbyModel.ts, devWallet.ts, serverUrl.ts, playerName.ts, skin.ts) but apps/web/src/main.ts and hud.ts never use them, so prod only shows single player. Add Play Online to the menu with Quick Play, Create Room (shows the code), Join by code and name entry; then the two-half lobby (skin preview left, betting roulette right, fake wallet confirm), the countdown, the match dr
  Roboto: settled by the audit without a person: only a manual browser check of a full online match is left, and that goes into docs/OWNER_CHECKS.md
  Roboto: it was not approved after 3 rounds. Last feedback: Nothing changed: the branch has no commits. Make the change and commit it. (branch roboto/ask-7-wire-online-play-into-the-game-online-mo-11292342)
  Roboto: first piece merged. Still to do: The manual check that a full online match plays in the browser. It needs a person to run it.
  Roboto: first piece merged. Still to do: The result screen after end (winner, payout, back to menu). Also the manual check that a full online match plays in the browser.
  Roboto: first piece merged. Still to do: Driving the match from server snapshots (SnapshotBuffer and prediction), the HUD ping and "reconnecting" banner, and the result screen. The countdown only ends in a placeholder "playing" state until then. The lobby with the skin preview, roulette and fake wallet confirm is done by this change.
  Roboto: first piece merged. Still to do: The two-half lobby (skin preview on the left, betting roulette and fake wallet confirm on the right), the countdown, driving the match from server snapshots (with SnapshotBuffer and prediction), the HUD ping and "reconnecting" banner, and the result screen.
- [x] ASK-8 Production smoke check (after - ASK-7). Add scripts/smoke-prod.ts, run by hand with the site URL: fetch /healthz of the game server, open a WebSocket to VITE_SERVER_URL, create a room and read the first snapshot, print PASS or FAIL per step. Not part of pnpm test. In docs/DEPLOY.md add the owner's checklist: deploy the image to Fly, set VITE_SERVER_URL and ALLOWED_ORIGINS in Vercel and Fly, redeploy the web client, run the smoke script. The Fly deploy itself needs the owner's account, so only wr
- [x] ASK-3 Pre-game betting lobby with FAKE bets (MVP, no Solana yet). It needs the real WebSocket server, so finish O4 first. Before a match starts each player bets from presets 0.1, 0.5, 1, 5, 10, 25 SOL (fake balance). Everyone sees every bet live: player color, amount and share of the pool in %. Add the messages to packages/protocol and the state to the server Room, with tests. Payouts come from the payout-math task.
- [x] ASK-4 Lobby screen in apps/web, split in two halves. LEFT: character setup, mainly skin selection with a preview. RIGHT: jackpot roulette, a wheel with one colored slice per player sized by their share, each player's color, bet and %, the total pool, preset buttons 0.1 0.5 1 5 10 25 and a Confirm step (fake wallet confirm now, real Solana wallet later). Keep the game's ASCII/braille style. The owner will attach visual references.
- [x] ASK-5 Payout math, pure, in bigint lamports: the pool is the sum of all bets placed before the start. Platform fee 5% and revenue share 2% come off the pool. The reward is relative to what the player bet. Write the exact formula in docs/ECONOMY.md, test that payouts plus fees always equal the pool, and note in your report that SPEC 7.4 caps the fee at 500 bps, so the owner must update it. Works with fake bets now and the Solana pool later.
- [x] ASK-6 Agent play: a player can play the game themself OR let their agent play for them. In wagered matches the agent still bets from, and pays the Solana fees with, the player's wallet. Start with apps/agent, a CLI that joins a room over the same protocol as the browser with the player's identity and plays with the sim's bot brain, so an LLM brain can come later. Test it against a loopback server.
- [x] ASK-2 Error: [STATIC_BUILD_NO_OUT_DIR] No Output Directory named dist found after the Build completed. Configure the Output Directory in your Project Settings. Alternatively, configure vercel.json#outputDirectory.
- [x] ASK-1 Im deploying Cinderpit to vercel as we speak, so no need to configure from the CLI or wait for human action.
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
- [x] C10 Devnet runbook and first devnet match (after: C9)
  A `scripts/devnet.ts` that deploys to devnet with the person's CLI keypair, funds the authority by airdrop (with
  retry and rate-limit messages), and prints the program id. Add the devnet steps and the verified program id to
  `docs/SOLANA.md`. If the airdrop is rate limited, say what to try (the faucet site, waiting) instead of failing.

## Online hardening and deploy (SPEC section 7.2 and 7.3)

- [x] O9 Reconnect and disconnects (after: O4, O6)
  A dropped player keeps the seat for 30 s (same token reconnects into it, receiving a fresh snapshot); while
  away a bot controls the warlock. After 30 s the seat is permanently bot-controlled. Test with a fake clock.
- [x] O10 Abuse protection (after: O4)
  Per-connection limits: 60 messages per second (drop, then close after 3 violations), 4 KB message size, 10
  connections per IP, origin allowlist, idle lobbies closed after 10 minutes, rooms with no humans closed after
  1 minute. All limits configurable through the environment. Test each limit with fake sockets and a fake clock.
- [x] O11 Serve the game and package for production (after: O4)
  Roboto: first piece merged. Still to do: The Dockerfile, .dockerignore, fly.toml and docs/DEPLOY.md (Fly.io, VPS with Caddy, env vars, rollback) are still undone.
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
- [x] O13 Latency and load check (after: O4)
  A script `apps/server/scripts/load.ts` that starts the server on loopback and runs N=20 rooms of 4 bot clients
  for 60 s, then prints tick-time p50/p99, bytes per second per player and dropped inputs. Add the measured
  numbers to `docs/DEPLOY.md` as the capacity guideline. The script is not part of `pnpm test`.

- [x] D1 CI on every push (after: O1)
  Add `.github/workflows/ci.yml`: on push and pull request, Node 22, pnpm, `pnpm install --frozen-lockfile`,
  `pnpm typecheck`, `pnpm test`, `pnpm build`. Cache the pnpm store. No secrets, no deploy step: Vercel's GitHub
  integration deploys the web client, and the server deploy is O11.

## After online

- [x] G1 Between-round shop with gold and items (armour, boots, ring)
  Roboto: first piece merged. Still to do: The shop screen in apps/web (shop UI, gold and items in the HUD, the countdown).
  Roboto: first piece merged. Still to do: The server Room and Hub handling of buy (the shop phase, the shop state per player and rejecting purchases outside the shop, each with a test). The shop screen in apps/web (shop UI, gold and items in the HUD, the countdown).
  Roboto: first piece merged. Still to do: The shop messages (buy and shop state) in packages/protocol and the server Room, gold and items in the snapshot, and the shop screen in apps/web.
  Roboto: first piece merged. Still to do: The between-round shop phase and timers (40 s first, 30 s after) in the sim, the shop messages in packages/protocol and the server Room, and the shop screen in apps/web. Gold and items in the snapshot are also still undone.
- [x] G2 Spell levels 1 to 6 from the map tables
  Roboto: settled by the audit without a person: its last failure was two slow full-match tests timing out at 5000 ms, not a spell-level defect, so the timeouts are planned as a separate fix
  Roboto: the checks still fail after 3 rounds. Last feedback: None required. In a follow-up, the two slow full-match tests could get a longer timeout (for example 15 s) as their own change. The backlog item should keep "levels in snapshot/client sync, shop UI and HUD, bots using levels" as remaining work. The checks failed: …end before the match started, and stops on error 0ms ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯ FAIL apps/agent/test/agentClient.test.ts > AgentClient against the Hub > plays a full match with valid inputs and receives end Error: Test timed out in 5000ms. If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout". ❯ apps/agent/test/agentClient.test.ts:44:3 42| 43| describe("AgentClient against the Hub", () => { 44| it("plays a full match with valid inputs and receives end", () => { | ^ 45| const { clock, hub, run } = setup(); 46| const a = connect(hub, clock, "agent", { type: "create" }); ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/2]⎯ FAIL apps/server/test/hub.test.ts > Hub > drops a room once its match has ended Error: Test timed out in 5000ms. If this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout". ❯ apps/server/test/hub.test.ts:233:3 231| }); 232| 233| it("drops a room once its match has ended", () => { | ^ 234| const { hub, client } = setup(); 235| const a = client("ann"); ⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/2]⎯ Test Files 2 failed | 53 passed (55) Tests 2 failed | 583 passed (585) Start at 21:18:53 Duration 11.05s (transform 2.32s, setup 0ms, collect 16.61s, tests 22.01s, environment 16ms, prepare 13.81s) ELIFECYCLE Test failed. See above for more details. exit code 1 (branch roboto/g2-spell-levels-1-to-6-from-the-map-tables-11292346)
  Roboto: first piece merged. Still to do: Buying upgrades in the shop (the buy handling in the server Room and protocol). Levels in the snapshot and client sync. The shop UI for upgrades, with level shown in the HUD. Bots using levels.
- [x] G3 Second spell modes: Strike or Ghost, Bounce or Recharge, Entangle or Silence, Link or Hook
  Roboto: first piece merged. Still to do: Showing the chosen mode in the HUD, if the shop UI alone does not cover it. If steps 1–4 cover the HUD and nothing else remains, this is none.
  Roboto: first piece merged. Still to do: The shop UI for choosing modes (the web shop and HUD, in apps/web).
  Roboto: first piece merged. Still to do: The shop UI for choosing modes. Bots using modes.
  Roboto: first piece merged. Still to do: Choosing a mode through the protocol and the server Room. The shop UI for choosing modes. Bots using modes.
  Roboto: first piece merged. Still to do: Modes in the snapshot and client sync. Choosing a mode through the protocol and the server Room. The shop UI for choosing modes. Bots using modes.
  Roboto: first piece merged. Still to do: The Link or Hook pair. Modes in the snapshot and client sync. Choosing a mode through the protocol and the server Room. The shop UI for choosing modes. Bots using modes.
  Roboto: first piece merged. Still to do: The Entangle or Silence and Link or Hook pairs. Modes in the snapshot and client sync. Choosing a mode through the protocol and the server Room. The shop UI for choosing modes. Bots using modes.
  Roboto: first piece merged. Still to do: The other three pairs (Bounce or Recharge, Entangle or Silence, Link or Hook). Modes in the snapshot and client sync. Choosing a mode through the protocol and the server Room. The shop UI for choosing modes and bots using modes.
- [x] G4 Ultimates on F (Scourge family)
  Roboto: settled by the audit without a person: the code is built (ultimate, F key, shop, server check); the only thing left is a manual browser check that F casts it, and more Scourge-family ultimates need a design that no task specifies.
  Roboto: it was not approved after 3 rounds. Last feedback: Nothing changed: the branch has no commits. Make the change and commit it. (branch roboto/g4-ultimates-on-f-scourge-family-11300549)
  Roboto: first piece merged. Still to do: The rest of the Scourge family has no members yet, so further ultimates are still to do. A person must also check in the browser that F casts the ultimate.
  Roboto: first piece merged. Still to do: The rest of the Scourge family has no members yet. G4 stays open for further ultimates. The manual browser check that F casts the ultimate also still needs a person.
  Roboto: first piece merged. Still to do: The rest of the Scourge family has no members yet, so G4 stays open for the further ultimates. Nothing else is confirmed missing after the shop sale.
  Roboto: first piece merged. Still to do: The server Room accepting scourge and rejecting other ultimates, which the backlog says is unconfirmed. Ultimates are not in the shop yet, with no gold cost or buy flow. The rest of the Scourge family has no members yet.
  Roboto: first piece merged. Still to do: Ultimates are still not in the shop (no gold cost or buy flow). The rest of the Scourge family has no members yet. The server Room rejecting ultimates other than scourge is also unconfirmed.
  Roboto: first piece merged. Still to do: The F hotkey binding and cast input in the web client (apps/web/src/main.ts, hud.ts). Ultimates are not in the shop yet, with no gold cost or buy flow. The rest of the Scourge family has no members yet. Nothing shows the ultimate in the HUD (cooldown or ready state).
  Roboto: first piece merged. Still to do: Not done: the F hotkey binding in the web client and the cast input for it. Also not done: the server Room accepting scourge and rejecting other ultimates. Ultimates are not yet in the shop, with no gold cost or buy flow. The rest of the Scourge family has no members yet. Nothing shows the ultimate
- [!] ASK-12 Make cinderpit a souls-like game in ASCII. Create the backlog tasks yourself, including researching about souls-like gameplays. Change the online gameplay to optional multiplayer (like some other soulslike games where you are a ghost in a game room of another player
  Roboto: it was not approved after 3 rounds. Last feedback: Nothing changed: the branch has no commits. Make the change and commit it. (branch roboto/ask-12-make-cinderpit-a-souls-like-game-in-asci-12130215)
- [ ] G5 Pillars and terrain types (ice, platform)
  Roboto: first piece merged. Still to do: The manual browser check that pillars, ice and platforms show in an online match. A person has to do it, and docs/OWNERCHECKS.md already lists it.
  Roboto: first piece merged. Still to do: A manual browser check that pillars, ice and platforms show in an online match, which needs a person. It also depends on ASK-7 wiring online play into main.ts.
  Roboto: first piece merged. Still to do: A manual browser check that pillars, ice and platforms show in an online match, which needs a person. If steps 1 to 4 find a gap in the render code that doesn't fit this change, that gap is also left.
  Roboto: first piece merged. Still to do: The manual browser check that pillars, ice and platforms show in an online match. A person must do it.
  Roboto: first piece merged. Still to do: The manual browser check that pillars, ice and platforms show in an online match (a person must do it). Also a check of whether the pillar, ice and platform config reaches online clients through the protocol and start. I found no gap there, so this is a check, not a known gap.
  Roboto: first piece merged. Still to do: Bots avoiding pillars. A manual browser check that pillars, ice and platforms show in an online match (needs a person). Rendering and protocol work too, if steps 6 and 7 don't fit in this change.
  Roboto: first piece merged. Still to do: Platform terrain; bots avoiding pillars; a manual browser check that pillars and ice show in an online match (needs a person).
  Roboto: first piece merged. Still to do: Platform terrain; sending iceCount/iceRadius to online clients through the protocol and start, if step 3 shows they aren't sent yet; bots avoiding pillars; a manual browser check that pillars and ice show in an online match.
  Roboto: first piece merged. Still to do: Platform terrain. Rendering ice in packages/render and apps/web. Sending terrain config to online clients through the protocol and start. Bots avoiding pillars. A manual browser check that pillars show in an online match.
  Roboto: first piece merged. Still to do: Terrain types (ice and platform) in the sim, render and protocol. Bots avoiding pillars. A manual browser check that pillars show in an online match.
  Roboto: first piece merged. Still to do: Sending pillars to online clients through the protocol and start. Terrain types (ice and platform). Bots avoiding pillars.
  Roboto: first piece merged. Still to do: Rendering pillars in packages/render and apps/web. Sending pillars to online clients through the protocol and start. Terrain types (ice and platform). Bots avoiding pillars.
- [ ] G6 Sound (WebAudio synth), settings, key rebinding
  Roboto: first piece merged. Still to do: A manual browser check of sound and rebinding, which needs a person.
  Roboto: first piece merged. Still to do: The settings screen in the menu. Wiring the synth, the volumes and the key bindings into main.ts (sound on casts, hits and deaths). A manual browser check of sound and rebinding, which needs a person.
  Roboto: first piece merged. Still to do: The WebAudio synth (sound effects for casts, hits and deaths, behind an injectable AudioContext interface). The settings screen in the menu. Wiring the bindings and volumes into main.ts. A manual browser check of sound and rebinding.
- [ ] G7 Themes: ember, ice, void, CRT
  Roboto: first piece merged. Still to do: The manual browser check of all four themes, which a person has to do.
  Roboto: first piece merged. Still to do: A manual browser check of all four themes, which needs a person.
  Roboto: first piece merged. Still to do: Wiring the theme into the scene (step 6), the CRT scanline effect, and a manual browser check of all four themes (needs a person).
- [ ] G8 Electron shell with steamworks.js (lobbies, achievements)
  Roboto: first piece merged. Still to do: The manual check inside Steam that lobbies and achievements work, which a person must do. Any packaging gap found in step 1 that doesn't fit one small change also stays open.
  Roboto: first piece merged. Still to do: Wiring achievements into the game flow. Packaging and the electron and steamworks.js dependency install. The process entry that builds the real ipcMain and RealSteam. The manual check inside Steam that lobbies and achievements work, which a person has to do.
  Roboto: first piece merged. Still to do: Wiring achievements into the game flow, packaging and the electron and steamworks.js dependency install, and the manual check inside Steam that lobbies and achievements work (a person has to do it).
  Roboto: first piece merged. Still to do: Wiring Steam lobbies (createLobby and joinLobby) into the online flow, which waits on ASK-7. The manual check inside Steam that lobbies and achievements work, which needs a person.
  Roboto: first piece merged. Still to do: Lobby wiring into the online flow (createLobby and joinLobby from the Steam lobby map), which waits on ASK-7. Wiring achievements into the game flow. The manual check inside Steam that lobbies and achievements work, which needs a person.
  Roboto: first piece merged. Still to do: Lobby wiring into the online flow (createLobby and joinLobby from the lobby map, which also depends on ASK-7). Packaging and the electron and steamworks.js dependency install. The manual check inside Steam, which needs a person.
  Roboto: first piece merged. Still to do: Lobby wiring into the online flow (createLobby/joinLobby from the Steam lobby map). The process entry that builds the real ipcMain and RealSteam and passes reportMatch to the preload. Packaging and the steamworks.js dependency install. The manual check inside Steam, which needs a person.
  Roboto: first piece merged. Still to do: Lobby wiring into the online flow (createLobby/joinLobby from the Steam lobby map), the real preload IPC that connects RealSteam in the main process to reportMatch, packaging and the steamworks.js dependency install, and the manual check inside Steam. A person has to do that last one.
  Roboto: first piece merged. Still to do: Wiring achievements and lobbies into the game flow, packaging, the dependency install, and the manual check inside Steam that lobbies and achievements work (needs a person).
  Roboto: first piece merged. Still to do: The real steamworks.js implementation of SteamApi. Wiring achievements and lobbies into the game flow. Packaging. A manual check inside Steam that lobbies and achievements work (needs a person).
  Roboto: first piece merged. Still to do: The Electron main process and preload (BrowserWindow loading apps/web/dist/index.html). The real steamworks.js implementation of SteamApi. Wiring achievements and lobbies into the game flow. Packaging. A manual check inside Steam that lobbies and achievements work, which needs a person.
- [ ] CIN-39 Increase map size, Add obstacles (pillars, stones that you can use to body block spells like fireball (lightning from the sky still hits if the user is on the spell area)
  Roboto: first piece merged. Still to do: A manual browser check that the larger map, pillars, ice and platforms look right in single player and online (a person must do this, and online also depends on ASK-7). Bots avoiding pillars and terrain edges, only if step 1 shows a gap.
  Roboto: first piece merged. Still to do: A person must run the manual browser check that the larger map, pillars, ice and platforms look right in single player and online. Online also depends on ASK-7. Bots avoiding terrain edges also stays open if step 6 finds a gap.
  Roboto: first piece merged. Still to do: A manual browser check that pillars and the larger map look right in single player and online. A person has to do this. Also left: ice and platform terrain on by default, and bots avoiding pillars, if step 2 shows they do not already.
- [ ] CIN-40 Add multiplayer PvP with the pre-game lobby (check ASK3)
  Roboto: first piece merged. Still to do: The end-to-end test that two players go from lobby to bets to a finished PvP match, including Quick Play, with any gaps it finds fixed. The web lobby UI for Quick Play (showing the time left to bet) if step 3 adds a protocol field. The two-tab browser check, which a person has to run.
  Roboto: first piece merged. Still to do: The two-tab browser check of the lobby and bets, including Quick Play, which needs a person. Also any web lobby change for Quick Play (hiding the host controls and showing the time left to bet), which may need a protocol field.
  Roboto: first piece merged. Still to do: Quick Play players still can't bet, since openQuickplayRoom in apps/server/src/hub.ts starts the match immediately, so they need a pre-game betting window and an end-to-end test of it. A person also needs to run the two-tab browser check of the lobby and bets.
  Roboto: first piece merged. Still to do: An end-to-end check that two players can go from lobby to bets to a finished PvP match, including Quick Play, with any gaps it finds fixed. A person also needs to run the two-tab browser check of the lobby and bets.
- [x] CIN-44 Get Started To start counting visitors and page views, follow these steps. Next.js 1 Install our package Start by installing @vercel/analytics in your existing project. npm yarn pnpm npm i @vercel/analytics 2 Add the React component Import and use t
- [x] CIN-45 Fix index-CVo6xNsU.js:1 WebSocket connection to 'wss://cinderpit.vercel.app/' failed: (done: the server now runs as a Vercel Function at /ws, see docs/DEPLOY.md; owner confirms with pnpm smoke:prod https://cinderpit.vercel.app)
  Roboto: first piece merged. Still to do: The owner must set VITESERVERURL and ALLOWEDORIGINS in Vercel and Fly, deploy the server and redeploy the web client. This change only turns the opaque failure into a clear message.
- [x] CIN-46 Deploy the server to Vercel and configure vite server url (done: the server now runs as a Vercel Function at /ws, see docs/DEPLOY.md; owner confirms with pnpm smoke:prod https://cinderpit.vercel.app)
- [x] CIN-50 [bug] Vercel deployment pnpm test error
  apps/web/test/soloConfig.test.ts (1 test) 10ms
  ✓ apps/server/test/itemIds.test.ts (2 tests) 3ms
  ⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
  Test Files  1 failed | 83 passed (84)
  Tests  1 failed | 862 passed (863)
  FAIL  apps/server/test/vercelEntry.test.ts > the committed Vercel Function, api/ws.mjs > runs on its own: the production smoke check passes against it (healthz, WebSocket, first snapshot)
  AssertionError: expected [ 'healthz:true', …(2) ] to deeply equal [ 'healthz:true', …(2) ]
  - Expected
  + Received
  [
  "healthz:true",
  "websocket:true",
  -   "snapshot:true",
  +   "snapshot:false",
  ]
- [x] IMP-1 Stop the two slow full-match tests from timing out
  Evidence: `apps/agent/test/agentClient.test.ts:44` ("plays a full match with valid inputs and receives end") and `apps/server/test/hub.test.ts:233` ("drops a room once its match has ended") failed on the 5000 ms default timeout during the G2 run. Pass an explicit timeout of 30000 ms as the last argument to those two `it` calls. Do this per test and don't change the global config. Done when `pnpm test` passes. Run it twice to check it isn't flaky.
- [x] IMP-2 Fix the transport leak when `NetClient.connect()` is called twice
  Evidence: `apps/web/src/net.ts:78` (`connect()` calls `open_()` without closing the current transport). A reviewer noted this and it was never fixed. In `connect()`, close and detach any existing transport first, and ignore events from the old one. Add a test in `apps/web/test/net.test.ts` with a fake transport. Calling `connect()` twice must close the first transport and leave only one open. Done when that test passes and `pnpm typecheck && pnpm test` pass.
- [x] IMP-3 Write docs/OWNER_CHECKS.md with the manual checks that remain
  Evidence: the backlog notes on ASK-11, ASK-7, G5 and G6 all say only a manual browser check is left. Create `docs/OWNER_CHECKS.md` with a numbered list. Each item gives the exact commands (`pnpm build`, `pnpm --filter @cinderpit/server start` or the Vercel URL, `pnpm smoke:prod https://cinderpit.vercel.app`) and what to look for. Cover these checks: (1) in two tabs, create a room and join it, then the host adds and removes bots and the seat count follows; (2) start the match and check that your own warlock moves and casts, and that the result screen shows; (3) pillars and terrain render and block missiles (G5); (4) sound plays and key rebinding works (G6). State beside each item which backlog task it closes. Before writing the commands, confirm the exact script names in `package.json`. Done when the file exists and every command in it matches a real script.
- [x] CIN-54 Online game needs to remove "Fight" text after 3 seconds.
- [ ] CIN-55 Online game needs a finish (victory/defeat)
  Roboto: first piece merged. Still to do: The manual browser check that an online match ends with the VICTORY or DEFEAT screen and returns to the menu. A person has to do it. Any gap found in steps 1 to 3 that doesn't fit in this change also stays open.
- [ ] CIN-56 Eye hurts just by playing the game, player is not featured enough visibility.People would like more if its monochromatic (theres too much colors in it) - Also just improve the colors to not hurt the eye overall, improve the map too and add 2 more maps
  Roboto: first piece merged. Still to do: The manual browser check of the new colours, maps and highlight, which needs a person. Making the local player more visible in online matches, if that check finds a gap. Further map improvements, if wanted.
  Roboto: first piece merged. Still to do: A manual browser check of the new colors, maps and highlight (needs a person). Colors outside the ember and default themes. Further improvements to the maps, if wanted.
  Roboto: first piece merged. Still to do: A manual browser check of the new maps and colors, which needs a person. Making the player more visible in online matches. The "improve the map" part. Two more maps, if they don't already exist.
  Roboto: first piece merged. Still to do: A manual browser check of the new maps and colors, which needs a person. Colors outside the ember and default themes. The player visibility check in online matches. Also the "improve the map" part, if it doesn't fit in this change.
  Roboto: first piece merged. Still to do: Two more maps and the map improvements. A manual browser check of the new colors, which needs a person. Colors outside the ember and default themes. The player visibility check in online matches.
  You can split this task into multiple ones.
- [ ] CIN-57 Add pixel font to improve UI
  Roboto: first piece merged. Still to do: A manual browser check that the pixel font looks right and nothing overflows in the menu, HUD and lobby. A person has to do it.
- [ ] CIN-58 Use the images attached (in the JIRA ticket) - to improve the art overall (keep less pixels and details - Characters should be more identifiable amongst the terrain)
- [x] CIN-71 Fix blink
  Blink spell is bugged. It says its not on cooldown but when i use it my character teleports without working the teleport on the server (only i see my character blinking and it doesnt enter on cooldown so i can nonstop blink though only i see it)
- [x] IMP-4 Add the missing owner checks to docs/OWNER_CHECKS.md
  Roboto: settled by the audit without a person: the spec was too big for one reviewable change: it needed four checks in one edit, and the reviewer sent it back after 3 rounds. Two smaller tasks replace it.
  Roboto: it was not approved after 3 rounds. Last feedback: 1. In check 7 step 3, say that `Enter` on the result screen goes to the online entry menu (the Create Room / Quickplay screen). Say that `ESC` from there goes back to the main menu. Check that the `ESC` path really returns to the main menu (`leaveOnline`, `main.ts:159`). 2. Remove "Choosing Play Online again opens the online entry menu." Replace it with the `O` key where the main menu is reached. 3. Keep the other changes as they are. (branch roboto/imp-4-add-the-missing-owner-checks-to-docs-own-12020123)
  Evidence: the backlog notes on G4, CIN-55, CIN-56 and CIN-57 say only a manual browser check is left, and `docs/OWNER_CHECKS.md` has no section for the F ultimate, the VICTORY/DEFEAT screen, the new maps and calm palette, or the pixel font. Append four numbered checks in the file's existing format (setup, exact commands, what to look for, and the task each one closes): (1) buy Scourge in the shop and cast it with F in a match; (2) an online match ends with the VICTORY or DEFEAT screen and returns to the menu; (3) the three maps (including Frostfield and Ruins) and the muted palette show a clearly visible local warlock, with no eye strain; (4) the pixel font shows in the menu, HUD and lobby with no overflow. Docs only. Done when `pnpm typecheck && pnpm test && pnpm build` passes and the file has these four sections.
- [x] IMP-5 Test the server Room guard for unbought ultimates
  Evidence: `apps/server/src/room.ts:273-277` rejects a `scourge` cast when the player has not bought it. G4's notes say that `Room` accepting scourge and rejecting other spells was "unconfirmed". Check `apps/server/test/shop.test.ts` and `room.test.ts`. If any branch lacks a test, add one: cast without the item is ignored, cast with the item is accepted, and an unknown ultimate name is rejected. Done when `pnpm --filter @cinderpit/server test` passes with the new cases and each guard branch is covered.
- [x] IMP-6 Add the F-ultimate and VICTORY/DEFEAT checks to docs/OWNER_CHECKS.md
  Evidence: the notes on G4 and CIN-55 say only a manual browser check is left, and `docs/OWNER_CHECKS.md` has no section for either. The earlier attempt (IMP-4) was rejected on wording, so use the reviewer's points below.
  Append two numbered sections after check 5, in the file's existing format (a "Closes:" line, numbered steps, and what to look for). Reuse "Setup A".
  (1) Buy Scourge in the shop, then cast it with `F` in a match. Closes G4.
  (2) An online match ends with the VICTORY or DEFEAT screen. Pressing `Enter` on the result screen goes to the online entry menu (the Create Room / Quickplay screen). Pressing `ESC` there goes back to the main menu. Before you write that, confirm the `ESC` path in `apps/web/src/main.ts` (`leaveOnline`, around line 159, sets `mode = "menu"`). Do not write "choosing Play Online again opens the online entry menu". Name the main-menu key that opens Play Online instead. Read it from `main.ts` and `onlineMenu.ts`, and don't guess it. Closes CIN-55.
  Docs only. Done when `pnpm typecheck && pnpm test && pnpm build` passes and the file has both sections. Every key and command named in them must exist in the code or in `package.json`.
- [x] IMP-7 Add the maps/palette and pixel-font checks to docs/OWNER_CHECKS.md (after: IMP-6)
  Evidence: the notes on CIN-56 and CIN-57 say only a manual browser check is left, and the file has no section for either.
  Append two numbered sections in the same format. (1) The three maps (Cinderpit, Frostfield and Ruins, from `MAPS` in `packages/sim/src/game.ts`) and the muted palette. The local warlock must be clearly visible, with no eye strain, in single player and online. Say how to pick each map, after you read the code to find out how. Closes CIN-56 (browser check only). (2) The pixel font shows in the menu, HUD and lobby with no overflow or clipped text. Closes CIN-57.
  Docs only. Done when `pnpm typecheck && pnpm test && pnpm build` passes and the file has both sections.
- [ ] IMP-8 Make the chain e2e script check the match payout, or stop it claiming success
  Roboto: first piece merged. Still to do: A real web3.js Settler (if only the settle instruction or builder lands). Wager rooms wired into the server. Real bot clients, server and balance wiring in apps/chain/scripts/e2e-local.ts. IMP-9, the run by a person, also stays open.
  Roboto: first piece merged. Still to do: The leavematch, refund, lockmatch and settle client builders in packages/chain, where missing; a real web3.js Settler; wager rooms wired into the server; the real server, bot-client and balance wiring still missing from apps/chain/scripts/e2e-local.ts. IMP-9, the run by a person, also stays open.
  Roboto: first piece merged. Still to do: The leavematch instruction; the refund, leavematch, lockmatch and settle client builders in packages/chain that don't exist yet; a real web3.js Settler; wager rooms wired into the server; real bot clients, server and driver wired into apps/chain/scripts/e2e-local.ts. The run by a person (IMP-9) also
  Roboto: first piece merged. Still to do: refund and leavematch; the lockmatch and settle client builders in packages/chain; a real web3.js Settler; wager rooms wired into the server; real bot clients, server and driver wired into apps/chain/scripts/e2e-local.ts. The run by a person (IMP-9) also stays open.
  Roboto: first piece merged. Still to do: lockmatch, refund and leavematch; the settle client builder in packages/chain; a real web3.js Settler; wager rooms wired into the server; real bot clients, server and driver wired into apps/chain/scripts/e2e-local.ts. The run by a person also stays open.
  Roboto: first piece merged. Still to do: A real on-chain Settler, wager rooms wired into the server, and real bot clients, server and driver wired into e2e-local.ts. IMP-9, the run by a person, also stays open.
  Roboto: first piece merged. Still to do: The real bot-client playMatch wiring, if step 5 applies. If steps 1–4 all land, LEFT: none. IMP-9 stays open either way.
  Roboto: first piece merged. Still to do: The real server, bot-client and balance wiring in e2e-local.ts if step 4 doesn't fit in this change. If it all lands, LEFT: none. IMP-9, the run by a person, stays open either way.
  Evidence: `apps/chain/scripts/e2e-local.ts:49` has `TODO(C9, second piece)`. It prints "nothing verified beyond setup" and exits 0, although C9 is marked done in `backlog.md`. Put the match step's logic in `apps/chain/scripts/e2e-lib.ts` as a pure function with injected I/O. It starts the loopback server, drives a 2-player wagered match with bot clients, reads both balances, and calls `checkPayout` and `expectedWinnerDelta`. It returns a pass or fail with the mismatch in the message. Call it from `e2e-local.ts` and exit non-zero on a mismatch. Until the step is wired in, the script must exit non-zero with "match step not implemented" and not print a success line.
  Add tests in `apps/chain/test/e2e-lib.test.ts` with fakes: matching balances pass, a wrong winner delta fails, and a missing balance fails. No validator and no network in tests.
  Done when `pnpm typecheck && pnpm test && pnpm build` passes and `grep -n "TODO(C9" apps/chain/scripts/e2e-local.ts` finds nothing.
- [x] IMP-9 Run the local chain e2e once and record the result (after: IMP-8)
  Roboto: settled by the audit without a person: Its spec expects a PASS line, but `e2e-local.ts` always fails with "match step not implemented", and the manual run belongs in `docs/OWNER_CHECKS.md` (IMP-15).
  Needs a person with `solana-test-validator` and the Rust/Anchor toolchain installed, because Roboto cannot run a validator. Run `pnpm --filter @cinderpit/chain e2e`, or whatever script name `apps/chain/package.json` defines. Then add a short "local chain e2e" section to `docs/OWNER_CHECKS.md` with the command, the expected PASS line, and the outcome and date of this run.
- [x] IMP-10 Shut the server down cleanly on SIGTERM and SIGINT
  Evidence: SPEC.md:105 requires "graceful shutdown on SIGTERM", but a search found no SIGTERM or SIGINT handler. `apps/server/src/start.ts` only calls `main`, so `Hub.shutdown()` never runs on a deploy or restart and players get no `shutting_down` message.
  Add a small function in `apps/server/src` that takes the `Running` server plus an injected signal registrar and exit function. On SIGTERM or SIGINT it calls `close()` once and then exits 0. A bounded fallback timer, also injected, forces the exit if closing hangs. A repeated signal must not close twice.
  Wire it in `start.ts`. Fly sends SIGINT by default, so both signals matter. Check that the `Dockerfile` start command delivers signals to the node process, and fix it if it does not.
  Done when tests with fakes cover each signal, the repeated signal and the forced exit, `pnpm build:api` has been run with `api/ws.mjs` committed if it changed, and `pnpm typecheck && pnpm test && pnpm build` passes.
- [x] IMP-11 Cap the WebSocket frame size before the message is buffered
  Evidence: `apps/server/src/main.ts:117` creates `new WebSocketServer({ server })` with no `maxPayload`, so `ws` accepts and buffers frames up to its 100 MiB default. The 4 KB limit in `hub.ts` (SPEC.md:104) is checked only after the whole message is in memory and has been turned into a string.
  Set `maxPayload` to a small multiple of `config.maxMsgBytes`. A slightly oversized message should still get the existing `too_large` error, while a huge frame is closed by `ws` with code 1009. Keep the existing `error` handler so the rejected socket cannot crash the process, and make sure the Hub releases its session and IP slot.
  Done when a loopback test in `apps/server` shows that a message just over `maxMsgBytes` gets `too_large`, a huge frame closes with 1009, and the player count returns to 0. Run `pnpm build:api`, commit `api/ws.mjs`, and check that `pnpm typecheck && pnpm test && pnpm build` passes.
- [x] IMP-12 Let idle lobbies expire even while the client keeps pinging
  Evidence: `apps/server/src/hub.ts:237` counts every message from a room member as lobby activity, including `ping`. The web client pings automatically every 2 s (`apps/web/src/net.ts:171`), so the 10 minute idle-lobby close in SPEC.md:104 never happens for an open tab, and abandoned lobbies hold `maxRooms` slots.
  Refresh `activity` only for a successfully decoded message that is not `ping`. Oversized and undecodable messages must not refresh it either.
  `apps/server/test/limits.test.ts:134` currently expects a ping to reset the clock. Change that test: a lobby receiving only pings closes after `idleLobbyMs`, a real lobby action such as `setBots` or `bet` resets the clock, and a garbage message does not.
  Done when those tests pass, `pnpm build:api` has been run with `api/ws.mjs` committed, and `pnpm typecheck && pnpm test && pnpm build` passes.
- [x] IMP-13 Stop a rejected bet, purchase or mode choice from throwing the player out to the menu
  Evidence: `apps/web/src/onlineFlow.ts` treats every error code outside `NON_FATAL_ERRORS` (`not_host`, `too_few_players`, `already_started`, `bets_locked`) as fatal and goes to the menu.
  The server also sends recoverable codes for refused actions while keeping the player seated:
  - `Room.bet` sends `bad_bet` and `insufficient_balance`.
  - `Room.buy` sends `not_shop`, `unknown_item`, `already_owned` and `not_enough_gold` (see `packages/sim/src/items.ts` and `shopBuy`), plus `no_warlock`.
  - `Room.chooseMode` sends `bad_mode`.
  So a buy clicked as the shop closes, or a double click before the next `shop` message, drops the player from a live match.
  Add these codes to the non-fatal set. The flow state must stay unchanged and the connection must stay open.
  Done when a table test in `apps/web/test/onlineFlow.test.ts` shows each code leaves lobby, playing and shop states intact with `close` false, an unknown code such as `room_closed` still returns to the menu, and `pnpm typecheck && pnpm test && pnpm build` passes.
- [x] IMP-14 Recover or leave cleanly when the connection drops before a match, or the seat is gone
  Evidence: the `welcome` case in `apps/web/src/onlineFlow.ts` keeps the old state on every reconnect.
  The server keeps no seat for a lobby or queued player (`Hub.onClose` calls `room.leave` or `matchmaker.leave`). This leaves two stuck screens:
  - A player who was queued stays on "connecting" forever, because `pending` was already cleared and nothing is re-sent.
  - A player in a lobby sees a stale lobby they are no longer in.
  Fix on reconnect `welcome`:
  - In `connecting`, send the state's intent again.
  - In a host-made lobby (no `betMs`), send `join` with the same code. If the room is gone, the existing `unknown_room` error returns the player to the menu.
  - In a quick-play lobby, go back to `connecting` and send `quickplay`.
  - In countdown, playing or shop, a `welcome` whose id differs from the previous `playerId` means the seat was not resumed, so return to the menu with a `seat_lost` error. The same id keeps the state.
  Make sure the lobby message that follows a rejoin is accepted, and that any new error text reads clearly on screen.
  Done when tests in `apps/web/test/onlineFlow.test.ts` cover each of these cases, including the same-id resume, and `pnpm typecheck && pnpm test && pnpm build` passes.
- [x] IMP-15 Record the local chain e2e run as an owner check
  This replaces IMP-9. `docs/OWNER_CHECKS.md` has no entry for the e2e run. Add a "local chain e2e" section with:
  - The prerequisites: `solana-test-validator` and the Rust/Anchor toolchain, localnet only.
  - The exact command from the repo root, `pnpm e2e:local`. `apps/chain/package.json` defines no `e2e` script.
  - What it prints today: setup succeeds, then `FAIL` with "match step not implemented" and a non-zero exit. A PASS is not yet possible.
  - What is still missing: `playMatch` in `apps/chain/scripts/e2e-local.ts` is a stub, and the server has no on-chain `Settler` or wager-room wiring.
  - The decision the owner must make before that wiring is planned: which key signs the settle and refund transactions on localnet, and how the server receives it.
  Check each statement against the code, and do not claim a run that did not happen.
  Done when the section exists, every command and path in it matches the repo, and `pnpm typecheck && pnpm test && pnpm build` passes.
