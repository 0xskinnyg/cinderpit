import { handleStatic } from "./static.js";
import type { StaticReader, StaticResponse } from "./static.js";
import type { Gauges, Metrics } from "./metrics.js";

export interface HttpDeps {
  metrics: Metrics;
  gauges: () => Gauges;
  read: StaticReader;
}

/** Routes one HTTP request: /healthz, /metrics, everything else is the web bundle. Pure. */
export function routeHttp(method: string, url: string, deps: HttpDeps): StaticResponse {
  const q = url.search(/[?#]/);
  const path = q < 0 ? url : url.slice(0, q);
  const text = (body: string): StaticResponse => ({
    status: 200,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    body: method === "HEAD" ? "" : body,
  });
  if (path === "/healthz") return text("ok\n");
  if (path === "/metrics") return text(deps.metrics.render(deps.gauges()));
  return handleStatic(method, url, deps.read);
}
