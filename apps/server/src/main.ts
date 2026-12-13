import { createServer } from "node:http";
import type { IncomingMessage, Server } from "node:http";
import { readFileSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { WebSocketServer } from "ws";
import { parseConfig } from "./config.js";
import type { ServerConfig } from "./config.js";
import { Hub } from "./hub.js";
import { TICK_MS } from "./room.js";
import { Metrics } from "./metrics.js";
import { createLogger } from "./log.js";
import type { Logger } from "./log.js";
import { routeHttp } from "./http.js";
import type { StaticReader } from "./static.js";
import { settlerFromConfig } from "./chainWiring.js";
import type { Settler } from "./settler.js";

/** Reads files under `root` only; anything resolving outside it (or not a regular file) is absent. */
export function fsReader(root: string): StaticReader {
  const base = resolve(root);
  return (rel) => {
    const full = resolve(base, rel);
    if (!full.startsWith(base + sep)) return null;
    try {
      if (!statSync(full).isFile()) return null;
      return readFileSync(full);
    } catch {
      return null;
    }
  };
}

/**
 * The address a connection counts against for the per-IP limit. Behind a proxy (Vercel) the socket's own address is the proxy's,
 * so every player would share one budget: the caller says where the real address is.
 */
export type ClientIp = (req: IncomingMessage) => string;

export const socketIp: ClientIp = (req) => req.socket.remoteAddress ?? "unknown";

/** The first address of `X-Forwarded-For`, which the platform sets itself (a client's own copy of the header is replaced, not kept). */
export const forwardedIp: ClientIp = (req) => {
  const v = req.headers["x-forwarded-for"];
  const first = (Array.isArray(v) ? v[0] : v)?.split(",")[0]?.trim();
  return first || socketIp(req);
};

/**
 * `ws` refuses (close code 1009) a message over this many times `maxMsgBytes` before buffering it. Kept above 1 so a slightly
 * oversized message still reaches the Hub and gets `too_large`.
 */
const FRAME_CAP_FACTOR = 4;

export interface StartOptions {
  config: ServerConfig;
  distDir: string;
  /** Where the web bundle is read from. Default: files under `distDir`. A host that serves the bundle itself passes `() => null`. */
  read?: StaticReader;
  /** Default: the socket's address. */
  clientIp?: ClientIp;
  /** See HttpDeps.healthAnywhere. */
  healthAnywhere?: boolean;
  logger?: Logger;
  /** Called with how long each server loop tick took (ms). */
  onTickMs?: (ms: number) => void;
  /** Monotonic clock in ms used to time ticks. Default performance.now. */
  tickClock?: () => number;
  /** On-chain settlement for wagered matches; absent means no wagers. `main` builds it from the config. */
  settler?: Settler;
}

export interface Running {
  server: Server;
  hub: Hub;
  metrics: Metrics;
  settler?: Settler;
  port(): number;
  /** Stops everything. `done` is called once the HTTP server has no connections left. */
  close(done?: () => void): void;
}

/** Everything a server is, without listening on a port: a host that listens for it (Vercel Functions) takes `server` as it is. */
export type Built = Omit<Running, "port"> & { stop(): void };

export function buildServer(opts: StartOptions): Built {
  const { config } = opts;
  const metrics = new Metrics();
  const logger = opts.logger ?? createLogger((l) => process.stdout.write(l + "\n"), () => Date.now());
  const hub = new Hub({
    maxRooms: config.maxRooms,
    rand: Math.random,
    limits: {
      maxMsgsPerSec: config.maxMsgsPerSec,
      maxViolations: config.maxViolations,
      maxMsgBytes: config.maxMsgBytes,
      maxConnPerIp: config.maxConnPerIp,
      idleLobbyMs: config.idleLobbyMs,
      emptyRoomMs: config.emptyRoomMs,
      allowedOrigins: config.allowedOrigins,
    },
    onEvent: (e) => {
      switch (e.type) {
        case "room_created":
          metrics.inc("rooms_created_total");
          logger.log("room_created", { code: e.code });
          break;
        case "match_ended":
          metrics.inc("matches_ended_total");
          logger.log("match_ended", { code: e.code });
          break;
        case "limit_hit":
          metrics.inc("limit_hits_total");
          logger.log("limit_hit", { limit: e.limit });
          break;
        case "message_dropped":
          metrics.inc("dropped_messages_total");
          break;
      }
    },
  });
  const tickClock = opts.tickClock ?? (() => performance.now());
  const read = opts.read ?? fsReader(opts.distDir);
  const clientIp = opts.clientIp ?? socketIp;
  const server = createServer((req, res) => {
    const r = routeHttp(req.method ?? "GET", req.url ?? "/", { metrics, gauges: () => ({ rooms: hub.roomCount, players: hub.playerCount }), read, ...(opts.healthAnywhere ? { healthAnywhere: true } : {}) });
    res.writeHead(r.status, r.headers);
    res.end(r.body);
  });
  const wss = new WebSocketServer({ server, maxPayload: config.maxMsgBytes * FRAME_CAP_FACTOR });
  wss.on("connection", (ws, req) => {
    const origin = req.headers.origin;
    const conn = hub.connect(
      { send: (t) => ws.send(t), close: (c, r) => ws.close(c, r) },
      { ip: clientIp(req), ...(origin !== undefined ? { origin } : {}) },
    );
    ws.on("message", (data) => conn.message(data.toString()));
    ws.on("close", () => conn.close());
    ws.on("error", () => ws.close());
  });
  const timer = setInterval(() => {
    metrics.inc("ticks_total");
    const t0 = tickClock();
    hub.advance(Date.now());
    opts.onTickMs?.(tickClock() - t0);
  }, TICK_MS);
  return {
    server, hub, metrics,
    ...(opts.settler ? { settler: opts.settler } : {}),
    stop: () => {
      clearInterval(timer);
      hub.shutdown();
      wss.close();
    },
    close: (done) => {
      clearInterval(timer);
      hub.shutdown();
      wss.close();
      server.close(() => done?.());
    },
  };
}

export function startServer(opts: StartOptions): Promise<Running> {
  const { config } = opts;
  const logger = opts.logger ?? createLogger((l) => process.stdout.write(l + "\n"), () => Date.now());
  const built = buildServer({ ...opts, logger });
  return new Promise((ok) => {
    built.server.listen(config.port, () => {
      const addr = built.server.address();
      const port = typeof addr === "object" && addr ? addr.port : config.port;
      logger.log("listening", { port });
      ok({ server: built.server, hub: built.hub, metrics: built.metrics, ...(built.settler ? { settler: built.settler } : {}), port: () => port, close: built.close });
    });
  });
}

/** Entry point: `node --import tsx apps/server/src/main.ts`. Not run on import. */
export function main(env: Readonly<Record<string, string | undefined>>): Promise<Running> {
  const config = parseConfig(env);
  const settler = settlerFromConfig(config.chain, { nowSec: () => Math.floor(Date.now() / 1000) });
  return startServer({ config, distDir: env.WEB_DIST_DIR ?? "apps/web/dist", ...(settler ? { settler } : {}) });
}
