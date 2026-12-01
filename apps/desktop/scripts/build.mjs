// Bundles the Electron main process and preload to apps/desktop/dist (CommonJS, as Electron's sandboxed preload needs).
// electron and steamworks.js stay external: they are native and ship through electron-builder.
import { build } from "vite";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

for (const [entry, name] of [["src/process-main.ts", "main"], ["src/process-preload.ts", "preload"]]) {
  await build({
    root,
    configFile: false,
    logLevel: "warn",
    build: {
      ssr: resolve(root, entry),
      outDir: resolve(root, "dist"),
      emptyOutDir: name === "main",
      target: "node20",
      rollupOptions: { external: ["electron", "steamworks.js"], output: { format: "cjs", entryFileNames: `${name}.cjs`, inlineDynamicImports: true } },
    },
    ssr: { noExternal: true },
  });
}
