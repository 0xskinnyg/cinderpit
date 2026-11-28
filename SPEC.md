# CINDERPIT — Spec

Working title. A PvP arena brawler in the spirit of the WC3 *Warlock* custom map, drawn entirely as ASCII "Asciimages". This file is the source of truth. Milestone order is in section 12.

## 1. Pitch

Warlocks fight on a floating stone disc over lava. Every spell hurts a little and shoves a lot. The more damage you have taken, the further you fly. Lava burns. The disc shrinks on a timer. Last warlock standing wins the round. First to N round wins takes the match.

Why it can sell: 5-minute matches, skill-expressive spells (aim, lead, bait, combo), instantly readable, strong visual identity (a living ASCII picture, not a tile grid), cheap to run (browser first, Steam wrapper later).

## 2. Source material (mined from Warlock CE 1.06n)

Numbers below come from the map's own strings and script; they are the starting point, then retuned for feel.

- Arena starts at `9 + sqrt(players)` tiles radius. One tile = 128 WC3 units.
- Shrink: every `15 * sqrt(alive)` seconds the safe radius drops by 1 tile; outside is lava.
- Lava: damage tick every 0.1s while standing on lava, unless immortal. Deaths on lava credit the last player who damaged you.
- Damage is "points"; knockback scales with damage taken (and per-item knockback multipliers).
- Rounds: shop phase between rounds (40s first, 30s after), start gold 20, +10 per round. Win = 2 pts, kill = 1 pt. Revive 10s, immortal 4s (modes only).
- Spell slots by hotkey: G fireball, D bolts, E area, R mobility, C defence, T projectiles, Y control, F ultimate.

## 3. Design pillars

1. **Position is the health bar.** Edge = danger. Knockback is the main threat.
2. **Every spell has a counter.** Dodge, shield/reflect, blink, out-trade.
3. **Readable chaos.** One glance tells you who is where, who is about to die, what is incoming.
4. **Short.** Rounds 30–90 s. Shrink guarantees an end.
5. **Deterministic.** Same seed + same inputs = same match (replays, netcode, tests).

## 4. Simulation (packages/sim)

Pure TypeScript. No I/O, no clock, no `Math.random`. Fixed step `dt = 1/30` s. World units are tiles; arena centre at (0,0).

### 4.1 State
`Game { tick, rng, cfg, arena, warlocks[], missiles[], zones[], events[], phase, winner }`.

### 4.2 Warlock
- `hp` 100, `taken` (damage received this round, drives knockback), `pos`, `vel` (knock velocity), `dest` (move target), `cd[spell]`, `shield`, `stun`, `immortal`, `lastHitBy`, `lastHitTick`.
- Move speed 2.6 tiles/s toward `dest`. Stun blocks move and cast.
- Knock velocity decays by `exp(-2.2 dt)`.
- Bodies have radius 0.45 and push apart.

### 4.3 Damage and knockback
`hit(target, dmg, dir, kb)`: `hp -= dmg`, `taken += dmg`, `vel += dir * dmg * KB * kb * (1 + taken / 45)`. `KB = 0.55`. A hit while `shield` reflects missiles (see spells) and nothing else.

### 4.4 Arena and lava
- `radius0 = 9 + sqrt(n)`. `target` drops 1 every `shrinkEvery = shrinkBase * sqrt(alive)` seconds (`shrinkBase` default 7 in the web build; 15 matches the map). Min radius 2.5.
- Actual radius eases toward target at 0.6 tiles/s. An event warns 3 s ahead.
- Outside actual radius: lava, `lavaDps = 18` hp/s, unless immortal. Kill credit: `lastHitBy` within 8 s.

### 4.5 Spells (v1 slice)

| Key | Spell | Rules | Source |
|---|---|---|---|
| Q | Fireball | missile 11 t/s, r 0.4, dmg 7, cd 4.8 | G |
| F | Lightning | 0.55 s telegraph at point, hits closest warlock within 1.1, dmg 7, strong kb; detonates fireballs within 1.4 (AoE 5, r 1.9) | D |
| E | Meteor | 1.2 s telegraph, r 1.76, dmg 11 centre → 6 edge, radial kb, cd 20 | E |
| R | Blink | teleport up to 6 t, cd 16, cuts knock velocity 20 % | R |
| T | Boomerang | goes to target point, returns; first hit stuns 0.8 s, dmg 6.6, cd 20 | T |
| Y | Dark Matter | slow orb to point, becomes a 2.4 s well r 3.2 pulling warlocks and missiles, dmg 0.3/s, cd 21 | Y |
| C | Reflect | 2.2 s, missiles that touch you turn around and change owner, cd 25 | C |

Global `cooldownScale` (default 0.6 in web) speeds up play without touching the table.

### 4.6 Round flow
`countdown (3 s) → fight → over`. Over when ≤ 1 alive (only if started with ≥ 2). Match: first to 3 round wins. Scoreboard: wins, kills.

### 4.7 Bots
Bots are pure functions `(state, id, brain) → Input` with their own seeded RNG; same interface as a human or network player. Behaviours: stay off the edge, lead fireballs, hold a spell rotation, reflect incoming missiles, blink away from lava, three difficulty levels via reaction delay and aim error.

## 5. Input

`Input = { move?: {x,y}, cast?: {spell, x, y} }` per player per tick. Mouse: right-click or WASD to move, hotkey casts at cursor (Q fireball, F lightning, E meteor, R blink, T boomerang, Y dark matter, C reflect). Touch is out of scope for v1.

## 6. Asciimage renderer (packages/render + apps/web)

Goal: the screen is a *picture made of characters*, not a tile map.

1. Draw the world to a tiny offscreen canvas (1 pixel per character cell, cell aspect 1:2 compensated) using soft shapes: radial glow for fireballs, noise-animated lava, rim-lit stone disc, warning ring.
2. `asciify(rgba, cols, rows, t)` maps luminance to a glyph ramp and keeps colour (quantised). Pure function, unit-tested.
3. A crisp overlay draws names, HP bars, warlock sprites and UI text as real glyphs.
4. Cosmetics (embers, hit sparks) are client-only, driven by sim events, never fed back into the sim.

Targets: 120×50 grid at 60 fps in a mid laptop browser.

## 7. Networking and production online play (PRIORITY)

Online PvP is the next milestone and ships before more content.

### 7.1 Architecture
- Authoritative server runs the same sim at a fixed 30 Hz. Clients send inputs only; they never send positions,
  damage or cooldowns. Snapshots go out every 2nd tick (15 Hz) with events, under 2 KB each.
- The client predicts its own warlock, interpolates everyone else 100 ms behind, and reconciles on each snapshot.
- Protocol is JSON over WebSocket, zod-typed in `packages/protocol`, 4 KB per message at most.
- One Node process hosts many rooms (a room is a plain object driven by `advance(now)`); scale by adding processes,
  each with its own rooms. A match lives in one process.

### 7.2 Rooms and matchmaking
- Quick play (4 players, bots fill after 8 s), create room with a 5-letter code, join by code. 2 to 6 players.
- A dropped player keeps the seat for 30 s, a bot plays it meanwhile, the same token reclaims it.

### 7.3 Production requirements
- TLS (`wss`) in front of the server; the server itself validates `Origin`.
- Limits: 60 msgs/s per connection, 4 KB per message, 10 connections per IP, idle lobbies closed after 10 min.
- `/healthz`, `/metrics`, structured JSON logs, graceful shutdown on SIGTERM.
- One container image serves both the API and the static web build. Deploy target: Fly.io, with any VPS as fallback.
- Match records (seed, config, inputs) can be written for replay and for debugging cheating reports.
- Capacity target: 100 concurrent rooms (400 players) per small instance; measured numbers go in `docs/DEPLOY.md`.

### 7.4 On-chain PvP on Solana (PRIORITY, devnet first)

Goal: a playable wagered multiplayer match on a local validator and on Solana devnet (testnet also works) soon.
Test SOL only: `solana airdrop` / `requestAirdrop` funds every wallet. Mainnet is out of scope until the owner says so.

- **Trust model.** The game stays off-chain: the authoritative 30 Hz server (7.1) plays the match. The chain does
  what it is good at: holds the entry fees in escrow and pays the winner. It never simulates the game.
- **Stack.** Everything is TypeScript strict on pnpm, like the rest of the repo, with `@solana/web3.js` 1.x and
  vitest. The one exception is the program itself: Solana programs are Rust (Anchor), in `apps/chain`.
- **Program (`apps/chain`).** `Config` account (settle authority, fee in basis points capped at 500, treasury).
  `Match` PDA seeded `["match", match_id]`: stake in lamports, 2 to 6 players, state Open, Locked, Settled or
  Cancelled, a settle deadline, a result hash. Instructions: `create_match`, `join_match`, `leave_match` (before
  lock), `lock_match`, `settle(winner, result_hash)` signed by the authority only, `refund` (anyone, after the
  deadline if not settled). Invariants: exact stake, no double join, winner is a member, settle once, lamports
  conserved (pot = payout + fee), accounts closed after payout. Program tests run in-process (litesvm or
  program-test), never against a network.
- **TypeScript client (`packages/chain`, no I/O).** PDA derivation, instruction builders, account decoders, pot and
  fee math in `bigint`, the cluster allowlist. Mainnet is refused in code: only `localnet`, `devnet`, `testnet`.
- **Server.** A `Settler` interface (fake in tests, web3.js in production) lets the server open and settle matches.
  A paid room starts only when every seat has deposited on chain. Wallet binding: the player signs a server nonce
  (ed25519), and the session token is tied to that public key. Free rooms keep working with no wallet.
- **Web client.** Wallet Standard adapter (Phantom, Solflare) plus a built-in dev wallet with an airdrop button for
  devnet. `VITE_SOLANA_CLUSTER` defaults to `localnet`. Menu gets Wagered Room: stake, deposit status, explorer link.
- **Keys.** No keypair is ever committed or logged (`.gitignore` and a test). The settle authority key comes from
  `SETTLE_KEYPAIR_PATH`; it holds no funds beyond fees. Live scripts (airdrop, devnet end to end) live in
  `apps/chain/scripts/` and are not part of `pnpm test`.
- **Done when.** Two browsers on a local validator each deposit, play a match to the end, and the winner's balance
  rises by the pot minus the fee. The same flow works on devnet with `docs/SOLANA.md` as the runbook.

## 8. Progression and economy (post-slice)

Between rounds: shop with gold (see 2). Spell upgrades up to level 6 (+damage, −cooldown, per the map tables), armour/boots/ring items. Second spell mode per slot. Ultimate on F.

## 9. Steam path

Electron or Tauri shell around the same web bundle, `steamworks.js` for lobbies/achievements/rich presence, Steam relay or WebSocket matchmaking, cloud saves for cosmetics. Monetisation: paid base game + cosmetic Asciimage themes (ember, ice, void, CRT). No pay-to-win.

## 10. Quality rules

- TypeScript strict, pnpm workspaces. `pnpm typecheck && pnpm test` before every commit.
- `sim`, `render` core and `protocol` do no I/O.
- Every guard and stop condition has a test. No guard without a test.
- Tests never touch the network or a real browser.
- One concern per commit, conventional messages. No force-push to `main`.
- Do not change `SPEC.md` or `docs/DECISIONS.md` unless the task says so.

## 11. Definition of "playable"

Open the page, press Play, fight 3 bots on a shrinking lava disc with all 7 spells, see a winner, play again. No install, no network.

## 12. Milestones

- **M0** spec, repo, tooling.
- **M1** sim + bots + tests.
- **M2** Asciimage renderer + web client → playable solo. *(this drop)*
- **M3 (now)** online PvP in production: protocol, server, client netcode, lobby, hardening, deploy. See `backlog.md` O1 to O13.
- **M3b (now)** on-chain PvP on Solana devnet and local validator (7.4). See `backlog.md` C1 to C10.
- **M4** shop, upgrades, second spell modes, ultimates.
- **M5** audio, menus, settings, replays.
- **M6** Steam shell, achievements, playtest, balance.
