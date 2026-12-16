// StuntMonke (2026-12-16, designed by Ashman): the 3D side view, the Banana Bike, the cartoon
// monke rider, the city street, the HUD and the crash screens. The riding rules are in
// stunt-sim.js; what Monke says when you crash is in stunt-voice.js.
import * as THREE from "three";
import { DT, BIKE, ZONES, createRun, step, meter } from "/viewer/stunt-sim.js";
import { pickLine, CRASH_TITLE } from "/viewer/stunt-voice.js";
import { buildToonFor } from "/viewer/toonFor.js";
import { imageFor } from "/viewer/monkeModel.js";

const params = new URLSearchParams(location.search);
const S = 16;            // world units per metre
const R = 6, WB = 20;    // wheel radius, wheelbase (units)
const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("stunt:" + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("stunt:" + k, JSON.stringify(v)); } catch {} } };

let n = parseInt(params.get("n") || "", 10);
if (!imageFor(n)) n = store.get("n", 0);
if (!imageFor(n)) { do n = 1 + Math.floor(Math.random() * 8888); while (!imageFor(n)); }

// ── Renderer, camera, light ──
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 1, 3000);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // portrait phones: pull back so the street still fits
  camera.fov = w < h ? 58 : 38;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize); resize();

function gradientTex(stops, w = 4, h = 256) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, h);
  stops.forEach(([t, col]) => gr.addColorStop(t, col));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
scene.background = gradientTex([[0, "#4f8fe8"], [0.55, "#9cc9f5"], [1, "#ffd9b0"]]);
scene.fog = new THREE.Fog(0xf3d7c0, 700, 1800);
scene.add(new THREE.HemisphereLight(0xdcecff, 0x6b5a4a, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-0.4, 1, 0.7); scene.add(sun);

// ── Small helpers ──
const lam = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
const std = (c, metal = 0, rough = 0.5) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough });
const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
function tube(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}
function curveTube(points, r, mat, seg = 40) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, 12, false), mat);
}
function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
function rand(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ── The Banana Bike ──
// An e-bike with an early-90s banana seat: long yellow seat, tall sissy bar, ape-hanger bars,
// chrome fenders, a hub motor in the back wheel and a battery on the down tube.
const MAT = {
  frame: std(0xe91671, 0.3, 0.35), chrome: std(0xdfe6ee, 1, 0.18), tire: lam(0x1b1b22), wall: lam(0xf4f1e8),
  seat: std(0xffd23f, 0, 0.45), seatDark: std(0xb8860b, 0, 0.5), grip: lam(0x26222e), battery: std(0x2b2f3a, 0.4, 0.4), bolt: lam(0xffd23f, { emissive: 0x806000 }),
  light: new THREE.MeshBasicMaterial({ color: 0xfff6c8 }),
};
function wheel() {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.TorusGeometry(R - 0.75, 0.8, 12, 40), MAT.tire); g.add(tire);
  for (const z of [-0.62, 0.62]) { const w = new THREE.Mesh(new THREE.TorusGeometry(R - 1.35, 0.18, 6, 40), MAT.wall); w.position.z = z; g.add(w); }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 1.65, 0.22, 6, 40), MAT.chrome); g.add(rim);
  for (let i = 0; i < 9; i++) { const s = box(0.18, (R - 1.7) * 2, 0.18, MAT.chrome); s.rotation.z = (i / 9) * Math.PI; g.add(s); }
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.8, 14), MAT.chrome); hub.rotation.x = Math.PI / 2; g.add(hub);
  return g;
}
function buildBike() {
  const g = new THREE.Group();
  const rear = wheel(); rear.position.set(0, R, 0); g.add(rear);
  const front = wheel(); front.position.set(WB, R, 0); g.add(front);
  // hub motor in the back wheel
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 2.2, 24), MAT.battery); motor.rotation.x = Math.PI / 2; rear.add(motor);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.22, 6, 24), MAT.bolt); ring.position.z = 1.12; rear.add(ring);
  const RA = V(0, R), BB = V(9, 6.8), ST = V(6.5, 12), HB = V(16.6, 12), HT = V(17.4, 15.4), FA = V(WB, R);
  for (const z of [-1.1, 1.1]) {
    g.add(tube(V(RA.x, RA.y, z), V(BB.x, BB.y, z * 0.4), 0.45, MAT.frame));
    g.add(tube(V(RA.x, RA.y, z), V(ST.x, ST.y, z * 0.4), 0.42, MAT.frame));
    g.add(tube(V(HB.x, HB.y, z * 0.3), V(FA.x, FA.y, z), 0.45, MAT.chrome)); // fork
  }
  g.add(tube(BB, ST, 0.55, MAT.frame));
  g.add(tube(BB, HB, 0.7, MAT.frame));
  g.add(tube(V(ST.x, ST.y - 0.4), V(HT.x - 0.3, HT.y - 1.2), 0.5, MAT.frame));
  g.add(tube(HB, HT, 0.75, MAT.frame));
  // battery on the down tube, with a lightning bolt
  const mid = BB.clone().lerp(HB, 0.5), ang = Math.atan2(HB.y - BB.y, HB.x - BB.x);
  const bat = box(6.4, 2.4, 2.4, MAT.battery); bat.position.set(mid.x, mid.y + 1.5, 0); bat.rotation.z = ang; g.add(bat);
  const bolt = box(2.6, 0.5, 2.5, MAT.bolt); bolt.position.copy(bat.position); bolt.rotation.z = ang + 0.5; g.add(bolt);
  // foot pegs (it's an e-bike: no pedals)
  const peg = tube(V(11.8, 8.2, -3), V(11.8, 8.2, 3), 0.35, MAT.chrome); g.add(peg);
  g.add(tube(BB, V(11.8, 8.2), 0.4, MAT.frame));
  // the banana seat: long, curved, rising at the back
  const seat = curveTube([V(-2.6, 16.2), V(-1.2, 14.4), V(1.5, 13.5), V(5, 13.3), V(8.6, 13.7), V(10, 14.3)], 1.25, MAT.seat, 48);
  seat.scale.z = 1.7; g.add(seat);
  const seam = curveTube([V(-2.6, 16.25), V(-1.2, 14.45), V(1.5, 13.55), V(5, 13.35), V(8.6, 13.75), V(10, 14.35)], 0.28, MAT.seatDark, 48);
  seam.position.y = 0.95; seam.scale.z = 0.6; g.add(seam);
  g.add(tube(V(ST.x, ST.y), V(5.2, 13.1), 0.5, MAT.chrome)); // seat post
  // tall sissy bar loop behind the seat
  for (const z of [-1.4, 1.4]) g.add(curveTube([V(1, 9.5, z), V(-1.2, 13.6, z), V(-2.6, 18.5, z * 0.9), V(-2.1, 21.4, z * 0.5)], 0.28, MAT.chrome));
  g.add(curveTube([V(-2.1, 21.4, -0.7), V(-1.8, 22.2, 0), V(-2.1, 21.4, 0.7)], 0.28, MAT.chrome, 12));
  // ape-hanger bars
  const stemTop = V(17.6, 17.2);
  g.add(tube(HT, stemTop, 0.42, MAT.chrome));
  for (const s of [-1, 1]) {
    g.add(curveTube([V(17.6, 17.2, s * 0.6), V(17.4, 18.6, s * 3.2), V(16.6, 22, s * 4.6), V(15.8, 22.6, s * 4.8)], 0.34, MAT.chrome, 24));
    const grip = tube(V(15.8, 22.6, s * 4.8), V(13.6, 22.6, s * 4.8), 0.62, MAT.grip); g.add(grip);
  }
  g.add(tube(V(17.6, 17.2, -1.4), V(17.6, 17.2, 1.4), 0.38, MAT.chrome));
  // chrome fenders and a headlight
  for (const [wx, from, to] of [[0, 0.35, 0.95], [WB, 0.05, 0.6]]) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(R + 0.5, 0.35, 6, 24, Math.PI * (to - from)), MAT.chrome);
    f.position.set(wx, R, 0); f.rotation.z = Math.PI * from; f.scale.z = 4; g.add(f);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 14, 10), MAT.chrome); lamp.position.set(18.6, 15.6, 0); g.add(lamp);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14), MAT.light); glass.position.set(19.65, 15.6, 0); glass.rotation.y = Math.PI / 2; g.add(glass);
  return { g, rear, front };
}

// ── Rig: x → tilt (pitch about the touching wheel) → bike + rider ──
const rig = new THREE.Group(); scene.add(rig);
const tilt = new THREE.Group(); rig.add(tilt);
const bike = buildBike(); tilt.add(bike.g);
const SEAT = V(6.6, 13.4);           // where the rider's hips sit
const rider = new THREE.Group(); rider.position.copy(SEAT); tilt.add(rider);
let monke = null;
let shadow;
{
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, "rgba(0,0,0,0.45)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  shadow = new THREE.Mesh(new THREE.PlaneGeometry(38, 10), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.15; scene.add(shadow);
}

// The toon monke stands on y = 0 facing +z, ~26 tall. On the bike it faces +x, hips on the seat.
const HIP_Y = 4.6;
function pose(m, kind) {
  if (kind === "sit") {
    m.legs.forEach((l) => { l.rotation.x = 1.25; l.position.y = HIP_Y; l.position.z = 1.9; });
    m.feet.forEach((f, i) => { f.position.y = 0.6; f.position.z = 4.9; f.position.x = (i ? 1 : -1) * 2.4; });
    for (const k of ["L", "R"]) { m.arms[k].rotation.x = -1.95; m.arms[k].rotation.z = (k === "L" ? -1 : 1) * 0.28; if (m.elbows[k]) m.elbows[k].rotation.x = -0.25; }
  } else {
    m.legs.forEach((l, i) => { l.rotation.x = 0; l.position.y = 3.2; l.position.z = 0; });
    m.feet.forEach((f, i) => { f.position.y = 0.95; f.position.z = 0.8; f.position.x = (i ? 1 : -1) * 2; });
    for (const k of ["L", "R"]) { m.arms[k].rotation.x = -2.6; m.arms[k].rotation.z = (k === "L" ? -1 : 1) * 0.6; if (m.elbows[k]) m.elbows[k].rotation.x = -0.2; }
  }
}
function placeMonke(m) {
  m.root.rotation.y = Math.PI / 2;
  m.root.position.set(0, -HIP_Y, 0);
  rider.add(m.root);
}
function fallbackMonke() {
  // if the cartoon monke can't be built (no network), a simple stand-in so the game still runs
  const root = new THREE.Group(), fur = lam(0x7a4a2a), skin = lam(0xe8c39a);
  const body = new THREE.Mesh(new THREE.SphereGeometry(4.2, 16, 12), fur); body.position.y = 8.6; root.add(body);
  const head = new THREE.Group(); head.position.y = 17.5; root.add(head);
  head.add(new THREE.Mesh(new THREE.SphereGeometry(5, 18, 14), fur));
  const face = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), skin); face.position.z = 2.6; head.add(face);
  const mk = () => { const g = new THREE.Group(); const a = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 5, 4, 8), fur); a.position.y = -3; g.add(a); return g; };
  const arms = { L: mk(), R: mk() }; arms.L.position.set(-3.7, 11, 0); arms.R.position.set(3.7, 11, 0); root.add(arms.L, arms.R);
  const legs = [-1, 1].map((s) => { const l = new THREE.Mesh(new THREE.CapsuleGeometry(1.3, 2.2, 4, 8), fur); l.position.set(s * 1.85, 3.2, 0); root.add(l); return l; });
  const feet = [-1, 1].map((s) => { const f = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), skin); f.position.set(s * 2, 0.95, 0.8); root.add(f); return f; });
  return { root, head, arms, elbows: {}, legs, feet };
}
let ready = false;
async function loadMonke(num) {
  if (monke) { rider.remove(monke.root); monke = null; }
  let m = null;
  try { m = await buildToonFor(num, { lod: 0.7 }); } catch (e) { console.warn("[stunt] toon", e); }
  if (!m) m = fallbackMonke();
  monke = m; pose(m, "sit"); placeMonke(m); ready = true;
}

// ── The city street ──
// Chunks of street (road, sidewalks, shop fronts, lamps) that move ahead as you ride.
const CHUNK = 320, NCHUNK = 7;
const roadMat = lam(0x3a3a44), lineMat = lam(0xf5f0dc), yellowMat = lam(0xffc93c), walkMat = lam(0xc9c2b8), curbMat = lam(0x9a948c);
function windowTex() {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#26324a"; g.fillRect(14, 12, 36, 38);
  g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(16, 14, 10, 34);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const WIN = windowTex();
const PALETTE = [0xe07a5f, 0xf2cc8f, 0x81b29a, 0x6d8fd6, 0xc77dff, 0xef476f, 0xffd166, 0x9aa5b1, 0xd4a373];
function building(w, h, d, color) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 18, uv.getY(i) * h / 22);
  const m = new THREE.Mesh(geo, lam(color, { map: WIN }));
  m.position.y = h / 2;
  return m;
}
function lampPost() {
  const g = new THREE.Group(), pole = lam(0x2e3440);
  g.add(tube(V(0, 0), V(0, 62), 0.9, pole));
  g.add(tube(V(0, 62), V(0, 64, 10), 0.6, pole));
  const head = box(4, 1.6, 7, pole); head.position.set(0, 63.6, 12); g.add(head);
  const glow = box(3, 0.4, 5.5, new THREE.MeshBasicMaterial({ color: 0xfff1b5 })); glow.position.set(0, 62.7, 12); g.add(glow);
  return g;
}
function hydrant() {
  const g = new THREE.Group(), red = lam(0xd62828);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 6, 12), red); b.position.y = 3; g.add(b);
  const t = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), red); t.position.y = 6; g.add(t);
  g.add(tube(V(-2.4, 4), V(2.4, 4), 0.6, red));
  return g;
}
function tree() {
  const g = new THREE.Group();
  g.add(tube(V(0, 0), V(0, 20), 1.1, lam(0x6b4a2b)));
  const leaves = lam(0x4f9d4a);
  for (const [x, y, s] of [[0, 26, 9], [-5, 22, 6], [5, 23, 6.5]]) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), leaves); b.position.set(x, y, 0); g.add(b); }
  return g;
}
function buildChunk(seed) {
  const g = new THREE.Group(), rnd = rand(seed);
  // road: far curb z = -40, near curb z = 30
  const road = box(CHUNK, 1, 70, roadMat); road.position.set(CHUNK / 2, -0.5, -5); g.add(road);
  for (let x = 0; x < CHUNK; x += 80) { const dash = box(40, 0.1, 1.4, lineMat); dash.position.set(x + 20, 0.05, -18); g.add(dash); }
  const edge = box(CHUNK, 0.1, 0.8, yellowMat); edge.position.set(CHUNK / 2, 0.05, -37); g.add(edge);
  const farCurb = box(CHUNK, 1.6, 2, curbMat); farCurb.position.set(CHUNK / 2, 0.8, -41); g.add(farCurb);
  const farWalk = box(CHUNK, 1.6, 28, walkMat); farWalk.position.set(CHUNK / 2, 0.8, -56); g.add(farWalk);
  const nearCurb = box(CHUNK, 1.4, 2, curbMat); nearCurb.position.set(CHUNK / 2, 0.7, 31); g.add(nearCurb);
  const nearWalk = box(CHUNK, 1.4, 240, walkMat); nearWalk.position.set(CHUNK / 2, 0.7, 152); g.add(nearWalk);
  // sidewalk joints
  for (let x = 0; x < CHUNK; x += 32) { const j = box(0.5, 0.1, 28, curbMat); j.position.set(x, 1.65, -56); g.add(j); }
  // buildings
  let x = 0;
  while (x < CHUNK - 10) {
    const w = 48 + Math.floor(rnd() * 50), h = 50 + Math.floor(rnd() * 110), col = PALETTE[Math.floor(rnd() * PALETTE.length)];
    const b = building(Math.min(w, CHUNK - x), h, 60, col); b.position.x = x + Math.min(w, CHUNK - x) / 2; b.position.z = -102; g.add(b);
    // a shop front: awning + door at street level
    const aw = box(Math.min(w, CHUNK - x) - 8, 2, 8, lam(rnd() < 0.5 ? 0xffffff : PALETTE[Math.floor(rnd() * PALETTE.length)]));
    aw.position.set(b.position.x, 22, -69); aw.rotation.x = 0.35; g.add(aw);
    const door = box(10, 18, 1, lam(0x2b2d42)); door.position.set(b.position.x - w * 0.2, 9, -71.6); g.add(door);
    if (rnd() < 0.5) { const top = box(10, 8, 10, lam(0x8d99ae)); top.position.set(b.position.x + (rnd() - 0.5) * w * 0.5, h + 4, -100); g.add(top); }
    x += w + 2;
  }
  const lp = lampPost(); lp.position.set(CHUNK * 0.3, 1.6, -46); g.add(lp);
  if (rnd() < 0.6) { const t = tree(); t.position.set(CHUNK * 0.7, 1.6, -50); g.add(t); }
  if (rnd() < 0.5) { const h = hydrant(); h.position.set(CHUNK * (0.5 + rnd() * 0.3), 1.4, 38); g.add(h); }
  const lpn = lampPost(); lpn.rotation.y = Math.PI; lpn.position.set(CHUNK * 0.8, 1.4, 40); g.add(lpn);
  return g;
}
const chunks = [];
for (let i = 0; i < NCHUNK; i++) { const c = buildChunk(1000 + i * 77); c.position.x = (i - 1) * CHUNK; scene.add(c); chunks.push(c); }
// a far skyline that moves slower than the street
{
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256;
  const g = c.getContext("2d"), r2 = rand(7);
  g.fillStyle = "#8aa3c8";
  for (let x = 0; x < 1024;) { const w = 30 + r2() * 70, h = 60 + r2() * 170; g.fillRect(x, 256 - h, w, h); x += w + 4; }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.x = 3; t.colorSpace = THREE.SRGBColorSpace;
  var skyline = new THREE.Mesh(new THREE.PlaneGeometry(4800, 380), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false }));
  skyline.position.set(0, 160, -900); scene.add(skyline);
}
// distance marks painted on the road every 25 m
const marks = [];
for (let i = 0; i < 4; i++) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 96;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 15), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.12, 18); scene.add(m);
  marks.push({ m, c, t, at: -1 });
}
function paintMark(k, metres) {
  const g = k.c.getContext("2d"); g.clearRect(0, 0, 256, 96);
  g.fillStyle = "rgba(255,255,255,0.85)"; g.font = "900 64px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(`${metres} m`, 128, 50); k.t.needsUpdate = true; k.at = metres;
}

// ── Input ──
const keys = { gas: 0, brake: 0, back: 0, fwd: 0, pop: 0 };
const KEYMAP = { ArrowRight: "gas", KeyD: "gas", ArrowLeft: "brake", KeyA: "brake", ArrowUp: "back", KeyW: "back", ArrowDown: "fwd", KeyS: "fwd", Space: "pop" };
addEventListener("keydown", (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 1; e.preventDefault(); }
  if (e.code === "KeyP" || e.code === "Escape") togglePause();
  if ((e.code === "Enter" || e.code === "KeyR") && state === "dead") restart();
  if (e.code === "Enter" && state === "title") start();
});
addEventListener("keyup", (e) => { if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 0; e.preventDefault(); } });
addEventListener("blur", () => { for (const k in keys) keys[k] = 0; });
if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touch");
for (const [id, k] of [["tGas", "gas"], ["tBrake", "brake"], ["tBack", "back"], ["tFwd", "fwd"], ["tPop", "pop"]]) {
  const b = $(id);
  const on = (e) => { e.preventDefault(); keys[k] = 1; b.classList.add("on"); };
  const off = (e) => { e.preventDefault(); keys[k] = 0; b.classList.remove("on"); };
  b.addEventListener("pointerdown", on); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("pointerleave", off);
}

// ── Game state ──
let run = createRun(), state = "title", acc = 0, last = performance.now();
let best = store.get("best", 0);
let fall = null;   // the crash animation: { rider: {pos, vel, spin}, bike: {...}, t, deadly }
let wheelSpin = 0, camX = 0, lean = 0;

function restart() {
  run = createRun(); fall = null;
  tilt.position.set(0, 0, 0); tilt.rotation.set(0, 0, 0);
  if (rider.parent !== tilt) { tilt.add(rider); }
  rider.position.copy(SEAT); rider.rotation.set(0, 0, 0);
  if (monke) pose(monke, "sit");
  $("msg").hidden = true; state = "play"; camX = 0;
  updateHud();
}
function start() { store.set("n", n); restart(); }
function togglePause() {
  if (state === "play") { state = "paused"; showCard(`<h1>Paused</h1><div class="sub">Take a banana break.</div><button class="go" id="resume">RESUME</button>`); $("resume").onclick = togglePause; }
  else if (state === "paused") { $("msg").hidden = true; state = "play"; last = performance.now(); }
}
$("pause").onclick = () => togglePause();
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") togglePause(); });

function showCard(html) { const m = $("msg"); m.innerHTML = `<div class="card">${html}</div>`; m.hidden = false; }
function titleCard() {
  state = "title";
  const img = imageFor(n);
  showCard(`<h1>Stunt<em>Monke</em></h1>
    <div class="sub">Ride the Banana Bike. Wheelie. Stoppie. Earn BananaPoints.</div>
    <div class="talk"><img src="${img}" alt=""><p>I'm Monke #${n}. Get me on that bike and don't flip me!</p></div>
    <ul>
      <li><kbd>→</kbd> Gas &nbsp; <kbd>←</kbd> Brake</li>
      <li><kbd>↑</kbd> Lean back &nbsp; <kbd>↓</kbd> Lean forward</li>
      <li><kbd>Space</kbd> Pop the front wheel up</li>
      <li>Gas + lean back for a <b>wheelie</b>. Brake hard at speed for a <b>stoppie</b>.</li>
      <li>Keep the needle in the <b style="color:#FFD23F">yellow</b> for the most points. <b style="color:#ff6b6b">Red</b> = you're about to flip!</li>
    </ul>
    <button class="go" id="go">RIDE!</button>
    <div class="note">Points only count when you land it. Crash fast and it's game over.</div>`);
  $("go").onclick = start;
}

function popText(big, small) { const p = $("pop"); p.innerHTML = `${big}<small>${small}</small>`; p.classList.remove("go"); void p.offsetWidth; p.classList.add("go"); }
let bubbleT = 0;
function say(text, secs = 2.4) { const b = $("bubble"); b.textContent = text; b.classList.add("on"); bubbleT = secs; }

function onEvents() {
  for (const e of run.events) {
    if (e.type === "bank") popText(`+${e.pts}`, `${e.kind.toUpperCase()} ${e.dist.toFixed(1)} m`);
    if (e.type === "crash") startFall(e);
  }
}

function startFall(e) {
  fall = { t: 0, deadly: e.deadly, kind: e.kind, info: e };
  // the rider leaves the bike: keep where it is in the world, then fly
  rider.updateMatrixWorld(true);
  scene.attach(rider);
  const fwd = e.speed * S;
  if (e.deadly) {
    fall.vel = e.kind === "endo" ? V(fwd * 0.9 + 40, 90, 0) : V(fwd * 0.5, 70 + fwd * 0.3, 0);
    fall.spin = e.kind === "endo" ? -9 : 7;
  } else {
    fall.vel = V(-25, 55, 0); fall.spin = 0;
    if (monke) pose(monke, "stand");
  }
  fall.bikeSpin = run.w;
  if (!e.deadly) { const { text } = pickLine("bail", e); say(text); }
}

function stepFall(dt) {
  const f = fall; f.t += dt;
  // rider
  f.vel.y -= 520 * dt;
  rider.position.addScaledVector(f.vel, dt);
  rider.rotation.z += f.spin * dt;
  const floor = f.deadly ? 4 : HIP_Y;
  if (rider.position.y < floor) {
    rider.position.y = floor;
    if (f.deadly) { f.vel.y = Math.abs(f.vel.y) * 0.38; f.vel.x *= 0.62; f.spin *= 0.6; }
    else { f.vel.set(0, 0, 0); rider.rotation.z = 0; }
  }
  // bike: keeps tipping until it lies on its side, then slides
  if (f.deadly) {
    tilt.rotation.x = Math.max(-Math.PI / 2, tilt.rotation.x - dt * 5);
    tilt.position.y = Math.max(0, R * Math.sin(-tilt.rotation.x) * 0.6);
  }
  if (!f.deadly && f.t > 1.4) {
    // a bail: back on and ride on from here, points kept
    const x = run.x, pts = run.pts, b = run.best;
    restart(); run.x = x; run.pts = pts; run.best = b; camX = x * S;
  } else if (f.deadly && f.t > 1.6 && state === "play") deadCard();
}

function deadCard() {
  state = "dead";
  const e = fall.info, line = pickLine(e.kind, e);
  const isBest = run.pts > best;
  if (isBest) { best = run.pts; store.set("best", best); }
  showCard(`<h1>${CRASH_TITLE[e.kind] || "WIPEOUT!"}</h1>
    <div class="talk"><img src="${imageFor(n)}" alt=""><p>${line.text}</p></div>
    <div class="mood">Monke is feeling ${line.mood}</div>
    <div class="stats">
      <div><b>${run.pts}</b><span>BananaPoints${isBest ? " · NEW BEST!" : ""}</span></div>
      <div><b>${best}</b><span>Best ever</span></div>
      <div><b>${run.best.wheelie.toFixed(1)} m</b><span>Longest wheelie</span></div>
      <div><b>${run.best.stoppie.toFixed(1)} m</b><span>Longest stoppie</span></div>
    </div>
    <button class="go" id="again">RIDE AGAIN</button>
    <div class="note">Press Enter to ride again</div>`);
  $("again").onclick = restart;
}

// ── HUD ──
const gctx = $("gauge").getContext("2d");
const ZONE_COL = { low: "rgba(255,255,255,0.28)", good: "#7dff9a", sweet: "#FFD23F", danger: "#ff6b6b" };
function needleAngle(a) { return a >= 0 ? Math.PI / 2 + (a / BIKE.loopOut) * Math.PI / 2 : Math.PI / 2 - (-a / BIKE.endoOver) * Math.PI / 2; }
function drawGauge() {
  const g = gctx, cx = 220, cy = 226, r = 186;
  g.clearRect(0, 0, 440, 248);
  g.lineWidth = 26; g.lineCap = "butt";
  g.strokeStyle = "rgba(0,0,0,0.45)"; g.beginPath(); g.arc(cx, cy, r, Math.PI, 0); g.stroke();
  const arc = (a0, a1, col) => { g.strokeStyle = col; g.beginPath(); g.arc(cx, cy, r, -needleAngle(a0), -needleAngle(a1), a1 > a0); g.stroke(); };
  for (let i = 0; i < ZONES.length; i++) {
    const z = ZONES[i], to = ZONES[i + 1]?.from ?? BIKE.loopOut;
    arc(z.from, to, ZONE_COL[z.name]);
    const k = BIKE.endoOver / BIKE.loopOut;
    arc(-z.from * k, -Math.min(to * k, BIKE.endoOver), ZONE_COL[z.name]);
  }
  // balance points
  g.lineWidth = 3; g.strokeStyle = "#fff";
  for (const a of [BIKE.wheelieBP, -BIKE.stoppieBP]) { const t = needleAngle(a); g.beginPath(); g.moveTo(cx + Math.cos(t) * (r - 18), cy - Math.sin(t) * (r - 18)); g.lineTo(cx + Math.cos(t) * (r + 18), cy - Math.sin(t) * (r + 18)); g.stroke(); }
  const t = needleAngle(run.a);
  g.strokeStyle = "#fff"; g.lineWidth = 7; g.lineCap = "round";
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(t) * (r - 6), cy - Math.sin(t) * (r - 6)); g.stroke();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
  g.font = "800 22px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,0.8)"; g.textAlign = "center";
  g.fillText("WHEELIE", 70, 240); g.fillText("STOPPIE", 370, 240);
}
function updateHud() {
  $("pts").textContent = run.pts.toLocaleString();
  $("bestline").textContent = best ? `Best ${best.toLocaleString()}` : "";
  $("mph").textContent = Math.round(run.v * 2.237);
  const live = $("live");
  if (run.open && run.open.pts >= 1) {
    live.classList.add("on");
    $("livePts").textContent = "+" + Math.round(run.open.pts);
    const m = meter(run);
    $("liveName").textContent = `${run.open.kind.toUpperCase()} ${run.open.dist.toFixed(1)} m${m.mult ? "  ×" + m.mult : ""}`;
    $("liveName").style.color = ZONE_COL[m.zone] || "#fff";
  } else live.classList.remove("live"), live.classList.remove("on");
  drawGauge();
}

// ── Frame ──
const tmp = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state === "play" && ready) {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      if (run.mode !== "crashed") { step(run, keys); onEvents(); }
      else step(run, {});
    }
    if (fall) stepFall(dt);
  }
  if (bubbleT > 0 && (bubbleT -= dt) <= 0) $("bubble").classList.remove("on");

  // bike pose
  const x = run.x * S;
  rig.position.x = x;
  if (!fall || !fall.deadly) {
    const a = run.a;
    if (a >= 0) { tilt.position.set(0, 0, 0); tilt.rotation.z = a; }
    else { tilt.rotation.z = a; tilt.position.set(WB - WB * Math.cos(a), -WB * Math.sin(a), 0); }
  }
  wheelSpin -= (run.v * S / R) * dt * (state === "play" ? 1 : 0);
  bike.rear.rotation.z = wheelSpin; bike.front.rotation.z = (run.mode === "stoppie" && keys.brake) ? bike.front.rotation.z : wheelSpin;
  // rider leans with the keys
  if (rider.parent === tilt) {
    lean += ((keys.back - keys.fwd) * 0.28 - lean) * Math.min(1, dt * 10);
    rider.rotation.z = lean - Math.max(0, run.a) * 0.2;
  }
  shadow.position.x = x + WB / 2;

  // camera: a little ahead of the bike, pulls back with speed
  // (in a big crash it follows the flying monke instead)
  const follow = fall?.deadly && rider.parent === scene ? rider.position.x : x + 30 + run.v * 3;
  camX += (follow - camX) * Math.min(1, dt * 4);
  const portrait = innerWidth < innerHeight;
  const dist = (portrait ? 170 : 150) + run.v * 3;
  camera.position.set(camX, 40 + run.v * 0.6, dist);
  camera.lookAt(tmp.set(camX, 34, 0));

  // street chunks move ahead
  for (const c of chunks) if (c.position.x + CHUNK < camX - 500) c.position.x += CHUNK * NCHUNK;
  skyline.position.x = camX * 0.92;
  const m25 = 25 * S;
  marks.forEach((k, i) => {
    const want = Math.floor((camX - 300) / m25) + i;
    if (want * 25 !== k.at && want >= 1) paintMark(k, want * 25);
    k.m.position.x = want * m25; k.m.visible = want >= 1;
  });

  if (state === "play" || state === "dead") updateHud();
  renderer.render(scene, camera);
}

window.__stunt = { get run() { return run; }, get state() { return state; }, get ready() { return ready; }, keys, start, restart, n: () => n };
loadMonke(n);
titleCard();
requestAnimationFrame(frame);
