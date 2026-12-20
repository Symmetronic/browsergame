// Bundles main.js with three.js and inlines it into one self-contained HTML file.
// Usage: NODE_PATH=<dir with three + esbuild> node build.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const nodePaths = (process.env.NODE_PATH || "").split(":").filter(Boolean);
const require = createRequire(join(nodePaths[0] || here, "noop.js"));
const esbuild = require("esbuild");
const result = await esbuild.build({
  entryPoints: [join(here, "src", "main.js")],
  bundle: true,
  minify: true,
  format: "iife",
  target: "es2020",
  write: false,
  nodePaths,
  legalComments: "eof",
  tsconfigRaw: {},
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = readFileSync(join(here, "index.template.html"), "utf8").replace("<!--APP-->", () => `<script>${js}</script>`);
const out = join(here, "..", "catch-lab.html");
writeFileSync(out, html);
console.log(`wrote ${out} (${(html.length / 1024).toFixed(0)} KB)`);
