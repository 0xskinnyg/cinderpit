// Inline the built JS into index.html so the game is one file: dist/cinderpit.html
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dist = new URL("../dist/", import.meta.url).pathname;
let html = readFileSync(join(dist, "index.html"), "utf8");
html = html.replace(/<script type="module"[^>]*src="\.\/(assets\/[^"]+)"[^>]*><\/script>/, (_m, p) => {
  const js = readFileSync(join(dist, p), "utf8").replace(/<\/script/g, "<\\/script");
  return `<script type="module">${js}</script>`;
});
// Inline the stylesheet too (its font is already a data URI), so the single file has no sibling assets.
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+)"[^>]*>/, (_m, p) => `<style>${readFileSync(join(dist, p), "utf8")}</style>`);
writeFileSync(join(dist, "cinderpit.html"), html);
console.log("wrote dist/cinderpit.html", (html.length / 1024).toFixed(0) + " KB");
