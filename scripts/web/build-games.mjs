#!/usr/bin/env node
// Bundles the games (MonkeCaves, MonkeKart, Monke KO) for the deployed site (2026-11-25).
//
// Before: each game loaded as 12–15 separate ES modules, revalidated on every visit, plus
// three.js from jsdelivr through an import map (a second origin on the critical path).
// Now: one minified file per game with three.js inside (self-hosted, tree-shaken), named by
// content hash under /viewer/build/ — site-router.ts serves that folder immutable, so a
// returning player downloads nothing until a game changes. The .html pages stay revalidated
// and point at the new hash. The plain modules stay deployed too (other viewer pages, tests).
//
//   node scripts/web/build-games.mjs [outDir=dist-web]
//
// three.js gets its own file (2026-12-06): three-<hash>.js holds only the three exports the games use
// and changes only when that list does, so a MonkeKart update downloads ~165 KB instead of all
// ~725 KB again. The game imports it by its hashed URL and the page preloads it (no waterfall).
//
// three.js is fetched once from the npm registry at the pinned version and checked against its
// published sha512 (the app's two lockfiles don't carry three; adding it there would touch the
// native app's dependency tree for a web-only need).
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

// require (not import) so NODE_PATH works: CI installs esbuild outside the repo (games.yml).
const { build } = createRequire(import.meta.url)("esbuild");

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const OUT = path.resolve(ROOT, process.argv[2] || "dist-web");
const THREE = { version: "0.185.1", integrity: "sha512-5aojFCXKwnjBRZvUnt3WFfEcvUJgkN5LlijRFN95hMy8WVkG4I0QNcJE+OuWvuJ0bOdStrbfXn0pkd6/QyiAlg==" };
const GAMES = { caves: "public/viewer/caves.js", racer: "public/viewer/racer.js", box: "public/viewer/box.js", stunt: "public/viewer/stunt.js" };
// Loaded on demand by a game (no page of its own): built first, and the game gets its hashed URL
// through a define (so the game's own hash changes with it). box3d = Monke KO's cartoon 3D ring.
const LAZY = { box3d: { src: "public/viewer/box3d.js", define: "__BOX3D_URL__" } };

async function threeModule() {
  const dir = path.join(ROOT, "node_modules/.cache/games-three", THREE.version);
  const file = path.join(dir, "package/build/three.module.js");
  if (fs.existsSync(file)) return file;
  const res = await fetch(`https://registry.npmjs.org/three/-/three-${THREE.version}.tgz`);
  if (!res.ok) throw new Error(`three ${THREE.version}: registry answered ${res.status}`);
  const tgz = Buffer.from(await res.arrayBuffer());
  const got = "sha512-" + createHash("sha512").update(tgz).digest("base64");
  if (got !== THREE.integrity) throw new Error(`three ${THREE.version}: integrity mismatch (${got})`);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, "three.tgz");
  fs.writeFileSync(tmp, tgz);
  execFileSync("tar", ["-xzf", tmp, "-C", dir, "package/build/three.module.js", "package/build/three.core.js", "package/LICENSE"]);
  fs.rmSync(tmp);
  return file;
}

const viewerPaths = {
  name: "viewer-paths",
  setup(b) {
    // The games import each other as "/viewer/x.js" (site-absolute paths).
    b.onResolve({ filter: /^\/viewer\// }, (a) => ({ path: path.join(ROOT, "public", a.path) }));
  },
};

const three = await threeModule();
const outdir = path.join(OUT, "viewer/build");
fs.rmSync(outdir, { recursive: true, force: true });
const common = { absWorkingDir: ROOT, bundle: true, format: "esm", minify: true, target: "es2020", legalComments: "eof", logLevel: "warning" };

// 1. Which three exports the games use: every file that imports "three" must use `import * as THREE`.
const scan = await build({ ...common, entryPoints: { ...GAMES, ...Object.fromEntries(Object.entries(LAZY).map(([k, v]) => [k, v.src])) }, write: false, outdir, external: ["three"], plugins: [viewerPaths], metafile: true });
const names = new Set();
for (const [file, meta] of Object.entries(scan.metafile.inputs)) {
  if (!meta.imports.some((i) => i.path === "three")) continue;
  const src = fs.readFileSync(path.join(ROOT, file), "utf8");
  const forms = src.match(/import\s+[^;]*?\s+from\s+["']three["']/g) || [];
  if (forms.some((f) => !/^import\s+\*\s+as\s+THREE\s+from/.test(f)) || /THREE\s*\[/.test(src) || /[=(,]\s*THREE\s*[,;)]/.test(src))
    throw new Error(`${file}: use only \`import * as THREE from "three"\` and THREE.Name (build-games splits three by name)`);
  for (const m of src.matchAll(/\bTHREE\.([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
}

// 2. three, cut down to those names, as its own content-hashed file.
let threeUrl = null;
if (names.size) {
  const entry = path.join(path.dirname(three), "om-three-entry.js");
  fs.writeFileSync(entry, `export { ${[...names].sort().join(", ")} } from "./three.module.js";\n`);
  const t = await build({ ...common, entryPoints: { three: entry }, entryNames: "[name]-[hash]", outdir, metafile: true });
  const out = Object.keys(t.metafile.outputs).find((f) => f.endsWith(".js"));
  threeUrl = "/" + path.relative(OUT, path.join(ROOT, out)).split(path.sep).join("/");
  console.log(`build-games: three (${names.size} exports) → ${threeUrl} (${(fs.statSync(path.join(ROOT, out)).size / 1024).toFixed(0)} KB)`);
}

// 3. The on-demand modules, then the games (which learn their URLs through a define).
const threePlugin = { name: "three-url", setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: threeUrl, external: true })); } };
const define = {};
for (const [name, { src, define: d }] of Object.entries(LAZY)) {
  const l = await build({ ...common, entryPoints: { [name]: src }, splitting: false, entryNames: "[name]-[hash]", outdir, plugins: [viewerPaths, threePlugin], metafile: true });
  const out = Object.keys(l.metafile.outputs).find((f) => f.endsWith(".js"));
  define[d] = JSON.stringify("/" + path.relative(OUT, path.join(ROOT, out)).split(path.sep).join("/"));
  console.log(`build-games: ${name} (on demand) → ${JSON.parse(define[d])} (${(fs.statSync(path.join(ROOT, out)).size / 1024).toFixed(0)} KB)`);
}
const r = await build({
  ...common,
  define,
  entryPoints: GAMES,
  splitting: false,
  entryNames: "[name]-[hash]",
  outdir,
  plugins: [viewerPaths, threePlugin],
  metafile: true,
});

const built = {};
for (const [file, meta] of Object.entries(r.metafile.outputs)) {
  const name = Object.entries(GAMES).find(([, src]) => meta.entryPoint === src)?.[0];
  if (name) built[name] = "/" + path.relative(OUT, path.join(ROOT, file)).split(path.sep).join("/");
}
for (const [name, src] of Object.entries(GAMES)) {
  const url = built[name];
  if (!url) throw new Error(`no bundle for ${name}`);
  const html = path.join(OUT, "viewer", `${name}.html`);
  let s = fs.readFileSync(html, "utf8");
  const tag = `<script type="module" src="/viewer/${path.basename(src)}"></script>`;
  if (s.split(tag).length !== 2) throw new Error(`${name}.html: expected one ${tag}`);
  const usesThree = fs.readFileSync(path.join(OUT, url), "utf8").includes(threeUrl ?? "\0");
  const preload = usesThree ? `<link rel="modulepreload" href="${threeUrl}" />\n` : "";
  s = s.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, "").replace(tag, `${preload}<script type="module" src="${url}"></script>`);
  if (s.includes("importmap") || s.includes("cdn.jsdelivr.net/npm/three")) throw new Error(`${name}.html: import map still there`);
  fs.writeFileSync(html, s);
  const kb = (fs.statSync(path.join(OUT, url)).size / 1024).toFixed(0);
  console.log(`build-games: ${name} → ${url} (${kb} KB)`);
}
