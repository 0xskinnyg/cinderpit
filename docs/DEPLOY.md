# Deploying Cinderpit

Two parts, two homes:

| part | where | why |
| --- | --- | --- |
| Web client (the game in the browser, single player vs bots) | **Vercel**, static | Instant, global CDN, preview URL per branch |
| Game server (online PvP, WebSockets, 30 Hz rooms) | **Vercel Function** (`api/ws.mjs`) for now; **Fly.io** or any VPS when it needs to scale | One deploy, one URL, no server to run yourself |

## Game server on Vercel (current)

The same server code runs as a Vercel Function: `api/ws.mjs` is a bundle of `apps/server/src/vercel.ts`, and
`vercel.json` routes `/ws`, `/healthz` and `/metrics` to it. The web client connects to `wss://<your-site>/ws` by default,
so there is nothing to configure: push to `main` and Vercel redeploys both.

- The Vercel project's Root Directory must be the repo root (so `api/` is found).
- `api/ws.mjs` is committed. After any change under `apps/server` or the packages it uses, run `pnpm build:api` and commit
  the result (a test fails if it is stale).
- Players are limited per IP from `X-Forwarded-For`, because every socket arrives from Vercel's proxy.
- Check it: `pnpm smoke:prod https://<your-site>.vercel.app`.

Limits to know about (Vercel Functions WebSockets are in beta):

- A connection ends at the plan's maximum duration (Hobby 300 s, Pro 800 s, Enterprise 1800 s). The client reconnects on its own,
  but a long match on Hobby will see a reconnect.
- Rooms live in one function instance's memory. If a player reconnects to another instance, or the instance is recycled, the room is gone.
  That is fine for friends and testing; it is the reason to move to Fly (below) before real traffic.

## Web on Vercel, first time (about two minutes)

The owner deploys from the Vercel dashboard; no CLI step or other human action is needed from the repo side. The CLI
commands below are optional. Set `VITE_SERVER_URL` in the project settings once the game server exists (see below).

```sh
cd ~/workspace/cinderpit
npx vercel login          # once
npx vercel                # links the project, makes a preview URL
npx vercel --prod         # production
```

`vercel.json` already sets the install and build commands and the output folder (`apps/web/dist`).
To make it automatic, import the GitHub repo in the Vercel dashboard: every push to `main` deploys to production,
every other branch gets a preview URL. No CLI step is needed; the dashboard import is enough.

Root Directory works either way:

- **Repo root (default)**: the root `vercel.json` is used, output `apps/web/dist`.
- **`apps/web`**: `apps/web/vercel.json` is used. It runs install and build from the repo root and uses output `dist`.

If a deploy fails with `No Output Directory named dist found`, check Project Settings > Build and Output Settings:
turn off any Output Directory override, or set it to match the Root Directory above. Also confirm the build
command ran `pnpm build` (not `vite build` alone), since the `index.html` is produced by the full web build.

## Pointing the web client at the game server (after O4 and O8)

Set `VITE_SERVER_URL=wss://your-server.example.com` in the Vercel project's environment variables and redeploy.
Without it, the client connects to the page's own host at `/ws` (on Vercel, the server function above).

## Owner's checklist: go live and smoke check

Only needed to move off the Vercel function. The Fly deploy needs your Fly account, so these steps are instructions only; nothing here is run by the repo's automation.

1. Deploy the image to Fly: `fly launch --no-deploy --copy-config` (first time), then `fly deploy`.
2. Set `ALLOWED_ORIGINS` on Fly to the Vercel site origin (for example `https://your-site.vercel.app`, no trailing slash) in `fly.toml` `[env]`, then `fly deploy` again.
3. In Vercel, set `VITE_SERVER_URL=wss://your-app.fly.dev` (Production environment).
4. Redeploy the web client (Vercel Deployments, Redeploy; env vars are baked in at build time).
5. Run the smoke script against the live site, with the same server URL:

```sh
VITE_SERVER_URL=wss://your-app.fly.dev pnpm smoke:prod https://your-site.vercel.app
```

It prints `PASS` or `FAIL <reason>` for each step and exits non-zero on any failure:
`healthz` (GET `/healthz` returns 200 `ok`), `websocket` (opens with the site's `Origin`, so a wrong `ALLOWED_ORIGINS` fails here),
and `snapshot` (hello, create a room, ready, then the first `snap` arrives). It is not part of `pnpm test`.

## Knowledge base for Vercel questions

No login needed:

```sh
npx vercel@latest docs search "monorepo build settings"
npx vercel@latest kb search "environment variables"
```

## Desktop build (Steam)

The Electron shell lives in `apps/desktop`. It loads `apps/web/dist/index.html` and starts Steam through `steamworks.js`; if Steam is not running the game still opens, without lobbies or achievements.

```
pnpm build                              # web bundle first
pnpm --filter @cinderpit/desktop start  # bundle main + preload to apps/desktop/dist, run in Electron
pnpm --filter @cinderpit/desktop dist   # installers into apps/desktop/release (config: electron-builder.json)
```

Set `STEAM_APP_ID` to your app id (the default test id 480 is used by steamworks.js otherwise). The root `pnpm build` does not build or launch Electron. Lobby wiring and the check inside Steam are still open (see `backlog.md`, G8).

## Game server: Docker image

The `Dockerfile` builds the web bundle with pnpm, then copies a production-only server tree
(`pnpm deploy --prod`) plus `apps/web/dist` into a slim Node 22 image that runs as the non-root `node` user.
The server serves the web bundle itself, so the image alone is a working site.

```sh
docker build -t cinderpit .
docker run --rm -p 8080:8080 -e ALLOWED_ORIGINS=http://localhost:8080 cinderpit
curl localhost:8080/healthz
```

## Environment variables

| name | default | meaning |
| --- | --- | --- |
| `PORT` | `8080` | listen port |
| `MAX_ROOMS` | `100` | most rooms at once |
| `ALLOWED_ORIGINS` | empty | comma-separated browser origins allowed to connect |
| `WEB_DIST_DIR` | `apps/web/dist` (`/app/web` in the image) | folder the server serves |
| `MIN_STAKE_LAMPORTS` / `MAX_STAKE_LAMPORTS` | `10000000` / `1000000000` | wager limits |
| `MAX_MSGS_PER_SEC`, `MAX_VIOLATIONS`, `MAX_MSG_BYTES`, `MAX_CONN_PER_IP` | `60`, `3`, `4096`, `10` | abuse limits |
| `IDLE_LOBBY_MS`, `EMPTY_ROOM_MS` | `600000`, `60000` | room cleanup |
| `REPLAY_DIR` | unset | write finished-match records here (mount a volume) |

Secrets such as a settle keypair are never baked into the image or `fly.toml`; set them with `fly secrets set`
or a root-only env file on a VPS.

## Health and metrics

- `GET /healthz` returns 200 when the server is up (used by the Fly health check).
- `GET /metrics` returns plain-text counters: rooms, players, ticks, dropped messages.
- Logs are one JSON object per line on stdout (room created, match ended, limit hit).

## Fly.io

```sh
fly launch --no-deploy --copy-config   # first time; keeps the repo's fly.toml, pick your app name
fly deploy
fly secrets set SOME_SECRET=...        # only if a feature needs one
fly status && fly logs
```

Edit `ALLOWED_ORIGINS` in `fly.toml` to your Vercel URL. Keep one machine: rooms live in memory.

## Any VPS with Caddy (TLS)

```sh
docker build -t cinderpit:$(git rev-parse --short HEAD) .
docker run -d --name cinderpit --restart unless-stopped -p 127.0.0.1:8080:8080 \
  -e ALLOWED_ORIGINS=https://play.example.com cinderpit:$(git rev-parse --short HEAD)
```

`/etc/caddy/Caddyfile` (Caddy gets the certificate and proxies WebSockets with no extra config):

```
play.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Then `sudo systemctl reload caddy`. Point the Vercel client at it with `VITE_SERVER_URL=wss://play.example.com`.

## Capacity guideline

Measured with `pnpm --filter @cinderpit/server load` (`apps/server/scripts/load.ts`): the server on loopback, 20 rooms of
4 bot clients (80 players) for 60 s, bots sending inputs at 20 Hz. Change the run with `ROOMS` and `SECONDS`.
Matches that end are re-queued, so the room count stays at 20.

| Measure | Result |
| --- | --- |
| Tick time p50 (server loop, 30 Hz) | 4.2 ms |
| Tick time p99 | 9.5 ms |
| Bytes per second per player (server to client) | about 35 KB/s |
| Dropped inputs | 0 |

Machine: Apple M4, 10 cores, 16 GiB, Node v23.8.0, macOS. The load generator ran on the same machine as the server, so
treat the tick times as a rough upper bound for one server process. The budget per tick is 33.3 ms: 20 rooms use about
13% of it at p50 and 29% at p99. Rule of thumb: one process holds 20 rooms comfortably; stay under about 60 rooms
(`MAX_ROOMS`) before you re-measure on the real host, and re-run the script after any change to the sim or the snapshot size.
Plan bandwidth at about 35 KB/s per player, so 80 players is roughly 2.8 MB/s out.

## Rolling back

- Fly: `fly releases` to find the last good version, then `fly deploy --image <image from that release>`
  (`fly releases --image` shows the image refs).
- VPS: keep the previous image tag. `docker rm -f cinderpit`, then `docker run` again with the old tag.
- Web on Vercel: Deployments, pick the last good one, Promote to Production (or `npx vercel rollback`).
