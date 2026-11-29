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
