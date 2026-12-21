#!/usr/bin/env node
// Monke 3D portrait library (2026-12-21): a head-and-shoulders bust of every Saga Monke, rendered
// headless with the same cartoon monke the viewer, MonkeKart, KO and MonkeCaves use (toonFor.js),
// so every 2D place (leaderboards, share cards, dialog portraits) can show Monke 3D with one URL.
//
//   node scripts/web/monke3d-busts.mjs <outDir> [--n=1,2,3 | --from=1 --to=10014] [--size=512] [--jobs=4]
//
// Writes <outDir>/<n>.png (transparent background), skips numbers already there, and a number that
// has no 3D monke (burned, a Wave 2 1/1 not described yet) is listed in <outDir>/missing.json so the
// callers keep the NFT art for it. Needs playwright-core (PLAYWRIGHT_CORE, default ~/OnlyMonkes-video),
// a Chromium with WebGL (swiftshader is fine) and the network (monke art comes from Arweave).
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const args = process.argv.slice(2);
const OUT = path.resolve(args.find((a) => !a.startsWith("--")) || "/tmp/monke3d-busts");
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const SIZE = Math.max(128, Math.min(1024, parseInt(opt("size", "512"), 10)));
const JOBS = Math.max(1, Math.min(8, parseInt(opt("jobs", "4"), 10)));
const only = opt("n", "") ? opt("n", "").split(",").map(Number) : null;
const FROM = parseInt(opt("from", "1"), 10), TO = parseInt(opt("to", "10014"), 10);
const require = createRequire((process.env.PLAYWRIGHT_CORE || path.join(os.homedir(), "OnlyMonkes-video")) + "/");
const { chromium } = require("playwright-core");
fs.mkdirSync(OUT, { recursive: true });

const PAGE = `<!doctype html><meta charset=utf-8><body style="margin:0">
<script type="importmap">{"imports":{"three":"/viewer/vendor/three.module.min.js"}}</script>
<script type="module">
import * as THREE from "three";
import { buildToonFor, bake } from "/viewer/toonFor.js";
const SIZE = ${SIZE};
const R = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
R.setPixelRatio(1); R.setSize(SIZE, SIZE); R.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.add(new THREE.AmbientLight(0xffffff, 1.9));
const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(6, 10, 14); scene.add(key);
const rim = new THREE.DirectionalLight(0xe91671, 1.1); rim.position.set(-10, 4, -8); scene.add(rim);
const cam = new THREE.PerspectiveCamera(26, 1, 1, 400);
const SHOULDER = 9.2, YAW = 20 * Math.PI / 180;
window.bust = async (n) => {
  const m = await buildToonFor(n);
  if (!m) return null;
  bake(m.root); scene.add(m.root); m.root.updateMatrixWorld(true);
  // frame: shoulders to the top of whatever sits on the head, centred, square
  let top = 0, half = 0;
  m.root.traverse((o) => { if (o.isMesh) { const b = new THREE.Box3().setFromObject(o); if (b.max.y > 14) { top = Math.max(top, b.max.y); half = Math.max(half, Math.abs(b.min.x), Math.abs(b.max.x)); } } });
  top = Math.max(top, 23.5);
  const h = Math.max((top - SHOULDER) * 1.08, Math.min(half, 9) * 2 * 1.06), cy = (top + SHOULDER) / 2 + 0.2;
  const d = (h / 2) / Math.tan(13 * Math.PI / 180);
  cam.position.set(Math.sin(YAW) * d, cy + 1.2, Math.cos(YAW) * d); cam.lookAt(0, cy, 0);
  R.render(scene, cam);
  const png = R.domElement.toDataURL("image/png");
  scene.remove(m.root);
  m.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  return png;
};
window.READY = 1;
</script>`;

const MIME = { ".js": "text/javascript", ".html": "text/html", ".json": "application/json", ".png": "image/png", ".wasm": "application/wasm" };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/bust.html") { r.setHeader("content-type", "text/html"); return r.end(PAGE); }
  const f = path.join(ROOT, "public", u);
  if (f.startsWith(path.join(ROOT, "public")) && fs.existsSync(f) && fs.statSync(f).isFile()) { r.setHeader("content-type", MIME[path.extname(f)] || "application/octet-stream"); return r.end(fs.readFileSync(f)); }
  r.statusCode = 404; r.end();
}).listen(0);
const port = srv.address().port;

const BURNED = new Set([411, 2976, 3109, 3140, 3850, 3970, 4747, 4979, 5203, 5363, 5462, 5952, 6692, 6797, 7894]);
const todo = (only || Array.from({ length: TO - FROM + 1 }, (_, i) => FROM + i)).filter((n) => n >= 1 && n <= 10014 && !BURNED.has(n) && !fs.existsSync(path.join(OUT, `${n}.png`)));
const missingFile = path.join(OUT, "missing.json");
const missing = new Set(fs.existsSync(missingFile) ? JSON.parse(fs.readFileSync(missingFile, "utf8")) : []);
const browser = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
let done = 0, failed = 0; const t0 = Date.now();
async function worker(id) {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  page.on("pageerror", (e) => console.error(`[w${id}] page error`, e.message));
  await page.goto(`http://localhost:${port}/bust.html`);
  await page.waitForFunction("window.READY", null, { timeout: 60000 });
  while (todo.length) {
    const n = todo.shift();
    let png = null;
    for (let attempt = 0; attempt < 3 && !png; attempt++) {
      try { png = await page.evaluate((x) => window.bust(x), n); if (png === null) break; }
      catch (e) { if (attempt === 2) { failed++; console.error(`#${n} failed: ${String(e.message).slice(0, 120)}`); } else await new Promise((r) => setTimeout(r, 1500)); }
    }
    if (png) fs.writeFileSync(path.join(OUT, `${n}.png`), Buffer.from(png.split(",")[1], "base64"));
    else if (png === null) missing.add(n);
    if (++done % 25 === 0) console.log(`${done} done, ${todo.length} left, ${((Date.now() - t0) / done / 1000).toFixed(1)}s each, ${failed} failed`);
  }
}
await Promise.all(Array.from({ length: JOBS }, (_, i) => worker(i)));
fs.writeFileSync(missingFile, JSON.stringify([...missing].sort((a, b) => a - b)));
console.log(`finished: ${done} handled, ${failed} failed, ${missing.size} without a 3D monke`);
await browser.close(); srv.close();
