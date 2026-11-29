/** Static file handler for the built web bundle. Pure: the file reader is injected. */

export interface StaticResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array | string;
}

/** Reads a file by its path relative to the dist root ("assets/app-ab12cd34.js"); null when absent. */
export type StaticReader = (relPath: string) => Uint8Array | null;

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  wasm: "application/wasm",
  txt: "text/plain; charset=utf-8",
};

export const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";
const REVALIDATE_CACHE = "no-cache";
const SHORT_CACHE = "public, max-age=3600";

function extOf(file: string): string {
  const i = file.lastIndexOf(".");
  return i < 0 ? "" : file.slice(i + 1).toLowerCase();
}

export function contentTypeFor(file: string): string {
  return TYPES[extOf(file)] ?? "application/octet-stream";
}

/** A fingerprinted build asset: under assets/ with a hash in the name, such as app-Ab12Cd34.js. */
export function isHashedAsset(relPath: string): boolean {
  return /^assets\/(?:.*\/)?[^/]*[-.][A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(relPath);
}

/**
 * Maps a request URL path to a path relative to the dist root, or null when it is unsafe.
 * Decodes once; rejects "..", backslashes, NUL, drive letters, and any decoded segment holding a separator.
 */
export function resolveStaticPath(urlPath: string): string | null {
  const cut = urlPath.search(/[?#]/);
  const raw = cut < 0 ? urlPath : urlPath.slice(0, cut);
  if (!raw.startsWith("/")) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return null;
  const out: string[] = [];
  for (const seg of raw.split("/")) {
    let d: string;
    try {
      d = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (d.includes("/") || d.includes("\\") || d.includes("\0") || d.includes(":")) return null;
    if (d === "..") return null;
    if (d === "" || d === ".") continue;
    out.push(d);
  }
  return out.join("/");
}

function plain(status: number, text: string, extra: Record<string, string> = {}): StaticResponse {
  return { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra }, body: text };
}

/** Serves GET and HEAD. Unknown paths without a file extension fall back to index.html. */
export function handleStatic(method: string, urlPath: string, read: StaticReader): StaticResponse {
  if (method !== "GET" && method !== "HEAD") return plain(405, "method not allowed", { Allow: "GET, HEAD" });
  const rel = resolveStaticPath(urlPath);
  if (rel === null) return plain(400, "bad request");
  let file = rel === "" ? "index.html" : rel;
  let bytes = read(file);
  if (bytes === null && extOf(file) === "") {
    file = "index.html";
    bytes = read(file);
  }
  if (bytes === null) return plain(404, "not found");
  const cache = file === "index.html" ? REVALIDATE_CACHE : isHashedAsset(file) ? IMMUTABLE_CACHE : SHORT_CACHE;
  return {
    status: 200,
    headers: {
      "Content-Type": contentTypeFor(file),
      "Cache-Control": cache,
      "X-Content-Type-Options": "nosniff",
      "Content-Length": String(bytes.byteLength),
    },
    body: method === "HEAD" ? "" : bytes,
  };
}
