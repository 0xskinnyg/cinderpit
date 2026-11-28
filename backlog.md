# Cinderpit backlog

Roboto reads this file, in order, to decide what to build next. One task per line:
`- [ ]` open, `- [x]` done, `- [!]` needs a person. `(after: X)` waits for task X.
The executor never edits this file. Add tasks in your own commit; the order is the priority.

Rules for every task: follow CLAUDE.md, one concern per commit, `pnpm typecheck && pnpm test && pnpm build`
must pass, every guard has a test, no real network in tests (loopback 127.0.0.1 is allowed in `apps/server` only).

## Priority now: online PvP in production (SPEC section 7)

- [ ] O1 `packages/protocol`: the wire messages
  New workspace package `@cinderpit/protocol` (no I/O). zod schemas and inferred types for client to server
  `hello {name, token?}`, `create`, `join {code}`, `quickplay`, `ready`, `input {seq, move?, cast?}`, `ping {t}`,
  and server to client `welcome {id, token}`, `lobby {code, players[], host}`, `start {seed, cfg, players[]}`,
  `snap {tick, ack, warlocks[], missiles[], zones[], arena}`, `events {tick, events[]}`, `end {winner}`,
  `pong {t}`, `error {code, message}`. Export `encode(msg)` and `decode(text)` that returns a typed result or a
  typed error (never throws), with a hard size limit of 4 KB per message. Test: round trip for every message,
  rejection of unknown types, bad numbers (NaN, Infinity), oversize and non-JSON input.
- [ ] O2 Snapshots from the sim (after: O1)
  In `packages/sim` add `snapshot(game)` returning the minimum state clients need (positions, velocities, hp,
  cooldowns, shield, stun, missiles, zones, arena radius, phase, scores) and `applySnapshot(game, snap)` that
  makes a client-side Game match it. Numbers are rounded to 3 decimals. Test: snapshot then apply on a fresh
  game gives equal render state; snapshot size for 6 warlocks and 20 missiles stays under 2 KB as JSON.
- [ ] O3 `Room`: the server's game loop, pure (after: O1, O2)
  In new `apps/server` (workspace `@cinderpit/server`) add a pure `Room` class: players join and leave, a host
  starts, bots fill empty seats, `advance(nowMs)` runs the sim at a fixed 30 Hz catching up at most 5 ticks per
  call, inputs are queued per player and applied on the next tick. Output is a list of messages per player (no
  sockets inside). Validate every input: finite numbers, move target within 40 tiles of the arena centre, one
  cast per tick, unknown spell ignored. Test with a fake clock and fake players: determinism for the same
  inputs, catch-up cap, invalid input is dropped and counted, bots take over a leaving player.
- [ ] O4 WebSocket server (after: O3)
  `apps/server/src/main.ts`: Node `ws` server. `PORT`, `MAX_ROOMS`, `ALLOWED_ORIGINS` come from the environment
  (parse and validate with zod, fail fast with a clear message). Room codes are 5 letters from an alphabet
  without lookalikes. `GET /healthz` returns 200 `{ok:true, rooms, players}`. Handle SIGTERM by telling clients
  and closing cleanly. Keep sockets out of `Room`: write a small `Hub` that maps sockets to Room calls.
  Test the Hub with fake sockets; add one loopback test that starts the server on port 0 and plays a full
  2-player bot-assisted round with real `ws` clients.
- [ ] O5 Quick play queue (after: O3)
  Pure `Matchmaker`: players wait in a queue; when 4 are waiting, or the oldest has waited 8 s with 2+ waiting,
  a room is formed and bots fill to 4. Test the timing with a fake clock, including a player leaving the queue.
- [ ] O6 Client net layer (after: O1)
  `apps/web/src/net.ts` with the transport behind an interface (so tests use a fake): connect, send inputs with
  a sequence number, reconnect with backoff (0.5 s doubling to 8 s) keeping the same token, measure ping.
  Pure `SnapshotBuffer` that interpolates remote warlocks and missiles 100 ms behind the newest snapshot, and
  extrapolates at most 250 ms. Test the buffer and the reconnect schedule.
- [ ] O7 Prediction for your own warlock (after: O6, O2)
  The client predicts its own movement and blink using the shared sim step, keeps unacknowledged inputs by `seq`,
  and on each snapshot rewinds to the server state and replays them. Pure module, tested: no drift when the
  server agrees, a smooth correction (over 100 ms) when it disagrees by under 1 tile, a snap when by more.
- [ ] O8 Online menu and match flow in the web client (after: O6, O4)
  Menu gets Play Online: Quick Play, Create Room (shows the code), Join by code, name entry stored in
  localStorage. Lobby screen lists players, host presses Start, everyone sees the countdown. HUD shows ping and
  a "reconnecting" banner. Server URL comes from `VITE_SERVER_URL`, defaulting to the page's own host with
  `wss:` when served over https. Single-player vs bots keeps working offline.
- [ ] O9 Reconnect and disconnects (after: O4, O6)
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
- [ ] O12 Match records and replay (after: O3)
  The server writes `{seed, cfg, players, inputs per tick}` for each finished match as one JSON line to a file
  chosen by `REPLAY_DIR` (optional). `packages/sim` gets `replay(record)` that re-runs the match and returns the
  final state. Test that replaying a recorded bot match gives the identical final state.
- [ ] O13 Latency and load check (after: O4)
  A script `apps/server/scripts/load.ts` that starts the server on loopback and runs N=20 rooms of 4 bot clients
  for 60 s, then prints tick-time p50/p99, bytes per second per player and dropped inputs. Add the measured
  numbers to `docs/DEPLOY.md` as the capacity guideline. The script is not part of `pnpm test`.

- [ ] D1 CI on every push (after: O1)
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
