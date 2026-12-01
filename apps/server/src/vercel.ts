// The game server as a Vercel Function. `api/ws.mjs` is this file, bundled (pnpm build:api): Vercel runs the one file.
// A Function holds each WebSocket for its maximum duration and instances do not share memory, so a room lives in the instance
// that accepted its players. That is enough for a small prototype; docs/DEPLOY.md says what it costs and when to move on.
import { parseConfig } from "./config.js";
import { buildServer, forwardedIp } from "./main.js";

const built = buildServer({
  config: parseConfig(process.env),
  distDir: "",
  read: () => null, // the web bundle is served by Vercel's CDN, not by this function
  healthAnywhere: true, // /healthz and /ws are rewritten to this function (vercel.json): whatever path asks, a plain request is a health check
  clientIp: forwardedIp, // behind Vercel's proxy the socket's own address is the same for everyone
});

export default built.server;

/** For tests: stops the tick timer, so a process that imported this can end. Vercel ignores it. */
export const stop = built.stop;
