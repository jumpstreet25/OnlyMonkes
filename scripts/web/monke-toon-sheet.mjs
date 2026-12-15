#!/usr/bin/env node
// Contact sheet for the modelled monke (public/viewer/monkeToon.js): one row per Fur, the NFT
// next to front / 3-4 / side / back renders. Colours come from each sample monke's own art.
//
//   node scripts/web/monke-toon-sheet.mjs [out.png=/tmp/monke-toon/furs.png]
//   node scripts/web/monke-toon-sheet.mjs out.png Head|Eyes|Mouth|Clothing
//     — step 2: one row per trait (a sample NFT wearing only it), that trait on all 8 furs.
//
// three.js comes from the games build cache (node scripts/web/build-games.mjs fetches it once);
// the art comes from Arweave, so a run needs the network. Needs playwright-core (NODE_PATH).
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const OUT = path.resolve(process.argv[2] || "/tmp/monke-toon/furs.png");
const CAT = process.argv[3] || "";
// optional: only these traits (comma list), drawn at double size
const ONLY = (process.argv[4] || "").split(",").filter(Boolean);
// optional 5th arg "turn": the traits on Mocha only, from the front, 3/4, side, back and a chest close-up
const TURN = process.argv[5] === "turn";
const THREE_DIR = path.join(ROOT, "node_modules/.cache/games-three/0.185.1/package/build");
if (!fs.existsSync(path.join(THREE_DIR, "three.module.js"))) { console.error("three.js not cached: run node scripts/web/build-games.mjs /tmp/games-build first"); process.exit(2); }

const FURS = { Mocha: 13, Dark: 16, Zombie: 19, Mahogany_: 29, "Cherry Blossom": 62, Solana: 104, "Gold Idol": 571, AutonoMonke: 8992 };
const VIEWS = [["face", 18, 36, 17.4], ["front", 0], ["3/4", 35], ["side", 90], ["back", 180]];
// A monke wearing only that trait (Mocha where one exists), from the MonkeLedger trait table.
const SAMPLES = {
  Head: { None: 1893, Rufio: 346, "Trainer Cap": 130, Headphones: 184, SquatchBeats: 332, "Mullet Gang": 150, Halo: 1893, Horns: 484, "Solana Punk": 1555, Augmint: 9051, Crown: 58, ToxiHawk: 9185 },
  Eyes: { Open: 125, Wayfarers: 458, "Drywall Missiles": 392, Glare: 850, SolShades: 1478, Demon: 1070, "Saylor Lasers": 868, Overclocked: 9031, Terminal: 9003, "Daemon Trader": 9038 },
  Mouth: { None: 1893, Beaming: 125, OwO: 681, Doobie: 424 },
  Clothing: { None: 1893, Hoodiegate: 612, "Beige Cardigan": 418, "Solana Pullover": 236, "Band Hoodie": 21, "IP Deal": 66, "Denim Jacket": 984, "Graphic Tee": 336, "Bomber Jacket": 362, "Event Fleece": 1078, "Air Monke": 654, HazMonke: 13, Cypherpunk: 8992, "AI Agent": 8994, "Gold Chain": 213 },
};
// Waves (on-chain, one Merkle tree, leaf = number − 1): wave 1 Genesis #1–8888 (7 furs), wave 2
// the 100 traitless 1/1s #8889–8988, wave 3 Tech Noir #8989–10014 (all AutonoMonke fur, its own
// traits). The category sheets are Genesis only; "TechNoir" builds real wave-3 monkes from their
// own pixels and trait lists.
const TECH_NOIR_TRAITS = ["Augmint", "ToxiHawk", "Terminal", "Daemon Trader", "Overclocked", "Cypherpunk", "AI Agent"];
for (const c of Object.keys(SAMPLES)) for (const t of TECH_NOIR_TRAITS) delete SAMPLES[c][t];
const GENESIS_FURS = Object.fromEntries(Object.entries(FURS).filter(([f]) => f !== "AutonoMonke"));
const TECH_NOIR = {"9048":{},"9128":{},"9170":{},"9264":{},"9740":{},"8992":{"Clothing":"Cypherpunk"},"8994":{"Clothing":"AI Agent"},"9051":{"Head":"Augmint"},"9185":{"Head":"ToxiHawk"},"9003":{"Eyes":"Terminal"},"9038":{"Eyes":"Daemon Trader"},"9031":{"Eyes":"Overclocked"}};
// camera per sheet: [orbit°, distance, look-at y]
const TRAIT_VIEW = { Head: [38, 40, 17.6], Eyes: [28, 30, 17.4], Mouth: [30, 30, 16.6], Clothing: [32, 46, 12] };

const PAGE = `<!doctype html><meta charset=utf-8>
<style>body{margin:0;background:#1b1430;color:#eee;font:600 15px system-ui}h1{font-size:18px;margin:10px 14px}
table{border-collapse:collapse}td{padding:4px 6px;text-align:center}img{display:block;border-radius:6px}
.art{image-rendering:pixelated;width:160px;height:160px}th{font-size:13px;color:#b9a8dc;font-weight:600}</style>
<h1>Modelled monke, step 1: the base in every Fur (NFT on the left)</h1><table id=t></table>
<script type="importmap">{"imports":{"three":"/__three/three.module.js"}}</script>
<script type="module">
import * as THREE from "three";
import { buildToonMonke } from "/viewer/monkeToon.js";
import { imageFor, loadImage, readGrid } from "/viewer/monkeModel.js";
import { looksFromGrid } from "/viewer/box-looks.js";
import { FUR_TONES } from "/viewer/box-outfits.js";
import { WAVE2 } from "/viewer/monkeToonWave2.js";
const FURS = ${JSON.stringify(FURS)}, VIEWS = ${JSON.stringify(VIEWS)}, DEG = Math.PI / 180, S = 320;
const GF = ${JSON.stringify(GENESIS_FURS)}, TN = ${JSON.stringify(TECH_NOIR)};
const CAT = ${JSON.stringify(CAT)}, TURN = ${TURN}, ONLY = ${JSON.stringify(ONLY)}, CELL = ONLY.length ? S : S / 2, SAMPLES = ${JSON.stringify(SAMPLES)}, TV = ${JSON.stringify(TRAIT_VIEW)};
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setSize(S, S, false);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2a2045);
scene.add(new THREE.AmbientLight(0xffffff, 1.25));
const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(8, 14, 16); scene.add(key);
const rim = new THREE.DirectionalLight(0xbfa8ff, 1.2); rim.position.set(-12, 8, -10); scene.add(rim);
const back = new THREE.DirectionalLight(0xffffff, 1.6); back.position.set(6, 12, -18); scene.add(back);
const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 300);
const t = document.getElementById("t");
if (CAT === "Wave2") {
  document.querySelector("h1").textContent = "Wave 2 1/1s: the NFT beside its model";
  const V2 = [["as the NFT", -35, 34, 17], ["close", -30, 20, 16.5], ["forehead", -10, 18, 19], ["front", 0, 46, 12], ["side", -90, 46, 12], ["back", 180, 46, 12], ["back close", 180, 24, 15], ["kart view", 172, 30, 21], ["other side", 90, 46, 12]];
  t.innerHTML = "<tr><th></th><th>NFT</th>" + V2.map(([h]) => "<th>" + h + "</th>").join("") + "</tr>";
  for (const num of (ONLY.length ? ONLY : Object.keys(WAVE2))) {
    // "8982e": the same monke with eye tubes (spec.glass.eyeTubes)
    const n = parseInt(num), eye = /e$/.test(num), base = WAVE2[n]; if (!base) continue;
    const spec = eye ? { ...base, glass: { ...base.glass, eyeTubes: true } } : base;
    const tr = document.createElement("tr");
    tr.innerHTML = "<th>#" + n + (eye ? "<br>eye tubes" : "") + "</th>";
    const art = document.createElement("td"), a = document.createElement("img"); a.className = "art"; a.src = imageFor(n); art.append(a); tr.append(art);
    for (const [, o, rd, ly] of V2) {
      cam.position.set(Math.sin(o * DEG) * rd, ly + 2, Math.cos(o * DEG) * rd); cam.lookAt(0, ly, 0);
      const m = buildToonMonke({ fur: "Wave2", furTone: spec.fur || [90, 90, 90], furDark: spec.furDark || [70, 70, 70], skin: spec.skin, wave2: spec });
      scene.add(m.root); renderer.render(scene, cam); scene.remove(m.root);
      const td = document.createElement("td"), im = document.createElement("img");
      im.width = S; im.height = S; im.src = renderer.domElement.toDataURL(); td.append(im); tr.append(td);
    }
    t.append(tr);
  }
  window.__done = true;
} else if (CAT === "TechNoir") {
  document.querySelector("h1").textContent = "Tech Noir (wave 3): real NFTs built from their own pixels and traits";
  const TV2 = [["as the NFT", -35, 36, 16], ...(ONLY.length ? [["chest", -22, 24, 11.5]] : []), ["front", 0, 46, 12], ["side", 90, 46, 12], ["back", 180, 46, 12]];
  t.innerHTML = "<tr><th></th><th>NFT</th>" + TV2.map(([h]) => "<th>" + h + "</th>").join("") + "</tr>";
  for (const [num, traits] of Object.entries(TN)) {
    if (ONLY.length && !ONLY.includes(num)) continue;
    const n = +num, img = await loadImage(imageFor(n)), g = readGrid(img);
    const lk = looksFromGrid(g.px, g.solid, FUR_TONES.AutonoMonke);
    const tr = document.createElement("tr");
    tr.innerHTML = "<th>#" + n + "<br><small>" + (Object.values(traits).join(", ") || "no traits") + "</small></th>";
    const art = document.createElement("td"), a = document.createElement("img"); a.className = "art"; a.src = img.src; art.append(a); tr.append(art);
    for (const [, o, rd, ly] of TV2) {
      cam.position.set(Math.sin(o * DEG) * rd, ly + 2, Math.cos(o * DEG) * rd); cam.lookAt(0, ly, 0);
      const m = buildToonMonke({ fur: "AutonoMonke", furTone: lk.fur, furDark: lk.furDark, skin: lk.skin, px: g.px }, traits);
      scene.add(m.root); renderer.render(scene, cam); scene.remove(m.root);
      const td = document.createElement("td"), im = document.createElement("img");
      im.width = CELL; im.height = CELL; im.src = renderer.domElement.toDataURL(); td.append(im); tr.append(td);
    }
    t.append(tr);
  }
  window.__done = true;
} else if (CAT) {
  document.querySelector("h1").textContent = "Modelled monke, step 2: Genesis " + CAT + " traits on every Genesis fur (sample NFT on the left)";
  const furLooks = [];
  for (const [fur, n] of Object.entries(GF)) {
    const g = readGrid(await loadImage(imageFor(n)));
    const lk = looksFromGrid(g.px, g.solid, FUR_TONES[fur] || null);
    furLooks.push({ fur, furTone: lk.fur, furDark: lk.furDark, skin: lk.skin });
  }
  const TURNS = CAT === "Clothing" ? [["front", 0, 46, 12], ["3/4", 35, 46, 12], ["side", 90, 46, 12], ["back", 180, 46, 12], ["chest", 22, 24, 11.5]]
    : [["front", 0, 30, 18], ["3/4", 35, 30, 18], ["side", 90, 30, 18], ["back", 180, 30, 18], ["close", -25, 20, 17.5]];
  t.innerHTML = "<tr><th></th><th>NFT</th>" + (TURN ? TURNS.map(([n]) => n) : Object.keys(GF).map((f) => f.replace(/_$/, ""))).map((h) => "<th>" + h + "</th>").join("") + "</tr>";
  const [orbit, r, at] = TV[CAT];
  cam.position.set(Math.sin(orbit * DEG) * r, at + (CAT === "Clothing" ? 2.5 : 1), Math.cos(orbit * DEG) * r); cam.lookAt(0, at, 0);
  for (const [trait, n] of Object.entries(SAMPLES[CAT])) {
    if (ONLY.length && !ONLY.includes(trait)) continue;
    const tr = document.createElement("tr");
    tr.innerHTML = "<th>" + trait + "<br><small>#" + n + "</small></th>";
    const art = document.createElement("td"), a = document.createElement("img"); a.className = "art"; a.src = imageFor(n); art.append(a); tr.append(art);
    for (const [i, lk] of (TURN ? TURNS.map(() => furLooks[0]) : furLooks).entries()) {
      if (TURN) { const [, o, rd, ly] = TURNS[i]; cam.position.set(Math.sin(o * DEG) * rd, ly + 2, Math.cos(o * DEG) * rd); cam.lookAt(0, ly, 0); }
      const m = buildToonMonke(lk, { [CAT]: trait });
      scene.add(m.root); renderer.render(scene, cam); scene.remove(m.root);
      const td = document.createElement("td"), im = document.createElement("img");
      im.width = CELL; im.height = CELL; im.src = renderer.domElement.toDataURL(); td.append(im); tr.append(td);
    }
    t.append(tr);
  }
  window.__done = true;
} else {
t.innerHTML = "<tr><th></th><th>NFT</th>" + VIEWS.map(([n]) => "<th>" + n + "</th>").join("") + "</tr>";
for (const [fur, n] of Object.entries(FURS)) {
  const img = await loadImage(imageFor(n));
  const g = readGrid(img);
  const lk = looksFromGrid(g.px, g.solid, FUR_TONES[fur] || null);
  const m = buildToonMonke({ fur, furTone: lk.fur, furDark: lk.furDark, skin: lk.skin });
  scene.add(m.root);
  const tr = document.createElement("tr");
  tr.innerHTML = "<th>#" + n + "<br>" + fur.replace(/_$/, "") + "</th>";
  const art = document.createElement("td"); const a = document.createElement("img"); a.className = "art"; a.src = img.src; art.append(a); tr.append(art);
  for (const [, orbit, rr, ly] of VIEWS) {
    const r = rr || 46, at = ly || 12;
    cam.position.set(Math.sin(orbit * DEG) * r, at + 2.5, Math.cos(orbit * DEG) * r); cam.lookAt(0, at, 0);
    renderer.render(scene, cam);
    const td = document.createElement("td"), im = document.createElement("img");
    im.width = S / 2; im.height = S / 2; im.src = renderer.domElement.toDataURL(); td.append(im); tr.append(td);
  }
  t.append(tr);
  scene.remove(m.root);
}
window.__done = true;
}
</script>`;

const TYPES = { ".js": "text/javascript", ".png": "image/png", ".html": "text/html", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/__sheet.html") { res.writeHead(200, { "content-type": "text/html" }); return res.end(PAGE); }
  const file = u.startsWith("/__three/") ? path.join(THREE_DIR, path.basename(u)) : path.join(ROOT, "public", path.normalize(u));
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { chromium } = require("playwright-core");
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: ONLY.length ? 2900 : CAT ? 1640 : 1240, height: 600 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(240000);
page.on("pageerror", (e) => console.log("page error:", e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/__sheet.html`);
await page.waitForFunction(() => window.__done === true);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await page.screenshot({ path: OUT, fullPage: true });
console.log("wrote", OUT);
await browser.close();
server.close();
