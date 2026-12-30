// StuntMonke (2026-12-16, designed by Ashman): the 3D side view, the cartoon monke rider, the
// ramps, the HUD, training, the map picker, the crash card (points + Banana Cash, Shop or Restart),
// the Monke Shop (rides, upgrades, paint; 🛍 button under ‖) and the bests board.
// The riding rules are in stunt-sim.js; the rides' 3D models in stunt-rides.js; the maps in
// stunt-maps.js; Monke's crash lines in stunt-voice.js; the training lessons in stunt-train.js.
import * as THREE from "three";
import { createMusic } from "/viewer/stunt-music.js";
import { HATS, HAT_PRICE, buildHat } from "/viewer/stunt-hats.js";
import { COP, DT, BIKE, ZONES, TRICKS, trickOn, TRICK_BINDS, SPEED_PRICE, SPEED_MAX, MPH, COM, makeTrack, createRun, step, meter, heightAt, groundAngle, pitAt, trainingTrack, comboMult, moneyFor, STUNT_VERSION, UPGRADES, RIDES, remount, swapBike, bail, PIPE, pipeView, pipeProfile } from "/viewer/stunt-sim.js";
import { S, R, WB, V, lam, tube, box, lerp } from "/viewer/stunt-parts.js";
import { PAD_LEN } from "/viewer/stunt-sim.js";
import { PAINTS, setPaint, buildRide } from "/viewer/stunt-rides.js";
import { MAPS, MAIN_MAPS, INFERNO_MAPS, KINDS, holidayOn, buildWorld } from "/viewer/stunt-maps.js";
import { buildPipe } from "/viewer/stunt-pipe.js";
import { pickLine, CRASH_TITLE } from "/viewer/stunt-voice.js";
import { LESSONS } from "/viewer/stunt-train.js";
import { buildToonFor } from "/viewer/toonFor.js";
import { recorder, replay } from "/viewer/stunt-replay.js";
import { NUMBER as WANTED, testing, dealTest, buildHanger, result, tip } from "/viewer/stunt-4151.js";
import { referee } from "/viewer/fair.js";
import { imageFor, bustImg } from "/viewer/monkeModel.js";

const params = new URLSearchParams(location.search);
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


// ── Rig: rig (ground point / air centre) → tilt (wheelie / stoppie pivot) → whip (tailwhip) → bike ──
const rig = new THREE.Group(); scene.add(rig);
const tilt = new THREE.Group(); rig.add(tilt);
const whip = new THREE.Group(); whip.position.x = WB / 2; tilt.add(whip);
const owned = (id) => id === "banana" || store.get("rides", []).includes(id);
let rideId = store.get("ride", "banana"); if (!RIDES[rideId] || !owned(rideId)) rideId = "banana";
let bike = buildRide(rideId); bike.g.position.x = -WB / 2; whip.add(bike.g);
// On the skateboard T is a kickflip (Ashman): the board spins round its long side, about the deck's
// middle, instead of a tailwhip round the up axis. Same move in the rules, board names on screen.
const onBoard = () => bike.stand === "board";
const boardName = (name) => (onBoard() ? String(name).replace("TAILWHIP", "KICKFLIP").replace("Tailwhip", "Kickflip") : name);
function placeWhip() { whip.position.y = onBoard() ? 3.4 : 0; bike.g.position.y = -whip.position.y; $("tWhip").textContent = onBoard() ? "FLIP" : "WHIP"; }
placeWhip();
const SEAT = bike.seat.clone();      // where the rider's hips sit (each ride has its own)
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
// standing rides: hands on the scooter's T-bar; on the board side-on to the camera, arms out
const STAND = {
  scooter: { aLx: -1.5, aLz: -0.3, aRx: -1.5, aRz: 0.3, eL: -0.35, eR: -0.35, lLx: 0.15, lRx: 0.15, lLz: 0, lRz: 0, dx: 0, dy: 0, rot: -0.12 },
  board: { aLx: -0.35, aLz: -1.2, aRx: -0.35, aRz: 1.2, eL: -0.25, eR: -0.25, lLx: 0.3, lRx: 0.3, lLz: -0.25, lRz: 0, dx: 0, dy: 0, rot: 0 },
};
const basePose = () => STAND[bike.stand] || SIT;
const cur = { ...basePose() };
function trickPose(t, air) {
  const p = { ...basePose() }, tr = run.tricks;
  if (tr.feetend) { p.dx = -4.6; p.dy = 3.2; p.rot = 0.2; p.lLx = p.lRx = 2.0; p.lLz = -0.15; p.lRz = 0.15; p.aLx = p.aRx = -1.3; p.eL = p.eR = -0.4; } // crouched, both feet on the very end of the bike
  if (tr.handdrag) { p.rot = 0.14; p.dy = -0.4; p.aLx = 0.85; p.aLz = -1.0; p.eL = -0.1; }  // the near arm hangs down, hand dragging along the ground
  if (run.air && run.air.bar >= 0) { p.aLx = p.aRx = -2.6; p.aLz = -0.5; p.aRz = 0.5; p.eL = p.eR = -0.1; } // hands up off the spinning bars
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
function placeMonke(m) { m.root.rotation.y = bike.stand === "board" ? 0.3 : Math.PI / 2; m.root.position.set(0, -HIP_Y, 0); rider.add(m.root); }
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
  monke = m; Object.assign(cur, basePose()); applyPose(m, cur); placeMonke(m); applyHat(); ready = true;
}

// ── The map's world (sky, street, backdrop, effects: stunt-maps.js) ──
let mapId = store.get("map", "boulevard"), scenery = null;
let kindId = store.get("kind", "classic"); if (!KINDS[kindId]) kindId = "classic";
const holiday = MAPS[params.get("holiday")]?.holiday ? params.get("holiday") : holidayOn();   // ?holiday=halloween previews one
const mapLocked = (id) => !!(MAPS[id]?.locked && !MAPS[id].locked.includes(rideId));   // Inferno: Storm Kong / Ultra Ape only
if (!MAPS[mapId] || (MAPS[mapId].holiday && mapId !== holiday) || mapLocked(mapId)) mapId = "boulevard";
function setWorld(id) { if (scenery && id === scenery.id) return; scenery?.dispose(); scenery = buildWorld(scene, id); scenery.id = id; }
setWorld(mapId);
// Spark Tail (Ashman, 2026-12-17, 12,000 Banana Cash): a short rod sticking out the back of the bike with a glowing tip;
// it throws sparks only while the tip scrapes the ground (big wheelies, landings on the tail), and only at that spot. Owned in "sparktail", worn when "sparktailOn".
// Hats (Ashman, 2026-12-17): owned in "hats", worn in "hat".
let hatObj = null;
function applyHat() {
  if (hatObj) { hatObj.parent?.remove(hatObj); hatObj = null; }
  const id = store.get("hat", ""), owned = store.get("hats", []);
  if (!monke?.head || !id || !owned.includes(id)) return;
  hatObj = buildHat(id); if (hatObj) monke.head.add(hatObj);
}
const SPARK_PRICE = 12000;
const hasTail = () => !!store.get("sparktail", false), tailOn = () => hasTail() && store.get("sparktailOn", true);
/** Ground height at a spot in the scene (metres): the half pipe is drawn folded, so it reads the pipe's own curve. */
const groundY = (xv) => (track.pipe ? pipeProfile(xv) : heightAt(track, xv));
let tailTip = null;
function placeTail() {
  tailTip = null;
  if (!tailOn() || !bike) return;
  const y = bike.r * 2 + 1.5, g = new THREE.Group(), steel = lam(0x8a929e), hot = new THREE.MeshBasicMaterial({ color: 0xffb02e });
  g.add(tube(V(-2, y, 0), V(-13, y + 2.5, 0), 0.55, steel));
  const tip = new THREE.Mesh(new THREE.SphereGeometry(1.3, 10, 8), hot); tip.position.set(-13.5, y + 2.7, 0); g.add(tip);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2c0 })); core.position.copy(tip.position); g.add(core);
  bike.g.add(g); tailTip = tip;
}
const tailV = new THREE.Vector3();
function tailGround() {
  if (!tailTip || run.air) return null;
  tailTip.getWorldPosition(tailV);
  const gy = groundY(tailV.x / S) * S;
  return tailV.y <= gy + 1.6 ? gy : null;
}
function sparkTick(dt) {
  if (!tailTip || state !== "play" || run.mode === "crashed") return;
  const v = run.v;
  if (v < 1.5) return;
  const gy = tailGround();
  if (gy === null) return;
  const rate = 40 + Math.min(70, v * 1.4);
  let n = rate * dt; if (Math.random() < n % 1) n++;
  for (let i = 0; i < Math.floor(n); i++) emit(tailV.x + (Math.random() - 0.5) * 3, gy + 0.5, tailV.z + (Math.random() - 0.5) * 3, { vx: -v * S * 0.12 - Math.random() * 90, vy: 20 + Math.random() * 120, life: 0.25 + Math.random() * 0.4, size: 3 + Math.random() * 4, color: [0xffe27a, 0xffb02e, 0xff6a1a, 0xffffff][(Math.random() * 4) | 0], grow: -0.5, g: 520 });
}
function sparkBurst(n) {
  const gy = tailGround();
  if (gy === null) return;
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, sp = 60 + Math.random() * 190; emit(tailV.x, gy + 0.5, tailV.z + (Math.random() - 0.5) * 6, { vx: Math.cos(a) * sp - 40, vy: Math.abs(Math.sin(a)) * sp * 0.6 + 30, life: 0.3 + Math.random() * 0.5, size: 3 + Math.random() * 5, color: [0xffe27a, 0xffb02e, 0xff6a1a, 0xffffff][(Math.random() * 4) | 0], grow: -0.5, g: 520 }); }
}
function setRide(id) {
  if (!RIDES[id]) return;
  rideId = id; store.set("ride", id);
  whip.remove(bike.g); bike.g.traverse((o) => o.geometry?.dispose());
  bike = buildRide(id); bike.g.position.x = -WB / 2; whip.add(bike.g); placeWhip(); placeTail();
  SEAT.copy(bike.seat); Object.assign(cur, basePose()); applyPose(monke, cur);
  if (monke) monke.root.rotation.y = bike.stand === "board" ? 0.3 : Math.PI / 2;
  if (rider.parent === tilt) rider.position.copy(SEAT);
  swapBike(run, upgrades()); rec?.mark("swap", upgrades());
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
const canvasTex = (w, h, draw, repeat) => { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d")); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
// Inferno ramps: charred steel with glowing cracks, a molten lip, flames along the slope (see the FX below)
const HOT_TOP = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g) => {
  g.fillStyle = "#2a1512"; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 26; i++) { g.strokeStyle = i % 3 ? "#ff5a1a" : "#ffb02e"; g.lineWidth = 1 + (i % 3); g.beginPath(); let x = Math.random() * 128, y = Math.random() * 128; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (Math.random() - 0.4) * 40; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
}, true) });
const HOT_SIDE = lam(0x2a1814, { emissive: 0x4a1400 }), HOT_LIP = new THREE.MeshBasicMaterial({ color: 0xff7a1a }), LAND_TOP = lam(0x2e2426), LAND_SIDE = lam(0x1c1416);
// Cloud Breaker ramps: dark blue steel with cyan grid lines and a glowing cyan lip; the landing slopes are frosted
const SKY_TOP = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g) => {
  g.fillStyle = "#101a3a"; g.fillRect(0, 0, 128, 128); g.strokeStyle = "#35d8ff"; g.lineWidth = 2;
  for (let i = 0; i <= 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); }
  g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 1; for (let i = 16; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke(); }
}, true) });
const SKY_CHEEK = canvasTex(128, 128, (g) => {
  g.fillStyle = "#16224a"; g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#1f3a8a"; for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 128); g.lineTo(i + 16, 128); g.lineTo(i + 144, 0); g.lineTo(i + 128, 0); g.fill(); }
  g.fillStyle = "#6ff3ff"; for (let x = 8; x < 128; x += 32) for (let y = 8; y < 128; y += 32) g.fillRect(x, y, 3, 3);
  g.strokeStyle = "#35d8ff"; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 125, 125);
}, true);
const SKY_SIDE = lam(0xffffff, { map: SKY_CHEEK, emissive: 0x0a1a4a }), SKY_LIP = new THREE.MeshBasicMaterial({ color: 0x6ff3ff }), SKYLAND_TOP = lam(0xc9dcff, { emissive: 0x3a5a9a }), SKYLAND_SIDE = lam(0x7f98d0, { emissive: 0x20346a });
function rampMesh(r, inf, sky) {
  const L = r.len * S, H = r.h * S, sh = new THREE.Shape();
  if (r.kind === "kick") { sh.moveTo(0, 0); sh.lineTo(L, H); sh.lineTo(L, 0); }
  else if (r.kind === "land") { sh.moveTo(0, 0); sh.lineTo(0, H); sh.lineTo(L, 0); }
  else { sh.moveTo(0, 0); sh.lineTo(L * 0.25, H); sh.lineTo(L, 0); }
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: DEPTH, bevelEnabled: false });
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 30, uv.getY(i) / 30);
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, sky ? (r.kind === "kick" ? [SKY_SIDE, SKY_TOP] : [SKYLAND_SIDE, SKYLAND_TOP]) : inf ? (r.kind === "kick" ? [HOT_SIDE, HOT_TOP] : [LAND_SIDE, LAND_TOP]) : [SIDE, WOOD]); g.add(m);
  if (r.kind === "kick") { const lip = box(1.6, 1, DEPTH, sky ? SKY_LIP : inf ? HOT_LIP : LIP); lip.position.set(L - 0.6, H + 0.2, DEPTH / 2); lip.rotation.z = Math.atan2(H, L); g.add(lip); }
  g.position.set(r.x * S, 0.02, -DEPTH / 2);
  return g;
}
// Boost strip (+5% as you roll onto it): a conveyor with yellow chevrons that flow forward
const CHEV = canvasTex(128, 64, (g) => {
  g.fillStyle = "#1c1822"; g.fillRect(0, 0, 128, 64); g.fillStyle = "#ffd23f";
  for (let x = 0; x < 128; x += 32) { g.beginPath(); g.moveTo(x + 4, 6); g.lineTo(x + 20, 32); g.lineTo(x + 4, 58); g.lineTo(x + 14, 58); g.lineTo(x + 30, 32); g.lineTo(x + 14, 6); g.fill(); }
}, true);
CHEV.repeat.set(PAD_LEN * S / 32, 1);
const PAD_TOP = new THREE.MeshBasicMaterial({ map: CHEV }), PAD_SIDE = lam(0x2a2430), PAD_EDGE = new THREE.MeshBasicMaterial({ color: 0xffd23f });
function padMesh(p) {
  const L = p.len * S, g = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(L, 1.2, DEPTH), [PAD_SIDE, PAD_SIDE, PAD_TOP, PAD_SIDE, PAD_SIDE, PAD_SIDE]); slab.position.set(L / 2, 0.6, 0); g.add(slab);
  for (const x of [0.6, L - 0.6]) { const e = box(1.2, 1.6, DEPTH, PAD_EDGE); e.position.set(x, 0.8, 0); g.add(e); }
  g.position.set(p.x * S, 0, 0);
  return g;
}
// Toxic pit: a glowing green pool across the whole road, hazard posts at both edges
const POOL = canvasTex(256, 128, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, "#9aff3a"); gr.addColorStop(1, "#2fa81c"); g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${200 + (i % 3) * 20},255,${70 + (i % 5) * 20},${0.25 + Math.random() * 0.35})`; g.beginPath(); g.ellipse(Math.random() * 256, Math.random() * 128, 4 + Math.random() * 16, 2 + Math.random() * 6, 0, 0, 7); g.fill(); }
}, true);
const POOL_MAT = new THREE.MeshBasicMaterial({ map: POOL }), HAZ = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g) => { g.fillStyle = "#ffd23f"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#15131a"; for (let i = -64; i < 128; i += 32) { g.beginPath(); g.moveTo(i, 64); g.lineTo(i + 16, 64); g.lineTo(i + 80, 0); g.lineTo(i + 64, 0); g.fill(); } }, true) });
function pitMesh(p) {
  const L = p.len * S, g = new THREE.Group(), W = 72;
  POOL.repeat.set(L / 128, 1);
  const pool = new THREE.Mesh(new THREE.BoxGeometry(L, 1, W), POOL_MAT); pool.position.set(L / 2, 0.3, -5); g.add(pool);
  for (const x of [0, L]) { const post = box(3, 7, W, HAZ); post.position.set(x, 3.5, -5); g.add(post); }
  g.position.set(p.x * S, 0, 0);
  return g;
}
function syncRamps(track) {
  track.dirty = false;
  rampGroup.traverse((o) => o.geometry?.dispose());
  rampGroup.clear();
  const inf = track.id === "inferno", sky = track.id === "clouds";
  if (track.pipe) rampGroup.add(buildPipe());
  else for (const r of track.ramps) rampGroup.add(rampMesh(r, inf, sky));
  for (const p of track.pads || []) rampGroup.add(padMesh(p));
  for (const p of track.pits || []) rampGroup.add(pitMesh(p));
  fireSpots.length = 0;
  if (sky) for (const r of track.ramps) if (r.kind === "kick") fireSpots.push({ x0: r.x * S, y0: 0, x1: (r.x + r.len) * S, y1: r.h * S, rate: 10, color: 0x6ff3ff });
  if (inf) {
    for (const r of track.ramps) if (r.kind === "kick") fireSpots.push({ x0: r.x * S, y0: 0, x1: (r.x + r.len) * S, y1: r.h * S, rate: 14, color: 0xff8a1a });
    for (const p of track.pits || []) { fireSpots.push({ x0: p.x * S, y0: 6, x1: p.x * S, y1: 14, rate: 6, color: 0xff6a1a }, { x0: (p.x + p.len) * S, y0: 6, x1: (p.x + p.len) * S, y1: 14, rate: 6, color: 0xff6a1a }, { x0: p.x * S, y0: 2, x1: (p.x + p.len) * S, y1: 2, rate: Math.min(18, p.len * 0.3), color: 0x7dff3a, bubble: true }); }
  }
}

// ── Particles: flames, toxic bubbles, boost sparks, splashes (additive sprites, one shared pool) ──
const fireSpots = [];
const fxTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.4, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
const fxPool = [];
for (let i = 0; i < 420; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sp.visible = false; scene.add(sp); fxPool.push({ sp, life: 0 }); }
let fxAt = 0;
function emit(x, y, z, o) {
  const p = fxPool[fxAt++ % fxPool.length]; p.life = p.max = o.life; p.vx = o.vx; p.vy = o.vy; p.size = o.size; p.grow = o.grow ?? -0.5; p.g = o.g;
  p.sp.visible = true; p.sp.position.set(x, y, z); p.sp.material.color.setHex(o.color); p.sp.scale.setScalar(o.size);
}
function burst(x, y, color, n, speed = 120, size = 12) { for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.7); emit(x, y, (Math.random() - 0.5) * 30, { vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v + 30, life: 0.5 + Math.random() * 0.5, size: size * (0.6 + Math.random()), color, grow: -0.6 }); } }
function stepFx(dt, cx) {
  for (const f of fireSpots) {
    if (Math.abs((f.x0 + f.x1) / 2 - cx) > 700 && Math.abs(f.x0 - cx) > 700) continue;
    let n = f.rate * dt; if (Math.random() < n % 1) n++;
    for (let i = 0; i < Math.floor(n); i++) {
      const t = Math.random(), z = (Math.random() - 0.5) * 50;
      if (f.bubble) emit(f.x0 + (f.x1 - f.x0) * t, 2, z - 5, { vx: 0, vy: 14 + Math.random() * 20, life: 0.6 + Math.random() * 0.5, size: 5 + Math.random() * 6, color: f.color, grow: 0.4 });
      else emit(f.x0 + (f.x1 - f.x0) * t, f.y0 + (f.y1 - f.y0) * t + 2, z, { vx: (Math.random() - 0.5) * 10, vy: 30 + Math.random() * 40, life: 0.45 + Math.random() * 0.45, size: 12 + Math.random() * 14, color: Math.random() < 0.3 ? 0xffd23f : f.color });
    }
  }
  for (const p of fxPool) {
    if (p.life <= 0) continue;
    p.life -= dt; if (p.life <= 0) { p.sp.visible = false; continue; }
    const k = p.life / p.max;
    p.sp.position.x += p.vx * dt; p.sp.position.y += p.vy * dt; p.vy -= (p.g ?? (p.grow < 0 ? -8 : 0)) * dt;
    p.sp.scale.setScalar(Math.max(1, p.size * (1 + p.grow * (1 - k)))); p.sp.material.opacity = Math.min(1, k * 1.6);
  }
  const t = performance.now() / 1000;
  CHEV.offset.x = -(t * 1.6) % 1; POOL.offset.x = (t * 0.03) % 1;
}

// ── Police car (Police Chase map): white patrol car with a flashing red/blue light bar, drives up behind you ──
const copGroup = new THREE.Group(); copGroup.visible = false; scene.add(copGroup);
const copRed = new THREE.MeshBasicMaterial({ color: 0xff2a2a }), copBlue = new THREE.MeshBasicMaterial({ color: 0x2a5aff });
{
  const white = lam(0xf2f2f2), black = lam(0x15151c), glass = lam(0x203040), tyre = lam(0x111114), amber = new THREE.MeshBasicMaterial({ color: 0xfff2a8 });
  const body = box(74, 13, 30, white); body.position.set(0, 11, 0); copGroup.add(body);
  const hood = box(20, 4, 30, black); hood.position.set(24, 17.6, 0); copGroup.add(hood);
  const stripe = box(74, 4, 30.4, black); stripe.position.set(0, 9, 0); copGroup.add(stripe);
  const cab = box(32, 11, 26, white); cab.position.set(-6, 22, 0); copGroup.add(cab);
  const win = box(33, 6, 26.6, glass); win.position.set(-6, 23, 0); copGroup.add(win);
  for (const [x, z] of [[22, 15.5], [22, -15.5], [-22, 15.5], [-22, -15.5]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 5, 14), tyre); w.rotation.x = Math.PI / 2; w.position.set(x, 6, z); copGroup.add(w); }
  const lr = box(5, 3, 11, copRed); lr.position.set(-6, 29, -6.5); copGroup.add(lr);
  const lb = box(5, 3, 11, copBlue); lb.position.set(-6, 29, 6.5); copGroup.add(lb);
  for (const z of [-10, 10]) { const hl = box(1.5, 3, 5, amber); hl.position.set(37.2, 12, z); copGroup.add(hl); }
  copGroup.userData = { lr, lb };
}
const copHud = $("cop"), copGapEl = $("copGap"), copBar = $("copBar"), copFlash = $("copFlash");
function siren(level) { music.siren(level); }
function updateCop(dt) {
  const c = run.cop, chase = track.gen?.chase && c && state === "play" && run.mode !== "crashed" || (track.gen?.chase && c && state === "dead" && fall?.info?.kind === "busted");
  copGroup.visible = !!chase; copHud.hidden = !(track.gen?.chase && c && (state === "play" || state === "paused")); 
  if (!chase) { copFlash.classList.remove("on"); copHud.classList.remove("hot"); if (!(track.gen?.chase && c)) siren(0); else if (state !== "play") siren(0); return; }
  const gap = Math.max(0, run.copGap ?? 70), near = Math.max(0, Math.min(1, 1 - gap / 90));
  copGroup.position.set(c.x * S, heightAt(track, c.x) * S, -8);
  copGroup.rotation.z = groundAngle(track, c.x);
  const t = performance.now() / 1000, on = Math.sin(t * 14) > 0;
  copGroup.userData.lr.visible = on; copGroup.userData.lb.visible = !on;
  copGapEl.textContent = Math.round(gap); copBar.style.width = Math.round(100 * Math.min(1, gap / COP.escape)) + "%";
  copBar.style.background = gap < 25 ? "#ff4d4d" : gap < 60 ? "#ffd23f" : "#5dd35d";
  copHud.classList.toggle("hot", gap < 30); copFlash.classList.toggle("on", gap < 45);
  siren(state === "play" ? near : 0);
}

// ── Burnout smoke ──
const smokeTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), gr = g.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, "rgba(235,235,240,0.9)"); gr.addColorStop(1, "rgba(235,235,240,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const puffs = [];
for (let i = 0; i < 26; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false })); s.visible = false; scene.add(s); puffs.push({ s, life: 0 }); }
let puffAt = 0;
function puff(x, y) { const p = puffs[puffAt++ % puffs.length]; p.life = 1; p.s.visible = true; p.s.position.set(x, y, 4); p.vx = -10 - Math.random() * 15; p.vy = 8 + Math.random() * 10; }
function stepPuffs(dt) { for (const p of puffs) { if (p.life <= 0) continue; p.life -= dt * 0.9; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; const k = 1 - p.life; p.s.scale.setScalar(6 + k * 26); p.s.material.opacity = Math.max(0, p.life) * 0.8; if (p.life <= 0) p.s.visible = false; } }

// ── Input ──
const keys = { gas: 0, brake: 0, back: 0, fwd: 0, pop: 0, whip: 0, bar: 0, tricks: {} };
// Arrows drive; the left hand (A S D W Z X C E) does the tricks, so WASD no longer drives.
const KEYMAP = { ArrowRight: "gas", ArrowLeft: "brake", ArrowUp: "back", ArrowDown: "fwd", Space: "pop", KeyT: "whip" };
const TRICK_CODES = new Set(Object.values(TRICK_BINDS).flat(2)), down = new Set(), kbTrick = {};
function syncTricks() { for (const id in TRICK_BINDS) { const on = trickOn(id, down) ? 1 : 0; if (on !== (kbTrick[id] || 0)) { kbTrick[id] = on; keys.tricks[id] = on; } } }
addEventListener("keydown", (e) => {
  // a button clicked with the mouse keeps focus, and Enter/Space would press it as well (pausing the
  // new run right after Enter restarted it): the keyboard drives the game, never a focused button
  if ((e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") && document.activeElement?.tagName === "BUTTON") { e.preventDefault(); document.activeElement.blur(); }
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 1; e.preventDefault(); }
  if (TRICK_CODES.has(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) { down.add(e.code); syncTricks(); e.preventDefault(); }
  if (e.repeat) return;
  if (e.code === "KeyP" || e.code === "Escape") togglePause();
  if (e.code === "KeyN" && state === "play" && mode === "training") nextLesson(true);
  if ((e.code === "Enter" || e.code === "NumpadEnter" || e.code === "KeyR") && state === "dead") { e.preventDefault(); restart(); }
  else if (e.code === "Enter" || e.code === "NumpadEnter") menuEnter();
});
// Enter on the other cards: the main button (resume, ride from the shop, the picked map)
function menuEnter() {
  if (state === "dead") restart();
  else if (state === "paused") togglePause();
  else if (state === "shop") $("ride")?.click();
  else if (state === "title") $("msg").querySelector(".map.on")?.click();
}
addEventListener("keyup", (e) => {
  if (KEYMAP[e.code]) { keys[KEYMAP[e.code]] = 0; e.preventDefault(); }
  if (TRICK_CODES.has(e.code)) { down.delete(e.code); syncTricks(); e.preventDefault(); }
});
addEventListener("blur", () => { down.clear(); for (const id in kbTrick) kbTrick[id] = 0; for (const k in keys) if (k !== "tricks") keys[k] = 0; keys.tricks = {}; });
// Phones, the Seeker and tablets get the on-screen pad. "coarse" covers most; a browser that reports a mouse but
// has a touch screen gets it on the first touch.
if (matchMedia("(pointer: coarse)").matches || matchMedia("(any-pointer: coarse)").matches && !matchMedia("(hover: hover)").matches) document.body.classList.add("touch");
else addEventListener("touchstart", () => document.body.classList.add("touch"), { once: true, passive: true });
// Phone buttons: every finger on the pad is tracked and each button is on while a finger is over it
// (a little past its edge too), so a thumb can slide GAS → BRAKE or LEAN BACK → LEAN FWD.
{
  const padBtns = [];
  for (const [id, k] of [["tGas", "gas"], ["tBrake", "brake"], ["tBack", "back"], ["tFwd", "fwd"], ["tPop", "pop"], ["tWhip", "whip"]]) padBtns.push([$(id), (v) => (keys[k] = v)]);
  const row = $("tricks");
  for (const [id, t] of Object.entries(TRICKS)) {
    const b = document.createElement("button"); b.textContent = t.name.replace("Banana ", ""); b.dataset.tier = t.tier; row.appendChild(b);
    padBtns.push([b, (v) => (keys.tricks[id] = v)]);
  }
  const fingers = new Map(), SLOP = 10;
  const sync = () => {
    const pts = [...fingers.values()];
    for (const [b, set] of padBtns) {
      let on = false;
      if (!b.hidden && pts.length) { const r = b.getBoundingClientRect(); on = pts.some((p) => p.x >= r.left - SLOP && p.x <= r.right + SLOP && p.y >= r.top - SLOP && p.y <= r.bottom + SLOP); }
      if (on !== b.classList.contains("on")) { b.classList.toggle("on", on); set(on ? 1 : 0); }
    }
  };
  addEventListener("pointerdown", (e) => { if (!e.target.closest?.("#pad button, #tricks button")) return; e.preventDefault(); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); sync(); }, { passive: false });
  addEventListener("pointermove", (e) => { if (!fingers.has(e.pointerId)) return; e.preventDefault(); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); sync(); }, { passive: false });
  const lift = (e) => { if (fingers.delete(e.pointerId)) sync(); };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  addEventListener("blur", () => { fingers.clear(); sync(); });
  for (const [b] of padBtns) b.addEventListener("contextmenu", (e) => e.preventDefault());
}

// Controllers (2026-12-28, PlaySolana PSG1 — a touch screen with built-in controls; also any
// standard pad on a computer). Same jobs as the keyboard: stick or D-pad = the arrows (→ gas, ← brake,
// ↑ lean back, ↓ lean forward), R / L = gas / brake (the PSG1 has no triggers), A = pop (Space; on a
// card it's Enter), B = tailwhip (T), X = Hand Drag (R), Y = Feet Back (Y), Start = pause / Enter.
// A value is written into keys only when it changes, so keyboard, touch and pad never fight. The
// first pad input hides the touch buttons; a touch or a key brings them back.
let padMode = false;
const padWas = {}, padHeld = new Set();
function setPadMode(on) { if (on === padMode) return; padMode = on; document.body.classList.toggle("pad", on); }
addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.pointerType === "mouse") setPadMode(false); }, { capture: true });
addEventListener("keydown", () => setPadMode(false), { capture: true });
function pollPad() {
  const gp = Array.from(navigator.getGamepads?.() ?? []).find((g) => g && g.connected);
  if (!gp) return;
  const b = (i) => !!gp.buttons[i]?.pressed, ax = (i) => gp.axes[i] || 0;
  if (gp.buttons.some((x) => x.pressed) || gp.axes.some((v) => Math.abs(v) > 0.5)) setPadMode(true);
  if (!padMode) return;
  const tapped = (i) => b(i) && !padHeld.has(i);
  const menu = state !== "play";
  const want = {
    gas: b(15) || b(5) || ax(0) > 0.5, brake: b(14) || b(4) || ax(0) < -0.5,
    back: b(12) || ax(1) < -0.5, fwd: b(13) || ax(1) > 0.5,
    pop: !menu && b(0), whip: !menu && b(1),
  };
  for (const k in want) { const v = want[k] ? 1 : 0; if (padWas[k] !== v) { padWas[k] = v; keys[k] = v; } }
  for (const [id, i] of [["handdrag", 2], ["feetend", 3]]) { const v = !menu && b(i) ? 1 : 0; if (padWas[id] !== v) { padWas[id] = v; keys.tricks[id] = v; } }
  if (tapped(9)) { if (state === "play" || state === "paused") togglePause(); else menuEnter(); }
  else if (tapped(0) && menu) menuEnter();
  if (tapped(0) || tapped(9)) kickMusic();
  padHeld.clear(); gp.buttons.forEach((x, i) => { if (x.pressed) padHeld.add(i); });
}

// Tilt to lean (phones): turn the phone like a steering wheel. Left side down = lean back, right side
// down = lean forward. Gravity's direction across the screen gives the angle; it is measured from how
// the phone was held when the run started (or when tilt was switched on), so any grip works, portrait
// or landscape, and a platform that reports gravity upside down still turns the same way.
const tiltCtl = { on: false, zero: null, a: 0, seen: false };
const TILT_DEAD = 5 * Math.PI / 180, TILT_FULL = 22 * Math.PI / 180;
function onMotion(e) {
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null || Math.hypot(g.x, g.y) < 2.5) return;   // lying flat: no steering angle
  tiltCtl.seen = true;
  const ang = Math.atan2(g.x, g.y);
  if (tiltCtl.zero == null) tiltCtl.zero = ang;
  const d = Math.atan2(Math.sin(ang - tiltCtl.zero), Math.cos(ang - tiltCtl.zero));
  tiltCtl.a += (d - tiltCtl.a) * 0.45;
  const ind = $("tiltInd"); if (ind) ind.style.setProperty("--t", `${(-tiltCtl.a * 180 / Math.PI).toFixed(1)}deg`);
}
const recenterTilt = () => { tiltCtl.zero = null; tiltCtl.a = 0; };
addEventListener("orientationchange", recenterTilt);
screen.orientation?.addEventListener?.("change", recenterTilt);
async function setTilt(on) {
  if (on) {
    try { if (typeof DeviceMotionEvent?.requestPermission === "function" && (await DeviceMotionEvent.requestPermission()) !== "granted") on = false; } catch { on = false; }
  }
  tiltCtl.on = on; store.set("tilt", on); recenterTilt();
  document.body.classList.toggle("tilt", on);
  removeEventListener("devicemotion", onMotion);
  if (on) {
    addEventListener("devicemotion", onMotion);
    tiltCtl.seen = false;
    setTimeout(() => { if (tiltCtl.on && !tiltCtl.seen) { setTilt(false); say("No tilt sensor here, use the LEAN buttons!"); } }, 2500);
  }
  return on;
}
/** The keys the game reads: buttons and keyboard, with tilt added to lean when it's on. */
function controls() {
  if (!tiltCtl.on) return keys;
  const t = tiltCtl.a, amt = (x) => Math.max(0, Math.min(1, (x - TILT_DEAD) / (TILT_FULL - TILT_DEAD)));
  return { ...keys, back: Math.max(keys.back, amt(t)), fwd: Math.max(keys.fwd, amt(-t)) };
}
const tiltBtnHtml = () => (document.body.classList.contains("touch") ? `<button id="tiltTog" class="tiltTog">📱 Tilt to lean: <b>${tiltCtl.on ? "ON" : "OFF"}</b></button>` : "");
function wireTiltBtn() {
  const b = $("tiltTog"); if (!b) return;
  b.onclick = async () => { const on = await setTilt(!tiltCtl.on); b.innerHTML = `📱 Tilt to lean: <b>${on ? "ON" : "OFF"}</b>`; };
}
if (store.get("tilt", false) && document.body.classList.contains("touch") && typeof DeviceMotionEvent?.requestPermission !== "function") setTilt(true);

// ── Game state ──
// #4151 (stunt-4151.js): private test only for now. A run with him in it is recorded and ridden again at the end.
const HUNTING = testing(params);
let huntSaid = "", rec = null, hanger = null, deal = null, sent = false;
const newReferee = () => referee({ game: "stunt", gid: gid(), k: params.get("k") ?? "", every: params.get("monke") === "1", store, pass: inFrame() ? askPass : null });
let gotPass = null, guestWhy = null;
/** Inside the app or website: the holder's games pass, for the referee only. */
function askPass() { return new Promise((r) => { gotPass = r; post({ event: "pass" }); }); }
let fair = null;
if (HUNTING) buildToonFor(WANTED, { lod: 0.7 }).then((m) => { if (m) hanger = buildHanger(scene, m); }).catch((e) => console.warn("[stunt] 4151", e));
let mode = "level";          // level | training
let track = makeTrack(MAPS[mapId].ramps);
const upgrades = () => ({ ...store.get("upg", {}), ride: rideId });
setPaint(store.get("paint", "banana"));
let run = createRun(track, upgrades()), state = "title", acc = 0, last = performance.now();
let lesson = store.get("lesson", 0), lessonRamps = null;
let fall = null;             // the crash animation
let wheelSpin = 0, camX = 0, camY = 40, lean = 0;

// Every map has its own bests (boulevard keeps the old "level1" key).
// One high score for every map and kind (Ashman, 2026-12-17), Inferno keeps its own. The old per-map scores count too.
const isInferno = () => !!MAPS[mapId]?.locked;   // Inferno, Cloud Breaker and Red Sky Pipe share one best and one board
const bestKey = () => (isInferno() ? "inferno" : "level1");
const boardKey = () => (isInferno() ? "inferno" : "boulevard");
function bestOf(id = bestKey()) {
  if (id !== "level1") return store.get("best:" + id, 0);
  return Math.max(0, ...Object.keys(MAPS).filter((k) => k !== "inferno").map((k) => store.get("best:" + (k === "boulevard" ? "level1" : k), 0)), store.get("best:ramps", 0), store.get("best:police", 0));
}
function newTrack() {
  return mode === "level" ? makeTrack(MAPS[mapId].locked || kindId === "classic" ? MAPS[mapId].ramps : KINDS[kindId].gen) : trainingTrack();
}
function restart() {
  leaveRun(); track = newTrack(); rec = null; deal = null; sent = false;
  if (HUNTING && mode === "level") {
    const map = MAPS[mapId].locked || kindId === "classic" ? MAPS[mapId].ramps : KINDS[kindId].gen;
    deal = (fair ??= newReferee()).take(); if (deal) track = makeTrack(map, deal.seed);
    const hunt = deal ? (deal.nth ? { nth: deal.nth } : null) : params.get("monke") === "1" ? dealTest() : null;
    if (hunt) track.hunt = hunt;
    rec = recorder({ map, seed: track.seed, hunt: track.hunt, upgrades: upgrades() });
  }
  run = createRun(track, upgrades()); fall = null; paid = false; clearDebris();
  syncRamps(track); lessonRamps = null;
  tilt.position.set(0, 0, 0); tilt.rotation.set(0, 0, 0); whip.rotation.set(0, 0, 0);
  if (rider.parent !== tilt) tilt.add(rider);
  rider.position.copy(SEAT); rider.rotation.set(0, 0, 0);
  Object.assign(cur, basePose()); applyPose(monke, cur);
  $("msg").hidden = true; state = "play"; camX = track.pipe ? (PIPE.W * S) / 2 : 0; camY = track.pipe ? 85 : 40; faceYaw = 0; recenterTilt();
  if (mode === "training") showLesson(); else $("lesson").hidden = true;
  $("progress").hidden = true;
  updateHud(); drawBoard();
}
function start(m, map) {
  mode = m; store.set("n", n);
  if (map && MAPS[map]) { mapId = map; if (!MAPS[map].holiday) store.set("map", map); }
  setWorld(mode === "training" ? "boulevard" : mapId);
  restart(); if (mode === "level") loadWorld();
}
function togglePause() {
  if (state === "play") {
    state = "paused";
    showCard(`<h1>Paused</h1><div class="sub">Take a banana break. The street never ends — a run only stops when you crash.</div><button class="go" id="resume">RESUME</button><div class="acts"><button id="mainMenu">🏠 Main menu (change map)</button><button id="bailOut">💥 Crash out (end run)</button></div>${tiltBtnHtml()}`);
    $("resume").onclick = togglePause; $("bailOut").onclick = crashOut; $("mainMenu").onclick = toMainMenu; wireTiltBtn();
  } else if (state === "paused") { $("msg").hidden = true; state = "play"; last = performance.now(); recenterTilt(); }
}
$("pause").onclick = () => togglePause();
// Lowfi music (Ashman): starts with the first tap or key, 🎵 button toggles it, the choice is remembered.
const music = createMusic(), musicBtn = $("musicBtn");
const syncMusicBtn = () => { musicBtn.textContent = music.on ? "🎵" : "🔇"; musicBtn.setAttribute("aria-pressed", String(music.on)); };
const wantMusic = () => store.get("music", true);
const kickMusic = () => { if (wantMusic() && !music.on) { music.start(); syncMusicBtn(); } };
addEventListener("pointerdown", kickMusic); addEventListener("keydown", kickMusic);
musicBtn.onclick = (e) => { e.stopPropagation(); if (music.on) { music.stop(); store.set("music", false); } else { store.set("music", true); music.start(); } syncMusicBtn(); };
syncMusicBtn();
// Pause → Main menu: ends the run (points and cash are paid like any run), then back to the map list.
function toMainMenu() {
  if (mode === "level") payRun();
  leaveRun(); fall = null; clearDebris(); copGroup.visible = false; siren(0);
  titleCard();
}
function crashOut() {
  $("msg").hidden = true; state = "play"; last = performance.now();
  if (run.mode !== "crashed") { rec?.mark("bail"); bail(run); onEvents(); }
}
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "play") togglePause(); });

function toast(text) {
  document.querySelectorAll(".toast").forEach((o) => o.remove());
  const t = document.createElement("div"); t.className = "toast"; t.textContent = text;
  document.body.appendChild(t); setTimeout(() => t.remove(), 1600);
}
// Inferno is for Storm Kong and Ultra Ape riders: switch to one you own (Ultra first), or send you to the shop.
function enterMap(id) {
  if (needName()) return nameCard(() => enterMap(id));
  const M = MAPS[id];
  if (M.locked && !M.locked.includes(rideId)) {
    const mine = [...M.locked].reverse().find((r) => owned(r));
    if (!mine) { toast("🔒 Inferno levels need a Storm Kong, Ultra Ape, Big Banana, Magma Deck or Hellfire Kick"); shopTab = "rides"; shopCard(false); return; }
    setRide(mine); toast(`🔥 Riding the ${RIDES[mine].name}`);
  }
  start("level", id);
}
function showCard(html, cls = "") { const m = $("msg"); m.innerHTML = `<div class="card ${cls}">${html}</div>`; m.hidden = false; fitCard(); }
/** Shrinks a menu that is taller than the screen, down to a readable limit; past that it scrolls. */
function fitCard() {
  const m = $("msg"), c = m.firstElementChild; if (!c || m.hidden) return;
  c.style.zoom = c.style.width = c.style.maxHeight = "";
  if (c.scrollHeight <= c.clientHeight + 1) return;
  const pad = getComputedStyle(m), w = c.offsetWidth, h = m.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom) - 6;
  for (let z = 0.96; z >= 0.75; z -= 0.04) {
    c.style.zoom = z; c.style.width = `${w / z}px`; c.style.maxHeight = `${h / z}px`;
    if (c.scrollHeight <= c.clientHeight + 1) return;
  }
  c.style.zoom = c.style.width = c.style.maxHeight = "";
}
addEventListener("resize", fitCard); document.fonts?.ready.then(fitCard);
function titleCard() {
  state = "title"; shopFromRun = false;
  const trained = store.get("trained", false), b1 = bestOf();
  const mapBtn = (id) => `<button class="map${MAPS[id].holiday ? " holi" : ""}${MAPS[id].locked ? " hot " + id : ""}${id === mapId ? " on" : ""}" data-map="${id}"><b>${MAPS[id].emoji} ${esc(MAPS[id].name)}${MAPS[id].locked && mapLocked(id) ? " 🔒" : ""}</b><span>${MAPS[id].holiday ? `Holiday map · ${esc(MAPS[id].holiday)}!` : MAPS[id].locked ? `${esc(MAPS[id].blurb)} · 🔥 Inferno rides only` : esc(MAPS[id].blurb)}</span></button>`;
  showCard(`<h1>Stunt<em>Monke</em></h1>
    <div class="talk">${bustImg(n, 'alt=""')}<p>I'm Monke #${n}. Pick a map and don't flip me! (Unless it's on purpose.)</p></div>
    <div class="shopHead">PICK A MAP</div>
    <div class="maps">${holiday ? mapBtn(holiday) : ""}${MAIN_MAPS.map(mapBtn).join("")}</div>
    <div class="shopHead">🔥 INFERNO LEVELS · Storm Kong, Ultra Ape, Big Banana, Magma Deck, Hellfire Kick</div>
    <div class="maps inferno">${INFERNO_MAPS.map(mapBtn).join("")}</div>
    <div class="shopHead">🎯 KIND OF RIDE · then tap a map</div>
    <div class="kinds">${Object.entries(KINDS).map(([id, k]) => `<button class="kind${id === kindId ? " on" : ""}" data-kind="${id}"><b>${k.emoji} ${esc(k.name)}</b><span>${esc(k.blurb)}</span></button>`).join("")}</div>
    <div class="acts"><button id="goTrain">🎓 Training ${trained ? "✓" : ""}</button><button id="goShop">🛍️ Shop</button><button id="goBoard">🏆 Leaderboard</button>${tiltBtnHtml()}</div>
    <div class="note">Riding: <b>${esc(RIDES[rideId].name)}</b> · ${RIDES[rideId].mph} mph · ${fmt$(money())}${b1 ? ` · best 🍌 ${b1.toLocaleString()}` : ""}<br>The street never ends: ride until you crash.</div>
    <details><summary>Controls</summary><ul>
      <li><kbd>→</kbd> Gas &nbsp; <kbd>←</kbd> Brake &nbsp; <kbd>↑</kbd><kbd>↓</kbd> Lean / flip</li>
      <li><kbd>Space</kbd> Pop a wheelie &nbsp; <kbd>↓</kbd>+<kbd>Space</kbd> Bunny hop</li>
      <li>Tricks (hold): <kbd>R</kbd> Hand Drag &nbsp; <kbd>Y</kbd> Feet Back (feet on the very end of the bike)</li>
      <li><kbd>T</kbd> Tailwhip (in the air; a kickflip on the skateboard) &nbsp; <kbd>P</kbd> Pause</li>
      <li>🎮 Controller: stick / D-pad drive &amp; lean · <kbd>R</kbd><kbd>L</kbd> gas / brake · <kbd>A</kbd> pop · <kbd>B</kbd> tailwhip · <kbd>X</kbd> Hand Drag · <kbd>Y</kbd> Feet Back · <kbd>Start</kbd> pause</li>
    </ul></details>`, "title");
  $("msg").querySelectorAll("[data-map]").forEach((b) => (b.onclick = () => enterMap(b.dataset.map)));
  $("msg").querySelectorAll("[data-kind]").forEach((b) => (b.onclick = () => { kindId = b.dataset.kind; store.set("kind", kindId); $("msg").querySelectorAll("[data-kind]").forEach((o) => o.classList.toggle("on", o === b)); }));
  $("goTrain").onclick = () => start("training");
  $("goShop").onclick = () => shopCard(); $("goBoard").onclick = () => leaderboardCard(); wireTiltBtn();
  drawBoard();
}

// ── Banana Cash (pretend game money, kept in this browser only — never real money), shop, bests board ──
let paid = false;
let hostReplied = false;
const worlds = {}, worldNow = () => worlds[boardKey()] || null;
const money = () => store.get("money", 0);
const fmt$ = (v) => "💵 " + Math.round(v).toLocaleString();
function payRun() {
  if (paid) return null;
  paid = true;
  const earned = moneyFor(run.pts);
  store.set("money", money() + earned);
  const out = { earned, bestPts: false, bestMoney: false };
  if (mode === "level") {
    if (run.pts > bestOf()) { store.set("best:" + bestKey(), run.pts); out.bestPts = true; }
    if (earned > store.get("bestMoney", 0)) { store.set("bestMoney", earned); out.bestMoney = true; }
    if (HUNTING) return drawBoard(), out;   // test runs never go on a board
    if (run.pts > 0) post({ event: "run", v: STUNT_VERSION, pts: run.pts, money: earned, secs: Math.round(run.t * 10) / 10, dist: Math.round(run.dist * 10) / 10, n, map: boardKey(), ride: rideId });
    if (run.pts > 0) guestPost(run.pts, earned, run.t, run.dist);
  }
  drawBoard();
  return out;
}
// ── Leaderboards (Ashman, 2026-12-17): HOLDERS (Saga Monke holders, signed in by the app or website) and NON-HOLDERS
// (everyone else, under a name they choose, asked before their first ride). Records never reset. ──
const inFrame = () => !!window.ReactNativeWebView || parent !== window;
const isHolder = () => params.get("h") === "1" || store.get("holder", false);
const myName = () => store.get("tname", "");
const needName = () => !isHolder() && !myName();
function gid() { let g = store.get("gid", ""); if (!g) { g = (crypto.randomUUID?.() ?? String(Math.random()).slice(2) + Date.now().toString(36) + "xxxxxxxx"); store.set("gid", g); } return g; }
async function sendGuest(pts, cash, secs, dist) {
  const r = await fetch("/api/stunt/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ gid: gid(), name: myName(), v: STUNT_VERSION, pts, money: cash, secs: Math.round(secs * 10) / 10, dist: Math.round(dist * 10) / 10, map: boardKey(), ride: rideId }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
// A holder's run is answered by the app/website within a moment; with no answer the run goes up as a tester's.
function guestPost(pts, cash, secs, dist) {
  if (params.get("h") === "1") return;   // the app says this player is a holder: its own sign-in posts the run
  const go = async () => {
    if (hostReplied || store.get("holder", false) || !myName()) return;
    try {
      const { status, body } = await sendGuest(pts, cash, secs, dist);
      if (status === 409) { toast("That name is taken, pick another"); store.set("tname", ""); nameCard(() => titleCard()); return; }
      if (body.ok && body.world) onReply({ type: "stuntRun", map: boardKey(), world: body.world, guest: true });
      if (body.ok && body.rank) toast(`🏆 Non-Holders board: #${body.rank}`);
    } catch {}
  };
  hostReplied = false;
  if (inFrame()) setTimeout(go, 4000); else go();
}
function nameCard(then, msg = "") {
  state = "title";
  showCard(`<h1>Pick a <em>name</em></h1>
    <p class="sub">You're not a Saga Monke holder, so you ride the <b>Non-Holders</b> leaderboard. Pick the name that shows there. 2 to 16 letters or numbers.${msg ? `<br><b>${esc(msg)}</b>` : ""}</p>
    <input id="nameIn" class="nameIn" maxlength="16" autocomplete="off" spellcheck="false" placeholder="Your name" value="${esc(myName())}">
    <button class="go" id="nameGo">✅ That's me</button>`);
  const inp = $("nameIn"), go = () => {
    const v = inp.value.replace(/\s+/g, " ").trim();
    if (v.length < 2 || v.length > 16 || !/^[\p{L}\p{N} _.\-]+$/u.test(v) || /monke\s*#?\s*\d/i.test(v)) { nameCard(then, "Use 2 to 16 letters or numbers, and no Monke numbers."); return; }
    const old = myName(); store.set("tname", v);
    if (old && old !== v) sendGuest(0, 0, 0, 0).then(({ status }) => { if (status === 409) { store.set("tname", old); toast("That name is taken"); } }).catch(() => {});
    then();
  };
  $("nameGo").onclick = go; inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") go(); }; setTimeout(() => inp.focus(), 50);
}
let lbTab = "holders";
async function leaderboardCard(tab = lbTab) {
  lbTab = tab; state = "title";
  const board = boardKey();
  showCard(`<h1>🏆 <em>Leaderboard</em></h1><div class="tabs"><button data-lb="holders" class="${tab === "holders" ? "on" : ""}">🐵 Holders</button><button data-lb="testers" class="${tab === "testers" ? "on" : ""}">🙈 Non-Holders</button></div>
    <div class="shopHead">${board === "inferno" ? "INFERNO LEVELS" : "ALL MAPS"} · best run per player · never resets</div><div id="lbList" class="lb"><p class="sub">Loading…</p></div>
    <div class="acts">${!isHolder() ? `<button id="lbName">✏️ Change name</button>` : ""}<button id="lbBack">← Back</button></div>`);
  $("msg").querySelectorAll("[data-lb]").forEach((b) => (b.onclick = () => leaderboardCard(b.dataset.lb)));
  $("lbBack").onclick = () => titleCard();
  if ($("lbName")) $("lbName").onclick = () => nameCard(() => leaderboardCard(tab));
  try {
    const d = await (await fetch("/api/stunt/leaderboard?map=" + board)).json(), rows = d[tab] || [], el = $("lbList"); if (!el) return;
    const mine = (r) => tab === (isHolder() ? "holders" : "testers") && (isHolder() ? !!r.n && r.n === n : r.name === myName());
    el.innerHTML = rows.length ? rows.map((r) => `<div class="${mine(r) ? "me" : ""}"><b>${r.rank <= 3 ? ["🥇", "🥈", "🥉"][r.rank - 1] : "#" + r.rank}</b><span>${esc(r.name)}</span><i>🍌 ${r.pts.toLocaleString()}</i></div>`).join("") : `<p class="sub">${tab === "holders" ? "No holders have posted a run yet. Be the first!" : "No non-holders have posted a run yet. Be the first!"}</p>`;
  } catch { const el = $("lbList"); if (el) el.innerHTML = `<p class="sub">Couldn't load the leaderboard. Try again in a moment.</p>`; }
}
function post(m) {
  const s = JSON.stringify({ type: "stunt", ...m });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (parent !== window) parent.postMessage(s, location.origin);
}
function onReply(raw) {
  let d; try { d = typeof raw === "string" ? JSON.parse(raw) : raw; } catch { return; }
  const rec = (r) => (r && Number.isFinite(r.v) && typeof r.name === "string" ? { v: r.v, name: r.name.slice(0, 40) } : null);
  if (d?.type === "gamesPass") { if (typeof d.why === "string") guestWhy = d.why.slice(0, 40); gotPass?.(d.pass); gotPass = null; return; }
  if (d?.type === "stuntRun" && d.world) { hostReplied = true; store.set("holder", true); worlds[typeof d.map === "string" ? d.map : "boulevard"] = { pts: rec(d.world.pts), money: rec(d.world.money) }; drawBoard(); }
}
const onHost = (e) => { if (window.ReactNativeWebView || e.origin === location.origin) onReply(e.data); };
addEventListener("message", onHost);
document.addEventListener("message", onHost); // Android WebView
async function loadWorld() {
  const map = boardKey(); try { const r = await fetch("/api/stunt/board?map=" + map); if (r.ok) onReply({ type: "stuntRun", map, world: (await r.json()).world }); } catch {}
}
function drawBoard() {
  const el = $("board"); if (!el) return;
  const W = worldNow(), wp = W?.pts, wm = W?.money;
  el.innerHTML = `<b>🏆 ${isInferno() ? "Inferno levels" : "Best runs · all maps"}</b>
    <div><span>Your best run</span><i>🍌 ${bestOf().toLocaleString()}</i></div>
    <div><span>Your Banana Cash</span><i>${fmt$(money())}</i></div>
    <div><span>World best run</span><i>🍌 ${wp ? wp.v.toLocaleString() : "—"}</i></div>${wp ? `<small>${esc(wp.name)}</small>` : ""}
    <div><span>World best Cash</span><i>${wm ? fmt$(wm.v) : "—"}</i></div>${wm ? `<small>${esc(wm.name)}</small>` : ""}`;
}
$("board").onclick = () => $("board").classList.toggle("min");
// The Monke Shop: rides (each one faster), upgrades and paint. Opened from the 🛍 button during a
// run it pauses the run; a ride or paint you pick goes on straight away.
let shopFromRun = false, shopTab = "rides";
const RIDE_ICON = { bike: "🏍️", scooter: "🛴", board: "🛹" };
function shopCard(fromRun = shopFromRun) {
  shopFromRun = fromRun; state = "shop";
  const upg = store.get("upg", {}), paints0 = store.get("paints", ["banana"]), paintOn = store.get("paint", "banana");
  const rides = Object.entries(RIDES).sort((a, b) => a[1].price - b[1].price).map(([id, r]) => {
    const have = owned(id);
    return `<div class="shop ride${id === rideId ? " on" : ""}"><div><b>${id === "bigbanana" ? "🍌" : RIDE_ICON[r.kind]} ${esc(r.name)} <em>${r.mph} mph</em></b><span>${esc(r.what)}</span></div>
      ${id === rideId ? `<button disabled>RIDING</button>` : have ? (fromRun && MAPS[mapId].locked && !MAPS[mapId].locked.includes(id) ? `<button disabled>🔥 NO</button>` : `<button data-ride="${id}">USE</button>`) : `<button data-buyride="${id}" ${money() < r.price ? "disabled" : ""}>${fmt$(r.price)}</button>`}</div>`;
  }).join("");
  const rows = Object.entries(UPGRADES).map(([id, u]) => {
    const lv = upg[id] | 0, price = u.prices[lv];
    return `<div class="shop"><div><b>${u.name} ${"●".repeat(lv)}${"○".repeat(3 - lv)}</b><span>${u.what}</span></div>
      ${price == null ? `<button disabled>MAX</button>` : `<button data-up="${id}" ${money() < price ? "disabled" : ""}>${fmt$(price)}</button>`}</div>`;
  }).join("");
  const paints = Object.entries(PAINTS).map(([id, p]) => {
    const have = paints0.includes(id), sw = `<i style="background:#${p.frame.toString(16).padStart(6, "0")};border-color:#${p.accent.toString(16).padStart(6, "0")}"></i>`;
    return `<div class="shop"><div><b>${sw}${p.name}</b></div>${id === paintOn ? `<button disabled>ON</button>` : have ? `<button data-paint="${id}">USE</button>` : `<button data-buy="${id}" ${money() < p.price ? "disabled" : ""}>${fmt$(p.price)}</button>`}</div>`;
  }).join("");
  const sp = Math.min(SPEED_MAX, upg.speed | 0), spRow = `<div class="shop speed"><div><b>⚡ Extra Speed <em>+${sp} mph</em></b><span>+1 mph on every ride · ${sp}/${SPEED_MAX}</span></div>
      ${sp >= SPEED_MAX ? `<button disabled>MAX</button>` : `<button data-speed="1" ${money() < SPEED_PRICE ? "disabled" : ""}>${fmt$(SPEED_PRICE)}</button>`}</div>`;
  const tail = hasTail(), tailRow = `<div class="shop speed"><div><b>✨ Spark Tail</b><span>A tail that sticks out the back and throws sparks everywhere</span></div>
      ${!tail ? `<button data-tail="buy" ${money() < SPARK_PRICE ? "disabled" : ""}>${fmt$(SPARK_PRICE)}</button>` : `<button data-tail="toggle">${tailOn() ? "ON" : "OFF"}</button>`}</div>`;
  const tabs = [["rides", "🏍️ Rides"], ["upgrades", "⚡ Upgrades"], ["paint", "🎨 Paint"], ["hats", "🎩 Hats"]];
  const hatsOwned = store.get("hats", []), hatOn = store.get("hat", "");
  const hatRows = Object.entries(HATS).map(([id, h]) => `<div class="shop"><div><b>${h.emoji} ${esc(h.name)}</b></div>${hatsOwned.includes(id) ? (id === hatOn ? `<button data-hat="${id}">TAKE OFF</button>` : `<button data-hat="${id}">WEAR</button>`) : `<button data-hatbuy="${id}" ${money() < HAT_PRICE ? "disabled" : ""}>${fmt$(HAT_PRICE)}</button>`}</div>`).join("");
  const body = shopTab === "hats" ? `<div class="shopHead">HATS · ${fmt$(HAT_PRICE)} each</div>${hatRows}` : shopTab === "upgrades" ? `<div class="shopHead">UPGRADES · work on every ride</div>${spRow}${rows}` : shopTab === "paint" ? `${tailRow}<div class="paints">${paints}</div>` : rides;
  showCard(`<h1>Monke <em>Shop</em></h1><div class="sub">You have <b class="cash">${fmt$(money())}</b> Banana Cash</div>
    <div class="tabs">${tabs.map(([id, n]) => `<button data-tab="${id}" class="${id === shopTab ? "on" : ""}">${n}</button>`).join("")}</div>${body}
    ${fromRun ? `<button class="go" id="ride">▶ BACK TO RIDING</button>` : `<button class="go" id="ride">🏁 RIDE</button><div class="acts"><button id="home">Home</button></div>`}`);
  const on = (sel, fn) => $("msg").querySelectorAll(sel).forEach((b) => (b.onclick = () => fn(b)));
  const spend = (price) => { if (money() < price) return false; store.set("money", money() - price); drawBoard(); return true; };
  on("[data-tab]", (b) => { shopTab = b.dataset.tab; shopCard(); });
  on("[data-buyride]", (b) => { const id = b.dataset.buyride; if (!spend(RIDES[id].price)) return; store.set("rides", [...store.get("rides", []), id]); setRide(id); shopCard(); });
  on("[data-ride]", (b) => { setRide(b.dataset.ride); shopCard(); });
  on("[data-up]", (b) => { const id = b.dataset.up, lv = upg[id] | 0, price = UPGRADES[id].prices[lv]; if (price == null || !spend(price)) return; store.set("upg", { ...upg, [id]: lv + 1 }); setRide(rideId); shopCard(); });
  on("[data-speed]", () => { const n = upg.speed | 0; if (n >= SPEED_MAX || !spend(SPEED_PRICE)) return; store.set("upg", { ...upg, speed: n + 1 }); setRide(rideId); shopCard(); });
  on("[data-hatbuy]", (b) => { const id = b.dataset.hatbuy; if (!HATS[id] || hatsOwned.includes(id) || !spend(HAT_PRICE)) return; store.set("hats", [...hatsOwned, id]); store.set("hat", id); applyHat(); shopCard(); });
  on("[data-hat]", (b) => { const id = b.dataset.hat; store.set("hat", id === hatOn ? "" : id); applyHat(); shopCard(); });
  on("[data-tail]", (b) => { if (b.dataset.tail === "buy") { if (hasTail() || !spend(SPARK_PRICE)) return; store.set("sparktail", true); store.set("sparktailOn", true); } else store.set("sparktailOn", !tailOn()); placeTail(); shopCard(); });
  on("[data-buy]", (b) => { const id = b.dataset.buy; if (!spend(PAINTS[id].price)) return; store.set("paints", [...paints0, id]); store.set("paint", id); setPaint(id); shopCard(); });
  on("[data-paint]", (b) => { store.set("paint", b.dataset.paint); setPaint(b.dataset.paint); shopCard(); });
  $("ride").onclick = () => { if (fromRun) { shopFromRun = false; $("msg").hidden = true; state = "play"; last = performance.now(); } else start(mode === "training" ? "level" : mode, mapId); };
  if (!fromRun) $("home").onclick = titleCard;
}
$("shopBtn").onclick = () => { if (state === "play" && run.mode !== "crashed") shopCard(true); else if (state === "title" || state === "dead") shopCard(false); };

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
      <div class="talk">${bustImg(n, 'alt=""')}<p>Look at you! You're ready for Banana Boulevard. Don't embarrass me out there.</p></div>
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
    if (e.type === "move") feed(boardName(e.name), e.tier, e.pts);
    if (e.type === "bank") popText(`+${e.pts.toLocaleString()}`, bankLabel(e));
    if (e.type === "boost") { feed("BOOST +5%", 2); burst(rig.position.x + 10, rig.position.y + 6, 0xffd23f, 22, 160, 9); }
    if (e.type === "land" && tailTip) sparkBurst(e.hard ? 30 : 14);
    if (e.type === "escape") { popText("LOST THEM!", `+${e.pts} · they send a faster car`); feed("LOST THE POLICE", 3, e.pts); }
    if (e.type === "crash") startFall(e);
    if (e.type === "grab") feed("GOT HIM! Trick + land it", 3);
    if (e.type === "caught") { toast(`🍌 YOU CAUGHT #${WANTED}! …and off he floats`); burst(rig.position.x + 10, rig.position.y + 20, 0xffd23f, 60, 240, 12); }
    if (e.type === "slipped") run.slipped = e.why;
    if (e.type === "slipped") toast(e.why === "crash" ? `#${WANTED} got away: land it next time` : `#${WANTED} got away: he wants a trick first`);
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
// The bike blows up on a real crash (Ashman): a fireball, then both wheels and a few chunks fly off and bounce.
const debris = [], chunkGeo = new THREE.BoxGeometry(1, 1, 1);
function clearDebris() { while (debris.length) { const d = debris.pop(); scene.remove(d.o); } whip.visible = true; }
function explodeBike(e) {
  const pos = new THREE.Vector3(); rig.updateMatrixWorld(true); bike.g.getWorldPosition(pos);
  const px = pos.x, py = Math.max(pos.y + 6, 6), power = 1 + Math.min(1.2, (e.speed || 10) / 40);
  for (const [color, n, sp, sz] of [[0xfff2a0, 40, 170, 26], [0xff9a2e, 70, 260, 28], [0xff3d1e, 50, 340, 20]]) burst(px, py, color, Math.round(n * power), sp * power, sz);
  for (let i = 0; i < 20; i++) emit(px, py, (Math.random() - 0.5) * 20, { vx: (Math.random() - 0.5) * 70, vy: 20 + Math.random() * 50, life: 0.9 + Math.random() * 0.7, size: 22 + Math.random() * 18, color: 0x8a6a4a, grow: 0.8, g: -10 });
  const addPiece = (o, big) => { scene.add(o); debris.push({ o, vel: V((Math.random() - 0.3) * 190 * power, 120 + Math.random() * 150 * power, (Math.random() - 0.5) * 40), spin: V((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16), r: big ? 7 : 2.2, bounces: 0 }); };
  for (const w of [bike.front, bike.rear]) { if (!w) continue; w.updateWorldMatrix(true, false); const c = w.clone(); w.matrixWorld.decompose(c.position, c.quaternion, c.scale); addPiece(c, true); }
  // bigger blast: a flat shockwave ring, hot sparks that fall, and a quick white flash on the screen
  for (let i = 0; i < 36; i++) { const a = (i / 36) * Math.PI * 2; emit(px, py, 0, { vx: Math.cos(a) * 340 * power, vy: Math.sin(a) * 340 * power, life: 0.45, size: 16, color: 0xffe9a8, grow: -0.4, g: 0 }); }
  for (let i = 0; i < 40; i++) { const a = Math.random() * Math.PI * 2, v = 120 + Math.random() * 260 * power; emit(px, py, (Math.random() - 0.5) * 30, { vx: Math.cos(a) * v, vy: Math.abs(Math.sin(a)) * v + 60, life: 0.7 + Math.random() * 0.8, size: 4 + Math.random() * 5, color: 0xffd23f, grow: -0.3, g: 420 }); }
  const fl = document.createElement("div"); fl.style.cssText = "position:fixed;inset:0;background:#fff;opacity:.75;pointer-events:none;z-index:5;transition:opacity .35s ease-out"; document.body.appendChild(fl);
  requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.opacity = "0"; })); setTimeout(() => fl.remove(), 600);
  const cols = [0xffd23f, 0x2b2b2b, 0xff7a1a, 0x9aa0a6];
  for (let i = 0; i < 9; i++) {
    const m = new THREE.Mesh(chunkGeo, new THREE.MeshBasicMaterial({ color: cols[i % cols.length] })), sz = 2 + Math.random() * 3.5;
    m.scale.set(sz * (1 + Math.random()), sz, sz); m.position.set(px + (Math.random() - 0.5) * 8, py + (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 8); addPiece(m, false);
  }
  whip.visible = false;
}
function stepDebris(dt) {
  for (const d of debris) {
    d.vel.y -= 520 * dt; d.o.position.addScaledVector(d.vel, dt);
    d.o.rotation.x += d.spin.x * dt; d.o.rotation.y += d.spin.y * dt; d.o.rotation.z += d.spin.z * dt;
    const g = groundY(d.o.position.x / S) * S;
    if (d.o.position.y - d.r < g) {
      d.o.position.y = g + d.r;
      if (d.vel.y < 0) { d.vel.y = -d.vel.y * 0.45; if (d.vel.y < 25) d.vel.y = 0; d.bounces++; }
      d.vel.x *= Math.exp(-2.2 * dt); d.spin.multiplyScalar(Math.exp(-3 * dt));
    }
  }
}
function startFall(e) {
  fall = { t: 0, deadly: e.deadly, kind: e.kind, info: e, x: run.x };
  if (e.kind === "toxic") burst(rig.position.x + 20, 6, 0x7dff3a, 60, 170, 14);
  explodeBike(e);   // every crash blows the bike up; after a bail the monke remounts on a fresh one
  rider.updateMatrixWorld(true);
  const fwd = e.speed * S;
  if (e.deadly) {
    const mid = rider.localToWorld(V(0, BALL_C, 0)), q = new THREE.Quaternion();
    rider.getWorldQuaternion(q);
    ball.position.copy(mid); ball.rotation.set(0, 0, new THREE.Euler().setFromQuaternion(q).z);
    ball.add(rider); rider.position.set(0, -BALL_C, 0); rider.rotation.set(0, 0, 0);
    const over = e.kind === "endo" || e.kind === "noseland" || e.kind === "smash" || e.kind === "whip" || e.kind === "bar";
    // faster crashes fling further and higher; going over the bars throws you forward
    fall.vel = over ? V(fwd * 1.05 + 45, 70 + fwd * 0.45, 0) : V(fwd * 0.75 + 15, 85 + fwd * 0.4, 0);
    if (track.pipe && faceYaw > 1.5) fall.vel.x *= -1;   // facing the other way in the pipe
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
  const sunk = f.kind === "toxic" && pitAt(track, ball.position.x / S);
  const g = sunk ? -BALL_R * 2.6 : groundY(ball.position.x / S) * S;
  if (sunk && f.vel.y < 0 && ball.position.y < 4 && !f.splashed) { f.splashed = true; burst(ball.position.x, 6, 0x7dff3a, 40, 140, 14); }
  if (ball.position.y - BALL_R < g) {
    ball.position.y = g + BALL_R;
    if (f.vel.y < 0) { const up = -f.vel.y * 0.5; f.vel.y = up > 30 ? up : 0; if (up > 30) f.bounces++; }
    f.vel.x = Math.sign(f.vel.x) * Math.max(0, Math.abs(f.vel.x) - (f.vel.y ? 40 : 55) * dt - Math.abs(f.vel.x) * 0.25 * dt);
    f.spin = lerp(f.spin, -f.vel.x / BALL_R, Math.min(1, dt * 12));   // on the road: it rolls
    if (sunk) { f.vel.x *= Math.exp(-6 * dt); f.vel.y = 0; f.spin *= Math.exp(-6 * dt); }
  }
  ball.rotation.z += f.spin * dt;
  tilt.rotation.x = Math.max(-Math.PI / 2, tilt.rotation.x - dt * 5);
  if (f.t > 0.8 && state === "play") deadCard();   // Ashman: the card comes up right after the launch, no need to watch the whole roll
}
function stepFall(dt) {
  const f = fall; f.t += dt;
  if (f.deadly) return stepBall(f, dt);
  // a bail: hop off, then back on and ride on from here, points kept
  f.vel.y -= 520 * dt;
  rider.position.addScaledVector(f.vel, dt);
  const floor = groundY(rider.position.x / S) * S + HIP_Y;
  if (rider.position.y < floor) { rider.position.y = floor; f.vel.set(0, 0, 0); rider.rotation.z = 0; }
  if (f.t > 1.4) {
    rec?.mark("mount", upgrades()); run = remount(run, upgrades());
    fall = null; clearDebris(); tilt.rotation.set(0, 0, 0); tilt.add(rider); rider.position.copy(SEAT); rider.rotation.set(0, 0, 0);
    Object.assign(cur, basePose()); applyPose(monke, cur);
  }
}
function huntResult() {
  const h = rec && result(run, track);
  return h ? `<div class="hunt ${h.kind}"><b>${h.title}</b><span>${h.text}</span></div>` : "";
}
/** The finished run goes to the referee. Its answer lands in the crash card, if that card is still up. */
function sendRun() {
  if (!rec || !deal || sent) return; sent = true;
  const mine = rec, pts = run.pts, caught = !!run.caught;
  fair.send(deal, rec.rec, caught).then((v) => {
    const el = $("fairV"); if (!el || rec !== mine) return;
    if (v.offline) el.textContent = v.sent ? "⏳ sent, no answer yet" : "⏳ can't reach the referee, it will be sent later";
    else if (v.error) el.textContent = `❌ refused: ${v.error}`;
    else el.textContent = v.pts === pts && v.caught === caught ? `✅ agrees: ${v.pts} points${v.caught ? ", CAUGHT" : ""} (${v.holder ? "holder" : `guest: ${guestWhy || (inFrame() ? "no answer from the app" : "opened outside the app")}`})` : `❌ got ${v.pts} points${v.caught ? ", caught" : ""}`;
  });
}
/** Leaving a run without crashing (main menu): a catch in it still counts. */
function leaveRun() { if (run?.caught) sendRun(); }
function huntNote() {
  const out = replay(rec.rec), same = !out.error && out.pts === run.pts && out.dist === run.dist && !!out.caught === !!run.caught;
  return `<div class="note">TEST · ${track.hunt ? "" : "not in this run · "}this phone ${same ? "✅ matches" : `❌ ${esc(out.error || `${out.pts} points on replay`)}`}<br>Referee: <b id="fairV">${deal ? "checking…" : "didn't answer, so this run isn't checked"}</b></div>`;
}
function deadCard() {
  state = "dead";
  sendRun();
  const e = fall.info, kind = e.kind === "whip" && onBoard() ? "kickflip" : e.kind, line = pickLine(kind, e), pay = payRun() || { earned: 0 };
  showCard(`<h1>${CRASH_TITLE[kind] || "WIPEOUT!"}</h1>${huntResult()}
    <div class="talk">${bustImg(n, 'alt=""')}<p>${esc(line.text)}</p></div>
    <div class="mood">Monke is feeling ${line.mood}</div>
    <div class="stats big">
      <div><b>🍌 ${run.pts.toLocaleString()}</b><span>BananaPoints${pay.bestPts ? " · NEW BEST!" : ""}</span></div>
      <div><b class="cash">+${Math.round(pay.earned).toLocaleString()} 💵</b><span>Banana Cash${pay.bestMoney ? " · NEW BEST!" : ""} · you <span class="have">have <i class="cash-have">${fmt$(money())}</i></span></span></div>
      <div><b>${Math.round(run.dist).toLocaleString()} m</b><span>${mode === "level" ? "Ridden" : "Lesson " + (lesson + 1)}</span></div>
      <div><b>${run.stats.flips}</b><span>Flips landed</span></div>
    </div>
    <div class="deadBtns"><button class="go" id="again">🔄 RESTART</button>
    <button class="go alt" id="shop">🛒 SHOP</button></div>
    <div class="note keysOnly">Enter = restart</div>${rec ? huntNote() : ""}`, "dead");
  $("again").onclick = restart; $("shop").onclick = () => shopCard(false);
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
  g.font = "700 22px Fredoka, system-ui, sans-serif"; g.fillStyle = "rgba(255,255,255,0.8)"; g.textAlign = "center";
  g.fillText("WHEELIE", 70, 240); g.fillText("STOPPIE", 370, 240);
}
function updateHud() {
  $("pts").textContent = run.pts.toLocaleString();
  const b = mode === "level" ? bestOf() : 0;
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
// The half pipe is ridden on an unfolded line and drawn folded: at each lip the rider turns round (a quick spin, not a pop)
let faceYaw = 0;
function faceDir(dir, dt) {
  const want = dir < 0 ? Math.PI : 0;
  faceYaw += (want - faceYaw) * Math.min(1, dt * 18);
  if (Math.abs(want - faceYaw) < 0.01) faceYaw = want;
  rig.rotation.y = faceYaw;
}
function frame(now) {
  requestAnimationFrame(frame);
  pollPad();
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (state === "play" && ready) {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      { const held = rec ? rec.hold(controls()) : controls(); step(run, run.mode === "crashed" ? {} : held); }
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
    const pv = track.pipe ? pipeView(A.cx) : null;
    rig.position.set((pv ? pv.x : A.cx) * S, A.cy * S, 0); rig.rotation.z = A.p; faceDir(pv ? pv.dir : 1, dt);
    tilt.position.set(-COM.x * S, -COM.y * S, 0); tilt.rotation.z = 0;
    const turn = A.whip >= 0 ? A.whip * Math.PI * 2 : 0;
    if (onBoard()) { whip.rotation.set(turn, 0, 0); } else whip.rotation.set(0, turn, 0);
    if (bike.bars) bike.bars.rotation.y = A.bar >= 0 ? A.bar * Math.PI * 2 : 0;
  } else {
    const gx = run.x, pv = track.pipe ? pipeView(gx) : null;
    rig.position.set((pv ? pv.x : gx) * S, heightAt(track, gx) * S, 0); rig.rotation.z = groundAngle(track, gx); faceDir(pv ? pv.dir : 1, dt);
    whip.rotation.set(0, 0, 0); if (bike.bars) bike.bars.rotation.y = 0;
    if (!fall || !fall.deadly) {
      const a = run.a;
      // Pivot round the axle of the wheel that stays down (not its ground point), so that tyre never sinks.
      const r = bike.r, ca = Math.cos(a), sa = Math.sin(a);
      tilt.rotation.z = a;
      if (a >= 0) tilt.position.set(r * sa, r - r * ca, 0);
      else tilt.position.set(WB - WB * ca + r * sa, r - WB * sa - r * ca, 0);
    }
  }
  const burning = run.line?.kind === "burnout";
  const spinRate = burning ? 40 : (run.air ? Math.hypot(run.air.vx, run.air.vy) : run.v) * S / bike.r;
  if (state === "play") wheelSpin -= spinRate * dt;
  bike.rear.rotation.z = wheelSpin;
  if (!(run.mode === "stoppie" && keys.brake)) bike.front.rotation.z = burning ? bike.front.rotation.z : wheelSpin;
  if (burning && state === "play" && Math.random() < dt * 30) puff(rig.position.x - 2, rig.position.y + 3);
  stepPuffs(dt); stepFx(dt, rig.position.x); stepDebris(dt); updateCop(dt); sparkTick(dt);
  // rider: tricks + lean
  if (rider.parent === tilt) {
    const target = trickPose(now / 1000, run.mode === "air");
    const k = Math.min(1, dt * (run.air && run.air.bar >= 0 ? 30 : 12));   // hands snap off for a barspin
    for (const key in cur) cur[key] = lerp(cur[key], target[key], k);
    applyPose(monke, cur);
    { const c = controls(); lean += ((c.back - c.fwd) * 0.25 - lean) * Math.min(1, dt * 10); }
    const hop = onBoard() && run.air && run.air.whip >= 0 ? Math.sin(run.air.whip * Math.PI) * 5 : 0;   // feet up while the board flips
    rider.position.set(SEAT.x + cur.dx, SEAT.y + cur.dy + hop, 0);
    rider.rotation.z = lean + cur.rot - Math.max(0, run.a) * 0.2;
  }
  const gx = run.air ? run.air.cx : run.x, gv = track.pipe ? pipeView(gx) : null;
  shadow.position.set((gv ? gv.x : gx) * S + (run.air ? 0 : (WB / 2) * (gv ? gv.dir : 1)), heightAt(track, gx) * S + 0.2, 0);
  shadow.rotation.y = 0;
  if (hanger) {
    const mk = mode === "level" ? track.monke : null;
    hanger.update(state === "play" ? dt : 0, mk, rig.position);
const say = state === "play" && mk ? tip(run, track) : ""; if (say !== huntSaid) { const el = $("huntTip"); el.hidden = !say; el.textContent = huntSaid = say; }
  }

  // camera: a little ahead of the bike, pulls back with speed, rises with jumps
  const mid = (PIPE.W * S) / 2, high = !!track.gen?.sky, deep = !!track.pipe;   // Cloud Breaker climbs 40 m, the pipe is ridden across: both pull the camera back
  const follow = fall?.deadly && rider.parent === ball ? ball.position.x + 20 : deep ? mid + (rig.position.x - mid) * 0.8 : rig.position.x + 30 + run.v * 3;
  camX += (follow - camX) * Math.min(1, dt * 4);
  const lift = (run.air ? run.air.cy * S : rig.position.y) * (high ? 0.92 : 0.8);
  camY += ((deep ? 85 : 40) + lift - camY) * Math.min(1, dt * (high ? 6 : 3));
  const portrait = innerWidth < innerHeight;
  const dist = (portrait ? 175 : 150) + run.v * 3 + (high ? Math.max(0, lift - 100) * 0.35 : 0) + (deep ? 170 : 0);
  // phones in landscape: frame the bike higher so the buttons along the bottom don't cover it
  const padLift = document.body.classList.contains("touch") && !portrait && innerHeight < 560 ? 16 : 0;
  camera.position.set(camX, camY + run.v * 0.6 - padLift, dist);
  camera.lookAt(tmp.set(camX, camY - 6 - padLift, 0));

  scenery.update(camX, dt, rig.position.y);
  const m25 = 25 * S;
  marks.forEach((k, i) => {
    const want = Math.floor((camX - 300) / m25) + i;
    if (want * 25 !== k.at && want >= 1) paintMark(k, want * 25);
    k.m.position.x = want * m25; k.m.visible = want >= 1 && !track.pipe;
  });

  if (state === "play" || state === "dead") updateHud();
  renderer.render(scene, camera);
}

window.__stunt = { get track() { return track; }, get rec() { return rec?.rec; }, ctl: () => { const c = controls(); return { back: +c.back.toFixed(2), fwd: +c.fwd.toFixed(2) }; }, get run() { return run; }, get scenery() { return scenery; }, scene, get state() { return state; }, get ready() { return ready; }, get lesson() { return lesson; }, keys, start, restart, n: () => n };
loadMonke(n);
syncRamps(track); placeTail();
loadWorld();
if (HUNTING) { fair ??= newReferee(); addEventListener("pagehide", () => { if (rec && deal && !sent && run.caught) fair.save(deal, rec.rec, true); }); }
titleCard();
requestAnimationFrame(frame);
