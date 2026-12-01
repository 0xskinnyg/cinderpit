// Vercel Web Analytics, without the @vercel/analytics package (this is Vite, not Next.js,
// and the bundle must run alone from dist/index.html).
export const ANALYTICS_SRC = "/_vercel/insights/script.js";

export interface AnalyticsDoc {
  head: { appendChild(el: unknown): unknown };
  createElement(tag: string): { src: string; defer: boolean; setAttribute?(k: string, v: string): void };
  querySelector(sel: string): unknown;
}
export interface AnalyticsWin { va?: unknown }
export interface AnalyticsLoc { protocol: string; hostname: string }

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]", "::1", ""];

/** True only on a hosted https origin (not file:, localhost or loopback). */
export function analyticsEnabled(loc: AnalyticsLoc): boolean {
  return loc.protocol === "https:" && !LOCAL_HOSTS.includes(loc.hostname);
}

/** Injects the Vercel insights script once. Returns true if it injected. */
export function injectAnalytics(doc: AnalyticsDoc, win: AnalyticsWin, loc: AnalyticsLoc): boolean {
  if (!analyticsEnabled(loc)) return false;
  if (doc.querySelector(`script[src="${ANALYTICS_SRC}"]`)) return false;
  if (!win.va) {
    const queue: unknown[] = [];
    win.va = function va(...args: unknown[]) { queue.push(args); };
    (win as { vaq?: unknown[] }).vaq = queue;
  }
  const s = doc.createElement("script");
  s.defer = true;
  s.src = ANALYTICS_SRC;
  doc.head.appendChild(s);
  return true;
}
