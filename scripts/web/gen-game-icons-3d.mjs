// MonkeGames icons in the cartoon 3D look (2026-12-17, owner: "same 3D cartoon changes to the game
// logos in the MonkeGames tab", on brand: OnlyMonkes blue). Each icon is a small three.js scene
// built from the games' own models: the cartoon monke (monkeToon.js, a plain brown monke, no
// holder's NFT), boxing gloves (box-toonCast.js), the logo engine (kart-engine.js).
// Replaces the 32×32 pixel icons (native-3.1 scripts/games/gen-game-icons.mjs).
//
//   node scripts/web/gen-game-icons-3d.mjs <out-dir>   → <game>-{192,512}.png
//   needs playwright-core + a Chromium (CHROMIUM=path) and the three.js CDN.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const OUT = path.resolve(process.argv[2] || "game-icons");
fs.mkdirSync(OUT, { recursive: true });
const { chromium } = createRequire(import.meta.url)("playwright-core");

const PAGE = `<!doctype html><html><body style="margin:0">
<script type="importmap">{ "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.min.js" } }</script>
<script type="module">
import * as THREE from "three";
import { buildToonMonke } from "/viewer/monkeToon.js";
import { toonKit } from "/viewer/box-toonCast.js";
import { reach } from "/viewer/box3d.js";
import { buildLogoEngine } from "/viewer/kart-engine.js";

const S = 1024;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(S, S); r.setPixelRatio(1); r.outputColorSpace = THREE.SRGBColorSpace; document.body.appendChild(r.domElement);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const BROWN = { fur: "Brown", furTone: [125, 84, 56], furDark: [96, 62, 40], skin: [238, 204, 168] };

/** A background: a radial gradient (CSS colours) on a canvas texture. */
function bg(inner, outer, deco) {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"), gr = g.createRadialGradient(256, 210, 30, 256, 256, 380);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer); g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  deco?.(g);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function scene(bgTex) {
  const sc = new THREE.Scene(); sc.background = bgTex;
  sc.add(new THREE.AmbientLight(0xffffff, 1.45));
  const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(12, 30, 30); sc.add(k);
  const rim = new THREE.DirectionalLight(0x9fd0ff, 1.1); rim.position.set(-20, 15, -20); sc.add(rim);
  return sc;
}
const shot = (sc, cam) => { r.render(sc, cam); return r.domElement.toDataURL("image/png"); };
function cam(pos, at, fov = 30) { const c = new THREE.PerspectiveCamera(fov, 1, 0.5, 500); c.position.set(...pos); c.lookAt(...at); return c; }
function star(color, R = 2.6, n = 16) {
  const s = new THREE.Shape();
  for (let i = 0; i < n; i++) { const rr = i % 2 ? R * 0.45 : R, a = (i / n) * Math.PI * 2; s[i ? "lineTo" : "moveTo"](Math.cos(a) * rr, Math.sin(a) * rr); }
  const geo = new THREE.ShapeGeometry(s), g = new THREE.Group();
  const ink = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x17101f })); ink.scale.setScalar(1.14); g.add(ink);
  const f = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color })); f.position.z = 0.02; g.add(f);
  return g;
}
const monke = () => buildToonMonke({ ...BROWN });
function gloves(m, c) { const K = toonKit(1); for (const k of ["L", "R"]) { m.hands[k].visible = false; const g = K.glove(c); g.position.y = -4; m.elbows[k].add(g); } }
const sitting = (m) => {
  m.legs.forEach((l) => { l.rotation.x = Math.PI / 2; l.position.y = 4.4; l.position.z = 2.0; });
  m.feet.forEach((f) => { f.position.y = 4.0; f.position.z = 5.2; });
};

const ICONS = {
  // Monke KO: a monke in red gloves throwing a punch at you, a hit star behind, blue ring ropes
  ko() {
    const sc = scene(bg("#9fd0f7", "#1d4f8f", (g) => {
      for (const [y, c] of [[300, "#ffffff"], [345, "#6CB4EE"], [390, "#ffffff"]]) { g.fillStyle = "#071226"; g.fillRect(0, y - 9, 512, 18); g.fillStyle = c; g.fillRect(0, y - 6, 512, 12); }
    }));
    const m = monke(); gloves(m, [226, 52, 64]); sc.add(m.root);
    m.root.rotation.y = -0.25;
    reach(m.arms.L, m.elbows.L, V(-0.8, 15.5, 8.6), V(-1, -1, -0.3).normalize()); // jab at you
    reach(m.arms.R, m.elbows.R, V(3.0, 14.6, 4.0), V(1, -1, -0.3).normalize()); // guard
    const st = star(0xffd23f, 3.4); st.position.set(7.5, 21.5, -4); sc.add(st);
    return shot(sc, cam([1.5, 16, 46], [0.4, 13.2, 0], 36));
  },
  // MonkeKart: the monke at the wheel, the logo engine behind, boost flames, speed lines
  kart() {
    const sc = scene(bg("#bfe3fb", "#2f6fb3", (g) => {
      g.fillStyle = "#1d3f73"; g.fillRect(0, 360, 512, 152); g.fillStyle = "#ffffff"; for (let x = -40; x < 512; x += 90) g.fillRect(x + 20, 430, 50, 10);
      g.strokeStyle = "rgba(255,255,255,0.75)"; g.lineWidth = 6; g.lineCap = "round"; for (const [x, y, l] of [[30, 150, 90], [20, 210, 120], [40, 270, 70]]) { g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke(); }
    }));
    const kart = new THREE.Group(); sc.add(kart);
    const lam = (c) => new THREE.MeshLambertMaterial({ color: c });
    const gloss = (c, sh) => new THREE.MeshPhongMaterial({ color: c, shininess: sh, specular: 0x555555 });
    const hull = gloss(0x6cb4ee, 70), trim = gloss(0xffd23f, 70), dark = lam(0x18181c), steel = gloss(0xd4dae2, 120), glow = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); kart.add(o); return o; };
    const tube = (len, rr = 0.16) => new THREE.CylinderGeometry(rr, rr, len, 10);
    add(new THREE.BoxGeometry(6.6, 0.22, 2.6), dark, -0.2, 0.75, 0);
    for (const z of [-1.45, 1.45]) add(tube(7.2), steel, -0.1, 0.85, z, 0, 0, Math.PI / 2);
    add(new THREE.BoxGeometry(2.0, 0.7, 3.0), hull, 3.6, 1.15, 0, 0, 0, -0.32);
    add(new THREE.BoxGeometry(0.08, 0.9, 1.3), glow, 4.55, 1.35, 0, 0, 0, -0.32);
    add(tube(4.6), steel, 4.7, 0.85, 0, Math.PI / 2);
    for (const sg of [-1, 1]) add(new THREE.BoxGeometry(3.0, 0.75, 0.9), hull, 0.0, 1.05, sg * 2.15);
    add(tube(1.7, 0.12), steel, 1.55, 1.55, 0, 0, 0, 1.0);
    const sw = add(new THREE.TorusGeometry(0.62, 0.13, 8, 18), dark, 0.85, 2.1, 0, 0, Math.PI / 2, 0); sw.rotation.z = 0.5;
    add(new THREE.BoxGeometry(1.6, 0.35, 1.9), trim, -1.0, 1.05, 0);
    add(new THREE.BoxGeometry(0.35, 1.8, 1.9), trim, -1.85, 1.85, 0, 0, 0, 0.25);
    const eng = buildLogoEngine({ gloss: (c, sh) => gloss(c, sh), mat: lam }); eng.update(0.016, { speed: 0.8, boost: 0 }); kart.add(eng.root);
    for (const [x, z, rr, w] of [[3.0, 2.55, 1.05, 1.0], [3.0, -2.55, 1.05, 1.0], [-2.85, 2.7, 1.25, 1.6], [-2.85, -2.7, 1.25, 1.6]]) {
      const wg = new THREE.CylinderGeometry(rr, rr, w, 24); wg.rotateX(Math.PI / 2); const wm = new THREE.Mesh(wg, dark); wm.position.set(x, rr, z); kart.add(wm);
      const hg = new THREE.CylinderGeometry(rr * 0.48, rr * 0.48, w + 0.05, 12); hg.rotateX(Math.PI / 2); const hm = new THREE.Mesh(hg, trim); hm.position.copy(wm.position); kart.add(hm);
    }
    for (const z of [-1.72, 1.72]) { const fl = new THREE.Mesh(new THREE.ConeGeometry(0.75, 3.4, 12), new THREE.MeshBasicMaterial({ color: 0xffb030 })); fl.rotation.z = Math.PI / 2; fl.position.set(-6.0, 1.38, z); kart.add(fl); const core = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.2, 10), new THREE.MeshBasicMaterial({ color: 0xfff3c0 })); core.rotation.z = Math.PI / 2; core.position.set(-5.5, 1.38, z); kart.add(core); }
    // the driver: seated, hands on the wheel, scaled into the seat like the game (PILOT_SIZE 4.6)
    const m = monke(); sitting(m); m.tail.visible = false; m.tip.visible = false;
    for (const k of ["L", "R"]) { m.arms[k].rotation.x = -1.05; m.elbows[k].rotation.x = -0.35; }
    const box = new THREE.Box3().setFromObject(m.root), size = box.getSize(V()), s = 4.6 / Math.max(size.x, size.y, size.z);
    const seat = new THREE.Group(); m.root.scale.setScalar(s); const c = box.getCenter(V()); m.root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
    seat.add(m.root); seat.rotation.y = Math.PI / 2; seat.position.set(-0.9, 1.2, 0); kart.add(seat);
    kart.rotation.y = -0.62; kart.position.set(0.3, 0, 0);
    return shot(sc, cam([0, 7.2, 21.5], [0.1, 2.0, 0], 34));
  },
  // MonkeCaves: the monke with a torch in a blue crystal cave
  caves() {
    const sc = scene(bg("#2f6fb3", "#071226", (g) => {
      g.fillStyle = "#0f2747"; for (const [x, w, h] of [[0, 90, 140], [90, 70, 90], [370, 80, 110], [440, 72, 160]]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w / 2, h); g.lineTo(x + w, 0); g.fill(); }
      g.fillStyle = "#0f2747"; g.fillRect(0, 430, 512, 82);
    }));
    sc.children.find((o) => o.isAmbientLight).intensity = 1.1;
    const fire = new THREE.PointLight(0xffb04a, 70, 50, 2); sc.add(fire);
    const K = toonKit(1);
    const m = monke(); sc.add(m.root); m.root.rotation.y = 0.35;
    // torch in the right hand, held up
    reach(m.arms.R, m.elbows.R, V(5.2, 19.5, 3.4), V(1, -0.4, -0.6).normalize());
    reach(m.arms.L, m.elbows.L, V(-3.4, 9.0, 3.0), V(-1, -1, -0.2).normalize());
    const torch = new THREE.Group(); torch.rotation.z = Math.PI; m.hands.R.add(torch); // out of the fist, away from the elbow
    const stick = K.part(new THREE.CylinderGeometry(0.42, 0.32, 5.4, 10), K.toon([120, 78, 40])); stick.position.y = 1.2; torch.add(stick);
    const flame = new THREE.Mesh(new THREE.SphereGeometry(1.25, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffa630 })); flame.scale.set(1, 1.7, 1); flame.position.y = 5.0; torch.add(flame);
    const inner = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff1a8 })); inner.scale.set(1, 1.6, 1); inner.position.set(0, 4.6, 0.8); torch.add(inner);
    m.root.updateMatrixWorld(true); flame.getWorldPosition(fire.position); fire.position.z += 2;
    // glowing crystals
    const cm = (c) => new THREE.MeshToonMaterial({ color: c, emissive: new THREE.Color(c).multiplyScalar(0.55) });
    for (const [x, y, z, s, c, rz] of [[-10, 0, -2, 3.2, 0x6cb4ee, 0.2], [-12.5, 0, 1, 2.0, 0x9fe7ff, -0.3], [10.5, 0, -1, 2.6, 0x6cb4ee, -0.2], [12.5, 0, 2, 1.6, 0xb9a6ff, 0.35], [-8.2, 0, 4, 1.2, 0x9fe7ff, 0.1]]) {
      const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.7, 1.8, 0.7);
      const cr = K.part(g, cm(c)); cr.scale.setScalar(s); cr.position.set(x, y + s * 1.6, z); cr.rotation.z = rz; sc.add(cr);
    }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(30, 40), new THREE.MeshLambertMaterial({ color: 0x1d3f73 })); ground.rotation.x = -Math.PI / 2; sc.add(ground);
    return shot(sc, cam([0, 15, 46], [0, 12.5, 0], 36));
  },
  // StuntMonke: the monke pulling a wheelie on a dirt bike under a banana moon
  stunt() {
    const sc = scene(bg("#2f5f9e", "#0a1a33", (g) => {
      g.fillStyle = "#FFD23F"; g.beginPath(); g.arc(410, 96, 46, 0, Math.PI * 2); g.fill(); g.fillStyle = "#2f5f9e"; g.beginPath(); g.arc(432, 82, 42, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#ffffff"; for (const [x, y] of [[60, 70], [150, 40], [250, 90], [90, 160], [330, 150]]) g.fillRect(x, y, 5, 5);
      g.fillStyle = "#0f2747"; g.fillRect(0, 420, 512, 92); g.fillStyle = "#6CB4EE"; for (let x = 0; x < 512; x += 70) g.fillRect(x + 10, 455, 36, 8);
    }));
    const K = toonKit(1);
    const bike = new THREE.Group(); sc.add(bike);
    const wheel = (x) => { const w = new THREE.Group(); w.position.set(x, 3.4, 0); const t = K.part(new THREE.TorusGeometry(2.9, 0.75, 12, 32), K.toon([30, 30, 38])); w.add(t); const hub = K.part(new THREE.CylinderGeometry(1.1, 1.1, 0.8, 16), K.toon([108, 180, 238])); hub.rotation.x = Math.PI / 2; w.add(hub); bike.add(w); return w; };
    wheel(-6.2); wheel(6.2);
    const frameM = K.toon([233, 22, 113]);
    const tubeTo = (a, b, rr = 0.5, mat = frameM) => { const d = b.clone().sub(a), g = new THREE.CylinderGeometry(rr, rr, d.length(), 10); const o = K.part(g, mat); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); bike.add(o); return o; };
    tubeTo(V(-6.2, 3.4, 0), V(-0.5, 7.0, 0)); tubeTo(V(-0.5, 7.0, 0), V(4.2, 8.4, 0)); tubeTo(V(4.2, 8.4, 0), V(6.2, 3.4, 0), 0.45, K.toon([210, 214, 222]));
    tubeTo(V(-0.5, 4.2, 0), V(-0.5, 7.0, 0)); tubeTo(V(-6.2, 3.4, 0), V(-0.5, 4.2, 0));
    const tank = K.part(new THREE.SphereGeometry(2.0, 20, 14), K.toon([108, 180, 238])); tank.scale.set(1.4, 0.8, 0.9); tank.position.set(1.7, 8.1, 0); bike.add(tank);
    const seatB = K.part(new THREE.BoxGeometry(4.4, 0.8, 2.0), K.toon([30, 30, 38])); seatB.position.set(-1.6, 7.8, 0); bike.add(seatB);
    const bar = K.part(new THREE.CylinderGeometry(0.32, 0.32, 5.2, 10), K.toon([210, 214, 222])); bar.rotation.x = Math.PI / 2; bar.position.set(3.8, 10.2, 0); bike.add(bar);
    tubeTo(V(4.2, 8.4, 0), V(3.8, 10.2, 0), 0.4, K.toon([210, 214, 222]));
    // rider facing +x along the bike
    const m = monke(); sitting(m); m.tail.visible = true;
    const rider = new THREE.Group(); rider.add(m.root); m.root.rotation.y = Math.PI / 2; m.root.scale.setScalar(0.72); m.root.position.set(-1.3, 4.6, 0); bike.add(rider);
    m.root.updateMatrixWorld(true);
    for (const [k, z] of [["L", 2.0], ["R", -2.0]]) { const w = bar.position.clone().add(V(0, 0, z)); bike.localToWorld(w); m.root.worldToLocal(w); reach(m.arms[k], m.elbows[k], w, V(0, -1, 0)); }
    bike.position.set(-0.5, 0, 0); bike.rotation.z = 0.42; // wheelie
    bike.rotation.y = -0.45;
    return shot(sc, cam([0, 10, 50], [0, 9.5, 0], 32));
  },
};

window.render = async (name) => {
  const big = ICONS[name]();
  const img = new Image(); img.src = big; await img.decode();
  const out = {};
  for (const n of [512, 192]) { const c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, n, n); out[n] = c.toDataURL("image/png"); }
  return out;
};
window.ready = true;
</script></body></html>`;

const types = { ".js": "text/javascript", ".ttf": "font/ttf", ".png": "image/png", ".json": "application/json", ".html": "text/html" };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (u === "/_icons.html") { res.writeHead(200, { "content-type": "text/html" }); return res.end(PAGE); }
  const f = path.join(ROOT, "public", path.normalize(u).replace(/^(\.\.[/\\])+/, ""));
  if (!f.startsWith(path.join(ROOT, "public")) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
page.on("pageerror", (e) => console.error("page error:", e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/_icons.html`);
await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
const names = process.argv.slice(3).length ? process.argv.slice(3) : ["ko", "kart", "caves", "stunt"];
const FILE = { ko: "monkeko", kart: "monkekart", caves: "monkecaves", stunt: "stuntmonke" };
for (const name of names) {
  const out = await page.evaluate((nm) => window.render(nm), name);
  for (const [size, url] of Object.entries(out)) fs.writeFileSync(path.join(OUT, `${FILE[name]}-${size}.png`), Buffer.from(url.split(",")[1], "base64"));
  console.log(`icon ${name} → ${FILE[name]}-{512,192}.png`);
}
await browser.close(); server.close();
