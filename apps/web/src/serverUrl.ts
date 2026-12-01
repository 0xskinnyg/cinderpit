// Pure server URL resolution. No DOM: callers pass in the env value and a location-like object.
export interface LocationLike { protocol: string; host: string }

export type ServerUrlResult =
  | { ok: true; url: string }
  | { ok: false; error: "bad_env_url" | "bad_location" | "no_server_configured" };

const WS_URL = /^wss?:\/\/[^\s/?#]+([/?#]\S*)?$/i;

/** `VITE_SERVER_URL` wins if set; otherwise the page host (except on `*.vercel.app`, which has no server), `wss:` over https and `ws:` over http. */
export function resolveServerUrl(input: { envUrl?: string | undefined; location: LocationLike }): ServerUrlResult {
  const env = input.envUrl?.trim();
  if (env) return WS_URL.test(env) ? { ok: true, url: env } : { ok: false, error: "bad_env_url" };
  const { protocol, host } = input.location;
  if (!host || /[\s/]/.test(host)) return { ok: false, error: "bad_location" };
  // Vercel hosts only the static bundle: there is no WebSocket server on that host to fall back to.
  if (/(^|\.)vercel\.app(:\d+)?$/i.test(host)) return { ok: false, error: "no_server_configured" };
  if (protocol === "https:") return { ok: true, url: `wss://${host}` };
  if (protocol === "http:") return { ok: true, url: `ws://${host}` };
  return { ok: false, error: "bad_location" };
}
