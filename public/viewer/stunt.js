// StuntMonke (2026-12-16, designed by Ashman): the 3D side view, the Banana Bike, the cartoon
// monke rider, the endless city street and its ramps, the HUD, training, Level 1, the crash card
// (points + Banana Cash, Shop or Restart), the shop (upgrades + paint) and the bests board under ‖.
// The riding rules are in stunt-sim.js; Monke's crash lines in stunt-voice.js; the training
// lessons in stunt-train.js.
import * as THREE from "three";
import { DT, BIKE, ZONES, TRICKS, TRICK_KEYS, COM, level1, createRun, step, meter, heightAt, groundAngle, trainingTrack, comboMult, moneyFor, STUNT_VERSION, UPGRADES } from "/viewer/stunt-sim.js";
import { pickLine, CRASH_TITLE } from "/viewer/stunt-voice.js";
import { LESSONS } from "/viewer/stunt-train.js";
import { buildToonFor } from "/viewer/toonFor.js";
import { imageFor } from "/viewer/monkeModel.js";

const params = new URLSearchParams(location.search);
const S = 16;            // world units per metre
const R = 6, WB = 20;    // wheel radius, wheelbase (units)
const $ = (id) => document.getElementById(id);
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem("stunt:" + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem("stunt:" + k, JSON.stringify(v)); } catch {} } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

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
  camera.fov = w < h ? 60 : 38; // portrait phones: wider, so the street still fits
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
const lerp = (a, b, t) => a + (b - a) * t;

// ── The Banana Bike (2026-12-16 v2, Ashman: "look like a Tuttio e-bike") ──
// An e-moto shape: a fat battery down tube, a long flat moto seat, an inverted moto fork, 20×4 fat
// tyres on cast wheels, a swingarm with a rear shock, a metal grab plate at the back, wide MX bars
// and pedals. No brand marks. Colours come from the shop paint (PAINTS).
const PAINTS = {
  banana: { name: "Banana", frame: 0x1c1e24, accent: 0xffd23f, price: 0 },
  red: { name: "Lava Red", frame: 0xf2f2f2, accent: 0xe63946, price: 300 },
  blue: { name: "Ocean Blue", frame: 0x1c1e24, accent: 0x2f8cff, price: 300 },
  pink: { name: "Bubblegum", frame: 0xe91671, accent: 0xffd23f, price: 300 },
  green: { name: "Jungle", frame: 0x24301f, accent: 0x7dff4a, price: 500 },
  gold: { name: "Golden Monke", frame: 0xb8901f, accent: 0x1c1e24, price: 2000 },
};
const MAT = {
  frame: std(0x1c1e24, 0.35, 0.4), accent: std(0xffd23f, 0.2, 0.35), metal: std(0xc9ced6, 0.9, 0.25), dark: std(0x2a2d34, 0.5, 0.45),
  tire: lam(0x17171c), tread: lam(0x2b2b33), rim: std(0x24262c, 0.6, 0.35), seat: std(0x15161a, 0, 0.8), gold: std(0xd9a425, 0.8, 0.3),
  grip: lam(0x26222e), light: new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), tail: new THREE.MeshBasicMaterial({ color: 0xff3344 }),
};
function setPaint(id) { const p = PAINTS[id] || PAINTS.banana; MAT.frame.color.setHex(p.frame); MAT.accent.color.setHex(p.accent); }
function wheel(motor) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(R - 1.25, 1.25, 12, 40), MAT.tire));      // fat tyre
  for (let i = 0; i < 22; i++) { const k = box(0.7, 0.5, 2.7, MAT.tread); const t = (i / 22) * Math.PI * 2; k.position.set(Math.cos(t) * (R - 0.05), Math.sin(t) * (R - 0.05), 0); k.rotation.z = t; g.add(k); }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R - 2.6, 0.35, 8, 36), MAT.rim); rim.scale.z = 3.5; g.add(rim);
  for (let i = 0; i < 6; i++) { const s = box(0.5, R - 2.6, 0.6, MAT.rim); const t = (i / 6) * Math.PI * 2; s.position.set(Math.cos(t) * (R - 2.6) / 2, Math.sin(t) * (R - 2.6) / 2, 0); s.rotation.z = t + Math.PI / 2; g.add(s); }
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.15, 24), MAT.metal); disc.rotation.x = Math.PI / 2; disc.position.z = 1.7; g.add(disc);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(motor ? 1.9 : 0.8, motor ? 1.9 : 0.8, 2.6, 18), motor ? MAT.dark : MAT.metal); hub.rotation.x = Math.PI / 2; g.add(hub);
  if (motor) { const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.2, 6, 24), MAT.accent); ring.position.z = 1.35; g.add(ring); }
  return g;
}
function slab(pts, depth, mat, z = 0) {           // a flat side-view shape, extruded across the bike
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 2 }), mat);
  m.position.z = z - depth / 2; return m;
}
function buildBike() {
  const g = new THREE.Group();
  const rear = wheel(true); rear.position.set(0, R, 0); g.add(rear);
  const front = wheel(false); front.position.set(WB, R, 0); g.add(front);
  // battery down tube: the big slab from the pedals up to the head tube
  g.add(slab([[8, 5.6], [11.6, 5.2], [17.6, 13.4], [17.2, 16.4], [14.6, 16.6]], 3.4, MAT.frame));
  g.add(slab([[10.2, 7.2], [11.4, 7], [16.2, 13.6], [15.2, 14.4]], 3.6, MAT.accent));           // stripe
  g.add(slab([[3.4, 12.2], [15.2, 15.2], [15.6, 16.6], [3, 13.8]], 2.4, MAT.frame));             // top rail
  g.add(slab([[-0.8, 12.6], [3.6, 12.2], [8.6, 6.4], [7, 5.8]], 1.6, MAT.frame));                // seat stay
  for (const z of [-1.7, 1.7]) g.add(tube(V(9.6, 6.6, z), V(0, R, z), 0.7, MAT.dark));           // swingarm
  g.add(tube(V(3.4, 12.4, 0), V(5.4, 7, 0), 0.75, MAT.accent));                                  // rear shock
  g.add(curveTube([V(3.4, 12.4), V(4.1, 10.6), V(4.7, 8.8)], 0.95, MAT.metal, 12));
  // long flat moto seat with a coloured band
  g.add(slab([[-2.6, 13.3], [11, 13.3], [12.2, 14.1], [11.6, 14.6], [-2.2, 14.6], [-3, 14]], 3.6, MAT.seat));
  g.add(slab([[-2.3, 13.15], [11.2, 13.15], [11.4, 13.5], [-2.5, 13.5]], 3.8, MAT.accent));
  // rear fender, metal grab plate, tail light
  g.add(slab([[-5.4, 13.6], [-2.4, 13], [1, 13], [1, 13.4], [-2.2, 13.8], [-5.2, 14.2]], 2.8, MAT.frame));
  g.add(slab([[-3.4, 14.2], [-1.6, 14.2], [-2.6, 17.4], [-4.4, 17.2]], 0.5, MAT.metal, 1.9));
  g.add(slab([[-3.4, 14.2], [-1.6, 14.2], [-2.6, 17.4], [-4.4, 17.2]], 0.5, MAT.metal, -1.9));
  const tl = box(0.5, 0.8, 2, MAT.tail); tl.position.set(-5.5, 13.8, 0); g.add(tl);
  // inverted fork: fat upper legs, thin chrome lowers
  const HT = V(17, 17), FA = V(WB, R);
  for (const z of [-2, 2]) {
    const top = V(HT.x, HT.y, z), mid = V(lerp(HT.x, FA.x, 0.62), lerp(HT.y, FA.y, 0.62), z);
    g.add(tube(top, mid, 0.85, MAT.gold)); g.add(tube(mid, V(FA.x, FA.y, z), 0.5, MAT.metal));
  }
  g.add(box(2, 1.1, 5.2, MAT.dark).translateX(HT.x).translateY(HT.y));                          // triple clamp
  g.add(slab([[16.6, 12.4], [20.4, 9.8], [26.4, 10.8], [26, 11.8], [20.6, 11.2], [17.2, 13.6]], 2.8, MAT.accent)); // front fender
  // number plate + round headlight
  g.add(slab([[17.2, 14.2], [19.6, 14.6], [20.4, 19.4], [18.4, 19.6]], 1.6, MAT.accent));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.4, 18), MAT.light); lamp.rotation.z = Math.PI / 2 - 0.2; lamp.position.set(20.25, 16.6, 0); g.add(lamp);
  // risers + wide MX bars, grips where the monke's hands are
  for (const s of [-1, 1]) {
    g.add(tube(V(17, 17.4, s * 1.2), V(16.4, 20.6, s * 1.4), 0.4, MAT.dark));
    g.add(curveTube([V(16.4, 20.6, s * 0.2), V(16.2, 21, s * 2.8), V(15.6, 21.6, s * 4.8)], 0.36, MAT.dark, 16));
    g.add(tube(V(15.6, 21.6, s * 4.8), V(14, 21.8, s * 4.8), 0.62, MAT.grip));
  }
  g.add(tube(V(16.3, 21.3, -2.2), V(16.3, 21.3, 2.2), 0.3, MAT.dark));                            // crossbar
  // pedals (it's still an e-bike)
  const crank = new THREE.Group(); crank.position.set(10.6, 6.8, 0); g.add(crank);
  for (const s of [-1, 1]) { const arm = box(0.5, 3, 0.4, MAT.metal); arm.position.set(0, s * 1.4, s * 2.3); crank.add(arm); const ped = box(1.8, 0.4, 1.4, MAT.dark); ped.position.set(0, s * 2.8, s * 2.9); crank.add(ped); }
  return { g, rear, front, crank };
}

// ── Rig: rig (ground point / air centre) → tilt (wheelie / stoppie pivot) → whip (tailwhip) → bike ──
const rig = new THREE.Group(); scene.add(rig);
const tilt = new THREE.Group(); rig.add(tilt);
const whip = new THREE.Group(); whip.position.x = WB / 2; tilt.add(whip);
const bike = buildBike(); bike.g.position.x = -WB / 2; whip.add(bike.g);
const SEAT = V(6.6, 13.4);           // where the rider's hips sit
const rider = new THREE.Group(); rider.position.copy(SEAT); tilt.add(rider);
let monke = null;
function blob(w, h, alpha) {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, `rgba(0,0,0,${alpha})`); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; scene.add(m); return m;
}
const shadow = blob(38, 10, 0.45);

// The toon monke stands on y = 0 facing +z, ~26 tall. On the bike it faces +x, hips on the seat.
const HIP_Y = 4.6;
// A pose: arms (shoulder x = forward/up, z = out), elbows, legs (x = thighs forward), the whole
// rider moved/turned on the seat. Tricks change it; it eases toward the target every frame.
const SIT = { aLx: -1.95, aLz: -0.28, aRx: -1.95, aRz: 0.28, eL: -0.25, eR: -0.25, lLx: 1.25, lRx: 1.25, lLz: 0, lRz: 0, dx: 0, dy: 0, rot: 0 };
const cur = { ...SIT };
function trickPose(t, air) {
  const p = { ...SIT }, tr = run.tricks;
  if (tr.sitback) { p.dx = -3.4; p.dy = 0.4; p.rot = 0.3; p.aLx = p.aRx = -1.45; }
  if (tr.stand) {
    if (air) { p.rot = -1.2; p.dx = -2; p.dy = 4; p.lLx = p.lRx = -0.1; p.aLx = p.aRx = -1.55; }      // Superman
    else { p.dy = 5.5; p.dx = 1; p.lLx = p.lRx = 0.25; p.aLx = p.aRx = -1.45; p.eL = p.eR = -0.6; }  // Seat Stand
  }
  if (tr.knee) { p.lLx = 2.3; p.lLz = -0.5; }  // knee up and out
  if (tr.wave) { p.aLx = -2.5 + Math.sin(t * 14) * 0.3; p.aLz = -0.4; p.eL = -0.5; } // the arm nearest the camera
  if (tr.nohands) { p.aLx = p.aRx = -1.25; p.aLz = -1.35; p.aRz = 1.35; p.eL = p.eR = 0; p.rot = 0.12; } // arms out like a plane
  if (tr.tailgrab) { p.aLx = p.aRx = 0.55; p.aLz = -0.35; p.aRz = 0.35; p.eL = p.eR = -0.2; p.rot = 0.18; p.dy = 0.8; } // hands back on the seat, tail does the holding
  return p;
}
function applyPose(m, p) {
  if (!m) return;
  m.arms.L.rotation.x = p.aLx; m.arms.L.rotation.z = p.aLz; m.arms.R.rotation.x = p.aRx; m.arms.R.rotation.z = p.aRz;
  if (m.elbows?.L) m.elbows.L.rotation.x = p.eL; if (m.elbows?.R) m.elbows.R.rotation.x = p.eR;
  const [lL, lR] = m.legs;
  lL.rotation.x = p.lLx; lR.rotation.x = p.lRx; lL.rotation.z = p.lLz; lR.rotation.z = p.lRz;
  lL.position.set(-1.85 + p.lLz * 1.2, HIP_Y, 1.9 * Math.sin(p.lLx) / Math.sin(1.25)); lR.position.set(1.85, HIP_Y, 1.9 * Math.sin(p.lRx) / Math.sin(1.25));
  const [fL, fR] = m.feet;
  fL.position.set(-2.4 + p.lLz * 2.6, lerp(HIP_Y - 4.2, 0.6, p.lLx / 1.25), 4.9 * Math.sin(p.lLx) / Math.sin(1.25));
  fR.position.set(2.4, lerp(HIP_Y - 4.2, 0.6, p.lRx / 1.25), 4.9 * Math.sin(p.lRx) / Math.sin(1.25));
}
function standPose(m) {
  if (!m) return;
  m.legs.forEach((l, i) => { l.rotation.set(0, 0, 0); l.position.set((i ? 1 : -1) * 1.85, 3.2, 0); });
  m.feet.forEach((f, i) => f.position.set((i ? 1 : -1) * 2, 0.95, 0.8));
  for (const k of ["L", "R"]) { m.arms[k].rotation.x = -2.6; m.arms[k].rotation.z = (k === "L" ? -1 : 1) * 0.6; }
}
// Laser eyes (Ashman: "too long from the side — make them shine like headlights"): the trait's
// long beams are swapped for short glowing cones that fade out, like a bike's headlight.
let CONE_TEX = null;
function fixLasers(m) {
  const beams = [];
  m.head.traverse((o) => { if (o.isMesh && o.geometry?.type === "CylinderGeometry" && o.geometry.parameters.height === 8 && o.material?.blending === THREE.AdditiveBlending) beams.push(o); });
  if (!beams.length) return;
  const color = beams[0].material.color.clone();
  beams.forEach((b) => b.parent.remove(b));
  if (!CONE_TEX) {
    const c = document.createElement("canvas"); c.width = 4; c.height = 64;
    const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 64);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.75, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0.95)");
    g.fillStyle = gr; g.fillRect(0, 0, 4, 64); CONE_TEX = new THREE.CanvasTexture(c);
  }
  for (const e of m.eyes || []) {
    const dir = V(e.sx * 0.08, -0.08, 1).normalize(), len = 5.5;
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 0.45, len, 20, 1, true),
      new THREE.MeshBasicMaterial({ color, map: CONE_TEX, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.copy(e.eye.position).addScaledVector(dir, len / 2 + 0.25); cone.quaternion.setFromUnitVectors(V(0, 1, 0), dir); m.head.add(cone);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.75, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    lens.position.copy(e.eye.position).add(V(0, 0, 0.35)); m.head.add(lens);
  }
}
function placeMonke(m) { m.root.rotation.y = Math.PI / 2; m.root.position.set(0, -HIP_Y, 0); rider.add(m.root); }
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
  return { root, head, arms, elbows: {}, legs, feet, eyes: [] };
}
let ready = false;
async function loadMonke(num) {
  let m = null;
  try { m = await buildToonFor(num, { lod: 0.7 }); } catch (e) { console.warn("[stunt] toon", e); }
  if (!m) m = fallbackMonke();
  try { fixLasers(m); } catch (e) { console.warn("[stunt] lasers", e); }
  monke = m; applyPose(m, SIT); placeMonke(m); ready = true;
}

// ── The city street ──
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
  const m = new THREE.Mesh(geo, lam(color, { map: WIN })); m.position.y = h / 2; return m;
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
  const road = box(CHUNK, 1, 70, roadMat); road.position.set(CHUNK / 2, -0.5, -5); g.add(road);
  for (let x = 0; x < CHUNK; x += 80) { const dash = box(40, 0.1, 1.4, lineMat); dash.position.set(x + 20, 0.05, -18); g.add(dash); }
  const edge = box(CHUNK, 0.1, 0.8, yellowMat); edge.position.set(CHUNK / 2, 0.05, -37); g.add(edge);
  const farCurb = box(CHUNK, 1.6, 2, curbMat); farCurb.position.set(CHUNK / 2, 0.8, -41); g.add(farCurb);
  const farWalk = box(CHUNK, 1.6, 28, walkMat); farWalk.position.set(CHUNK / 2, 0.8, -56); g.add(farWalk);
  const nearCurb = box(CHUNK, 1.4, 2, curbMat); nearCurb.position.set(CHUNK / 2, 0.7, 31); g.add(nearCurb);
  const nearWalk = box(CHUNK, 1.4, 240, walkMat); nearWalk.position.set(CHUNK / 2, 0.7, 152); g.add(nearWalk);
  for (let x = 0; x < CHUNK; x += 32) { const j = box(0.5, 0.1, 28, curbMat); j.position.set(x, 1.65, -56); g.add(j); }
  let x = 0;
  while (x < CHUNK - 10) {
    const w = 48 + Math.floor(rnd() * 50), h = 50 + Math.floor(rnd() * 110), col = PALETTE[Math.floor(rnd() * PALETTE.length)], bw = Math.min(w, CHUNK - x);
    const b = building(bw, h, 60, col); b.position.x = x + bw / 2; b.position.z = -102; g.add(b);
    const aw = box(bw - 8, 2, 8, lam(rnd() < 0.5 ? 0xffffff : PALETTE[Math.floor(rnd() * PALETTE.length)]));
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
let skyline;
{
  const c = document.createElement("canvas"); c.width = 1024; c.height = 256;
  const g = c.getContext("2d"), r2 = rand(7);
  g.fillStyle = "#8aa3c8";
  for (let x = 0; x < 1024;) { const w = 30 + r2() * 70, h = 60 + r2() * 170; g.fillRect(x, 256 - h, w, h); x += w + 4; }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.x = 3; t.colorSpace = THREE.SRGBColorSpace;
  skyline = new THREE.Mesh(new THREE.PlaneGeometry(4800, 380), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false }));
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

// ── Ramps (built from the track) ──
function stripeTex() {
  const c = document.createElement("canvas"); c.width = 64; c.height = 64;
  const g = c.getContext("2d");
  g.fillStyle = "#c98b4a"; g.fillRect(0, 0, 64, 64);
  g.fillStyle = "#b07636"; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 64, 2);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const WOOD = lam(0xffffff, { map: stripeTex() }), SIDE = lam(0x8a5a2b), LIP = lam(0xffd23f);
const rampGroup = new THREE.Group(); scene.add(rampGroup);
const DEPTH = 56;
function rampMesh(r) {
  const L = r.len * S, H = r.h * S, sh = new THREE.Shape();
  if (r.kind === "kick") { sh.moveTo(0, 0); sh.lineTo(L, H); sh.lineTo(L, 0); }
  else { sh.moveTo(0, 0); sh.lineTo(L * 0.25, H); sh.lineTo(L, 0); }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: DEPTH, bevelEnabled: false });
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 30, uv.getY(i) / 30);
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, [SIDE, WOOD]); g.add(m);
  if (r.kind === "kick") { const lip = box(1.6, 1, DEPTH, LIP); lip.position.set(L - 0.6, H + 0.2, DEPTH / 2); lip.rotation.z = Math.atan2(H, L); g.add(lip); }
  g.position.set(r.x * S, 0.02, -DEPTH / 2);
  return g;
}
function syncRamps(track) {
  track.dirty = false;
  rampGroup.traverse((o) => o.geometry?.dispose());
  rampGroup.clear();
  for (const r of track.ramps) rampGroup.add(rampMesh(r));
}

// ── Burnout smoke ──
const smokeTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(235,235,240,0.9)"); gr.addColorStop(1, "rgba(235,235,240,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const puffs = [];
for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); puffs.push({ s, life: 0 }); }
let puffAt = 0;
function puff(x, y) { const p = puffs[puffAt++ % puffs.length]; p.life = 1; p.s.visible = true; p.s.position.set(x, y, 4); p.vx = -10 - Math.random() * 15; p.vy = 8 + Math.random() * 10; }
function stepPuffs(dt) { for (const p of puffs) { if (p.life <= 0) continue; p.life -= dt * 0.9; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; const k = 1 - p.life; p.s.scale.setScalar(6 + k * 26); p.s.material.opacity = Math.max(0, p.life) * 0.8; if (p.life <= 0) p.s.visible = false; } }

// ── Input ──
const keys = { gas: 0, brake: 0, back: 0, fwd: 0, pop: 0, whip: 0, tricks: {} };
const KEYMAP = { ArrowRight: "gas", KeyD: "gas", ArrowLeft: "brake", KeyA: "brake", ArrowUp: "back", KeyW: "back", ArrowDown: "fwd", KeyS: "fwd", Space: "pop", KeyT: "whip" };
addEventListener("keydown", (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 1; e.preventDefault(); }
  if (TRICK_KEYS[e.code]) { keys.tricks[TRICK_KEYS[e.code]] = 1; e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === "KeyP" || e.code === "Escape") togglePause();
  if (e.code === "KeyN" && state === "play" && mode === "training") nextLesson(true);
  if ((e.code === "Enter" || e.code === "KeyR") && state === "dead") restart();
});
addEventListener("keyup", (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 0; e.preventDefault(); }
  if (TRICK_KEYS[e.code]) { keys.tricks[TRICK_KEYS[e.code]] = 0; e.preventDefault(); }
});
addEventListener("blur", () => { for (const k in keys) if (k !== "tricks") keys[k] = 0; keys.tricks = {}; });
if (matchMedia("(pointer: coarse)").matches) document.body.classList.add("touch");
function bindPad(b, on, off) {
  const down = (e) => { e.preventDefault(); on(); b.classList.add("on"); };
  const up = (e) => { e.preventDefault(); off(); b.classList.remove("on"); };
  b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up); b.addEventListener("pointerleave", up);
}
for (const [id, k] of [["tGas", "gas"], ["tBrake", "brake"], ["tBack", "back"], ["tFwd", "fwd"], ["tPop", "pop"], ["tWhip", "whip"]]) bindPad($(id), () => (keys[k] = 1), () => (keys[k] = 0));
{
  const row = $("tricks");
  for (const [id, t] of Object.entries(TRICKS)) {
    const b = document.createElement("button"); b.textContent = t.name.replace("Banana ", ""); b.dataset.tier = t.tier; row.appendChild(b);
    bindPad(b, () => (keys.tricks[id] = 1), () => (keys.tricks[id] = 0));
  }
}

// ── Game state ──
let mode = "level";          // level | training
let track = level1();
const upgrades = () => store.get("upg", {});
setPaint(store.get("paint", "banana"));
let run = createRun(track, upgrades()), state = "title", acc = 0, last = performance.now();
let lesson = store.get("lesson", 0), lessonRamps = null;
let fall = null;             // the crash animation
let wheelSpin = 0, camX = 0, camY = 40, lean = 0;

function bestOf(id) { return store.get("best:" + id, 0); }
function newTrack() {
  return mode === "level" ? level1() : trainingTrack();
}
function restart() {
  track = newTrack(); run = createRun(track, upgrades()); fall = null; paid = false;
  syncRamps(track); lessonRamps = null;
  tilt.position.set(0, 0, 0); tilt.rotation.set(0, 0, 0); whip.rotation.set(0, 0, 0);
  if (rider.parent !== tilt) tilt.add(rider);
  rider.position.copy(SEAT); rider.rotation.set(0, 0, 0);
  Object.assign(cur, SIT); applyPose(monke, SIT);
  $("msg").hidden = true; state = "play"; camX = 0; camY = 40;
  if (mode === "training") showLesson(); else $("lesson").hidden = true;
  $("progress").hidden = true;
  updateHud(); drawBoard();
}
function start(m) { mode = m; store.set("n", n); restart(); }
function togglePause() {
  if (state === "play") {
    state = "paused";
    showCard(`<h1>Paused</h1><div class="sub">Take a banana break. The street never ends — a run only stops when you crash.</div><button class="go" id="resume">RESUME</button><div class="acts"><button id="bailOut">💥 Crash out (end run)</button></div>`);
    $("resume").onclick = togglePause; $("bailOut").onclick = crashOut;
  } else if (state === "paused") { $("msg").hidden = true; state = "play"; last = performance.now(); }
}
$("pause").onclick = () => togglePause();
function crashOut() {
  $("msg").hidden = true; state = "play"; last = performance.now();
  if (run.mode !== "crashed") { run.line = null; run.air = null; run.mode = "crashed"; run.events.push({ type: "crash", kind: "bail", speed: Math.max(6, run.v), deadly: true, x: run.x, lost: 0 }); run.crash = run.events.at(-1); onEvents(); }
}
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") togglePause(); });

function showCard(html) { const m = $("msg"); m.innerHTML = `<div class="card">${html}</div>`; m.hidden = false; }
function titleCard() {
  state = "title";
  const trained = store.get("trained", false), b1 = bestOf("level1");
  showCard(`<h1>Stunt<em>Monke</em></h1>
    <div class="sub">Ride the Banana Bike. Wheelies, stoppies, flips and tailwhips for BananaPoints.</div>
    <div class="talk"><img src="${imageFor(n)}" alt=""><p>I'm Monke #${n}. Get me on that bike and don't flip me! (Unless it's on purpose.)</p></div>
    <button class="go" id="goTrain">🎓 TRAINING ${trained ? "✓" : ""}</button>
    <button class="go alt" id="goL1">🏁 LEVEL 1 · BANANA BOULEVARD</button>
    <div class="acts"><button id="goShop">🛒 Shop · ${fmt$(store.get("money", 0))}</button></div>
    <div class="note">${b1 ? `Best run: ${b1.toLocaleString()} BananaPoints · ` : ""}The street never ends: ride until you crash. Training is optional.</div>
    <details><summary>Controls</summary><ul>
      <li><kbd>→</kbd> Gas &nbsp; <kbd>←</kbd> Brake &nbsp; <kbd>↑</kbd><kbd>↓</kbd> Lean / flip</li>
      <li><kbd>Space</kbd> Pop a wheelie &nbsp; <kbd>↓</kbd>+<kbd>Space</kbd> Bunny hop</li>
      <li>Tricks (hold): <kbd>J</kbd> Wave <kbd>K</kbd> Knee <kbd>U</kbd> Sit-Back <kbd>I</kbd> Stand / Superman <kbd>L</kbd> No Hands <kbd>O</kbd> Tail Grab</li>
      <li><kbd>T</kbd> Tailwhip (in the air) &nbsp; <kbd>P</kbd> Pause</li>
    </ul></details>`);
  $("goTrain").onclick = () => start("training");
  $("goL1").onclick = () => start("level");
  $("goShop").onclick = shopCard;
  drawBoard();
}

// ── Banana Cash (pretend game money, kept in this browser only — never real money), shop, bests board ──
let paid = false, world = null;
const money = () => store.get("money", 0);
const fmt$ = (v) => "💵 " + Math.round(v).toLocaleString();
function payRun() {
  if (paid) return null;
  paid = true;
  const earned = moneyFor(run.pts);
  store.set("money", money() + earned);
  const out = { earned, bestPts: false, bestMoney: false };
  if (mode === "level") {
    if (run.pts > bestOf("level1")) { store.set("best:level1", run.pts); out.bestPts = true; }
    if (earned > store.get("bestMoney", 0)) { store.set("bestMoney", earned); out.bestMoney = true; }
    if (run.pts > 0) post({ event: "run", v: STUNT_VERSION, pts: run.pts, money: earned, secs: Math.round(run.t * 10) / 10, dist: Math.round(run.dist * 10) / 10, n });
  }
  drawBoard();
  return out;
}
function post(m) {
  const s = JSON.stringify({ type: "stunt", ...m });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (parent !== window) parent.postMessage(s, location.origin);
}
function onReply(raw) {
  let d; try { d = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return; }
  const rec = (r) => (r && Number.isFinite(r.v) && typeof r.name === "string" ? { v: r.v, name: r.name.slice(0, 40) } : null);
  if (d?.type === "stuntRun" && d.world) { world = { pts: rec(d.world.pts), money: rec(d.world.money) }; drawBoard(); }
}
const onHost = (e) => { if (window.ReactNativeWebView || e.origin === location.origin) onReply(e.data); };
addEventListener("message", onHost);
document.addEventListener("message", onHost); // Android WebView
async function loadWorld() {
  try { const r = await fetch("/api/stunt/board"); if (r.ok) onReply({ type: "stuntRun", world: (await r.json()).world }); } catch {}
}
function drawBoard() {
  const el = $("board"); if (!el) return;
  const wp = world?.pts, wm = world?.money;
  el.innerHTML = `<b>🏆 BESTS</b>
    <div><span>Your best run</span><i>🍌 ${bestOf("level1").toLocaleString()}</i></div>
    <div><span>Your Banana Cash</span><i>${fmt$(money())}</i></div>
    <div><span>World best run</span><i>🍌 ${wp ? wp.v.toLocaleString() : "—"}</i></div>${wp ? `<small>${esc(wp.name)}</small>` : ""}
    <div><span>World best Cash</span><i>${wm ? fmt$(wm.v) : "—"}</i></div>${wm ? `<small>${esc(wm.name)}</small>` : ""}`;
}
$("board").onclick = () => $("board").classList.toggle("min");
function shopCard() {
  state = "shop";
  const upg = upgrades(), owned = store.get("paints", ["banana"]), cur = store.get("paint", "banana");
  const rows = Object.entries(UPGRADES).map(([id, u]) => {
    const lv = upg[id] | 0, price = u.prices[lv];
    return `<div class="shop"><div><b>${u.name} ${"●".repeat(lv)}${"○".repeat(3 - lv)}</b><span>${u.what}</span></div>
      ${price == null ? `<button disabled>MAX</button>` : `<button data-up="${id}" ${money() < price ? "disabled" : ""}>${fmt$(price)}</button>`}</div>`;
  }).join("");
  const paints = Object.entries(PAINTS).map(([id, p]) => {
    const have = owned.includes(id), sw = `<i style="background:#${p.frame.toString(16).padStart(6, "0")};border-color:#${p.accent.toString(16).padStart(6, "0")}"></i>`;
    return `<div class="shop"><div><b>${sw}${p.name}</b></div>${id === cur ? `<button disabled>ON</button>` : have ? `<button data-paint="${id}">USE</button>` : `<button data-buy="${id}" ${money() < p.price ? "disabled" : ""}>${fmt$(p.price)}</button>`}</div>`;
  }).join("");
  showCard(`<h1>Bike <em>Shop</em></h1><div class="sub">You have <b class="cash">${fmt$(money())}</b> Banana Cash</div>
    <div class="shopHead">UPGRADES</div>${rows}<div class="shopHead">PAINT</div><div class="paints">${paints}</div>
    <button class="go" id="ride">🏁 RIDE</button><div class="acts"><button id="home">Home</button></div>`);
  $("msg").querySelectorAll("[data-up]").forEach((b) => (b.onclick = () => {
    const id = b.dataset.up, lv = upg[id] | 0, price = UPGRADES[id].prices[lv];
    if (price == null || money() < price) return;
    store.set("money", money() - price); store.set("upg", { ...upg, [id]: lv + 1 }); shopCard(); drawBoard();
  }));
  $("msg").querySelectorAll("[data-buy]").forEach((b) => (b.onclick = () => {
    const id = b.dataset.buy, price = PAINTS[id].price;
    if (money() < price) return;
    store.set("money", money() - price); store.set("paints", [...owned, id]); store.set("paint", id); setPaint(id); shopCard(); drawBoard();
  }));
  $("msg").querySelectorAll("[data-paint]").forEach((b) => (b.onclick = () => { store.set("paint", b.dataset.paint); setPaint(b.dataset.paint); shopCard(); }));
  $("ride").onclick = () => start(mode); $("home").onclick = titleCard;
}

// ── Training ──
function showLesson() {
  const L = LESSONS[lesson];
  const el = $("lesson");
  if (!L) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<b>Lesson ${lesson + 1}/${LESSONS.length} · ${esc(L.title)}</b><span>${esc(L.tip)}</span><small>N = skip</small>`;
  if (L.ramps && state === "play") placeLessonRamps(L);
}
function placeLessonRamps(L) {
  track.ramps = track.ramps.filter((r) => !r.lesson);
  const at = run.x;
  lessonRamps = L.ramps.map((r) => ({ x: at + r.dx, len: r.len, h: r.h, kind: r.kind, lesson: true }));
  track.ramps.push(...lessonRamps);
  syncRamps(track);
}
function nextLesson(skipped) {
  if (!skipped) popText("✓ " + LESSONS[lesson].title, "Lesson done!");
  lesson++; store.set("lesson", Math.min(lesson, LESSONS.length));
  if (lesson >= LESSONS.length) {
    store.set("trained", true); store.set("lesson", 0); lesson = 0;
    state = "done";
    showCard(`<h1>Training <em>passed!</em></h1>
      <div class="talk"><img src="${imageFor(n)}" alt=""><p>Look at you! You're ready for Banana Boulevard. Don't embarrass me out there.</p></div>
      <button class="go" id="goL1">🏁 RIDE LEVEL 1</button><div class="acts"><button id="home">Home</button></div>`);
    $("goL1").onclick = () => start("level"); $("home").onclick = titleCard;
    return;
  }
  if (lessonRamps) { track.ramps = track.ramps.filter((r) => !r.lesson); lessonRamps = null; syncRamps(track); }
  showLesson();
}
function checkLesson() {
  const L = LESSONS[lesson];
  if (!L || state !== "play") return;
  const evs = run.events.length ? run.events : [{ type: "tick" }];
  if (evs.some((e) => L.check(e, run))) { nextLesson(false); return; }
  // missed the ramp: put another one ahead
  if (L.ramps && lessonRamps && run.mode === "ride" && run.x > lessonRamps.at(-1).x + lessonRamps.at(-1).len + 25) placeLessonRamps(L);
}

// ── Messages on screen ──
function popText(big, small) { const p = $("pop"); p.innerHTML = `${esc(big)}<small>${esc(small)}</small>`; p.classList.remove("go"); void p.offsetWidth; p.classList.add("go"); }
let bubbleT = 0;
function say(text, secs = 2.4) { const b = $("bubble"); b.textContent = text; b.classList.add("on"); bubbleT = secs; }
const BANANAS = (t) => "🍌".repeat(t);
function feed(name, tier, pts) {
  const f = $("feed"), d = document.createElement("div");
  d.className = "t" + tier; d.innerHTML = `${esc(name)} <i>${BANANAS(tier)}</i>${pts ? ` <em>+${pts}</em>` : ""}`;
  f.prepend(d); while (f.children.length > 4) f.lastChild.remove();
  setTimeout(() => d.classList.add("gone"), 1800); setTimeout(() => d.remove(), 2400);
}
function onEvents() {
  for (const e of run.events) {
    if (e.type === "trick") feed(e.name, e.tier);
    if (e.type === "move") feed(e.name, e.tier, e.pts);
    if (e.type === "bank") popText(`+${e.pts.toLocaleString()}`, bankLabel(e));
    if (e.type === "crash") startFall(e);
    if (e.type === "minute") feed(`${e.minutes} MINUTE${e.minutes > 1 ? "S" : ""} RIDING`, 1, e.pts);
  }
  if (mode === "training") checkLesson();
}
function bankLabel(e) {
  const what = e.kind === "air" ? `AIR ${e.time.toFixed(1)} s` : e.kind === "burnout" ? "BURNOUT" : `${e.kind.toUpperCase()} ${e.dist.toFixed(1)} m`;
  return e.combo > 1 ? `${what} · COMBO ×${e.combo}` : what;
}

// ── Crashes ──
// A fast crash (Ashman): the monke curls into a ball, gets flung and bounces and rolls down the
// street. The ball group's origin is the tucked body's middle, so it rolls on the road instead of
// spinning round the hips (which sank the head into the ground).
const ball = new THREE.Group(); scene.add(ball);
const BALL_R = 8.5, BALL_C = 5.5;    // ball radius; ball middle above the hips
const TUCK = { aLx: -1.1, aLz: -0.7, aRx: -1.1, aRz: 0.7, eL: -1.7, eR: -1.7, lLx: 2.3, lRx: 2.3, lLz: 0, lRz: 0, dx: 0, dy: 0, rot: 0 };
function startFall(e) {
  fall = { t: 0, deadly: e.deadly, kind: e.kind, info: e, x: run.x };
  rider.updateMatrixWorld(true);
  const fwd = e.speed * S;
  if (e.deadly) {
    const mid = rider.localToWorld(V(0, BALL_C, 0)), q = new THREE.Quaternion();
    rider.getWorldQuaternion(q);
    ball.position.copy(mid); ball.rotation.set(0, 0, new THREE.Euler().setFromQuaternion(q).z);
    ball.add(rider); rider.position.set(0, -BALL_C, 0); rider.rotation.set(0, 0, 0);
    const over = e.kind === "endo" || e.kind === "noseland" || e.kind === "smash" || e.kind === "whip";
    // faster crashes fling further and higher; going over the bars throws you forward
    fall.vel = over ? V(fwd * 1.05 + 45, 70 + fwd * 0.45, 0) : V(fwd * 0.75 + 15, 85 + fwd * 0.4, 0);
    fall.spin = -(fall.vel.x / BALL_R) * (over ? 1.4 : 0.8);
    fall.bounces = 0;
  } else {
    scene.attach(rider);
    fall.vel = V(-25, 55, 0); fall.spin = 0;
    standPose(monke);
    say(pickLine("bail", e).text);
  }
}
function stepBall(f, dt) {
  for (const k in cur) cur[k] = lerp(cur[k], TUCK[k], Math.min(1, dt * 14));
  applyPose(monke, cur);
  f.vel.y -= 520 * dt;
  ball.position.addScaledVector(f.vel, dt);
  const g = heightAt(track, ball.position.x / S) * S;
  if (ball.position.y - BALL_R < g) {
    ball.position.y = g + BALL_R;
    if (f.vel.y < 0) { const up = -f.vel.y * 0.5; f.vel.y = up > 30 ? up : 0; if (up > 30) f.bounces++; }
    f.vel.x = Math.sign(f.vel.x) * Math.max(0, Math.abs(f.vel.x) - (f.vel.y ? 40 : 55) * dt - Math.abs(f.vel.x) * 0.25 * dt);
    f.spin = lerp(f.spin, -f.vel.x / BALL_R, Math.min(1, dt * 12));   // on the road: it rolls
  }
  ball.rotation.z += f.spin * dt;
  tilt.rotation.x = Math.max(-Math.PI / 2, tilt.rotation.x - dt * 5);
  const rolling = Math.abs(f.vel.x) > 12 || f.vel.y !== 0;
  if (f.t > 1.6 && (!rolling || f.t > 4.5) && state === "play") deadCard();
}
function stepFall(dt) {
  const f = fall; f.t += dt;
  if (f.deadly) return stepBall(f, dt);
  // a bail: hop off, then back on and ride on from here, points kept
  f.vel.y -= 520 * dt;
  rider.position.addScaledVector(f.vel, dt);
  const floor = heightAt(track, rider.position.x / S) * S + HIP_Y;
  if (rider.position.y < floor) { rider.position.y = floor; f.vel.set(0, 0, 0); rider.rotation.z = 0; }
  if (f.t > 1.4) {
    const keep = { x: run.x, pts: run.pts, best: run.best, stats: run.stats, t: run.t, dist: run.dist, rideT: run.rideT };
    run = createRun(track, upgrades()); Object.assign(run, keep);
    fall = null; tilt.rotation.set(0, 0, 0); tilt.add(rider); rider.position.copy(SEAT); rider.rotation.set(0, 0, 0);
    Object.assign(cur, SIT); applyPose(monke, SIT);
  }
}
function deadCard() {
  state = "dead";
  const e = fall.info, line = pickLine(e.kind, e), pay = payRun() || { earned: 0 };
  showCard(`<h1>${CRASH_TITLE[e.kind] || "WIPEOUT!"}</h1>
    <div class="talk"><img src="${imageFor(n)}" alt=""><p>${esc(line.text)}</p></div>
    <div class="mood">Monke is feeling ${line.mood}</div>
    <div class="stats big">
      <div><b>🍌 ${run.pts.toLocaleString()}</b><span>BananaPoints${pay.bestPts ? " · NEW BEST!" : ""}</span></div>
      <div><b class="cash">+${Math.round(pay.earned).toLocaleString()} 💵</b><span>Banana Cash${pay.bestMoney ? " · NEW BEST!" : ""} · you have ${fmt$(money())}</span></div>
      <div><b>${Math.round(run.dist).toLocaleString()} m</b><span>${mode === "level" ? "Ridden" : "Lesson " + (lesson + 1)}</span></div>
      <div><b>${run.stats.flips}</b><span>Flips landed</span></div>
    </div>
    <button class="go" id="again">🔄 RESTART</button>
    <button class="go alt" id="shop">🛒 SHOP</button>
    <div class="note">Enter = restart</div>`);
  $("again").onclick = restart; $("shop").onclick = shopCard;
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
    const z = ZONES[i], to = ZONES[i + 1]?.from ?? BIKE.loopOut, k = BIKE.endoOver / BIKE.loopOut;
    arc(z.from, to, ZONE_COL[z.name]);
    arc(-z.from * k, -Math.min(to * k, BIKE.endoOver), ZONE_COL[z.name]);
  }
  g.lineWidth = 3; g.strokeStyle = "#fff";
  for (const a of [BIKE.wheelieBP, -BIKE.stoppieBP]) { const t = needleAngle(a); g.beginPath(); g.moveTo(cx + Math.cos(t) * (r - 18), cy - Math.sin(t) * (r - 18)); g.lineTo(cx + Math.cos(t) * (r + 18), cy - Math.sin(t) * (r + 18)); g.stroke(); }
  const t = needleAngle(run.mode === "air" ? 0 : run.a);
  g.strokeStyle = run.mode === "air" ? "rgba(255,255,255,0.35)" : "#fff"; g.lineWidth = 7; g.lineCap = "round";
  g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(t) * (r - 6), cy - Math.sin(t) * (r - 6)); g.stroke();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
  g.font = "800 22px system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,0.8)"; g.textAlign = "center";
  g.fillText("WHEELIE", 70, 240); g.fillText("STOPPIE", 370, 240);
}
function updateHud() {
  $("pts").textContent = run.pts.toLocaleString();
  const b = mode === "level" ? bestOf("level1") : 0;
  $("bestline").textContent = `${Math.round(run.dist).toLocaleString()} m · ${fmt$(moneyFor(run.pts))}${b ? ` · best 🍌 ${b.toLocaleString()}` : ""}${mode === "training" ? " · Training" : ""}`;
  $("mph").textContent = Math.round((run.air ? Math.hypot(run.air.vx, run.air.vy) : run.v) * 2.237);
  const live = $("live");
  if (run.line && run.line.pts >= 1) {
    live.classList.add("on");
    const cm = comboMult(run.line);
    $("livePts").textContent = "+" + Math.round(run.line.pts * cm).toLocaleString();
    const m = meter(run);
    const what = run.line.kind === "air" ? `AIR ${run.line.time.toFixed(1)} s` : run.line.kind === "burnout" ? "BURNOUT" : `${run.line.kind.toUpperCase()} ${run.line.dist.toFixed(1)} m${m.mult ? "  ×" + m.mult : ""}`;
    $("liveName").textContent = cm > 1 ? `${what} · COMBO ×${cm}` : what;
    $("liveName").style.color = run.line.kind === "air" ? "#9fd8ff" : ZONE_COL[m.zone] || "#fff";
  } else live.classList.remove("on");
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
      step(run, run.mode === "crashed" ? {} : keys);
      onEvents();
      if (track.dirty) syncRamps(track);
      if (state !== "play") break;
    }
    if (fall) stepFall(dt);
  }
  if (bubbleT > 0 && (bubbleT -= dt) <= 0) $("bubble").classList.remove("on");

  // bike pose
  if (run.air) {
    const A = run.air;
    rig.position.set(A.cx * S, A.cy * S, 0); rig.rotation.z = A.p;
    tilt.position.set(-COM.x * S, -COM.y * S, 0); tilt.rotation.z = 0;
    whip.rotation.y = A.whip >= 0 ? A.whip * Math.PI * 2 : 0;
  } else {
    const gx = run.x;
    rig.position.set(gx * S, heightAt(track, gx) * S, 0); rig.rotation.z = groundAngle(track, gx);
    whip.rotation.y = 0;
    if (!fall || !fall.deadly) {
      const a = run.a;
      if (a >= 0) { tilt.position.set(0, 0, 0); tilt.rotation.z = a; }
      else { tilt.rotation.z = a; tilt.position.set(WB - WB * Math.cos(a), -WB * Math.sin(a), 0); }
    }
  }
  const burning = run.line?.kind === "burnout";
  const spinRate = burning ? 40 : (run.air ? Math.hypot(run.air.vx, run.air.vy) : run.v) * S / R;
  if (state === "play") wheelSpin -= spinRate * dt;
  bike.rear.rotation.z = wheelSpin;
  if (!(run.mode === "stoppie" && keys.brake)) bike.front.rotation.z = burning ? bike.front.rotation.z : wheelSpin;
  if (burning && state === "play" && Math.random() < dt * 30) puff(rig.position.x - 2, rig.position.y + 3);
  stepPuffs(dt);
  // rider: tricks + lean
  if (rider.parent === tilt) {
    const target = trickPose(now / 1000, run.mode === "air");
    const k = Math.min(1, dt * 12);
    for (const key in cur) cur[key] = lerp(cur[key], target[key], k);
    applyPose(monke, cur);
    lean += ((keys.back - keys.fwd) * 0.25 - lean) * Math.min(1, dt * 10);
    rider.position.set(SEAT.x + cur.dx, SEAT.y + cur.dy, 0);
    rider.rotation.z = lean + cur.rot - Math.max(0, run.a) * 0.2;
  }
  const gx = run.air ? run.air.cx : run.x;
  shadow.position.set(gx * S + (run.air ? 0 : WB / 2), heightAt(track, gx) * S + 0.2, 0);
  shadow.rotation.y = 0;

  // camera: a little ahead of the bike, pulls back with speed, rises with jumps
  const follow = fall?.deadly && rider.parent === ball ? ball.position.x + 20 : rig.position.x + 30 + run.v * 3;
  camX += (follow - camX) * Math.min(1, dt * 4);
  const lift = (run.air ? run.air.cy * S : rig.position.y) * 0.8;
  camY += (40 + lift - camY) * Math.min(1, dt * 3);
  const portrait = innerWidth < innerHeight;
  const dist = (portrait ? 175 : 150) + run.v * 3;
  camera.position.set(camX, camY + run.v * 0.6, dist);
  camera.lookAt(tmp.set(camX, camY - 6, 0));

  for (const c of chunks) if (c.position.x + CHUNK < camX - 500) c.position.x += CHUNK * NCHUNK;
  for (const c of chunks) if (c.position.x > camX + CHUNK * (NCHUNK - 2)) c.position.x -= CHUNK * NCHUNK; // after a restart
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

window.__stunt = { get run() { return run; }, get state() { return state; }, get ready() { return ready; }, get lesson() { return lesson; }, keys, start, restart, n: () => n };
loadMonke(n);
syncRamps(track);
loadWorld();
titleCard();
requestAnimationFrame(frame);
