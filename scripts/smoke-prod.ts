// Production smoke check. Run by hand: pnpm smoke:prod https://your-site.vercel.app
// The server URL comes from VITE_SERVER_URL (same value as in Vercel); it falls back to the site's own host.
import { formatResult, runSmoke, siteOrigin } from "./smokeProd";
import type { SocketLike } from "./smokeProd";
import { resolveServerUrl } from "../apps/web/src/serverUrl";

async function main(): Promise<number> {
  const siteUrl = process.argv[2];
  if (!siteUrl) {
    console.error("usage: pnpm smoke:prod <site-url>   (VITE_SERVER_URL=wss://... in the environment)");
    return 2;
  }
  const origin = siteOrigin(siteUrl);
  if (!origin) {
    console.error(`FAIL site-url: not an http(s) URL: ${siteUrl}`);
    return 1;
  }
  const u = new URL(origin);
  const server = resolveServerUrl({ envUrl: process.env.VITE_SERVER_URL, location: { protocol: u.protocol, host: u.host } });
  if (!server.ok) {
    console.error(`FAIL server-url: ${server.error} (set VITE_SERVER_URL to a ws:// or wss:// URL)`);
    return 1;
  }
  console.log(`site ${origin}, server ${server.url}`);
  const results = await runSmoke(server.url, siteUrl, {
    fetch: (url) => fetch(url),
    // Node's WebSocket (undici) accepts a headers option; browsers send Origin on their own.
    openSocket: (url, o) =>
      new (WebSocket as unknown as new (u: string, opts: { headers: Record<string, string> }) => SocketLike)(url, { headers: { Origin: o } }),
    setTimer: (fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    },
  });
  for (const r of results) console.log(formatResult(r));
  const ok = results.every((r) => r.ok) && results.length === 3;
  console.log(ok ? "SMOKE PASS" : "SMOKE FAIL");
  return ok ? 0 : 1;
}

main().then((code) => process.exit(code));
