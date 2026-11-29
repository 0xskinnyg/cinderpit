import { describe, expect, it } from "vitest";
import { handleStatic, isHashedAsset, resolveStaticPath, IMMUTABLE_CACHE } from "../src/static.js";

const enc = (s: string) => new TextEncoder().encode(s);
const files: Record<string, Uint8Array> = {
  "index.html": enc("<html></html>"),
  "assets/app-Ab12Cd34.js": enc("js"),
  "assets/style-Zz99Yy88.css": enc("css"),
  "favicon.ico": enc("ico"),
  "secret.txt": enc("nope"),
};
const read = (p: string) => files[p] ?? null;

describe("resolveStaticPath", () => {
  it("normalizes plain paths", () => {
    expect(resolveStaticPath("/")).toBe("");
    expect(resolveStaticPath("/assets/a.js")).toBe("assets/a.js");
    expect(resolveStaticPath("//assets//a.js?x=1#h")).toBe("assets/a.js");
    expect(resolveStaticPath("/./a.js")).toBe("a.js");
  });
  it.each([
    "/../secret",
    "/assets/../../etc/passwd",
    "/%2e%2e/etc/passwd",
    "/%2E%2E/etc/passwd",
    "/assets/%2e%2e/%2e%2e/etc/passwd",
    "/..%2f..%2fetc/passwd",
    "/assets%2f..%2f..%2fetc",
    "/..\\..\\etc\\passwd",
    "/%5c..%5csecret",
    "/a%00.js",
    "/a\0.js",
    "/%",
    "/%zz",
    "/C:/Windows/win.ini",
    "relative/path",
    "",
  ])("rejects %j", (p) => {
    expect(resolveStaticPath(p)).toBeNull();
  });
  it("treats a double-encoded dot as a literal name, not a traversal", () => {
    expect(resolveStaticPath("/%252e%252e/x")).toBe("%2e%2e/x");
  });
});

describe("handleStatic", () => {
  it("serves index.html at / with revalidation", () => {
    const r = handleStatic("GET", "/", read);
    expect(r.status).toBe(200);
    expect(r.headers["Content-Type"]).toBe("text/html; charset=utf-8");
    expect(r.headers["Cache-Control"]).toBe("no-cache");
  });
  it("serves hashed assets as immutable with the right type", () => {
    const js = handleStatic("GET", "/assets/app-Ab12Cd34.js", read);
    expect(js.headers["Cache-Control"]).toBe(IMMUTABLE_CACHE);
    expect(js.headers["Content-Type"]).toBe("text/javascript; charset=utf-8");
    expect(handleStatic("GET", "/assets/style-Zz99Yy88.css", read).headers["Content-Type"]).toBe("text/css; charset=utf-8");
  });
  it("does not mark unhashed files immutable", () => {
    const r = handleStatic("GET", "/favicon.ico", read);
    expect(r.headers["Cache-Control"]).not.toContain("immutable");
    expect(r.headers["Content-Type"]).toBe("image/x-icon");
  });
  it("falls back to index.html for extensionless paths but 404s missing files", () => {
    expect(handleStatic("GET", "/lobby/ABCD", read).body).toBe(files["index.html"]);
    expect(handleStatic("GET", "/missing.js", read).status).toBe(404);
  });
  it("answers traversal attempts with 400 and never reads", () => {
    const seen: string[] = [];
    const spy = (p: string) => (seen.push(p), read(p));
    for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/..\\secret.txt", "/a%00"]) {
      expect(handleStatic("GET", p, spy).status).toBe(400);
    }
    expect(seen).toEqual([]);
  });
  it("handles HEAD without a body and rejects other methods", () => {
    const h = handleStatic("HEAD", "/", read);
    expect(h.body).toBe("");
    expect(h.headers["Content-Length"]).toBe(String(files["index.html"]!.byteLength));
    const p = handleStatic("POST", "/", read);
    expect(p.status).toBe(405);
    expect(p.headers.Allow).toBe("GET, HEAD");
  });
});

describe("isHashedAsset", () => {
  it("needs assets/ and a hash", () => {
    expect(isHashedAsset("assets/app-Ab12Cd34.js")).toBe(true);
    expect(isHashedAsset("assets/app.js")).toBe(false);
    expect(isHashedAsset("app-Ab12Cd34.js")).toBe(false);
  });
});
