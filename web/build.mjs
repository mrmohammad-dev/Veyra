import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
const directory = "../veyra/static/";
await build({
  entryPoints: ["browser.tsx"],
  bundle: true,
  minify: true,
  jsx: "automatic",
  target: "es2022",
  outfile: directory + "app.js",
  define: { "process.env.NODE_ENV": '"production"' },
});
const licenses = ["react", "react-dom", "scheduler", "lucide-react"].map(
  (name) =>
    name + "\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
writeFileSync(directory + "NOTICE.txt", licenses.join("\n\n"));
