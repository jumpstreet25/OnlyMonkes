#!/usr/bin/env node
// Monke3D render checks + contact sheets (2026-12-13, Phase 1 of the Snapper-style polish brief).
// No look change: this only renders the block monke (public/viewer/monkeModel.js) the way the
// viewer, the Avatar Room and MonkeKart do, and measures it against the owner's look rules.
//
//   node scripts/web/monke3d-shots.mjs [outDir=/tmp/monke3d-shots] [--check] [--n=1,13,8982]
//
// For each monke in the sample (one clean monke per fur, one per Head / Eyes / Mouth trait,
// Wave 2 1/1s, the GIF numbers, and a burned number for the error path):
//  1. Front vs art: an orthographic, unlit, head-on render, sampled at every art pixel's centre
//     and compared with the 16×16 NFT (±3 per channel). The head is sampled half a pixel higher:
//     it sits on the owner's tuned neck gap (BLOCK_SHAPE.gap), by design.
//  2. Cracks: lit renders against a magenta backdrop (front, 3/4, side, back, head turned to the
//     45° limit, nodding and tilted at the oval's corner); any backdrop pixel the outside can't reach is a
//     crack or hole in the model.
//  3. Moving parts: which monkes get eyelids and a talking mouth (sunglasses / masks / odd 1/1s
//     must get none), and that the blink + open-mouth frames render without cracks.
//  4. Contact sheets (PNG): art + front / 3-4 / side / back / head turn / blink+talk, one row per
//     monke: furs.png, traits.png, oneofones.png. report.json has every number.
// --check exits 1 on any front mismatch, crack, or a sunglasses monke with eyelids.
// three.js comes from the games build cache (node scripts/web/build-games.mjs fetches it once);
// monke art comes from Arweave, so a run needs the network.
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const OUT = path.resolve(args.find((a) => !a.startsWith("--")) || "/tmp/monke3d-shots");
const only = args.find((a) => a.startsWith("--n="))?.slice(4).split(",").map(Number);
const THREE_FILE = path.join(ROOT, "node_modules/.cache/games-three/0.185.1/package/build/three.module.js");
if (!fs.existsSync(THREE_FILE)) { console.error(`three.js not cached: run node scripts/web/build-games.mjs /tmp/games-build first`); process.exit(2); }

// The sample (picked from src/lib/monkeMeme/traitTable.ts: the first monke with each value).
const FURS = { Mocha: 13, Dark: 16, Zombie: 19, Mahogany: 29, "Cherry Blossom": 62, Solana: 104, "Gold Idol": 571, AutonoMonke: 8992 };
const TRAITS = {
  "Head: Mullet Gang": 1, "Head: Trainer Cap": 3, "Head: Rufio": 4, "Head: Crown": 7, "Head: Headphones": 8, "Head: Horns": 15,
  "Head: Halo": 22, "Head: SquatchBeats": 25, "Head: Solana Punk": 68, "Head: Augmint": 8989, "Head: ToxiHawk": 8990,
  "Eyes: Demon": 1, "Eyes: Wayfarers": 2, "Eyes: Drywall Missiles": 4, "Eyes: Glare": 6, "Eyes: SolShades": 8, "Eyes: Saylor Lasers": 22,
  "Eyes: Terminal": 8990, "Eyes: Daemon Trader": 8991, "Eyes: Overclocked": 8995,
  "Mouth: Beaming": 1, "Mouth: OwO": 5, "Mouth: Doobie (smoke)": 9,
};
const ONE_OF_ONES = { "Wave 2 1/1": 8930, "Wave 2 1/1 ": 8982, "Wave 2 1/1  ": 8889, "GIF": 8986, "GIF ": 8987, "GIF  ": 8988, "burned (error path)": 411 };
// Eyes values that cover the eyes: these monkes must not blink.
const COVERED = new Set(["Wayfarers", "Drywall Missiles", "Glare", "SolShades", "Saylor Lasers", "Terminal", "Daemon Trader", "Overclocked", "Demon"]);

const PAGE = `<!doctype html><meta charset=utf-8><body style="margin:0;background:#111">
<script type="importmap">{"imports":{"three":"/__three.js"}}</script>
<script type="module">
import * as THREE from "three";
import { buildMonke, imageFor, loadImage, readGrid, disposeMonke } from "/viewer/monkeModel.js";
import { BLOCK_SHAPE, BLOCK_LIMITS, NECK_ROW, clampTilt } from "/viewer/blockShape.js";
const DEG = Math.PI / 180, MAG = [255, 0, 255];
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setPixelRatio(1);
const scene = new THREE.Scene();
scene.background = new THREE.Color().setRGB(1, 0, 1, THREE.SRGBColorSpace);
const lights = [new THREE.AmbientLight(0xffffff, 1.9), Object.assign(new THREE.DirectionalLight(0xffffff, 2.2), {}), Object.assign(new THREE.DirectionalLight(0xe91671, 1.1), {})];
lights[1].position.set(6, 10, 14); lights[2].position.set(-10, 4, -8);
scene.add(...lights);
const flatMat = new THREE.MeshBasicMaterial({ vertexColors: true });

function read(w, h) {
  const gl = renderer.getContext(), d = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
  const out = new Uint8ClampedArray(w * h * 4); // flip to top-down
  for (let y = 0; y < h; y++) out.set(d.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  return out;
}
const isMag = (d, i) => d[i] > 245 && d[i + 1] < 10 && d[i + 2] > 245;
// Backdrop pixels the outside can't reach = cracks / holes in the model.
function holes(d, w, h) {
  const seen = new Uint8Array(w * h), q = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) if (isMag(d, (y * w + x) * 4)) { seen[y * w + x] = 1; q.push(y * w + x); }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) if (isMag(d, (y * w + x) * 4) && !seen[y * w + x]) { seen[y * w + x] = 1; q.push(y * w + x); }
  while (q.length) {
    const p = q.pop(), x = p % w, y = (p / w) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, np = ny * w + nx;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[np] || !isMag(d, np * 4)) continue;
      seen[np] = 1; q.push(np);
    }
  }
  // The sheet shows the outside dark; a crack stays bright magenta so it stands out.
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (seen[i]) d.set([26, 26, 36], i * 4);
    else if (isMag(d, i * 4)) n++;
  }
  return n;
}
function toUrl(d, w, h) { const c = document.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").putImageData(new ImageData(d, w, h), 0, 0); return c.toDataURL("image/png"); }

// One lit view: camera orbits the monke by "orbit" degrees; the head turns by yaw / pitch / roll.
function view(m, { orbit = 0, yaw = 0, pitch = 0, roll = 0, size = 200 }) {
  renderer.setSize(size, size, false);
  const cam = new THREE.PerspectiveCamera(32, 1, 0.1, 200), r = 33;
  cam.position.set(Math.sin(orbit * DEG) * r, 1, Math.cos(orbit * DEG) * r);
  cam.lookAt(0, 0, 0);
  m.headGroup.rotation.set(pitch * DEG, yaw * DEG, roll * DEG);
  scene.overrideMaterial = null;
  renderer.render(scene, cam);
  const d = read(size, size);
  m.headGroup.rotation.set(0, 0, 0);
  return { d, holes: holes(d, size, size), url: toUrl(d, size, size) };
}

// Front vs art: orthographic, unlit, head-on.
function frontDiff(m, px, solid) {
  const S = 10, wd = BLOCK_SHAPE.width, top = 8 + BLOCK_SHAPE.gap + 0.5, bot = -8 - 0.5;
  const w = Math.round(16 * wd * S), h = Math.round((top - bot) * S);
  renderer.setSize(w, h, false);
  const cam = new THREE.OrthographicCamera(-8 * wd, 8 * wd, top, bot, 0.1, 200);
  cam.position.set(0, 0, 50); cam.lookAt(0, 0, 0);
  scene.overrideMaterial = flatMat;
  renderer.render(scene, cam);
  scene.overrideMaterial = null;
  const d = read(w, h), bad = [];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const wy = 8 - (y + 0.5) + (y < NECK_ROW ? BLOCK_SHAPE.gap : 0);
    const sx = Math.floor(((x + 0.5) / 16) * w), sy = Math.floor(((top - wy) / (top - bot)) * h), i = (sy * w + sx) * 4;
    const want = solid[y][x] ? px[y][x] : MAG;
    if (Math.abs(d[i] - want[0]) > 3 || Math.abs(d[i + 1] - want[1]) > 3 || Math.abs(d[i + 2] - want[2]) > 3) bad.push([x, y]);
  }
  return { bad, url: toUrl(d, w, h) };
}

window.__shoot = async (n) => {
  const url = imageFor(n);
  if (!url) return { n, error: "no image (burned or out of range)" };
  let grid;
  try { grid = readGrid(await loadImage(url)); } catch { return { n, error: "art failed to load" }; }
  const m = buildMonke(grid);
  scene.add(m.root);
  const tris = (() => { let t = 0; m.root.traverse((o) => { if (o.isMesh && o.visible) t += o.geometry.getAttribute("position").count / 3; }); return t; })();
  const fr = frontDiff(m, grid.px, grid.solid);
  const [cp, cr] = clampTilt(BLOCK_LIMITS.pitch, BLOCK_LIMITS.roll);
  const views = {
    front: view(m, {}), "3/4": view(m, { orbit: 45 }), side: view(m, { orbit: 90 }), back: view(m, { orbit: 180 }),
    "turn 45°": view(m, { yaw: BLOCK_LIMITS.yaw }), "turn -45° + tilt": view(m, { yaw: -BLOCK_LIMITS.yaw, pitch: cp, roll: cr }),
  };
  for (const l of m.lids) l.full.visible = true;
  if (m.mouth) m.mouth[1].visible = true;
  views["blink + talk"] = view(m, { orbit: 20 });
  disposeMonke(m);
  const art = document.createElement("canvas"); art.width = art.height = 16;
  const ad = new ImageData(16, 16);
  grid.px.forEach((r, y) => r.forEach((p, x) => ad.data.set([p[0], p[1], p[2], 255], (y * 16 + x) * 4)));
  art.getContext("2d").putImageData(ad, 0, 0);
  return {
    n, lids: m.lids.length, mouth: !!m.mouth, tris, frontBad: fr.bad, front: fr.url, art: art.toDataURL(),
    views: Object.fromEntries(Object.entries(views).map(([k, v]) => [k, { holes: v.holes, url: v.url }])),
  };
};

// One contact sheet: art + each view, one row per monke, labelled.
window.__sheet = async (rows, title) => {
  const cols = ["art", "front", "3/4", "side", "back", "turn 45°", "turn -45° + tilt", "blink + talk"], C = 200, LH = 22, TH = 40;
  const c = document.createElement("canvas"); c.width = cols.length * C; c.height = TH + LH + rows.length * (C + LH);
  const g = c.getContext("2d"); g.fillStyle = "#111"; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = "#fff"; g.font = "bold 22px sans-serif"; g.fillText(title, 10, 28);
  g.font = "14px sans-serif"; g.fillStyle = "#aaa"; cols.forEach((k, i) => g.fillText(k, i * C + 8, TH + 16));
  const img = (u) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = u; });
  for (let ri = 0; ri < rows.length; ri++) {
    const r = rows[ri], y = TH + LH + ri * (C + LH);
    g.fillStyle = "#fff"; g.font = "bold 14px sans-serif"; g.fillText(r.label, 8, y + 16);
    if (r.error) { g.fillStyle = "#f88"; g.fillText(r.error, 8, y + 60); continue; }
    g.imageSmoothingEnabled = false;
    g.drawImage(await img(r.art), 8, y + LH, C - 16, C - 16);
    for (let i = 1; i < cols.length; i++) {
      const v = r.views[cols[i]];
      g.drawImage(await img(v.url), i * C, y + LH - 10, C, C);
      if (v.holes) { g.fillStyle = "#ff4d6d"; g.fillText(v.holes + " crack px", i * C + 8, y + LH + C - 16); }
    }
    if (r.frontBad.length) { g.fillStyle = "#ff4d6d"; g.fillText("front ≠ art: " + r.frontBad.length + " px", C + 8, y + LH + C - 32); }
  }
  return c.toDataURL("image/png");
};
window.__ready = true;
</script>`;

const MIME = { ".js": "text/javascript", ".html": "text/html", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x").pathname;
  if (u === "/__m3d.html") { res.writeHead(200, { "content-type": "text/html" }).end(PAGE); return; }
  if (u === "/__three.js") { res.writeHead(200, { "content-type": "text/javascript" }).end(fs.readFileSync(THREE_FILE)); return; }
  // three.module.js imports its core as ./three.core.js (served beside it).
  if (u === "/three.core.js") { res.writeHead(200, { "content-type": "text/javascript" }).end(fs.readFileSync(path.join(path.dirname(THREE_FILE), "three.core.js"))); return; }
  const p = path.join(ROOT, "public", decodeURIComponent(u));
  if (!p.startsWith(path.join(ROOT, "public")) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }).end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { chromium } = require("playwright-core");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on("response", (r) => { if (r.status() >= 400 && !r.url().endsWith("/favicon.ico")) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
await page.goto(`http://127.0.0.1:${server.address().port}/__m3d.html`);
try { await page.waitForFunction(() => window.__ready, null, { timeout: 30000 }); }
catch { console.error("harness page never got ready: " + errors.join(" | ")); process.exit(2); }

fs.mkdirSync(OUT, { recursive: true });
const groups = [["furs", "Every fur (clean: no hat, open eyes, no mouth trait)", FURS], ["traits", "One monke per Head / Eyes / Mouth trait", TRAITS], ["oneofones", "Wave 2 1/1s, GIFs and a burned number", ONE_OF_ONES]];
const report = [];
let bad = 0;
for (const [file, title, set] of groups) {
  const rows = [];
  for (const [label, n] of Object.entries(set)) {
    if (only && !only.includes(n)) continue;
    const r = await page.evaluate((n) => window.__shoot(n), n);
    r.label = `#${n} · ${label.trim()}`;
    rows.push(r);
    const holes = r.error ? 0 : Object.values(r.views).reduce((s, v) => s + v.holes, 0);
    const covered = /^Eyes: (.+)$/.exec(label.trim())?.[1];
    const lidsWrong = !!(covered && COVERED.has(covered) && r.lids);
    const expectError = label.startsWith("burned");
    const problems = [];
    if (r.error && !expectError) problems.push(r.error);
    if (!r.error && expectError) problems.push("burned number rendered");
    if (r.frontBad?.length) problems.push(`front ≠ art at ${r.frontBad.length} px (${r.frontBad.slice(0, 4).map((p) => p.join(",")).join(" ")}…)`);
    if (holes) problems.push(`${holes} crack px (${Object.entries(r.views).filter(([, v]) => v.holes).map(([k, v]) => `${k} ${v.holes}`).join(", ")})`);
    if (lidsWrong) problems.push("covered eyes but blinks");
    console.log(`${problems.length ? "FAIL" : "ok  "} ${r.label}${r.error ? ` (${r.error})` : ` · lids ${r.lids ? "yes" : "no"} · mouth ${r.mouth ? "yes" : "no"} · ${r.tris} tris`}${problems.length ? " — " + problems.join("; ") : ""}`);
    if (problems.length) bad++;
    report.push({ n, label: label.trim(), error: r.error, lids: r.lids, mouth: r.mouth, tris: r.tris, frontBad: r.frontBad, holes: r.views && Object.fromEntries(Object.entries(r.views).map(([k, v]) => [k, v.holes])), problems });
  }
  if (!rows.length) continue;
  const png = await page.evaluate(([rows, title]) => window.__sheet(rows, title), [rows, title]);
  fs.writeFileSync(path.join(OUT, `${file}.png`), Buffer.from(png.split(",")[1], "base64"));
}
fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 1));
if (errors.length) { console.log("FAIL page errors: " + errors.join(" | ")); bad++; }
console.log(`\n${report.length} monkes · ${bad} with problems · sheets + report.json in ${OUT}`);
await browser.close(); server.close();
process.exit(CHECK && bad ? 1 : 0);
