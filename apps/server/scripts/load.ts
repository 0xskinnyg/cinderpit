/**
 * Load check: N rooms of 4 bot clients on loopback for a while, then print tick-time p50/p99,
 * bytes per second per player and dropped inputs. Not part of `pnpm test`.
 * Usage: pnpm --filter @cinderpit/server load   (env: ROOMS=20 SECONDS=60)
 */
import { WebSocket } from "ws";
import { cpus, totalmem } from "node:os";
import { parseConfig } from "../src/config.js";
import { startServer } from "../src/main.js";
import { summarizeLoad } from "../src/loadStats.js";

const ROOMS = Number(process.env.ROOMS ?? 20);
const SECONDS = Number(process.env.SECONDS ?? 60);
const PER_ROOM = 4;
const INPUT_MS = 50;
const SPELLS = ["fireball", "lightning", "meteor", "blink", "boomerang", "gravity", "reflect"];

async function main(): Promise<void> {
  const tickMs: number[] = [];
  const running = await startServer({
    config: parseConfig({ PORT: "0", MAX_ROOMS: String(ROOMS * 2), MAX_CONN_PER_IP: String(ROOMS * PER_ROOM * 2) }),
    distDir: ".",
    logger: { log: () => {} },
    onTickMs: (ms) => tickMs.push(ms),
  });
  const url = `ws://127.0.0.1:${running.port()}`;
  let bytes = 0;
  let measuring = false;
  const sockets: WebSocket[] = [];
  const timers: NodeJS.Timeout[] = [];

  const spawn = (n: number): Promise<void> => new Promise((ok) => {
    const ws = new WebSocket(url);
    sockets.push(ws);
    let seq = 0;
    ws.on("open", () => {
      ws.send(JSON.stringify({ type: "hello", name: `bot${n}` }));
      ws.send(JSON.stringify({ type: "quickplay" }));
      ok();
      timers.push(setInterval(() => {
        if (ws.readyState !== WebSocket.OPEN) return;
        const a = Math.random() * Math.PI * 2;
        const m: Record<string, unknown> = { type: "input", seq: seq++, move: { x: Math.cos(a) * 100, y: Math.sin(a) * 100 } };
        if (Math.random() < 0.1) m.cast = { spell: SPELLS[Math.floor(Math.random() * SPELLS.length)], x: Math.random() * 200 - 100, y: Math.random() * 200 - 100 };
        ws.send(JSON.stringify(m));
      }, INPUT_MS));
    });
    ws.on("message", (data) => {
      const text = data.toString();
      if (measuring) bytes += Buffer.byteLength(text);
      // A finished match drops everyone out of the room: queue again so the room count stays up.
      if (text.startsWith('{"type":"end"')) ws.send(JSON.stringify({ type: "quickplay" }));
    });
    ws.on("error", () => {});
  });

  await Promise.all(Array.from({ length: ROOMS * PER_ROOM }, (_, i) => spawn(i)));
  await new Promise((r) => setTimeout(r, 1000)); // let the rooms form and start
  tickMs.length = 0;
  const dropped0 = running.metrics.get("dropped_messages_total");
  measuring = true;
  const t0 = performance.now();
  await new Promise((r) => setTimeout(r, SECONDS * 1000));
  const elapsedMs = performance.now() - t0;
  measuring = false;
  const rooms = running.hub.roomCount;
  const players = running.hub.playerCount;
  const droppedInputs = running.metrics.get("dropped_messages_total") - dropped0;

  for (const t of timers) clearInterval(t);
  for (const ws of sockets) ws.close();
  running.close();

  const r = summarizeLoad({ tickMs, totalBytes: bytes, elapsedMs, players, droppedInputs });
  const cpu = cpus();
  console.log(`machine: ${cpu[0]?.model ?? "unknown"} x${cpu.length}, ${Math.round(totalmem() / 2 ** 30)} GiB, node ${process.version}, ${process.platform}`);
  console.log(`rooms open at end: ${rooms}, players: ${players} (target ${ROOMS}x${PER_ROOM}), duration ${(elapsedMs / 1000).toFixed(1)} s`);
  console.log(`ticks: ${r.ticks}`);
  console.log(`tick time p50: ${r.tickP50Ms.toFixed(3)} ms`);
  console.log(`tick time p99: ${r.tickP99Ms.toFixed(3)} ms`);
  console.log(`bytes/s per player: ${r.bytesPerSecPerPlayer.toFixed(0)}`);
  console.log(`dropped inputs: ${r.droppedInputs}`);
  process.exit(0);
}

void main();
