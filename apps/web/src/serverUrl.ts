// Pure server URL resolution. No DOM: callers pass in the env value and a location-like object.
export interface LocationLike { protocol: string; host: string }

export type ServerUrlResult =
  | { ok: true; url: string }
  | { ok: false; error: "bad_env_url" | "bad_location" };

const WS_URL = /^wss?:\/\/[^\s/?#]+([/?#]\S*)?$/i;

/** `VITE_SERVER_URL` wins if set; otherwise the page host at `/ws` (on Vercel that path is the server function), `wss:` over https and `ws:` over http. */
export function resolveServerUrl(input: { envUrl?: string | undefined; location: LocationLike }): ServerUrlResult {
  const env = input.envUrl?.trim();
  if (env) return WS_URL.test(env) ? { ok: true, url: env } : { ok: false, error: "bad_env_url" };
  const { protocol, host } = input.location;
  if (!host || /[\s/]/.test(host)) return { ok: false, error: "bad_location" };
  if (protocol === "https:") return { ok: true, url: `wss://${host}/ws` };
  if (protocol === "http:") return { ok: true, url: `ws://${host}/ws` };
  return { ok: false, error: "bad_location" };
}
