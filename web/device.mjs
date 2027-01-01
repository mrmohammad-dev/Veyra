import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
const out = resolve("../build/device");
mkdirSync(out + "/static", { recursive: true });
const sectors = execFileSync(
  process.env.PYTHON || "python",
  [
    "-c",
    "import json;from veyra.accounts import SECTORS;print(json.dumps(SECTORS))",
  ],
  { cwd: "..", encoding: "utf8" },
).trim();
await build({
  entryPoints: ["device.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "chrome98",
  outfile: out + "/static/app.js",
  define: { "process.env.NODE_ENV": '"production"', __SECTORS__: sectors },
});
const dir = "../veyra/static/";
for (const f of [
  "Vazirmatn.woff2",
  "mark.svg",
  "desk.css",
  "portal.css",
  "NOTICE.txt",
  "OFL.txt",
])
  copyFileSync(dir + f, out + "/static/" + f);
copyFileSync("device.css", out + "/static/device.css");
copyFileSync(
  "../engine/target/wasm32-unknown-unknown/release/veyra_match.wasm",
  out + "/static/match.wasm",
);
const policy =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; object-src 'none'; base-uri 'none'; form-action 'none'";
const html = readFileSync(dir + "index.html", "utf8").replace(
  "<title>",
  `<meta http-equiv="Content-Security-Policy" content="${policy}"><link rel="stylesheet" href="/static/device.css"><title>`,
);
writeFileSync(out + "/index.html", html);
