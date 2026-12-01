// Pure production smoke check for scripts/smoke-prod.ts. No I/O: fetch, WebSocket and timers are injected.

export type StepResult = { step: string; ok: true } | { step: string; ok: false; reason: string };

export interface SocketLike {
  send(text: string): void;
  close(): void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
}

export interface SmokeDeps {
  fetch(url: string): Promise<{ status: number; text(): Promise<string> }>;
  /** `origin` is the site origin; browsers send it and the server's ALLOWED_ORIGINS check needs it. */
  openSocket(url: string, origin: string): SocketLike;
  /** Calls `fn` after `ms`; returns a cancel function. */
  setTimer(fn: () => void, ms: number): () => void;
}

export const STEP_TIMEOUT_MS = 10000;

/** `wss://host/x` -> `https://host/x`, `ws://` -> `http://`. */
export function httpBase(wsUrl: string): string {
  return wsUrl.replace(/^ws(s?):\/\//i, "http$1://").replace(/\/+$/, "");
}

export function siteOrigin(siteUrl: string): string | null {
  try {
    const u = new URL(siteUrl);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

const fail = (step: string, reason: string): StepResult => ({ step, ok: false, reason });
const pass = (step: string): StepResult => ({ step, ok: true });

export async function checkHealthz(serverUrl: string, deps: SmokeDeps): Promise<StepResult> {
  const step = "healthz";
  let timedOut = false;
  let cancel = (): void => {};
  const timeout = new Promise<StepResult>((resolve) => {
    cancel = deps.setTimer(() => { timedOut = true; resolve(fail(step, `no response in ${STEP_TIMEOUT_MS} ms`)); }, STEP_TIMEOUT_MS);
  });
  const run = (async (): Promise<StepResult> => {
    try {
      const res = await deps.fetch(`${new URL(httpBase(serverUrl)).origin}/healthz`); // from the origin: the socket URL may carry a path (/ws)
      if (res.status !== 200) return fail(step, `status ${res.status}, expected 200`);
      const body = (await res.text()).trim();
      return body === "ok" ? pass(step) : fail(step, `body ${JSON.stringify(body.slice(0, 40))}, expected "ok"`);
    } catch (e) {
      return timedOut ? fail(step, "timed out") : fail(step, `request failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  })();
  const result = await Promise.race([run, timeout]);
  cancel();
  return result;
}

/** Opens the socket; resolves with the open socket, or a failure. */
function connect(serverUrl: string, origin: string, deps: SmokeDeps): Promise<{ sock: SocketLike } | StepResult> {
  return new Promise((resolve) => {
    let sock: SocketLike;
    let done = false;
    const finish = (r: { sock: SocketLike } | StepResult, cancel: () => void): void => {
      if (done) return;
      done = true;
      cancel();
      if (!("sock" in r)) { try { sock?.close(); } catch { /* already closed */ } }
      resolve(r);
    };
    const cancel = deps.setTimer(() => finish(fail("websocket", `no open in ${STEP_TIMEOUT_MS} ms`), () => {}), STEP_TIMEOUT_MS);
    try {
      sock = deps.openSocket(serverUrl, origin);
    } catch (e) {
      finish(fail("websocket", `could not open: ${e instanceof Error ? e.message : String(e)}`), cancel);
      return;
    }
    sock.onopen = () => finish({ sock }, cancel);
    sock.onerror = () => finish(fail("websocket", "connection error (check the URL and ALLOWED_ORIGINS)"), cancel);
    sock.onclose = () => finish(fail("websocket", "closed before open (origin refused?)"), cancel);
  });
}

/** Sends hello, create and ready, and waits for the first `snap`. */
function firstSnapshot(sock: SocketLike, deps: SmokeDeps): Promise<StepResult> {
  const step = "snapshot";
  return new Promise((resolve) => {
    let done = false;
    const finish = (r: StepResult): void => {
      if (done) return;
      done = true;
      cancel();
      sock.onmessage = sock.onerror = sock.onclose = null;
      try { sock.close(); } catch { /* already closed */ }
      resolve(r);
    };
    const cancel = deps.setTimer(() => finish(fail(step, `no snapshot in ${STEP_TIMEOUT_MS} ms`)), STEP_TIMEOUT_MS);
    let sentReady = false;
    sock.onerror = () => finish(fail(step, "socket error"));
    sock.onclose = () => finish(fail(step, "socket closed before a snapshot"));
    sock.onmessage = (ev) => {
      if (typeof ev.data !== "string") return finish(fail(step, "non-text message"));
      let msg: unknown;
      try { msg = JSON.parse(ev.data); } catch { return finish(fail(step, "malformed reply (not JSON)")); }
      const type = typeof msg === "object" && msg !== null ? (msg as { type?: unknown }).type : undefined;
      if (typeof type !== "string") return finish(fail(step, "malformed reply (no type)"));
      if (type === "error") {
        const m = msg as { code?: unknown; message?: unknown };
        return finish(fail(step, `server error ${String(m.code)}: ${String(m.message)}`));
      }
      if (type === "lobby" && !sentReady) {
        sentReady = true;
        sock.send(JSON.stringify({ type: "setBots", count: 3 }));
        sock.send(JSON.stringify({ type: "ready" }));
      }
      if (type === "snap") finish(pass(step));
    };
    sock.send(JSON.stringify({ type: "hello", name: "smoke" }));
    sock.send(JSON.stringify({ type: "create" }));
  });
}

/** Runs the steps in order; stops at the first failure. */
export async function runSmoke(serverUrl: string, siteUrl: string, deps: SmokeDeps): Promise<StepResult[]> {
  const origin = siteOrigin(siteUrl);
  if (!origin) return [fail("site-url", `not an http(s) URL: ${siteUrl}`)];
  const results: StepResult[] = [];
  const health = await checkHealthz(serverUrl, deps);
  results.push(health);
  if (!health.ok) return results;
  const conn = await connect(serverUrl, origin, deps);
  if (!("sock" in conn)) { results.push(conn); return results; }
  results.push(pass("websocket"));
  results.push(await firstSnapshot(conn.sock, deps));
  return results;
}

export function formatResult(r: StepResult): string {
  return r.ok ? `PASS ${r.step}` : `FAIL ${r.step}: ${r.reason}`;
}
