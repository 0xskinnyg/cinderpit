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
