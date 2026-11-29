import { createServer } from "node:http";
import type { Server } from "node:http";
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

export interface StartOptions {
  config: ServerConfig;
  distDir: string;
  logger?: Logger;
  /** Called with how long each server loop tick took (ms). */
  onTickMs?: (ms: number) => void;
  /** Monotonic clock in ms used to time ticks. Default performance.now. */
  tickClock?: () => number;
}

export interface Running {
  server: Server;
  hub: Hub;
  metrics: Metrics;
  port(): number;
  close(): void;
}

export function startServer(opts: StartOptions): Promise<Running> {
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
  const read = fsReader(opts.distDir);
  const server = createServer((req, res) => {
    const r = routeHttp(req.method ?? "GET", req.url ?? "/", { metrics, gauges: () => ({ rooms: hub.roomCount, players: hub.playerCount }), read });
    res.writeHead(r.status, r.headers);
    res.end(r.body);
  });
  const wss = new WebSocketServer({ server });
  wss.on("connection", (ws, req) => {
    const origin = req.headers.origin;
    const conn = hub.connect(
      { send: (t) => ws.send(t), close: (c, r) => ws.close(c, r) },
      { ip: req.socket.remoteAddress ?? "unknown", ...(origin !== undefined ? { origin } : {}) },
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
  return new Promise((ok) => {
    server.listen(config.port, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : config.port;
      logger.log("listening", { port });
      ok({
        server, hub, metrics,
        port: () => port,
        close: () => {
          clearInterval(timer);
          hub.shutdown();
          wss.close();
          server.close();
        },
      });
    });
  });
}

/** Entry point: `node --import tsx apps/server/src/main.ts`. Not run on import. */
export function main(env: Readonly<Record<string, string | undefined>>): Promise<Running> {
  const config = parseConfig(env);
  return startServer({ config, distDir: env.WEB_DIST_DIR ?? "apps/web/dist" });
}
