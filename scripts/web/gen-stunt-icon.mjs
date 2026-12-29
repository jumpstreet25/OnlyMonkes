// The StuntMonke icon (2026-12-28, owner): AshMonke (Saga Monke #43, his own traits in Monke3D) on a
// StuntMonke bike, inside the same logo ring as the Monke KO and MonkeKart icons. Built from the
// game's own models (toonFor.js, stunt-rides.js).
//
//   node scripts/web/gen-stunt-icon.mjs <out.png> ['{"ride":"banana",...}']   → 1024×1024
//   '{"cut":true}' leaves out the ring (game-icons/cut/stuntmonke.png, for the PSG1 covers)
//   needs playwright-core (NODE_PATH) and a Chromium (CHROMIUM=path).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const PUB = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../public");
const { chromium } = createRequire(process.env.PW || import.meta.url)("playwright-core");
const opt = { ride: "banana", yaw: -0.5, lean: 0.42, fov: 26, dist: 92, height: 13, zoom: 0.97, dx: 0, dy: 0, headTurn: -0.65, fwd: 1.6, grip: [14.6, 22.2, 4.8], ...JSON.parse(process.argv[3] || "{}") };

const PAGE = `<!doctype html><script type="importmap">{"imports":{"three":"/viewer/vendor/three.module.min.js"}}</script><script type="module">
import * as THREE from "three";
import { buildToonFor } from "/viewer/toonFor.js";
import { buildRide } from "/viewer/stunt-rides.js";
import { reach } from "/viewer/box3d.js";
const o = ${JSON.stringify(opt)}, N = 1024;
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(N, N); r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.setClearColor(0, 0);
const sc = new THREE.Scene();
sc.add(new THREE.HemisphereLight(0xffffff, 0x5b86c8, 1.7));
const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(18, 60, 55); key.castShadow = true;
key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -40, right: 40, top: 50, bottom: -30, near: 1, far: 200 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.25; sc.add(key);
const rim = new THREE.DirectionalLight(0x8cc8ff, 1.6); rim.position.set(-40, 25, -30); sc.add(rim);
const HIP = 4.6, bike = buildRide(o.ride), turn = new THREE.Group(), tilt = new THREE.Group();
sc.add(turn); turn.add(tilt); tilt.add(bike.g);
const m = await buildToonFor(43, { lod: 1.4 });
const lx = 1.25; // the game's sitting legs (stunt.js SIT)
m.legs.forEach((l, i) => { l.rotation.x = lx; l.position.set(i ? 1.85 : -1.85, HIP, 1.9); });
m.feet.forEach((f, i) => f.position.set(i ? 2.4 : -2.4, 0.6, 4.9));
m.head.rotation.y = o.headTurn; // looks out at you
m.root.rotation.y = Math.PI / 2; m.root.position.y = -HIP;
const rider = new THREE.Group(); rider.position.copy(bike.seat); rider.position.x += o.fwd; rider.add(m.root); tilt.add(rider);
// both hands on the grips (stunt-rides.js mxBars), elbows out
sc.updateMatrixWorld(true);
for (const [k, s] of [["L", -1], ["R", 1]]) {
  const grip = m.root.worldToLocal(tilt.localToWorld(new THREE.Vector3(o.grip[0], o.grip[1], -s * o.grip[2])));
  reach(m.arms[k], m.elbows[k], grip, new THREE.Vector3(s, -0.7, -0.4).normalize());
}
turn.rotation.y = o.yaw; tilt.rotation.z = o.lean; // about the back wheel's contact point
sc.traverse((x) => { if (x.isMesh && !x.material.transparent) { x.castShadow = true; x.receiveShadow = !x.material.isMeshBasicMaterial; } });
sc.updateMatrixWorld(true);
const cam = new THREE.PerspectiveCamera(o.fov, 1, 1, 600), box = new THREE.Box3().setFromObject(turn), c = box.getCenter(new THREE.Vector3());
cam.position.set(c.x, c.y + o.height, c.z + o.dist); cam.lookAt(c); r.render(sc, cam);
// fit what was drawn, not the box: centred in the ring
const src = document.createElement("canvas"); src.width = src.height = N; const g0 = src.getContext("2d"); g0.drawImage(r.domElement, 0, 0);
const d = g0.getImageData(0, 0, N, N).data; let x0 = N, x1 = 0, y0 = N, y1 = 0;
for (let y = 0; y < N; y += 2) for (let x = 0; x < N; x += 2) if (d[(y * N + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
const cv = document.createElement("canvas"); cv.width = cv.height = N; const g = cv.getContext("2d"), C = N / 2;
g.fillStyle = "#020e2b"; g.fillRect(0, 0, N, N);
g.fillStyle = "#0f2f6e"; g.beginPath(); g.arc(C, C, 480, 0, 7); g.fill();
const gr = g.createRadialGradient(C, C * 0.9, 40, C, C, 430); gr.addColorStop(0, "#5ab4ff"); gr.addColorStop(0.55, "#2f7fdc"); gr.addColorStop(1, "#1c4fa8"); g.fillStyle = gr; g.beginPath(); g.arc(C, C, 428, 0, 7); g.fill();
const k = Math.min(840 / (x1 - x0), 840 / (y1 - y0)) * o.zoom, w = (x1 - x0) * k, h = (y1 - y0) * k, X = C - w / 2 + o.dx, Y = C - h / 2 + o.dy;
if (Math.max(k, 1) > 1.3) document.title = "upscaled " + k.toFixed(2);
g.save(); g.shadowColor = "rgba(2,10,35,.55)"; g.shadowBlur = 26; g.shadowOffsetY = 14; g.imageSmoothingQuality = "high"; g.drawImage(src, x0, y0, x1 - x0, y1 - y0, X, Y, w, h); g.restore();
window.OUT = (o.cut ? src : cv).toDataURL("image/png"); // cut: just AshMonke and the bike, see-through
</script>`;
const TYPES = { ".js": "text/javascript", ".png": "image/png", ".html": "text/html" };
const srv = http.createServer((q, s) => {
  const p = new URL(q.url, "http://x").pathname;
  if (p === "/icon") return s.writeHead(200, { "Content-Type": "text/html" }).end(PAGE);
  const f = path.join(PUB, p);
  if (!f.startsWith(PUB) || !fs.existsSync(f)) return s.writeHead(404).end();
  s.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(s);
}).listen(0, "127.0.0.1", async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  try {
    const p = await b.newPage(); p.on("pageerror", (e) => console.error("page:", e.message));
    await p.goto(`http://127.0.0.1:${srv.address().port}/icon`);
    await p.waitForFunction(() => window.OUT, null, { timeout: 45000 });
    fs.writeFileSync(process.argv[2], Buffer.from((await p.evaluate(() => window.OUT)).split(",")[1], "base64"));
    console.log(process.argv[2], await p.title());
  } finally { await b.close(); srv.close(); }
});
