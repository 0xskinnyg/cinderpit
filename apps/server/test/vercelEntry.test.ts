import { readFileSync } from "node:fs";
import type { IncomingMessage, Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { runSmoke, type SocketLike } from "../../../scripts/smokeProd";
import { forwardedIp, socketIp } from "../src/main";
// @ts-expect-error: a plain .mjs build script
import { bundleApi } from "../../../scripts/build-api.mjs";

const BUNDLE = resolve(__dirname, "../../../api/ws.mjs");
const req = (headers: Record<string, string | string[]>, remote = "10.0.0.9") => ({ headers, socket: { remoteAddress: remote } }) as unknown as IncomingMessage;

describe("which address a connection counts against", () => {
  it("is the socket's own by default", () => expect(socketIp(req({}))).toBe("10.0.0.9"));
  it("behind a proxy, the first X-Forwarded-For address", () => {
    expect(forwardedIp(req({ "x-forwarded-for": "203.0.113.7, 10.1.1.1" }))).toBe("203.0.113.7");
    expect(forwardedIp(req({ "x-forwarded-for": ["198.51.100.2"] }))).toBe("198.51.100.2");
  });
  it("falls back to the socket's when the header is missing or empty", () => {
    expect(forwardedIp(req({}))).toBe("10.0.0.9");
    expect(forwardedIp(req({ "x-forwarded-for": " " }))).toBe("10.0.0.9");
  });
});

describe("the committed Vercel Function, api/ws.mjs", () => {
  it("is up to date: a change to the server or its packages needs `pnpm build:api`", async () => {
    const fresh = (await bundleApi()) as string;
    expect(fresh.trim() === readFileSync(BUNDLE, "utf8").trim(), "api/ws.mjs is out of date: run `pnpm build:api` and commit it").toBe(true);
  }, 60_000);

  it("runs on its own: the production smoke check passes against it (healthz, WebSocket, first snapshot)", async () => {
    // The bundle reads its limits from the environment; a host (Vercel) that sets ALLOWED_ORIGINS etc. must not change this test.
    Object.assign(process.env, { MAX_CONN_PER_IP: "2", ALLOWED_ORIGINS: "", MAX_MSGS_PER_SEC: "60", MAX_VIOLATIONS: "3", MAX_MSG_BYTES: "4096" });
    const m = (await import(pathToFileURL(BUNDLE).href)) as { default: Server; stop(): void };
    afterAll(() => { m.stop(); m.default.close(); });
    await new Promise<void>((ok) => m.default.listen(0, "127.0.0.1", ok));
    const base = `127.0.0.1:${(m.default.address() as AddressInfo).port}`;
    const results = await runSmoke(`ws://${base}/ws`, `http://${base}`, {
      fetch: (url) => fetch(url),
      openSocket: (url, o) => new (WebSocket as unknown as new (u: string, opts: { headers: Record<string, string> }) => SocketLike)(url, { headers: { Origin: o } }),
      setTimer: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
    });
    expect(results.map((r) => `${r.step}:${r.ok}`), JSON.stringify(results)).toEqual(["healthz:true", "websocket:true", "snapshot:true"]);
  }, 30_000);

  it("limits a player by the forwarded address, not by the proxy's: others behind the same proxy still get in", async () => {
    const m = (await import(pathToFileURL(BUNDLE).href)) as { default: Server };
    const port = (m.default.address() as AddressInfo).port;
    const open = (ip: string) =>
      new Promise<"open" | "closed">((done) => {
        const s = new (WebSocket as unknown as new (u: string, o: { headers: Record<string, string> }) => { onopen: () => void; onclose: () => void; close(): void })(`ws://127.0.0.1:${port}/ws`, { headers: { "x-forwarded-for": ip } });
        s.onopen = () => setTimeout(() => done("open"), 300); // a refused socket opens too, and is closed right after
        s.onclose = () => done("closed");
      });
    const same = [await open("203.0.113.1"), await open("203.0.113.1"), await open("203.0.113.1")]; // MAX_CONN_PER_IP is 2 here
    expect(same.slice(0, 2)).toEqual(["open", "open"]);
    expect(same[2]).toBe("closed");
    expect(await open("203.0.113.2")).toBe("open"); // someone else behind the same proxy
  }, 30_000);
});
