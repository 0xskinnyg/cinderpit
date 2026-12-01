# Owner checks

Manual checks that need a person with a browser. Tests cannot cover them.

## ASK-11: bots and control of your own warlock online

Closes: ASK-11.

1. Run `pnpm build`, then start the server with `pnpm --filter @cinderpit/server start`, or use the Vercel URL.
2. Open the site in two tabs. In tab 1 choose Play Online, then Create Room. In tab 2 join with the room code.
3. As host (tab 1), press `+` and `-` in the lobby. The bot count must change and the seat count must follow. The guest cannot change it.
4. Start the match. Only the chosen number of bots may appear, and the other seats must stay empty rather than fill up to 4.
5. In the match, check that your own warlock moves, blinks and casts from your input in both tabs, and that the result screen shows at the end.
