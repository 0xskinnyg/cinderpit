// Bundles the game server into api/ws.mjs, the one file Vercel runs as a Function (apps/server/src/vercel.ts is its source).
// api/ws.mjs is committed: Vercel finds its Functions before the build command runs, so a file made by the build would be missed.
// A test rebuilds it and fails when it is out of date, so a change to the server or its packages cannot ship without it.
// Usage: pnpm build:api            (writes api/ws.mjs)
import { build } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Returns the bundle text. With `write` it is also saved as api/ws.mjs. */
export async function bundleApi({ write = false } = {}) {
  const out = await build({
    root,
    configFile: false,
    logLevel: "silent",
    mode: "production",
    define: { "process.env.NODE_ENV": JSON.stringify("production") }, // the same bytes whichever NODE_ENV the build runs under (tests run as "test")
    build: {
      ssr: resolve(root, "apps/server/src/vercel.ts"),
      target: "node22",
      minify: false,
      write,
      outDir: resolve(root, "api"),
      emptyOutDir: false,
      rollupOptions: { output: { format: "es", entryFileNames: "ws.mjs", inlineDynamicImports: true } },
    },
    // Everything is bundled, workspace packages included; only Node's own modules and ws's two optional native add-ons stay outside.
    ssr: { noExternal: true, external: ["bufferutil", "utf-8-validate"] },
  });
  const chunk = (Array.isArray(out) ? out[0] : out).output.find((o) => o.type === "chunk" && o.isEntry);
  return chunk.code;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await bundleApi({ write: true });
  console.log("wrote api/ws.mjs");
}
