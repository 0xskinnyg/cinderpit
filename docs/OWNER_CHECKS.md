# Owner checks

Manual checks that need a person with a browser. Tests cannot cover them.

## ASK-11: bots and control of your own warlock online

Closes: ASK-11.

1. Run `pnpm build`, then start the server with `PORT=8080 WEB_DIST_DIR=apps/web/dist pnpm exec vite-node apps/server/src/start.ts` and open `http://127.0.0.1:8080`. The server serves the web bundle itself. Or use the deployed Vercel URL. (`pnpm dev` runs only the web client, so it has no game server to play online against.)
2. Open the site in two tabs. In tab 1 choose Play Online, then Create Room. In tab 2 join with the room code.
3. As host (tab 1), press `+` and `-` in the lobby. The bot count must change and the seat count must follow. The guest cannot change it.
4. Start the match. Only the chosen number of bots may appear, and the other seats must stay empty rather than fill up to 4.
5. In the match, check that your own warlock moves, blinks and casts from your input in both tabs, and that the result screen shows at the end.

## Numbered checklist

Do these in order. Setup A is shared by checks 1 to 4. Each item names the backlog task it closes.

Setup A: run `pnpm build`, then start the server with `PORT=8080 WEB_DIST_DIR=apps/web/dist pnpm exec vite-node apps/server/src/start.ts` and open `http://127.0.0.1:8080`. Or open the Vercel URL, `https://cinderpit.vercel.app`. `pnpm dev` runs only the web client, so it cannot play online.

### 1. Rooms and bots follow the seat count

Closes: ASK-11 (bots add/remove) and the lobby half of ASK-7.

1. Do Setup A. Open the site in two tabs.
2. Tab 1: Play Online, then Create Room. Note the code.
3. Tab 2: Join with that code.
4. Tab 1 (host): press `+` and `-` in the lobby. Look for: the bot count changes, the seat count follows, and the guest in tab 2 cannot change it.

### 2. Own warlock moves and casts, result screen shows

Closes: ASK-11 (control of your own warlock) and the match half of ASK-7.

1. Continue from check 1 and start the match.
2. Look for: only the chosen number of bots appear and the other seats stay empty. Your own warlock moves, blinks and casts from your input in both tabs. The HUD shows ping, and the result screen shows at the end.

### 3. Pillars and terrain render and block missiles

Closes: G5 and CIN-39 (manual browser check only).

1. Do Setup A and play single player, then repeat in an online match.
2. Look for: the larger map, pillars, ice and platforms are drawn. A fireball that hits a pillar stops there. Lightning from the sky still hits a player standing under it. Bots do not walk into pillars. If they do, note it, because CIN-39 keeps that item open.

### 4. Sound and key rebinding

Closes: G6 (manual browser check only).

1. Do Setup A and open the settings screen.
2. Look for: sound plays on casts, hits and deaths, and the volume setting changes it. Rebind a spell key, return to a match, and check that the new key casts and the old one does not. Reload the page and check that the binding is kept.

### 5. Production smoke check

Closes: ASK-7 (production run). It does not close the browser checks above.

1. Set `VITE_SERVER_URL` to the same `ws://` or `wss://` value as in Vercel.
2. Run `pnpm smoke:prod https://cinderpit.vercel.app`. It first prints a `site ... server ...` line. Use it to confirm which server URL was tested.
3. Look for: `PASS healthz`, `PASS websocket`, `PASS snapshot`, then `SMOKE PASS`. A failure prints `FAIL <step>: <reason>` and then `SMOKE FAIL`. The script stops at the first failing step.

### 6. Scourge ultimate on `F`

Closes: G4 (manual browser check only).

1. Do Setup A. Open the site in two tabs, then play online: tab 1 Play Online, then Create Room, tab 2 joins with the code, and the host starts the match.
2. When the shop opens between rounds, buy Scourge. It is the fourth item, so press `4`. It costs 25 gold, so you need enough gold first.
3. In the next round, press `F` to cast it.
4. Look for: the shop shows Scourge as owned, and the HUD gold line lists SCOURGE. `F` casts a blast centred on your warlock that damages nearby warlocks and never hurts you. The cast makes a sound. The spell then recharges (60 s cooldown).

### 7. VICTORY or DEFEAT screen and leaving it

Closes: CIN-55 (manual browser check only).

1. Do Setup A. Play an online match to the end, as in check 2.
2. Look for: the result screen shows `VICTORY` if you won, or `DEFEAT` if you lost. A spectator sees `<name> WINS` instead.
3. Press `Enter` on the result screen. Look for: the online entry menu (Create Room / Quickplay).
4. Press `ESC` on the online entry menu. Look for: the main menu.
5. From the main menu, press `O` to open Play Online again. Look for: the online entry menu.

### 8. Three maps and the muted palette

Closes: CIN-56 (browser check only).

The maps are `MAPS` in `packages/sim/src/game.ts`. The game does not show a map name, so tell them apart by terrain count:

| Map | Pillars | Ice | Platforms |
| --- | --- | --- | --- |
| Cinderpit | 3 | 2 | 2 |
| Frostfield | 2 | 4 | 1 |
| Ruins | 6 | 0 | 3 |

How a map is picked (read from the code, no menu control exists):

- Single player: there is no map picker. `newGame` in `apps/web/src/main.ts` makes a random seed and `soloConfig` (`apps/web/src/soloConfig.ts`) uses `mapForSeed(seed)`, which is `seed % 3`. Each new game picks a map at random. Press `Enter` to start, `Esc` to go back to the menu, `Enter` again for a new game, and repeat until you have seen all three. The menu's background demo (keys `2` to `6`) also picks a map this way.
- Online: known gap. `Hub` makes every room with `new Room({ seed, code })` (`apps/server/src/hub.ts`) and no `map`, so `Room` falls back to map 0. Online is always Cinderpit. Frostfield and Ruins cannot be picked online yet. Only check Cinderpit online.

Steps:

1. Do Setup A. Press `Enter` to play single player. Restart with `Esc`, then `Enter`, until you have seen Cinderpit, Frostfield and Ruins. Count the pillars, ice and platforms to tell which is which.
2. On each map, look for: your own warlock is clearly visible against the terrain and the background, and the colours cause no eye strain over a minute of play. Missiles, lava and other warlocks are still easy to tell apart.
3. Press `S` on the menu to open settings. Move to the THEME row and change it with `Left` and `Right`. Look for: the muted palette reads well on each theme, and your warlock stays clearly visible on every map.
4. Play an online match (Play Online, Create Room, start). Look for: the map is Cinderpit (3 pillars, 2 ice, 2 platforms), and your own warlock is clearly visible there too.

### 9. Pixel font in the menu, HUD and lobby

Closes: CIN-57.

The font is Press Start 2P (`apps/web/src/font.ts`). If it fails to load, the canvas falls back to a monospace font, so the check is that you see the pixel glyphs.

1. Do Setup A. Look at the main menu. Look for: the pixel font is used, the title and the `[ ENTER ]`, `[ O ]` and `[ S ]` lines are fully inside the screen, and no line is clipped or overflows.
2. Press `S` for settings. Look for: every row, including the long key-hint line at the bottom, fits on screen. Press `Esc` to go back.
3. Press `Enter` and play single player. Look for: the HUD (health, cooldowns, gold, round text) uses the pixel font and nothing is cut off or overlaps. Play to the end of a round and look at the round-end and result lines.
4. Press `O` for Play Online, then Create Room. Look for: the lobby (room code, seats, bot count, names) uses the pixel font with no overflow or clipped text. Join from a second tab and check the roster with two names.
5. Resize the window smaller and larger. Look for: the text re-fits the grid and stays inside the screen.

## IMP-15: local chain e2e

Replaces IMP-9. This check needs a terminal, not a browser. **A PASS is not yet possible.** No run of the script is recorded here: the output below is read from the code (`apps/chain/scripts/e2e-local.ts` and `e2e-lib.ts`).

### Prerequisites

Localnet only. The script stops if `CINDERPIT_CLUSTER` is set to anything else.

- The Rust/Anchor toolchain, with `cargo build-sbf`. `apps/chain/rust-toolchain.toml` pins Rust 1.81.0. The script does not call the `anchor` CLI.
- The `solana` CLI and `solana-test-validator` on your `PATH`.
- Workspace dependencies installed (`pnpm install`).
- No validator already running. The script uses `http://127.0.0.1:8899`.

### Command

From the repo root:

```sh
pnpm e2e:local
```

`apps/chain/package.json` defines no `e2e` script.

### Expected output today

The script builds the program, starts a validator with it preloaded, airdrops three throwaway wallets and starts the server on a free loopback port. If all of that works, it ends with these lines and a non-zero exit:

```
validator up, program loaded, wallets funded
FAIL: match step failed: match step not implemented: playMatch needs the on-chain Settler and wager rooms in the server
```

Any other message means something else went wrong. The script discards the server's output, so for `server did not become healthy`, start the server by hand to see the error: `pnpm --filter @cinderpit/server exec tsx src/start.ts`.

### Still missing

- `playMatch` in `apps/chain/scripts/e2e-local.ts` is a stub that only throws.
- The program (`apps/chain/programs/cinderpit/src/lib.rs`) has `initialize_config`, `create_match` and `join_match` only. It has no `settle` or `refund` instruction, nor the `lock_match` and `leave_match` that `SPEC.md` also lists.
- The server has the `Settler` interface and a `FakeSettler` (`apps/server/src/settler.ts`), but no on-chain `Settler`.
- `WageredRoom` (`apps/server/src/wagerRoom.ts`) is exported but not used by `hub.ts`, `main.ts` or `start.ts`.
- The script never sends `initialize_config`, so no settle authority or fee is set on chain.

### Decision for the owner

Make this before the wiring is planned: **which key signs the settle and refund transactions on localnet, and how does the server receive it?**

- `SPEC.md` says `settle` is signed by the authority only, and the settle authority key comes from `SETTLE_KEYPAIR_PATH`. It says anyone may send `refund` after the deadline, so the open point for refund is which key the server uses to send it. The server does not read `SETTLE_KEYPAIR_PATH` today.
- The script generates its authority keypair in memory, funds it, and does not pass it to the server.
- Commit `f4e1a39`, which is not on this branch or `main`, uses a different input: `SOLANA_RPC_URL` with `AUTHORITY_KEY`. It adds a `ChainSettler` that still needs a real chain client. Your answer should say which names to use.

Never commit a keypair.
