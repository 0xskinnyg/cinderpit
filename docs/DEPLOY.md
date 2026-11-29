# Deploying Cinderpit

Two parts, two homes:

| part | where | why |
| --- | --- | --- |
| Web client (the game in the browser, single player vs bots) | **Vercel**, static | Instant, global CDN, preview URL per branch |
| Game server (online PvP, WebSockets, 30 Hz rooms) | **Fly.io** or any VPS (see backlog O11) | Needs one long-lived process per set of rooms |

Vercel Functions can now serve WebSockets, but a connection ends when the function reaches its maximum duration,
reconnects may land on another instance, and room state would have to live in an external store. A 30 Hz
authoritative room loop is a poor fit for that, so the game server stays on a plain Node host.

## Web on Vercel, first time (about two minutes)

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
Without it, the client uses the page's own host.

## Knowledge base for Vercel questions

No login needed:

```sh
npx vercel@latest docs search "monorepo build settings"
npx vercel@latest kb search "environment variables"
```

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

## Rolling back

- Fly: `fly releases` to find the last good version, then `fly deploy --image <image from that release>`
  (`fly releases --image` shows the image refs).
- VPS: keep the previous image tag. `docker rm -f cinderpit`, then `docker run` again with the old tag.
- Web on Vercel: Deployments, pick the last good one, Promote to Production (or `npx vercel rollback`).
