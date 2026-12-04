import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { request } from "node:http";
import { WebSocket } from "ws";
import { parseConfig } from "../src/config.js";
import { fsReader, startServer } from "../src/main.js";
import type { Running } from "../src/main.js";

function get(port: number, path: string): Promise<{ status: number; body: string; cache: string | undefined }> {
  return new Promise((ok, fail) => {
    // http.request with a raw path keeps "../" intact (fetch would normalize it).
    const req = request({ host: "127.0.0.1", port, path, method: "GET" }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => ok({ status: res.statusCode ?? 0, body, cache: res.headers["cache-control"] }));
    });
    req.on("error", fail);
    req.end();
  });
}

let running: Running | null = null;
afterEach(() => { running?.close(); running = null; });

describe("server over loopback", () => {
  it("serves healthz, metrics and the bundle, and blocks traversal", async () => {
    const root = mkdtempSync(join(tmpdir(), "cp-"));
    const dist = join(root, "dist");
    mkdirSync(join(dist, "assets"), { recursive: true });
    writeFileSync(join(dist, "index.html"), "<h1>hi</h1>");
    writeFileSync(join(dist, "assets", "app-Ab12Cd34.js"), "x");
    writeFileSync(join(root, "secret.txt"), "secret");
    running = await startServer({ config: parseConfig({ PORT: "0" }), distDir: dist, logger: { log: () => {} } });
    const port = running.port();
    expect((await get(port, "/healthz")).body).toBe("ok\n");
    const m = await get(port, "/metrics");
    expect(m.status).toBe(200);
    expect(m.body).toContain("cinderpit_rooms 0");
    expect((await get(port, "/")).body).toBe("<h1>hi</h1>");
    expect((await get(port, "/assets/app-Ab12Cd34.js")).cache).toContain("immutable");
    for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt"]) {
      const r = await get(port, p);
      expect(r.status).toBe(400);
      expect(r.body).not.toContain("secret");
    }
  });
});

describe("tick timing", () => {
  it("reports each loop tick's duration from the injected clock", async () => {
    const seen: number[] = [];
    let t = 0;
    running = await startServer({
      config: parseConfig({ PORT: "0" }), distDir: tmpdir(), logger: { log: () => {} },
      tickClock: () => (t += 5), onTickMs: (ms) => seen.push(ms),
    });
    await new Promise((r) => setTimeout(r, 120));
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((ms) => ms === 5)).toBe(true);
  });
});

describe("frame size cap", () => {
  it("answers too_large just over the limit, closes a huge frame with 1009 and frees the IP slot", async () => {
    running = await startServer({
      config: parseConfig({ PORT: "0", MAX_MSG_BYTES: "64", MAX_CONN_PER_IP: "1" }), distDir: tmpdir(), logger: { log: () => {} },
    });
    const { hub } = running;
    const url = `ws://127.0.0.1:${running.port()}`;
    const open = async () => {
      const ws = new WebSocket(url);
      await new Promise((ok, fail) => { ws.once("open", ok); ws.once("error", fail); });
      return ws;
    };
    const reply = (ws: WebSocket, text: string) => {
      const next = new Promise<string>((r) => ws.once("message", (d) => r(d.toString())));
      ws.send(text);
      return next;
    };

    const ws = await open();
    expect(await reply(ws, "x".repeat(65))).toContain("too_large");
    expect(await reply(ws, JSON.stringify({ type: "ping", t: 1 }))).toContain("pong");
    expect(hub.playerCount).toBe(1);

    const closed = new Promise<number>((r) => ws.once("close", r));
    ws.send("x".repeat(1_000_000));
    expect(await closed).toBe(1009);
    await vi.waitFor(() => expect(hub.playerCount).toBe(0));

    const again = await open();
    expect(await reply(again, JSON.stringify({ type: "ping", t: 2 }))).toContain("pong");
    expect(hub.playerCount).toBe(1);
    again.close();
  });
});

describe("close", () => {
  it("tells connected players and then reports completion", async () => {
    const server = await startServer({ config: parseConfig({ PORT: "0" }), distDir: tmpdir(), logger: { log: () => {} } });
    const ws = new WebSocket(`ws://127.0.0.1:${server.port()}`);
    const seen: string[] = [];
    ws.on("message", (d) => seen.push(d.toString()));
    const closed = new Promise((r) => ws.on("close", r));
    await new Promise((r) => ws.on("open", r));
    await new Promise<void>((r) => server.close(r));
    await closed;
    expect(seen.join()).toContain("shutting_down");
  });
});

describe("fsReader", () => {
  it("refuses paths that escape the root and directories", () => {
    const root = mkdtempSync(join(tmpdir(), "cp-"));
    const dist = join(root, "dist");
    mkdirSync(join(dist, "sub"), { recursive: true });
    writeFileSync(join(root, "secret.txt"), "s");
    writeFileSync(join(dist, "ok.txt"), "ok");
    const read = fsReader(dist);
    expect(read("ok.txt")?.toString()).toBe("ok");
    expect(read("../secret.txt")).toBeNull();
    expect(read("sub")).toBeNull();
    expect(read("missing")).toBeNull();
  });
});
