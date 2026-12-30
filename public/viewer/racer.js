// MonkeKart (was Monke RC until 2026-11-14) — 3D drawing, input, sound and flow. The rules live in racer-sim.js.
// three.js scene: jungle ground, the day's track (road ribbon, curbs, bamboo barriers,
// boost pads, start gate), trees, the player's go-kart (colours from caves-weapons.js
// weaponFor(n), looks only) with their 3D block monke in the seat. No ghosts (owner 2026-11-23).
// Rival karts (2026-11-27, racer-rivals.js): four computer-driven karts with other Saga Monkes in the seat.
// RV 5: air tricks, banana peels + oil slicks, the week cup (2026-12-04: six tracks Mon–Sat, all open
// until Monday 3am New York, ?day= picks one) and the garage (wheels / trails / horns bought with bananas in the app).
import * as THREE from "three";
import { imageFor, bustImg, loadImage, readGrid, buildMonke } from "/viewer/monkeModel.js";
import { weaponFor } from "/viewer/caves-weapons.js";
import { perfMeter } from "/viewer/perf.js";
import { funnelMeter } from "/viewer/funnel.js";
import { themeFor } from "/viewer/racer-themes.js";
import { buildEra } from "/viewer/racer-eras.js";
import { RIVALS, createRivals, launchRivals, stepRivals, playerPlace } from "/viewer/racer-rivals.js";
import { landscapeButton } from "/viewer/landscape.js";
import { toonDriver } from "/viewer/racer-toon.js";
import { buildLogoEngine, EXHAUST } from "/viewer/kart-engine.js";
import { recorder, replay } from "/viewer/racer-replay.js";
import { referee } from "/viewer/fair.js";
import { testerSeat, testerPost, testerLine } from "/viewer/tester.js";
import { ERAS, BOUNCE_R, KICK, RV, DT, LAPS, ROAD_W, SHOULDER, V_MAX, V_BOOST, DRIFT_TIERS, driftTier, launch, buildTrack, createRun, step, speedOf, sideOf, autopilot, todayId, cupWeek, weekDays, openDays, isSunday, addDays, hazardXZ, PEEL_R, OIL_R, nextTrackAt, rng, hashSeed, nearest, heightAt, slopeAt, inTunnel, TUNNEL_H } from "/viewer/racer-sim.js";

const params = new URLSearchParams(location.search);
// Only our own app counts (its WebView sets __ONLYMONKES_APP; wallet in-app browsers also have a
// ReactNativeWebView) or our web app's same-origin frame. Anything else is the demo: demo track,
// no board, no bananas, no cup times.
const inApp = (() => { if (window.ReactNativeWebView && window.__ONLYMONKES_APP === 1) return true; try { return parent !== window && parent.location.origin === location.origin; } catch { return false; } })();
// A tester key (tester.js, 2026-12-03) opens the daily track and the cup in a plain browser; times go
// to the TESTERS board only (?board=testers), never bananas. The page plays the host itself (testerPost).
const TESTER = !inApp && params.get("mode") !== "demo" ? testerSeat() : null;
// Solana Cup test (2026-12-29): ?era=2024 opens a cup track that isn't out yet. On the site it also needs the
// test link's key (&k=); without it the page is the normal game. No board, no bananas, no saved times sent.
const ERA_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), ERA_KEY = 64047408;
const ERA = ERAS[`cup-${params.get("era")}`] && (ERA_LOCAL || (ERA_KEY && hashSeed(params.get("k") || "") === ERA_KEY)) ? `cup-${params.get("era")}` : null;
const DEMO = (!inApp || params.get("mode") === "demo" || !!ERA) && (!TESTER || !!ERA);
const BOARD_Q = TESTER ? "&board=testers" : "";
const GET_APP = `<a href="https://onlymonkes.app/get" target="_blank" rel="noopener">Get OnlyMonkes</a>`;
const isTouch = matchMedia("(pointer: coarse)").matches;
// A Solana Cup race is recorded and driven again by the referee (fair.js, scripts/referee). The normal game isn't recorded.
const CHECKED = !!ERA, AUTO = params.has("auto") && (!CHECKED || ERA_LOCAL);
// ?toon=1 (onlymonkes.app/kart-test, 2026-12-15): the modelled cartoon monkes drive instead of the
// block monkes. Looks only — the sim, track and times are the same.
// 2026-12-16 (owner): the cartoon monkes are the game look; ?toon=0 keeps the block monkes
const TOON = params.get("toon") !== "0";

// ── Pilot ──
let n = TESTER?.n ?? parseInt(params.get("n") || "", 10);
// Only a monke the app handed us (?n=) gets a share card, never the random stand-in (or a tester's look).
const OWN_MONKE = !TESTER && !!imageFor(n);
if (!imageFor(n)) { do n = 1 + Math.floor(Math.random() * 8888); while (!imageFor(n)); }
const looks = weaponFor(n);
const HULL = looks.held.body, TRIM = looks.held.accent;
const GLOW = looks.shot.color === "rainbow" ? "#ff4fd8" : looks.shot.color;

// ── Course ──
// ?track=YYYY-MM-DD previews another day's track — local test server only (the demo is the demo
// track and nothing else, owner 2026-11-23).
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const PREVIEW = DEMO && LOCAL && /^\d{4}-\d{2}-\d{2}$/.test(params.get("track") || "") ? params.get("track") : null;
// Week cup (2026-12-04, owner: races should last more than a day): Monday–Saturday each bring a
// track, and every track of the week stays open until Monday 3am New York (Sunday = catch-up day).
// ?day=YYYY-MM-DD races one of this week's open tracks (default: the newest). The cup time is the
// sum of your best on each of the six (worker racer.ts). ?cup=1 (the old three-track cup) opens the cup board.
const WEEK = DEMO ? null : cupWeek(todayId());
const OPEN = WEEK ? openDays() : [];
const PICK = OPEN.includes(params.get("day")) ? params.get("day") : null;
const COURSE = ERA || PREVIEW || (DEMO ? "demo" : PICK || OPEN[OPEN.length - 1]);
let cupBoardFirst = !DEMO && params.get("cup") === "1";
const TH = themeFor(COURSE);
const wdName = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" }).toUpperCase();
const COURSE_NAME = ERA ? `SOLANA CUP TEST · ${TH.name}` : DEMO && !PREVIEW ? "DEMO TRACK" : `${wdName(COURSE)} ${new Date(`${COURSE}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })} · ${TH.name}`;
const T = buildTrack(COURSE);

// ── Storage (per device, never required) ──
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* full or private */ } },
};
let fair = null, deal = null, rec = null, fairLine = "", gotPass = null, guestWhy = "no answer from the app";
if (CHECKED) {
  let gid = store.get("rc:gid"); if (!gid) store.set("rc:gid", (gid = crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}xxxx`));
  const json = { get: (k, d) => { try { return JSON.parse(store.get("rc:" + k)) ?? d; } catch { return d; } }, set: (k, v) => store.set("rc:" + k, JSON.stringify(v)) };
  setTimeout(() => { fair = referee({ game: "kart", gid, k: params.get("k") ?? "", store: json, atStart: true, pass: inApp ? () => new Promise((r) => { gotPass = r; post({ event: "pass" }); }) : null }); });   // once the page has loaded: the app's answer needs its listener
}
const K = { best: `rc:best:${RV}:${COURSE}`, splits: `rc:splits:${RV}:${COURSE}`, lap: `rc:lap:${RV}:${COURSE}` };
let best = Number(store.get(K.best)) || null, bestLap = Number(store.get(K.lap)) || null;
// Medals (2026-11-26): par = the autopilot's time on this track (racer-sim.js is deterministic, so
// it's the same on every device; check-kart-replay.mjs pins it per RV). Gold beats it, silver is
// within 10%, bronze within 25%. Worked out once per track (~0.1 s) and kept on the device.
const PAR_KEY = `rc:par:${RV}:${COURSE}`, MEDAL_KEY = `rc:medal:${RV}:${COURSE}`;
let par = Number(store.get(PAR_KEY)) || null;
function computePar() {
  if (par) return par;
  const r = createRun(T); launch(r, 0.8);
  for (let k = 0; k < Math.round(600 / DT) && !par; k++) for (const e of step(r, autopilot(r))) if (e.type === "finish") par = e.ms;
  if (par) store.set(PAR_KEY, String(par));
  return par;
}
const MEDALS = { g: "GOLD", s: "SILVER", b: "BRONZE" };
const medalCut = (m) => Math.round(par * (m === "g" ? 1 : m === "s" ? 1.1 : 1.25));
const medalFor = (ms) => !par ? "x" : ms <= medalCut("g") ? "g" : ms <= medalCut("s") ? "s" : ms <= medalCut("b") ? "b" : "x";
const medalRank = (m) => ({ g: 3, s: 2, b: 1 })[m] || 0;
// Checkpoint splits of the best race on this track (the ± at each checkpoint).
let splits = null; try { splits = JSON.parse(store.get(K.splits) || "null"); } catch { splits = null; }
let soundOn = store.get("rc:sound") !== "0";
// Batch 1 options (2026-12-03, ‖ menu, kept on this device): steering sensitivity (stick, tilt, arrows),
// left-handed buttons, button size, camera distance, camera shake, vibration.
const opt = {
  sens: Math.max(0.5, Math.min(2, parseFloat(store.get("rc:sens") || "1") || 1)),
  lefty: store.get("rc:lefty") === "1",
  bsize: ["s", "m", "l"].includes(store.get("rc:bsize")) ? store.get("rc:bsize") : "m",
  cam: ["normal", "near", "far", "low"].includes(store.get("rc:cam")) ? store.get("rc:cam") : "normal",
  shake: store.get("rc:shake") !== "0",
  vibe: store.get("rc:vibe") !== "0",
};
const dayUrl = (d) => { const q = new URLSearchParams(location.search); q.delete("cup"); q.delete("leg"); q.set("day", d); return `${location.pathname}?${q}`; };

// ── Renderer ──
// Quality (Phase 3; three steps since 2026-12-03): high = real sun shadow under the car, glow,
// 2× pixels; mid = blob shadow, glow, 1.5× pixels; low = blob shadow, no glow, 1.25× pixels and
// lighter scenery. Picked from the phone (?q=high|mid|low overrides). If the first seconds of a race
// run under ~40 fps it steps down one level, measures again, and the level is kept on this device.
const QP = ["high", "mid", "low"].includes(params.get("q")) ? params.get("q") : null;
let QUAL = QP || ((navigator.hardwareConcurrency || 4) > 4 && (navigator.deviceMemory || 4) > 3 ? "high" : "low");
try { const sq = localStorage.getItem("racer.q"); if (!QP && (sq === "low" || sq === "mid")) QUAL = sq; } catch {}
let HIGH = QUAL !== "low"; // glow, full scenery
const PIXELS = { high: 2, mid: 1.5, low: 1.25 };
const view = document.getElementById("view");
const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(PIXELS[QUAL], window.devicePixelRatio || 1));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(66, 1, 1.5, 2600);
function fit() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener("resize", fit); fit();

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

// Glow (Phase 2, 2026-12-03): soft additive halos instead of a bloom pass (a full-screen pass costs
// a phone far more). Tunnel lamps, the boost flame and light pooling round the boost pads; mid and
// high only — setLow() hides them.
const halos = [];
const haloTex = canvasTex(64, 64, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, false);
const halo = (o) => { o.visible = HIGH; halos.push(o); return o; };

// Sky + light
scene.background = canvasTex(4, 256, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, TH.sky[0]); gr.addColorStop(0.55, TH.sky[1]); gr.addColorStop(1, TH.sky[2]);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, false);
scene.fog = new THREE.Fog(TH.fog, TH.snow ? 200 : 260, TH.snow ? 950 : 1100);
scene.add(new THREE.HemisphereLight(TH.hemi[0], TH.hemi[1], 1.25));
const sun = new THREE.DirectionalLight(TH.sun, 1.6); sun.position.set(-300, 500, 200); scene.add(sun, sun.target);
const SUN_DIR = sun.position.clone().normalize();
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 260 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.4;
sun.castShadow = QUAL === "high";
// Reflections (Phase 2, 2026-12-03): a small sky-over-grass picture the kart's paint and chrome
// mirror (Phong envMap, read directly: a PMREM bake for PBR materials cost ~0.15 s at load).
// The scenery stays matte Lambert.
const envTex = canvasTex(64, 32, (g, w, h) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  gr.addColorStop(0, TH.sky[0]); gr.addColorStop(0.42, TH.sky[1]); gr.addColorStop(0.5, TH.sky[2]); gr.addColorStop(0.53, TH.grass[2]); gr.addColorStop(1, TH.grass[0]);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}, false);
envTex.mapping = THREE.EquirectangularReflectionMapping;
// Jungle skyline: a far ring of hills and canopy, outside the fog, so the horizon isn't bare.
{
  const sky = canvasTex(1024, 128, (g, w, h) => {
    const r = rng(0x51ce);
    g.fillStyle = TH.hills[0]; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) g.lineTo(x, h * (0.25 + 0.3 * Math.abs(Math.sin(x / 140 + 1.3)) + r() * 0.06));
    g.lineTo(w, h); g.fill();
    g.fillStyle = TH.hills[1]; g.beginPath(); g.moveTo(0, h);
    for (let x = 0; x <= w; x += 6) g.lineTo(x, h * (0.62 + r() * 0.12 - (x % 48 < 10 ? 0.1 : 0)));
    g.lineTo(w, h); g.fill();
  });
  sky.wrapT = THREE.ClampToEdgeWrapping; sky.repeat.set(3, 1);
  const ringR = 1500, ring = new THREE.Mesh(new THREE.CylinderGeometry(ringR, ringR, 260, 48, 1, true), new THREE.MeshBasicMaterial({ map: sky, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  ring.position.y = 100; ring.renderOrder = -1; scene.add(ring);
  const cloudTex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = "rgba(255,255,255,0.9)"; for (const [x, y, r] of [[40, 40, 22], [64, 30, 28], [90, 40, 20], [64, 44, 22]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } }, false);
  const cr = rng(0xc10d);
  for (let i = 0; i < 9; i++) {
    const a = cr() * 6.28, d = 900 + cr() * 400, c = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, fog: false, transparent: true, opacity: 0.85, depthWrite: false }));
    c.position.set(Math.cos(a) * d, 260 + cr() * 160, Math.sin(a) * d); c.scale.set(260 + cr() * 160, 110 + cr() * 50, 1); scene.add(c);
  }
}

// Falling snow on snowy days: a box of flakes around the camera, drifting down and wrapping.
let snowFx = null;
if (TH.snow) {
  const n = HIGH ? TH.snow : Math.round(TH.snow * 0.5), SB = 160, pos = new Float32Array(n * 3), sr = rng(0x5e0f);
  for (let i = 0; i < n; i++) { pos[i * 3] = (sr() - 0.5) * SB * 2; pos[i * 3 + 1] = sr() * 90; pos[i * 3 + 2] = (sr() - 0.5) * SB * 2; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const flake = canvasTex(16, 16, (c, w, h) => { const gr = c.createRadialGradient(8, 8, 0, 8, 8, 8); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, false);
  const snowMat = new THREE.PointsMaterial({ map: flake, size: 1.6, transparent: true, depthWrite: false, fog: true });
  // Flakes right in front of the lens were drawn screen-sized (white smudges): fade them out up close.
  snowMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("void main() {", "varying float vCamD;\nvoid main() {").replace("#include <project_vertex>", "#include <project_vertex>\nvCamD = -mvPosition.z;");
    sh.fragmentShader = sh.fragmentShader.replace("void main() {", "varying float vCamD;\nvoid main() {").replace("#include <fog_fragment>", "gl_FragColor.a *= smoothstep(5.0, 16.0, vCamD);\n#include <fog_fragment>");
  };
  const pts = new THREE.Points(g, snowMat);
  pts.frustumCulled = false; scene.add(pts);
  snowFx = (dt) => {
    snowMat.opacity = 1 - tunK; // no snow inside the tunnel (flakes fell through its roof)
    const a = g.attributes.position.array, cx = camera.position.x, cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      a[k + 1] -= dt * (6 + (i % 7));
      a[k] += Math.sin((a[k + 1] + i) * 0.05) * dt * 1.5;
      if (a[k + 1] < -1) a[k + 1] += 90;
      // keep every flake inside a box centred on the camera
      a[k] = cx + ((((a[k] - cx) % (SB * 2)) + SB * 3) % (SB * 2)) - SB;
      a[k + 2] = cz + ((((a[k + 2] - cz) % (SB * 2)) + SB * 3) % (SB * 2)) - SB;
    }
    g.attributes.position.needsUpdate = true;
  };
}

// Ground
const R = rng(T.seed ^ 0x9e37);
const grassTex = canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = TH.grass[0]; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { const s = R(); g.fillStyle = s < 0.5 ? TH.grass[1] : s < 0.8 ? TH.grass[2] : TH.grass[3]; g.fillRect(R() * w, R() * h, 2 + R() * 3, 2 + R() * 3); }
  // A dusting of snow over the grass on snowy days.
  if (TH.dust) { g.fillStyle = "rgba(246,248,252,0.9)"; for (let i = 0; i < 2600 * TH.dust; i++) g.fillRect(R() * w, R() * h, 2 + R() * 4, 2 + R() * 3); }
});
grassTex.repeat.set(120, 120);

// ── Terrain (RV 3, 2026-11-20) ──
// Height of the ground anywhere: flat at the road's own height (0.7 under it) along the track
// corridor, blending out into rolling hills and a ring of mountains; a mountain over the tunnel;
// a river valley the road bridges. Where two roads cross the lower one wins, so the upper road
// stands on a bridge. groundY() is shared by the terrain mesh, trees, pillars and props.
const CORR = ROAD_W / 2 + SHOULDER + 9;           // flat ground this far from the centreline
const BLEND = 75;                                  // then out to the hills over this distance
const GR = rng(T.seed ^ 0x6e0d);
const yMin = Math.min(...T.y), yMax = Math.max(...T.y);
const EXT = T.pts.reduce((m, p) => Math.max(m, Math.abs(p[0]), Math.abs(p[1])), 0) + 820;
const MOUNT = 110 + GR() * 130;                    // the day's mountain height
const hillW = [0, 1, 2].map(() => ({ fx: 0.004 + GR() * 0.01, fz: 0.004 + GR() * 0.01, ph: GR() * 6.28, a: 5 + GR() * 9 }));
const cell = 32, hash = new Map(), hk = (cx, cz) => (cx + 4096) * 8192 + (cz + 4096);
for (let i = 0; i < T.N; i++) { const k = hk(Math.floor(T.pts[i][0] / cell), Math.floor(T.pts[i][1] / cell)); (hash.get(k) || hash.set(k, []).get(k)).push(i); }
function nearTrack(x, z, rad) {
  let best = -1, bd = rad * rad, low = -1, ld = Infinity;
  const cx = Math.floor(x / cell), cz = Math.floor(z / cell), rc = Math.ceil(rad / cell);
  for (let a = -rc; a <= rc; a++) for (let b = -rc; b <= rc; b++) {
    const list = hash.get(hk(cx + a, cz + b)); if (!list) continue;
    for (const i of list) {
      const d = (T.pts[i][0] - x) ** 2 + (T.pts[i][1] - z) ** 2;
      if (d < bd) { bd = d; best = i; }
      if (d < CORR * CORR && T.y[i] < ld) { ld = T.y[i]; low = i; }
    }
  }
  return { i: best, d: Math.sqrt(bd), low };
}
const coarse = []; for (let i = 0; i < T.N; i += 4) coarse.push(T.pts[i]);
function trackDist(x, z) { let m = Infinity; for (const p of coarse) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); }
const tun = T.tunnel ? Array.from({ length: T.tunnel.len + 1 }, (_, k) => (T.tunnel.a + k) % T.N) : [];
const tunTop = (i) => T.y[i] + TUNNEL_H + 5;
// Bounding box of the tunnel points: farther than the mountain's reach from it, the search below can't change the height.
const tunBox = tun.length ? tun.reduce((b, i) => { const p = T.pts[i]; return [Math.min(b[0], p[0]), Math.max(b[1], p[0]), Math.min(b[2], p[1]), Math.max(b[3], p[1])]; }, [Infinity, -Infinity, Infinity, -Infinity]) : null;
let river = null;
if (T.river) {
  let lo = Infinity;
  for (let i = 0; i < T.N; i++) { const p = T.pts[i]; if (Math.abs((p[0] - T.river.x) * T.river.dz - (p[1] - T.river.z) * T.river.dx) < 40) lo = Math.min(lo, T.y[i]); }
  river = { ...T.river, water: lo - 20 }; // RV 6: a deep gorge, so the bridge reads as a bridge
}
const smoothstep = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
function farHeight(x, z, dTrack) {
  let h = yMin - 1;
  for (const w of hillW) h += w.a * Math.sin(x * w.fx + w.ph) * Math.cos(z * w.fz - w.ph);
  const ridge = Math.abs(Math.sin(x * 0.0072 + GR.seed0) * Math.cos(z * 0.0064 - GR.seed0)) + 0.35 * Math.abs(Math.sin(x * 0.021 + z * 0.017));
  const m = MOUNT * smoothstep(170, 540, dTrack) * (0.3 + 0.7 * Math.min(1, ridge));
  h += Math.max(0, m);
  const reach = tun.length ? T.tunnel.len * 2 + 260 : 0;
  if (tun.length && Math.hypot(Math.max(tunBox[0] - x, 0, x - tunBox[1]), Math.max(tunBox[2] - z, 0, z - tunBox[3])) < reach) {
    let dt = Infinity; for (let k = 0; k < tun.length; k += 2) { const p = T.pts[tun[k]]; dt = Math.min(dt, Math.hypot(p[0] - x, p[1] - z)); }
    const top = tunTop(tun[tun.length >> 1]) + 48; // RV 6: a real mountain over the (longer) tunnel
    h = Math.max(h, top * (1 - smoothstep(T.tunnel.len * 2 + 40, T.tunnel.len * 2 + 260, dt)) + h * smoothstep(T.tunnel.len * 2 + 40, T.tunnel.len * 2 + 260, dt));
  }
  return h;
}
GR.seed0 = GR() * 6.28;
/** Ground height at (x, z), and whether it lies over the tunnel (left open: the tube and its cap fill it). */
function ground(x, z) {
  const n = nearTrack(x, z, CORR + BLEND + 10);
  const hf = farHeight(x, z, n.i < 0 ? trackDist(x, z) : n.d);
  let y = hf, hole = false;
  if (n.i >= 0) {
    let ref = T.y[n.i] - 0.7, d = n.d, c0 = CORR, bl = BLEND;
    if (n.low >= 0 && T.y[n.low] < T.y[n.i] - 3) { ref = T.y[n.low] - 0.7; d = 0; }
    else if (inTunnel(T, n.i, -1)) { ref = Math.max(tunTop(n.i), hf); hole = n.d < CORR - 2; d = 0; }
    else {
      // RV 6 viaducts: where the road runs well above the land the ground falls away right past the
      // road edge (the bridge pass below adds the deck, girders and pillars) instead of a wide flat shelf
      const v = smoothstep(8, 18, ref - hf);
      c0 = CORR + (ROAD_W / 2 - 4 - CORR) * v; bl = BLEND + (34 - BLEND) * v;
    }
    y = ref + (hf - ref) * smoothstep(c0, c0 + bl, d);
  }
  if (river) {
    const dr = Math.abs((x - river.x) * river.dz - (z - river.z) * river.dx), bank = river.water + 1.6;
    if (dr < 26) y = river.water - 5 + (bank - river.water + 5) * smoothstep(0, 26, dr);
    else if (dr < 120) y = bank + (y - bank) * smoothstep(26, 120, dr);
  }
  // fade to a flat rim at the edge of the terrain so the mountains don't end in a cliff
  const rim = smoothstep(EXT * 0.9, EXT, Math.max(Math.abs(x), Math.abs(z)));
  return { y: y + (yMin - 2 - y) * rim, hole };
}
const groundY = (x, z) => ground(x, z).y;
{
  const G = HIGH ? 200 : 140, step = (EXT * 2) / G, pos = new Float32Array((G + 1) * (G + 1) * 3), uv = new Float32Array((G + 1) * (G + 1) * 2), holes = new Uint8Array((G + 1) * (G + 1));
  for (let r = 0; r <= G; r++) for (let c = 0; c <= G; c++) {
    const k = r * (G + 1) + c, x = -EXT + c * step, z = -EXT + r * step, g = ground(x, z);
    pos.set([x, g.y, z], k * 3); uv.set([c / G * 120, r / G * 120], k * 2); holes[k] = g.hole ? 1 : 0;
  }
  const idx = [];
  for (let r = 0; r < G; r++) for (let c = 0; c < G; c++) {
    const a = r * (G + 1) + c, b = a + 1, d = a + G + 1, e = d + 1;
    if (holes[a] || holes[b] || holes[d] || holes[e]) continue;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // steep slopes go to rock, high peaks to snow
  const nrm = g.attributes.normal, col = new Float32Array(pos.length);
  for (let k = 0; k < nrm.count; k++) {
    const steep = smoothstep(0.86, 0.6, nrm.getY(k)), snow = smoothstep(yMax + 70, yMax + 120, pos[k * 3 + 1]);
    const rr = 1 - steep * 0.35 + snow * 0.6, gg = 1 - steep * 0.42 + snow * 0.6, bb = 1 - steep * 0.3 + snow * 0.75;
    col.set([Math.min(1.6, rr), Math.min(1.6, gg), Math.min(1.6, bb)], k * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  grassTex.repeat.set(1, 1);
  const terrain = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: grassTex, vertexColors: true }));
  terrain.receiveShadow = true; scene.add(terrain);
  // flat land to the horizon around the terrain square (a hole where the terrain is, so valleys and the river show)
  const sh = new THREE.Shape([new THREE.Vector2(-4000, -4000), new THREE.Vector2(4000, -4000), new THREE.Vector2(4000, 4000), new THREE.Vector2(-4000, 4000)]);
  const E2 = EXT - step;
  sh.holes.push(new THREE.Path([new THREE.Vector2(-E2, -E2), new THREE.Vector2(-E2, E2), new THREE.Vector2(E2, E2), new THREE.Vector2(E2, -E2)]));
  const rimTex = grassTex.clone(); rimTex.repeat.set(0.03, 0.03); rimTex.needsUpdate = true;
  const rim = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshLambertMaterial({ map: rimTex }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = yMin - 2; scene.add(rim);
}
// River: a water strip along the valley floor.
if (river) {
  const L = EXT * 2.2, w = 15, waterTex = canvasTex(64, 64, (g, w2, h) => { g.fillStyle = "#2d7fb0"; g.fillRect(0, 0, w2, h); for (let i = 0; i < 90; i++) { g.fillStyle = R() < 0.5 ? "#3d93c4" : "#2a6e9a"; g.fillRect(R() * w2, R() * h, 6 + R() * 10, 1.5); } });
  waterTex.repeat.set(2, L / 40);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, L), new THREE.MeshLambertMaterial({ map: waterTex, transparent: true, opacity: 0.92 }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(-river.dx, -river.dz);
  m.position.set(river.x, river.water, river.z); scene.add(m);
  river.tex = waterTex;
}

// Track ribbons: a strip between two side offsets along the centreline.
function ribbon(off0, off1, y, mat, vScale) {
  const N = T.N, pos = [], uv = [], idx = [];
  let v = 0;
  for (let i = 0; i <= N; i++) {
    const k = i % N, p = T.pts[k], nn = T.nor[k];
    const yy = T.y[k] + y;
    pos.push(p[0] + nn[0] * off0, yy, p[1] + nn[1] * off0, p[0] + nn[0] * off1, yy, p[1] + nn[1] * off1);
    uv.push(0, v, 1, v); v += 4 / vScale;
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; scene.add(m); return m;
}
// Road surface (Phase 2, 2026-12-03: 4× the old 128×256 on mid/high): asphalt grain with light
// stones, darker polished tyre lanes, patches and cracks, worn edge lines and centre dashes. Its own
// random stream, so the scenery placed after it (R()) doesn't move. Tiles along the track.
const roadTex = canvasTex(HIGH ? 512 : 256, HIGH ? 1024 : 512, (g, w, h) => {
  // Grain is made once in a 128-pixel tile and repeated (a full-size per-pixel pass cost ~0.1 s at load).
  const r = rng(0x70ad), T0 = 128, tile = document.createElement("canvas"); tile.width = tile.height = T0;
  const tg = tile.getContext("2d"), img = tg.createImageData(T0, T0), d = img.data;
  for (let k = 0; k < d.length; k += 4) {
    let v = 77 + (r() - 0.5) * 20;
    if (r() < 0.035) v += 22 + r() * 14; else if (r() < 0.03) v -= 16;
    d[k] = v; d[k + 1] = v + 2; d[k + 2] = v + 9; d[k + 3] = 255;
  }
  tg.putImageData(img, 0, 0);
  g.fillStyle = g.createPattern(tile, "repeat"); g.fillRect(0, 0, w, h);
  // darker, polished tyre lanes
  const lanes = g.createLinearGradient(0, 0, w, 0);
  for (const [u, a] of [[0.18, 0], [0.3, 0.13], [0.42, 0], [0.58, 0], [0.7, 0.13], [0.82, 0]]) lanes.addColorStop(u, `rgba(18,18,24,${a})`);
  g.fillStyle = lanes; g.fillRect(0, 0, w, h);
  const S = w / 128;
  // patches of newer, darker asphalt
  for (let i = 0; i < 3; i++) { g.fillStyle = "rgba(30,32,38,0.12)"; g.fillRect(r() * w * 0.7, h * 0.1 + r() * h * 0.7, (14 + r() * 26) * S, (20 + r() * 60) * S); }
  // hairline cracks (kept off the top/bottom edge so the tile still wraps)
  g.strokeStyle = "rgba(20,20,24,0.3)"; g.lineWidth = Math.max(1, S * 0.35);
  for (let i = 0; i < 4; i++) {
    let x = r() * w, y = h * 0.1 + r() * h * 0.8; g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 6; j++) { x += (r() - 0.5) * 14 * S; y += (r() - 0.3) * 10 * S; g.lineTo(x, y); }
    g.stroke();
  }
  // paint: edge lines and centre dashes, then worn spots knocked out of them
  g.fillStyle = "#f4f4f0"; g.fillRect(3 * S, 0, 4 * S, h); g.fillRect(w - 7 * S, 0, 4 * S, h);
  g.fillStyle = "#ffd23f"; g.fillRect(w / 2 - 2 * S, 0, 4 * S, h * 0.5);
  for (let i = 0; i < 420 * S; i++) {
    const side = r(), x = side < 0.4 ? 3 * S + r() * 4 * S : side < 0.8 ? w - 7 * S + r() * 4 * S : w / 2 - 2 * S + r() * 4 * S;
    const y = side < 0.8 ? r() * h : r() * h * 0.5, c = 70 + r() * 20;
    g.fillStyle = `rgba(${c},${c + 2},${c + 9},${0.35 + r() * 0.5})`; g.fillRect(x, y, S * (1 + r()), S * (1 + r() * 2));
  }
});
// The old road drew 1,800 grains from R(); draw the same numbers so trees, bananas and rival paint
// placed after this stay exactly where they were.
for (let i = 0; i < 5400; i++) R(); // 3 per grain: colour, x, y
ribbon(-ROAD_W / 2, ROAD_W / 2, 0.06, new THREE.MeshLambertMaterial({ map: roadTex }), ROAD_W * 2);
const curbTex = canvasTex(16, 64, (g, w, h) => { g.fillStyle = "#e8e8e8"; g.fillRect(0, 0, w, h); g.fillStyle = "#e0312b"; g.fillRect(0, 0, w, h / 2); });
const curbMat = new THREE.MeshLambertMaterial({ map: curbTex });
ribbon(-ROAD_W / 2 - 2.4, -ROAD_W / 2, 0.08, curbMat, 6);
ribbon(ROAD_W / 2, ROAD_W / 2 + 2.4, 0.08, curbMat, 6);
// dirt shoulder
const dirtTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = TH.dirt[0]; g.fillRect(0, 0, w, h); for (let i = 0; i < 400; i++) { g.fillStyle = R() < 0.5 ? TH.dirt[1] : TH.dirt[2]; g.fillRect(R() * w, R() * h, 2, 2); } });
const dirtMat = new THREE.MeshLambertMaterial({ map: dirtTex });
ribbon(-ROAD_W / 2 - SHOULDER, -ROAD_W / 2 - 2.4, 0.04, dirtMat, 10);
ribbon(ROAD_W / 2 + 2.4, ROAD_W / 2 + SHOULDER, 0.04, dirtMat, 10);

// Bamboo barriers: vertical walls along both edges.
function wall(off, h) {
  const N = T.N, pos = [], uv = [], idx = [];
  let u = 0;
  for (let i = 0; i <= N; i++) {
    const k = i % N, p = T.pts[k], nn = T.nor[k], x = p[0] + nn[0] * off, z = p[1] + nn[1] * off;
    pos.push(x, T.y[k] - 0.6, z, x, T.y[k] + h, z); uv.push(u, 0, u, 1); u += 4 / 6;
    if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, bambooMat));
}
const bambooTex = canvasTex(64, 32, (g, w, h) => {
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? TH.bamboo[0] : TH.bamboo[1]; g.fillRect(i * 16, 0, 16, h); g.fillStyle = TH.bamboo[2]; g.fillRect(i * 16, 0, 2, h); g.fillRect(i * 16, h * 0.45, 16, 2); }
  g.fillStyle = "#e0312b"; g.fillRect(0, 0, w, 4);
});
const bambooMat = new THREE.MeshLambertMaterial({ map: bambooTex, side: THREE.DoubleSide });
wall(-ROAD_W / 2 - SHOULDER, 2.6);
wall(ROAD_W / 2 + SHOULDER, 2.6);

// Bridges: wherever the ground drops away under the road (overpass, river, valleys) — a deck
// underside, girders along both edges and pillars down to the ground.
const OUT = ROAD_W / 2 + SHOULDER;
const onBridge = new Uint8Array(T.N);
const propCount = {}; // how much roadside scenery went in (games-playtest.mjs checks it)
for (let i = 0; i < T.N; i++) {
  const p = T.pts[i], nn = T.nor[i];
  if (inTunnel(T, i, 2)) continue;
  const gs = [0, -1, 1].map((sg) => groundY(p[0] + nn[0] * sg * OUT * 0.9, p[1] + nn[1] * sg * OUT * 0.9));
  if (Math.min(...gs) < T.y[i] - 2.4) onBridge[i] = 1;
}
// Overlap a little into the banks. Only from real bridge points (& 1): spreading from the points just added
// ran round the whole lap, so one bridge hid every gate, crate, cone and marker post (fixed 2026-12-29).
for (let i = 0; i < T.N; i++) if (onBridge[i] & 1) for (const d of [-2, -1, 1, 2]) onBridge[(i + d + T.N) % T.N] |= 2;
{
  const concreteTex = canvasTex(32, 32, (g, w, h) => { g.fillStyle = "#b9b4aa"; g.fillRect(0, 0, w, h); for (let i = 0; i < 120; i++) { g.fillStyle = R() < 0.5 ? "#a9a49a" : "#c6c1b7"; g.fillRect(R() * w, R() * h, 2, 2); } g.fillStyle = "#8f8a80"; g.fillRect(0, h - 3, w, 3); });
  const conc = new THREE.MeshLambertMaterial({ map: concreteTex, side: THREE.DoubleSide });
  const pos = [], uv = [], idx = [], DEPTH = 3.2;
  const quad = (a, b, c, d) => { const n = pos.length / 3; pos.push(...a, ...b, ...c, ...d); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let i = 0; i < T.N; i++) {
    const j = (i + 1) % T.N; if (!onBridge[i] || !onBridge[j]) continue;
    const P = (k, sg, dy) => { const p = T.pts[k], nn = T.nor[k]; return [p[0] + nn[0] * sg * OUT, T.y[k] + dy, p[1] + nn[1] * sg * OUT]; };
    quad(P(i, -1, -DEPTH), P(i, 1, -DEPTH), P(j, 1, -DEPTH), P(j, -1, -DEPTH)); // underside
    for (const sg of [-1, 1]) quad(P(i, sg, -0.6), P(j, sg, -0.6), P(j, sg, -DEPTH), P(i, sg, -DEPTH)); // girders
  }
  const pillars = [];
  for (let i = 0; i < T.N; i += 6) {
    if (!(onBridge[i] & 1)) continue;
    for (const sg of [-1, 1]) {
      const p = T.pts[i], nn = T.nor[i], x = p[0] + nn[0] * sg * (OUT - 3), z = p[1] + nn[1] * sg * (OUT - 3), gy = groundY(x, z);
      const under = nearTrack(x, z, OUT + 4);
      if (under.low >= 0 && T.y[under.low] < T.y[i] - 3) continue; // that ground is the road below
      if (gy < T.y[i] - DEPTH - 0.5) pillars.push([x, z, gy - 1, T.y[i] - DEPTH]);
    }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, conc));
  }
  if (pillars.length) {
    const pg = new THREE.BoxGeometry(3.2, 1, 3.2); pg.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(pg, conc, pillars.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    pillars.forEach(([x, z, y0, y1], k) => { m4.compose(v.set(x, y0, z), q, sc.set(1, y1 - y0, 1)); im.setMatrixAt(k, m4); });
    im.castShadow = HIGH; scene.add(im);
  }
}

// Tunnel: an arched tube with ceiling lamps, a cap of mountain over it and a stone portal at each mouth.
if (T.tunnel) {
  const K = 12, A = T.tunnel.a, L = T.tunnel.len, pos = [], uv = [], idx = [], lamps = [];
  const tubeTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#5d5a55"; g.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { g.fillStyle = R() < 0.5 ? "#55524d" : "#67645e"; g.fillRect(R() * w, R() * h, 3, 2); } g.fillStyle = "#4a4743"; g.fillRect(0, 0, w, 2); });
  for (let s2 = 0; s2 <= L + 2; s2++) {
    const k = (A - 1 + s2 + T.N) % T.N, p = T.pts[k], nn = T.nor[k];
    for (let q = 0; q <= K; q++) {
      const th = (q / K) * Math.PI, off = Math.cos(th) * OUT, h = Math.sin(th) * TUNNEL_H;
      pos.push(p[0] + nn[0] * off, T.y[k] - 0.6 + h, p[1] + nn[1] * off); uv.push(q / K * 3, s2 / 2);
      if (s2 <= L + 1 && q < K) { const a = s2 * (K + 1) + q, b = a + K + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
    if (s2 % 3 === 1) lamps.push([p[0], T.y[k] + TUNNEL_H - 1.2, p[1], Math.atan2(T.tan[k][1], T.tan[k][0])]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tubeTex, side: THREE.DoubleSide })));
  const lampG = new THREE.BoxGeometry(5, 0.4, 1.2), lampIm = new THREE.InstancedMesh(lampG, new THREE.MeshBasicMaterial({ color: 0xfff1c0 }), lamps.length);
  const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), v4 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  lamps.forEach(([x, y, z, a], k) => { m4.compose(v4.set(x, y, z), q4.setFromEuler(e4.set(0, -a, 0)), one); lampIm.setMatrixAt(k, m4); });
  scene.add(lampIm);
  const lg = new THREE.BufferGeometry(); lg.setAttribute("position", new THREE.Float32BufferAttribute(lamps.flatMap(([x, y, z]) => [x, y - 0.5, z]), 3));
  scene.add(halo(new THREE.Points(lg, new THREE.PointsMaterial({ map: haloTex, color: 0xffe6a8, size: 9, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }))));
  // cap: a strip of mountain over the tube, as wide as the hole cut in the terrain
  const cap = [], cuv = [], cidx = [], W = CORR + 8;
  for (let s2 = 0; s2 <= L; s2++) {
    const k = (A + s2) % T.N, p = T.pts[k], nn = T.nor[k];
    for (const sg of [-1, 1]) { const x = p[0] + nn[0] * sg * W, z = p[1] + nn[1] * sg * W; cap.push(x, Math.max(tunTop(k), groundY(x, z)) + 0.3, z); cuv.push(sg < 0 ? 0 : 6, s2 / 2); }
    cap.push(p[0], tunTop(k) + 3, p[1]); cuv.push(3, s2 / 2);
    if (s2 < L) { const a = s2 * 3; cidx.push(a, a + 2, a + 3, a + 2, a + 5, a + 3, a + 2, a + 1, a + 5, a + 1, a + 4, a + 5); }
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute("position", new THREE.Float32BufferAttribute(cap, 3)); cg.setAttribute("uv", new THREE.Float32BufferAttribute(cuv, 2));
  cg.setIndex(cidx); cg.computeVertexNormals();
  scene.add(new THREE.Mesh(cg, new THREE.MeshLambertMaterial({ map: grassTex, side: THREE.DoubleSide })));
  // portals: a stone wall with an arched opening, facing out of each mouth
  const stoneTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#8a8378"; g.fillRect(0, 0, w, h); g.strokeStyle = "#6a645a"; g.lineWidth = 2; for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < w; x += 16) g.strokeRect(x, y, 16, 16); });
  stoneTex.repeat.set(0.08, 0.08);
  const stone = new THREE.MeshLambertMaterial({ map: stoneTex, side: THREE.DoubleSide });
  for (const [k, dir] of [[A, -1], [(A + L) % T.N, 1]]) {
    const PW = W + 4, PH = TUNNEL_H + 14, sh = new THREE.Shape();
    sh.moveTo(-PW, -1.5); sh.lineTo(PW, -1.5); sh.lineTo(PW, PH); sh.lineTo(-PW, PH); sh.lineTo(-PW, -1.5);
    const hole = new THREE.Path(); hole.moveTo(-OUT, -0.6);
    for (let q = 0; q <= 16; q++) { const th = (q / 16) * Math.PI; hole.lineTo(-Math.cos(th) * OUT, -0.6 + Math.sin(th) * TUNNEL_H); }
    hole.lineTo(OUT, -0.6); sh.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false }); geo.translate(0, 0, -1.5);
    const m = new THREE.Mesh(geo, stone), p = T.pts[k], t = T.tan[k];
    m.position.set(p[0] + t[0] * dir * 2, T.y[k], p[1] + t[1] * dir * 2); m.rotation.y = -Math.atan2(t[1], t[0]) + Math.PI / 2;
    scene.add(m);
  }
}

// Start line + gate
{
  const p = T.pts[0], t = T.tan[0], a = Math.atan2(t[1], t[0]);
  const chk = canvasTex(64, 8, (g, w, h) => { for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? "#111" : "#fff"; g.fillRect(x * 4, y * 4, 4, 4); } }, false);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(4, ROAD_W), new THREE.MeshLambertMaterial({ map: chk }));
  line.rotation.x = -Math.PI / 2; line.rotation.z = -a; line.position.set(p[0], T.y[0] + 0.1, p[1]); scene.add(line);
  const gate = new THREE.Group();
  const post = new THREE.MeshLambertMaterial({ color: 0x2b2b30 });
  for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 13.6, 1.6), post); m.position.set(0, 6.2, s * (ROAD_W / 2 + 3)); gate.add(m); }
  const banner = canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = "#151515"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = "#ffd23f"; g.fillRect(x, 0, 16, 6); g.fillRect(x + 16, h - 6, 16, 6); }
    g.fillStyle = "#ffd23f"; g.font = "italic 900 38px ui-monospace, monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("MONKEKART", w / 2, h / 2 + 2);
  }, false);
  const bm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 4, ROAD_W + 8), [new THREE.MeshBasicMaterial({ map: banner }), new THREE.MeshBasicMaterial({ map: banner }), post, post, post, post]);
  bm.position.y = 12; bm.rotation.y = 0; gate.add(bm);
  gate.position.set(p[0], T.y[0], p[1]); gate.rotation.y = -a; scene.add(gate);
}

// Boost pads (scrolling chevrons)
const padTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = "#1a1030"; g.fillRect(0, 0, w, h);
  g.strokeStyle = "#ffd23f"; g.lineWidth = 9; g.lineCap = "round";
  for (const y of [14, 46]) { g.beginPath(); g.moveTo(10, y + 10); g.lineTo(32, y - 8); g.lineTo(54, y + 10); g.stroke(); }
});
padTex.repeat.set(1, 2);
const padMat = new THREE.MeshBasicMaterial({ map: padTex, transparent: true, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const padGlow = new THREE.MeshBasicMaterial({ map: haloTex, color: 0xffc83a, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
// Each pad is a quad laid on the road surface (RV 3 roads climb and dip).
for (const pad of T.pads) {
  const p = T.pts[pad.i], nn = T.nor[pad.i], t = T.tan[pad.i], pos = [];
  for (const [f, sd] of [[-3.5, -4.5], [-3.5, 4.5], [3.5, 4.5], [3.5, -4.5]]) {
    const x = p[0] + t[0] * f + nn[0] * (pad.off + sd), z = p[1] + t[1] * f + nn[1] * (pad.off + sd);
    pos.push(x, heightAt(T, pad.i, x, z) + 0.12, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, padMat));
  // light pooling round the pad (a bigger soft quad under it)
  const gp = [];
  for (const [f, sd] of [[-6, -7.5], [-6, 7.5], [6, 7.5], [6, -7.5]]) {
    const x = p[0] + t[0] * f + nn[0] * (pad.off + sd), z = p[1] + t[1] * f + nn[1] * (pad.off + sd);
    gp.push(x, heightAt(T, pad.i, x, z) + 0.1, z);
  }
  const gg = new THREE.BufferGeometry();
  gg.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3));
  gg.setAttribute("uv", new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  gg.setIndex([0, 2, 1, 0, 3, 2]);
  scene.add(halo(new THREE.Mesh(gg, padGlow)));
}

// Kicker ramps (RV 4): yellow and black stripes across the road up the ramp, a red lip line.
const kickTex = canvasTex(64, 64, (g, w, h) => {
  g.fillStyle = "#1a1a1a"; g.fillRect(0, 0, w, h); g.fillStyle = "#ffd23f";
  for (let k = -2; k < 4; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 16, 0); g.lineTo(k * 32 + 16 + 64, h); g.lineTo(k * 32 + 64, h); g.fill(); }
});
const kickMat = new THREE.MeshBasicMaterial({ map: kickTex, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const lipMat = new THREE.MeshBasicMaterial({ color: "#e0312b", polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
for (const jmp of T.jumps || []) {
  const pos = [], uv = [], idx = [], half = ROAD_W / 2;
  for (let k = 0; k <= KICK; k++) {
    const i = (jmp.i - KICK + k + T.N) % T.N, p = T.pts[i], nn = T.nor[i];
    for (const sg of [-1, 1]) { pos.push(p[0] + nn[0] * sg * half, T.y[i] + 0.1, p[1] + nn[1] * sg * half); uv.push(sg < 0 ? 0 : ROAD_W / 8, k / 2); }
    if (k) { const b = (k - 1) * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, kickMat));
  const p = T.pts[jmp.i], nn = T.nor[jmp.i], t = T.tan[jmp.i], lip = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, ROAD_W), lipMat);
  lip.position.set(p[0], T.y[jmp.i] + 0.15, p[1]); lip.rotation.y = -Math.atan2(t[1], t[0]); scene.add(lip);
  // a sign on each side of the kicker
  for (const sg of [-1, 1]) {
    const q = T.pts[(jmp.i - KICK - 4 + T.N) % T.N], qn = T.nor[(jmp.i - KICK - 4 + T.N) % T.N];
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6, 0.5), new THREE.MeshLambertMaterial({ color: "#333" }));
    post.position.set(q[0] + qn[0] * sg * (half + 4), T.y[(jmp.i - KICK - 4 + T.N) % T.N] + 3, q[1] + qn[1] * sg * (half + 4)); scene.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.4, 4), kickMat);
    board.position.set(post.position.x, post.position.y + 3.4, post.position.z); board.rotation.y = -Math.atan2(t[1], t[0]); scene.add(board);
  }
}

// Hazards (RV 5): banana peels and oil slicks lying on the road.
const peelMat = new THREE.MeshLambertMaterial({ color: 0xffd23f, flatShading: true }), peelTip = new THREE.MeshLambertMaterial({ color: 0x5a3a12 });
const oilTex = canvasTex(64, 64, (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(16,12,24,0.95)"); gr.addColorStop(0.75, "rgba(30,20,50,0.9)"); gr.addColorStop(1, "rgba(30,20,50,0)");
  g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = "rgba(120,90,255,0.35)"; g.beginPath(); g.ellipse(24, 26, 12, 5, -0.5, 0, 7); g.fill(); g.fillStyle = "rgba(60,220,200,0.25)"; g.beginPath(); g.ellipse(40, 38, 9, 4, 0.4, 0, 7); g.fill();
}, false);
const oilMat = new THREE.MeshBasicMaterial({ map: oilTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
for (const h of T.hazards || []) {
  const [x, z] = hazardXZ(T, h), y = heightAt(T, h.i, x, z), t = T.tan[h.i];
  if (h.kind === "oil") {
    const m = new THREE.Mesh(new THREE.CircleGeometry(OIL_R, 20), oilMat); m.rotation.x = -Math.PI / 2; m.position.set(x, y + 0.14, z); scene.add(m);
    continue;
  }
  // a peel: a little stem and three flaps splayed on the road, at 2× real size so it reads at speed
  const g = new THREE.Group(); g.position.set(x, y + 0.2, z); g.rotation.y = -Math.atan2(t[1], t[0]) + 0.6; g.scale.setScalar(PEEL_R / 2);
  g.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.7, 1.2), peelMat)));
  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4), peelTip); stem.position.y = 0.6; g.add(stem);
  for (let k = 0; k < 3; k++) {
    const flap = new THREE.Group(); flap.rotation.y = k * Math.PI * 2 / 3;
    const f = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.25, 0.9), peelMat); f.position.set(1.5, 0, 0); f.rotation.z = -0.25; flap.add(f);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.27, 0.6), peelTip); tip.position.set(2.6, 0.25, 0); flap.add(tip);
    g.add(flap);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
}

// Wind (Phase 2, 2026-12-03): canopies and grass tufts sway a little, per instance out of step.
const sway = { value: 0 };
function swayIt(m, amp = 0.07) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSway = sway;
    sh.vertexShader = "uniform float uSway;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
#ifdef USE_INSTANCING
  float swPh = instanceMatrix[3].x * 0.05 + instanceMatrix[3].z * 0.031;
  transformed.x += sin(uSway * 1.4 + swPh) * ${amp.toFixed(3)} * (position.y + 1.0);
  transformed.z += cos(uSway * 1.1 + swPh) * ${(amp * 0.7).toFixed(3)} * (position.y + 1.0);
#endif`);
  };
  return m;
}
// Scenery: palm-ish trees and giant bananas, never on the track.
function offTrack(x, z, clear) {
  for (let i = 0; i < T.N; i += 3) { const p = T.pts[i]; if ((p[0] - x) ** 2 + (p[1] - z) ** 2 < clear * clear) return false; }
  if (river && Math.abs((x - river.x) * river.dz - (z - river.z) * river.dx) < 24) return false;
  return true;
}
{
  const spots = [];
  const ext = T.pts.reduce((m, p) => Math.max(m, Math.abs(p[0]), Math.abs(p[1])), 0) + 160;
  for (let tries = 0; tries < 5000 && spots.length < 260; tries++) {
    const x = (R() - 0.5) * 2 * ext, z = (R() - 0.5) * 2 * ext;
    if (offTrack(x, z, ROAD_W / 2 + SHOULDER + 7 + R() * 30)) spots.push([x, z, 0.7 + R() * 0.9, R() * 6.28]);
  }
  const trunkG = new THREE.CylinderGeometry(0.9, 1.4, 1, 6); trunkG.translate(0, 0.5, 0);
  const leafG = new THREE.IcosahedronGeometry(1, 0);
  const trunks = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: TH.trunk }), spots.length);
  // White material so each canopy takes its own colour from the theme (mixed autumn leaves, snow caps).
  const leaves = new THREE.InstancedMesh(leafG, swayIt(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true })), spots.length * 2);
  // Phase 2: about a third of the trees are pines (two stacked cones, always evergreen). Picked from
  // their own random stream; the R() calls below run for every tree so nothing else moves.
  const PR = rng(T.seed ^ 0x9e37), pine = spots.map(() => PR() < 0.33);
  const coneG = new THREE.ConeGeometry(1, 1, 7); coneG.translate(0, 0.5, 0);
  const pines = new THREE.InstancedMesh(coneG, swayIt(new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 0.05), pine.filter(Boolean).length * 2);
  const PINE = [0x2f5d34, 0x28502d, 0x3a6b3c];
  const leafCol = new THREE.Color(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  let pk = 0;
  spots.forEach(([x, z, s, r], i) => {
    const h = 14 * s;
    const gy = groundY(x, z);
    m4.compose(new THREE.Vector3(x, gy - 0.6, z), q.setFromEuler(e.set(0, r, 0)), new THREE.Vector3(s, h + 0.6, s)); trunks.setMatrixAt(i, m4);
    m4.compose(new THREE.Vector3(x, gy + h + 3 * s, z), q.setFromEuler(e.set(R(), r, R())), new THREE.Vector3(7 * s, 4.5 * s, 7 * s)); leaves.setMatrixAt(i * 2, pine[i] ? zero : m4);
    m4.compose(new THREE.Vector3(x + 2 * s, gy + h + 0.5 * s, z - 1.5 * s), q.setFromEuler(e.set(R(), r + 1, R())), new THREE.Vector3(5 * s, 3.5 * s, 5 * s)); leaves.setMatrixAt(i * 2 + 1, pine[i] ? zero : m4);
    leaves.setColorAt(i * 2, leafCol.setHex(TH.leaves[Math.floor(R() * TH.leaves.length)]));
    leaves.setColorAt(i * 2 + 1, leafCol.setHex(TH.leaves[Math.floor(R() * TH.leaves.length)]));
    if (pine[i]) {
      m4.compose(new THREE.Vector3(x, gy + h * 0.45, z), q.setFromEuler(e.set(0, r, 0)), new THREE.Vector3(6 * s, 11 * s, 6 * s)); pines.setMatrixAt(pk, m4);
      pines.setColorAt(pk++, leafCol.setHex(PINE[Math.floor(PR() * PINE.length)]));
      m4.compose(new THREE.Vector3(x, gy + h * 0.45 + 6 * s, z), q.setFromEuler(e.set(0, r + 0.5, 0)), new THREE.Vector3(4.2 * s, 9 * s, 4.2 * s)); pines.setMatrixAt(pk, m4);
      pines.setColorAt(pk++, leafCol.setHex(PINE[Math.floor(PR() * PINE.length)]));
    }
  });
  scene.add(trunks, leaves);
  if (pk) scene.add(pines);
  // a few giant bananas lying in the infield/outfield
  const banG = new THREE.TorusGeometry(10, 2.6, 8, 18, Math.PI * 0.75);
  const banM = new THREE.MeshLambertMaterial({ color: TH.banana, flatShading: true });
  let placed = 0;
  for (let tries = 0; tries < 800 && placed < 6; tries++) {
    const x = (R() - 0.5) * 2 * ext * 0.8, z = (R() - 0.5) * 2 * ext * 0.8;
    if (!offTrack(x, z, ROAD_W / 2 + SHOULDER + 22)) continue;
    const b = new THREE.Mesh(banG, banM); b.position.set(x, groundY(x, z) + 2.6, z); b.rotation.set(Math.PI / 2, 0, R() * 6.28); scene.add(b); placed++;
  }
}
// Grass tufts and flowers along the foot of the barriers (Phase 2, 2026-12-03): two crossed quads
// each, instanced; half as many on low. Own random stream; none in the tunnel or on a viaduct.
{
  const tr = rng(T.seed ^ 0x7f1d);
  const blades = (g, w, h, cols) => {
    for (let i = 0; i < 26; i++) {
      const x0 = 6 + tr() * (w - 12), tip = h * (0.12 + tr() * 0.4);
      g.strokeStyle = cols[i % cols.length]; g.lineWidth = 3.5 + tr() * 2.5; g.lineCap = "round";
      g.beginPath(); g.moveTo(x0, h); g.quadraticCurveTo(x0 + (tr() - 0.5) * 10, h * 0.6, x0 + (tr() - 0.5) * 22, tip); g.stroke();
    }
  };
  const tuftTex = canvasTex(64, 64, (g, w, h) => blades(g, w, h, [TH.grass[1], TH.grass[2], TH.grass[3] || TH.grass[1]]), false);
  const flowerTex = canvasTex(64, 64, (g, w, h) => {
    blades(g, w, h, [TH.grass[2], TH.grass[3] || TH.grass[1]]);
    const cols = ["#ff7ab6", "#ffd23f", "#ffffff", "#b98bff"];
    for (let i = 0; i < 6; i++) { const x = 10 + tr() * (w - 20), y = 8 + tr() * h * 0.45; g.fillStyle = cols[i % cols.length]; g.beginPath(); g.arc(x, y, 4 + tr() * 2, 0, 6.28); g.fill(); g.fillStyle = "#ffcf3a"; g.beginPath(); g.arc(x, y, 1.6, 0, 6.28); g.fill(); }
  }, false);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(Array(8).fill([0, 1, 0]).flat(), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const tufts = [], flowers = [], m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const EDGE = ROAD_W / 2 + SHOULDER;
  for (let i = 0; i < T.N; i += HIGH ? 2 : 4) for (const sg of [-1, 1]) {
    if (inTunnel(T, i, 3)) continue;
    const p = T.pts[i], nn = T.nor[i], inside = tr() < 0.45, d = inside ? EDGE - 0.8 - tr() * 1.4 : EDGE + 1.5 + tr() * 6;
    const x = p[0] + nn[0] * sg * d, z = p[1] + nn[1] * sg * d;
    const out = groundY(p[0] + nn[0] * sg * (EDGE + 3), p[1] + nn[1] * sg * (EDGE + 3));
    if (out < T.y[i] - 3) continue; // viaduct: the ground falls away past the barrier
    const y = inside ? T.y[i] + 0.02 : out - 0.05, s = 0.9 + tr() * 0.9; // flat ground just past the barrier
    m4.compose(v.set(x, y, z), q.setFromEuler(e.set(0, tr() * 3.14, 0)), sc.set(1.7 * s, 1.3 * s, 1.7 * s));
    (!TH.snow && tr() < 0.18 ? flowers : tufts).push(m4.clone());
  }
  for (const [list, tex] of [[tufts, tuftTex], [flowers, flowerTex]]) {
    if (!list.length) continue;
    // No mipmaps: a cut-out's clear pixels are black, and shrinking them in darkened the blades to black.
    tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const im = new THREE.InstancedMesh(geo, swayIt(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide }), 0.06), list.length);
    list.forEach((m, k) => im.setMatrixAt(k, m));
    scene.add(im);
  }
}

// Roadside props, close to the road so they stream past: marker posts on both barriers
// every 12 units, plus cones, tyre stacks and flag poles just outside, more of them on corners.
{
  const outer = ROAD_W / 2 + SHOULDER, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const posts = [], cones = [], tyres = [], flags = [];
  const solid = (i) => !onBridge[i] && !inTunnel(T, i, 3);
  for (let i = 0; i < T.N; i += 3) for (const sg of [-1, 1]) if (solid(i)) posts.push([i, sg]);
  for (let i = 6; i < T.N; i += 5) {
    if (!solid(i)) continue;
    const bend = Math.abs(T.curv[i]) > 0.012;
    if (!bend && R() < 0.55) continue;
    const sg = bend ? (T.curv[i] > 0 ? 1 : -1) * (R() < 0.8 ? 1 : -1) : (R() < 0.5 ? -1 : 1);
    const k = R();
    (k < 0.45 ? cones : k < 0.8 ? tyres : flags).push([i, sg, outer + 2.5 + R() * 4]);
  }
  const at = (i, sg, off, y) => { const p = T.pts[i], nn = T.nor[i]; return v.set(p[0] + nn[0] * sg * off, T.y[i] + y, p[1] + nn[1] * sg * off); };
  const yaw = (i) => q.setFromEuler(e.set(0, -Math.atan2(T.tan[i][1], T.tan[i][0]), 0));
  const inst = (geo, mat, list, place) => {
    const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((it, j) => { place(it); im.setMatrixAt(j, m4); });
    im.count = list.length; scene.add(im); return im;
  };
  const postTex = canvasTex(8, 32, (g, w, h) => { g.fillStyle = "#f4f4f0"; g.fillRect(0, 0, w, h); g.fillStyle = "#e0312b"; g.fillRect(0, 0, w, h * 0.3); g.fillStyle = "#ffd23f"; g.fillRect(0, h * 0.3, w, h * 0.08); }, false);
  const postG = new THREE.BoxGeometry(0.7, 4.4, 0.7); postG.translate(0, 2.2, 0);
  inst(postG, new THREE.MeshLambertMaterial({ map: postTex }), posts, ([i, sg]) => m4.compose(at(i, sg, outer + 0.6, -0.6), yaw(i), sc.set(1, 1, 1)));
  const coneG = new THREE.ConeGeometry(1.1, 3, 8); coneG.translate(0, 1.5, 0);
  inst(coneG, new THREE.MeshLambertMaterial({ color: 0xff7a1a, flatShading: true }), cones, ([i, sg, off]) => m4.compose(at(i, sg, off, -0.1), yaw(i), sc.set(1, 1, 1)));
  const tyreG = new THREE.TorusGeometry(1.5, 0.75, 6, 12); tyreG.rotateX(Math.PI / 2);
  const tyreM = new THREE.MeshLambertMaterial({ color: 0x1d1d22, flatShading: true });
  for (const lvl of [0, 1, 2]) inst(tyreG, tyreM, tyres, ([i, sg, off]) => m4.compose(at(i, sg, off, 0.2 + lvl * 1.45), yaw(i), sc.set(1, 1, 1)));
  const poleG = new THREE.CylinderGeometry(0.25, 0.25, 9, 5); poleG.translate(0, 4.5, 0);
  inst(poleG, new THREE.MeshLambertMaterial({ color: 0x2b2b30 }), flags, ([i, sg, off]) => m4.compose(at(i, sg, off, -0.6), yaw(i), sc.set(1, 1, 1)));
  const flagG = new THREE.PlaneGeometry(3.4, 2.2); flagG.translate(1.7, 7.4, 0);
  const flagTex = canvasTex(32, 20, (g, w, h) => { g.fillStyle = "#ffd23f"; g.fillRect(0, 0, w, h); g.fillStyle = "#151515"; for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) if ((x + y) % 2) g.fillRect(x * 8, y * 7, 8, 7); }, false);
  inst(flagG, new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide }), flags, ([i, sg, off]) => m4.compose(at(i, sg, off, -0.6), yaw(i), sc.set(1, 1, 1)));
}

// Monke Camp: carved tiki gates over the road on the straights (5 a lap), crate stacks on every bend.
{
  const CR = rng(T.seed ^ 0x71c1), outer = ROAD_W / 2 + SHOULDER;
  const tikiTex = canvasTex(32, 96, (g, w, h) => {
    for (let f = 0; f < 3; f++) {
      const y = f * 32;
      g.fillStyle = ["#8a5a2e", "#a06a36", "#7a4e26"][f]; g.fillRect(0, y, w, 32);
      g.fillStyle = "#3a2410"; g.fillRect(5, y + 7, 8, 6); g.fillRect(19, y + 7, 8, 6);
      g.fillStyle = "#f2e2b0"; g.fillRect(7, y + 9, 4, 3); g.fillRect(21, y + 9, 4, 3);
      g.fillStyle = "#3a2410"; g.fillRect(14, y + 13, 4, 7); g.fillRect(6, y + 22, 20, 6);
      g.fillStyle = "#f2e2b0"; for (let x = 8; x < 25; x += 4) g.fillRect(x, y + 23, 2, 4);
      g.fillStyle = "#e0312b"; g.fillRect(0, y + 30, w, 2);
    }
  }, false);
  const campTex = canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = TH.banner.bg; g.fillRect(0, 0, w, h);
    g.fillStyle = TH.bamboo[0]; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    g.fillStyle = TH.banner.fg; g.font = "italic 900 36px ui-monospace, monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(TH.banner.text, w / 2, h / 2 + 2); for (const x of [70, w - 70]) { g.strokeStyle = TH.banner.fg; g.lineWidth = 9; g.lineCap = "round"; g.beginPath(); g.arc(x, 14, 22, 0.5, 2.5); g.stroke(); }
  }, false);
  const tikiM = new THREE.MeshLambertMaterial({ map: tikiTex }), barM = new THREE.MeshLambertMaterial({ map: bambooTex }), dark = new THREE.MeshLambertMaterial({ color: 0x5a3a1c });
  const bannerM = new THREE.MeshBasicMaterial({ map: campTex, side: THREE.DoubleSide });
  const leafM = new THREE.MeshLambertMaterial({ color: TH.gateLeaf, flatShading: true, side: THREE.DoubleSide });
  const gateAt = [];
  const straight = (i) => { for (let d = -8; d <= 8; d++) { const k = (i + d + T.N) % T.N; if (Math.abs(T.curv[k]) > 0.01 || inTunnel(T, k, 4)) return false; } return true; };
  const nearPad = (i) => T.pads.some((p) => Math.min(Math.abs(p.i - i), T.N - Math.abs(p.i - i)) < 14);
  if (!ERA) for (const f of [0.1, 0.3, 0.5, 0.7, 0.88]) { // Solana Cup tracks hang their own signs (racer-eras.js)
    for (let d = 0; d < T.N * 0.08; d++) { const i = Math.floor(T.N * f + d) % T.N; if (straight(i) && !nearPad(i) && i > 20) { gateAt.push(i); break; } }
  }
  // Each kind of part is one instanced mesh for all the gates. On raised road (RV 6 viaducts) the feet
  // stand on stilts down to the ground, so every track gets its gates.
  if (gateAt.length) {
    const span = outer + 3, G = gateAt.length, base = new THREE.Matrix4(), loc = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const part = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n * G); m.count = 0; m.frustumCulled = false; scene.add(m); return m; };
    const put = (m, x, y, z, rx = 0, ry = 0, rz = 0, sy = 1) => m.setMatrixAt(m.count++, loc.compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), sc.set(1, sy, 1)).premultiply(base));
    const posts = part(new THREE.BoxGeometry(3, 15, 3), [tikiM, tikiM, dark, dark, tikiM, tikiM], 2), caps = part(new THREE.ConeGeometry(2.6, 3.4, 4), leafM, 2), stilts = part(new THREE.BoxGeometry(2.6, 1, 2.6), dark, 2);
    const bars = part(new THREE.CylinderGeometry(0.9, 0.9, span * 2 + 6, 8), barM, 1), banners = part(new THREE.PlaneGeometry(span * 1.1, span * 0.14), bannerM, 1), fringe = part(new THREE.PlaneGeometry(1.4, 3.2), leafM, 7);
    for (const i of gateAt) {
      const p = T.pts[i], t = T.tan[i], nn = T.nor[i], y0 = T.y[i] - 0.6;
      base.makeRotationY(-Math.atan2(t[1], t[0])).setPosition(p[0], y0, p[1]);
      for (const sg of [-1, 1]) {
        put(posts, 0, 6.9, sg * span); put(caps, 0, 16, sg * span, 0, Math.PI / 4);
        const drop = y0 - 0.6 - groundY(p[0] + nn[0] * sg * span, p[1] + nn[1] * sg * span);
        if (drop > 0.5) put(stilts, 0, -0.6 - drop / 2 - 0.5, sg * span, 0, 0, 0, drop + 1);
      }
      put(bars, 0, 14, 0, Math.PI / 2); put(banners, -0.3, 11.4, 0, 0, -Math.PI / 2);
      for (let k = -3; k <= 3; k++) put(fringe, 0.7, 12.3, k * span * 0.3 + (k % 2) * 2, 0, Math.PI / 2, (k % 2) * 0.3);
    }
  }
  // crates
  const crateTex = canvasTex(32, 32, (g, w, h) => {
    g.fillStyle = "#b07a3c"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#8a5a2a"; for (const y of [8, 16, 24]) g.fillRect(0, y, w, 1);
    g.fillStyle = "#6a4420"; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
    g.strokeStyle = "#6a4420"; g.lineWidth = 3; g.beginPath(); g.moveTo(3, 3); g.lineTo(w - 3, h - 3); g.stroke();
    g.strokeStyle = "#ffd23f"; g.lineWidth = 3; g.beginPath(); g.arc(w / 2 + 6, 6, 7, 0.6, 2.4); g.stroke();
  }, false);
  // Crates: a stack on the outside of every bend (2026-11-13: was only the sharpest few, ~2 a lap,
  // hidden behind the wall) and a pile at the foot of each tiki gate. C = 4.2 m boxes.
  const crates = [], C = 4.2;
  const pile = (i, sg, off, n) => {
    const base = Math.min(n, 3);
    for (let k = 0; k < base; k++) crates.push([i, sg, off + k * (C + 0.3), C / 2 - 0.6, CR() * 0.5]);
    for (let k = 0; k < n - base; k++) crates.push([i, sg, off + (k + 0.5) * (C + 0.3), C * 1.5 - 0.6, CR() * 0.5]);
  };
  for (let i = 10; i < T.N; i += 9) {
    if (Math.abs(T.curv[i]) < 0.006 || gateAt.some((g) => Math.abs(g - i) < 10) || onBridge[i] || inTunnel(T, i, 4)) continue;
    pile(i, T.curv[i] > 0 ? -1 : 1, outer + 3 + CR() * 3, 2 + Math.floor(CR() * 4));
  }
  for (const i of gateAt) if (!onBridge[(i + 3) % T.N]) for (const sg of [-1, 1]) pile((i + 3) % T.N, sg, outer + 6.5, 3 + Math.floor(CR() * 3));
  propCount.gates = gateAt.length; propCount.crates = crates.length; propCount.gateAt = gateAt;
  if (crates.length) {
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(C, C, C), new THREE.MeshLambertMaterial({ map: crateTex }), crates.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    crates.forEach(([i, sg, off, y, r], j) => {
      const p = T.pts[i], nn = T.nor[i], x = p[0] + nn[0] * sg * off, z = p[1] + nn[1] * sg * off;
      m4.compose(v.set(x, groundY(x, z) + 0.6 + y, z), q.setFromEuler(e.set(0, -Math.atan2(T.tan[i][1], T.tan[i][0]) + r, 0)), one);
      im.setMatrixAt(j, m4);
    });
    scene.add(im);
  }
}

// ── Solana Cup scenery ── (racer-eras.js; null on every daily track)
const era = ERA ? buildEra(ERA, { scene, T, canvasTex, groundY, offTrack, heightAt, hazardXZ, rng, high: HIGH, inTunnel, ROAD_W, SHOULDER, BOUNCE_R, halo, haloTex }) : null;

// ── The kart ── (2026-11-14, owner: Monke RC → MonkeKart, "do the go-kart look"): a low tube
// frame, fat slicks, side pods, nose fairing with a number plate, bumpers, steering wheel, bucket
// seat and a side engine with an exhaust (the boost flame comes out of it). Looks only: the
// physics footprint is unchanged. x is forward.
function buildCar(ghostCar, C = { hull: HULL, trim: TRIM, glow: GLOW }) {
  // root (position/heading) → wheels, and chassis (body on its springs: roll, pitch, heave).
  const g = new THREE.Group(), chassis = new THREE.Group(); g.add(chassis);
  const mat = (c) => ghostCar ? new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.32, depthWrite: false }) : new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  // Phase 2: glossy paint and chrome — a sun highlight and the sky mirrored in them (envTex); tyres and tray stay matte.
  const gloss = (c, shine, refl) => ghostCar ? mat(c) : new THREE.MeshPhongMaterial({ color: c, shininess: shine, specular: 0x555555, envMap: envTex, combine: THREE.MixOperation, reflectivity: refl, flatShading: true });
  const hull = gloss(C.hull, 70, 0.14), trim = gloss(C.trim, 70, 0.14), dark = mat(0x18181c), steel = gloss(0xd4dae2, 120, 0.7), glow = ghostCar ? hull : new THREE.MeshBasicMaterial({ color: C.glow });
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); chassis.add(o); return o; };
  const tube = (len, r = 0.16) => new THREE.CylinderGeometry(r, r, len, 6);
  // floor tray + tube rails
  add(new THREE.BoxGeometry(6.6, 0.22, 2.6), dark, -0.2, 0.75, 0);
  for (const z of [-1.45, 1.45]) add(tube(7.2), steel, -0.1, 0.85, z, 0, 0, Math.PI / 2);
  // nose fairing (sloped wedge) + number plate
  add(new THREE.BoxGeometry(2.0, 0.7, 3.0), hull, 3.6, 1.15, 0, 0, 0, -0.32);
  add(new THREE.BoxGeometry(0.08, 0.9, 1.3), glow, 4.55, 1.35, 0, 0, 0, -0.32);
  // front bumper bar + rear bumper loop
  add(tube(4.6), steel, 4.7, 0.85, 0, Math.PI / 2);
  add(tube(5.8, 0.2), steel, -4.25, 1.05, 0, Math.PI / 2);
  for (const z of [-2.9, 2.9]) add(tube(1.1, 0.2), steel, -3.75, 1.05, z, 0, 0, Math.PI / 2);
  // side pods between the wheels
  for (const sg of [-1, 1]) add(new THREE.BoxGeometry(3.0, 0.75, 0.9), hull, 0.0, 1.05, sg * 2.15);
  // steering column + wheel
  add(tube(1.7, 0.12), steel, 1.55, 1.55, 0, 0, 0, 1.0);
  const sw = add(new THREE.TorusGeometry(0.62, 0.13, 6, 14), dark, 0.85, 2.1, 0, 0, Math.PI / 2, 0); sw.rotation.z = 0.5;
  // bucket seat
  add(new THREE.BoxGeometry(1.6, 0.35, 1.9), trim, -1.0, 1.05, 0);
  add(new THREE.BoxGeometry(0.35, 1.8, 1.9), trim, -1.85, 1.85, 0, 0, 0, 0.25);
  // the engine behind the seat is the Saga Monkes logo in 3D (kart-engine.js, 2026-12-17); twin pipes, twin flames
  const engine = ghostCar ? null : buildLogoEngine({ gloss, mat, lod: C.noShadow ? 0.6 : 1 });
  if (engine) chassis.add(engine.root);
  // trim stripe on the nose
  add(new THREE.BoxGeometry(1.9, 0.06, 0.5), glow, 3.55, 1.52, 0, 0, 0, -0.32);
  const wheels = [];
  for (const [x, z, r, w] of [[3.0, 2.55, 1.05, 1.0], [3.0, -2.55, 1.05, 1.0], [-2.85, 2.7, 1.25, 1.6], [-2.85, -2.7, 1.25, 1.6]]) {
    const wheelG = new THREE.CylinderGeometry(r, r, w, 14); wheelG.rotateX(Math.PI / 2);
    const hubG = new THREE.CylinderGeometry(r * 0.48, r * 0.48, w + 0.05, 8); hubG.rotateX(Math.PI / 2);
    const pivot = new THREE.Group(); pivot.position.set(x, r, z);
    const wm = new THREE.Mesh(wheelG, dark); wm.add(new THREE.Mesh(hubG, trim));
    pivot.add(wm); g.add(pivot); wheels.push({ pivot, w: wm, front: x > 0 });
  }
  if (!ghostCar && !C.noShadow) g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { root: g, chassis, wheels, hull, engine };
}
/** The boost flame: one out of each exhaust (the second rides on the first, so it flickers with it). */
function boostFlame(color) {
  const fl = new THREE.Mesh(new THREE.ConeGeometry(0.9, 4, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }));
  fl.rotation.z = Math.PI / 2; fl.position.set(EXHAUST[0].x - 1.4, EXHAUST[0].y, EXHAUST[0].z); fl.scale.setScalar(0.7); fl.visible = false;
  const twin = new THREE.Mesh(fl.geometry, fl.material); twin.position.z = (EXHAUST[1].z - EXHAUST[0].z) / 0.55; fl.add(twin); // flames only show at z scale 0.55
  return fl;
}
const car = buildCar(false);
car.root.rotation.order = "YXZ";
scene.add(car.root);

// ── Garage (RV 5): looks bought in the app (src/lib/racer/kartItems.ts has the ids and prices; the app
// sends what this holder owns). Since 2026-11-24 each look is bananas + $usd in SOL/USDC/SKR, paid in the
// app's own currency picker (SKR gets skrOff). The pick is per device. Looks only, never speed.
const KART = {
  kart_wheels_gold: { slot: "wheels", name: "Gold rims", hub: 0xffc531, tire: 0x3a2a10 },
  kart_wheels_neon: { slot: "wheels", name: "Neon rims", hub: 0x39ff88, tire: 0x111114, glow: true },
  kart_wheels_chrome: { slot: "wheels", name: "Chrome rims", hub: 0xe8eef5, tire: 0x26262c },
  kart_trail_banana: { slot: "trail", name: "Banana trail", colors: ["#ffd23f", "#ffe680", "#f5b800"] },
  kart_trail_rainbow: { slot: "trail", name: "Rainbow trail", rainbow: true },
  kart_trail_fire: { slot: "trail", name: "Fire trail", colors: ["#ff5a1a", "#ffb020", "#ff2a2a"] },
  kart_horn_honk: { slot: "horn", name: "Clown honk" },
  kart_horn_monke: { slot: "horn", name: "Monke call" },
  kart_horn_air: { slot: "horn", name: "Air horn" },
  // Garage phase 1 (2026-11-24): paint jobs on the body panels, boost flame colours, underglow.
  kart_paint_flames: { slot: "paint", name: "Hot flames", paint: "flames" },
  kart_paint_checker: { slot: "paint", name: "Checker", paint: "checker" },
  kart_paint_camo: { slot: "paint", name: "Jungle camo", paint: "camo" },
  kart_paint_solana: { slot: "paint", name: "Solana fade", paint: "solana" },
  kart_paint_banana: { slot: "paint", name: "Banana stripes", paint: "banana" },
  kart_paint_holo: { slot: "paint", name: "Holo", paint: "holo" },
  kart_flame_blue: { slot: "flame", name: "Blue flame", c: ["#3ab8ff", "#bfe9ff"] },
  kart_flame_purple: { slot: "flame", name: "Purple flame", c: ["#9945ff", "#e0c4ff"] },
  kart_flame_green: { slot: "flame", name: "Toxic flame", c: ["#39ff6a", "#d4ffb0"] },
  kart_flame_gold: { slot: "flame", name: "Gold flame", c: ["#ffc531", "#fff1b8"] },
  kart_glow_lime: { slot: "glow", name: "Lime glow", c: "#7dff3a" },
  kart_glow_pink: { slot: "glow", name: "Pink glow", c: "#ff4fd8" },
  kart_glow_cyan: { slot: "glow", name: "Cyan glow", c: "#2ee6ff" },
  kart_glow_solana: { slot: "glow", name: "Solana glow", c: "solana" },
  // Garage phase 2 (2026-11-24): body kits on the frame and gear on the driver's head. Looks only —
  // the physics footprint never changes (hover/monster only move the drawing).
  kart_body_wings: { slot: "body", name: "Race wings", kit: "wings" },
  kart_body_cage: { slot: "body", name: "Roll cage", kit: "cage" },
  kart_body_rocket: { slot: "body", name: "Banana rockets", kit: "rocket" },
  kart_body_monster: { slot: "body", name: "Monster tires", kit: "monster" },
  kart_body_hover: { slot: "body", name: "Hover kit", kit: "hover" },
  kart_gear_helmet: { slot: "gear", name: "Race helmet", gear: "helmet" },
  kart_gear_goggles: { slot: "gear", name: "Aviator goggles", gear: "goggles" },
  kart_gear_crown: { slot: "gear", name: "Gold crown", gear: "crown" },
  kart_gear_cowboy: { slot: "gear", name: "Cowboy hat", gear: "cowboy" },
  // Garage phase 3 (2026-11-24): finish moves — played when you cross the line.
  kart_finish_confetti: { slot: "finish", name: "Confetti pop", fin: "confetti" },
  kart_finish_fireworks: { slot: "finish", name: "Fireworks", fin: "fireworks" },
  kart_finish_bananas: { slot: "finish", name: "Banana rain", fin: "bananas" },
  kart_finish_donut: { slot: "finish", name: "Victory donut", fin: "donut" },
};
const SLOTS = ["paint", "body", "wheels", "gear", "flame", "glow", "trail", "horn", "finish", "sets"];
// Paint jobs: one small canvas pattern each, laid over the body panels (the hull material).
const PAINT_TEX = {};
function paintTex(kind) {
  if (PAINT_TEX[kind]) return PAINT_TEX[kind];
  const t = canvasTex(64, 64, (g, w, h) => {
    if (kind === "flames") {
      g.fillStyle = "#16161a"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { const x = i * 11; const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, "#ffd23f"); gr.addColorStop(0.5, "#ff6a1a"); gr.addColorStop(1, "#d81e1e");
        g.fillStyle = gr; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + 2, h * 0.4, x + 6, h * (0.1 + (i % 3) * 0.1)); g.quadraticCurveTo(x + 9, h * 0.5, x + 12, h); g.fill(); }
    } else if (kind === "checker") {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? "#f4f4f4" : "#141414"; g.fillRect(x * 8, y * 8, 8, 8); }
    } else if (kind === "camo") {
      g.fillStyle = "#4f6b2a"; g.fillRect(0, 0, w, h); const cr = rng(77);
      for (const c of ["#2f4419", "#7a8a3a", "#1d2a10", "#5d7d30"]) for (let i = 0; i < 9; i++) { g.fillStyle = c; g.beginPath(); g.ellipse(cr() * w, cr() * h, 4 + cr() * 9, 3 + cr() * 6, cr() * 3, 0, 6.3); g.fill(); }
    } else if (kind === "solana") {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, "#9945ff"); gr.addColorStop(0.5, "#5a8dff"); gr.addColorStop(1, "#14f195"); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    } else if (kind === "banana") {
      g.fillStyle = "#ffd23f"; g.fillRect(0, 0, w, h); g.fillStyle = "#6b4a12"; for (let i = -1; i < 5; i++) { g.beginPath(); g.moveTo(i * 16, h); g.lineTo(i * 16 + 6, h); g.lineTo(i * 16 + 22, 0); g.lineTo(i * 16 + 16, 0); g.fill(); }
    } else if (kind === "holo") {
      const gr = g.createLinearGradient(0, 0, w, h); ["#ff7ad9", "#7afcff", "#fff27a", "#b47aff", "#7affa1"].forEach((c, i) => gr.addColorStop(i / 4, c)); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
  }, false);
  return (PAINT_TEX[kind] = t);
}
const solanaHue = (t) => { const k = (Math.sin(t * 1.6) + 1) / 2; return new THREE.Color("#9945ff").lerp(new THREE.Color("#14f195"), k); };
let garage = { owned: [], balance: null, prices: {}, usd: 0, skrOff: 0, canBuy: false };
let kit = (() => { try { return JSON.parse(store.get("rc:kit") || "{}") || {}; } catch { return {}; } })();
const worn = (slot) => { const id = kit[slot]; return id && KART[id]?.slot === slot && garage.owned.includes(id) ? id : null; };
function applyKit() {
  const w = KART[worn("wheels")];
  for (const wh of car.wheels) {
    const hub = wh.w.children[0];
    wh.w.material = new THREE.MeshLambertMaterial({ color: w ? w.tire : 0x18181c, flatShading: true });
    hub.material = w ? (w.glow ? new THREE.MeshBasicMaterial({ color: w.hub }) : new THREE.MeshPhongMaterial({ color: w.hub, shininess: 120, specular: 0xffffff, envMap: envTex, combine: THREE.MixOperation, reflectivity: 0.6, flatShading: true })) : wh.hub0;
  }
  const hornBtn = document.getElementById("horn"); if (hornBtn) hornBtn.hidden = !worn("horn");
  const pj = KART[worn("paint")];
  car.hull.map = pj ? paintTex(pj.paint) : null; car.hull.color.set(pj ? 0xffffff : HULL); car.hull.needsUpdate = true;
  applyBody(); applyGear();
}
// ── Body kits (phase 2) ── chassis-local: x forward, y up, z sideways.
let bodyGroup = null, bodyKind = null, chassisLift = 0, hoverT = 0;
function applyBody() {
  const k = KART[worn("body")]?.kit ?? null;
  if (k === bodyKind) return;
  bodyKind = k;
  if (bodyGroup) { car.chassis.remove(bodyGroup); bodyGroup = null; }
  chassisLift = 0;
  for (const wh of car.wheels) { wh.pivot.visible = true; wh.pivot.scale.setScalar(1); wh.pivot.position.y = wh.r0 ?? (wh.r0 = wh.pivot.position.y); }
  if (!k) return;
  const g = new THREE.Group(), lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const steel = lam(0x9aa0a8), dark = lam(0x18181c), box = (w, h, d, m, x, y, z, rz = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.z = rz; o.castShadow = true; g.add(o); return o; };
  const tube = (len, m, x, y, z, rx = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, len, 6), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); return o; };
  if (k === "wings") {
    box(0.9, 0.14, 5.6, car.hull, 4.95, 0.75, 0); for (const z of [-2.7, 2.7]) box(1.1, 0.6, 0.12, dark, 4.95, 0.95, z);
    for (const z of [-1.3, 1.3]) box(0.25, 1.9, 0.25, dark, -4.4, 2.0, z);
    box(1.5, 0.16, 5.2, car.hull, -4.5, 3.0, 0, 0.12); for (const z of [-2.6, 2.6]) box(1.7, 0.9, 0.12, dark, -4.5, 3.0, z);
  } else if (k === "cage") {
    for (const z of [-1.3, 1.3]) { tube(3.6, steel, -1.95, 2.8, z); tube(3.4, steel, -0.4, 3.35, z, 0, -1.0); }
    tube(2.6, steel, -1.95, 4.6, 0, Math.PI / 2); tube(2.6, steel, 1.0, 2.05, 0, Math.PI / 2);
  } else if (k === "rocket") {
    const ban = lam(0xffd23f), tip = lam(0x6b4a12), fire = new THREE.MeshBasicMaterial({ color: 0xff8a1a });
    for (const sg of [-1, 1]) {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 4.2, 10), ban); body.rotation.z = Math.PI / 2 + 0.06 * sg; body.position.set(-0.2, 1.7, sg * 2.2); body.castShadow = true; g.add(body);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 10), tip); nose.rotation.z = -Math.PI / 2; nose.position.set(2.4, 1.72, sg * 2.2); g.add(nose);
      const nz = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.5, 0.5, 10), dark); nz.rotation.z = Math.PI / 2; nz.position.set(-2.5, 1.7, sg * 2.2); g.add(nz);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.4, 8), fire); fl.rotation.z = Math.PI / 2; fl.position.set(-3.3, 1.7, sg * 2.2); fl.userData.rocketFlame = true; g.add(fl);
    }
  } else if (k === "monster") {
    chassisLift = 0.9;
    for (const wh of car.wheels) { wh.pivot.scale.setScalar(1.45); wh.pivot.position.y = wh.r0 * 1.45; }
    for (const z of [-1.9, 1.9]) for (const x of [3.0, -2.85]) tube(1.4, steel, x, 1.2, z);
  } else if (k === "hover") {
    chassisLift = 0.7;
    for (const wh of car.wheels) wh.pivot.visible = false;
    const pad = new THREE.MeshBasicMaterial({ color: GLOW }), ring = lam(0x2a2a30);
    for (const wh of car.wheels) {
      const p = wh.pivot.position, r = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.4, 14), ring); r.position.set(p.x, 0.6, p.z); g.add(r);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(1.08, 0.8, 0.28, 14), pad); d.position.set(p.x, 0.28, p.z); d.userData.hoverPad = true; g.add(d);
    }
  }
  bodyGroup = g; car.chassis.add(g);
}
// ── Driver gear (phase 2) ── seat-local: +z is the monke's face, y up from the seat; sized from the head.
let gearGroup = null, gearKind = null;
function applyGear() {
  if (!driver?.seat || !driver.dims) return;
  const k = KART[worn("gear")]?.gear ?? null;
  if (k === gearKind && (k === null || gearGroup)) return;
  gearKind = k;
  if (gearGroup) { driver.seat.remove(gearGroup); gearGroup = null; }
  if (!k) return;
  const { W, H, D } = driver.dims, g = new THREE.Group(), lam = (c) => new THREE.MeshLambertMaterial({ color: c, flatShading: true });
  const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
  if (k === "helmet") {
    box(W * 1.08, H * 0.32, D * 1.08, lam(HULL), 0, H * 0.86, 0);
    box(W * 0.9, H * 0.1, 0.12, new THREE.MeshBasicMaterial({ color: GLOW }), 0, H * 0.74, D * 0.55);
    box(W * 1.1, H * 0.05, D * 1.1, lam(TRIM), 0, H * 0.71, 0);
  } else if (k === "goggles") {
    box(W * 1.04, H * 0.07, D * 1.04, lam(0x3a2a1a), 0, H * 0.7, 0);
    for (const sx of [-1, 1]) { box(W * 0.3, H * 0.16, 0.18, lam(0x7a5a2a), sx * W * 0.22, H * 0.7, D * 0.53); box(W * 0.22, H * 0.11, 0.06, new THREE.MeshBasicMaterial({ color: 0x9be7ff }), sx * W * 0.22, H * 0.7, D * 0.62); }
  } else if (k === "crown") {
    const gold = lam(0xffc531), gem = new THREE.MeshBasicMaterial({ color: 0xff3a5a });
    box(W * 0.62, H * 0.1, D * 0.62, gold, 0, H + H * 0.03, 0);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1]]) box(W * 0.12, H * 0.14, W * 0.12, gold, x * W * 0.25, H + H * 0.14, z * D * 0.25);
    box(W * 0.1, W * 0.1, 0.06, gem, 0, H + H * 0.03, D * 0.32);
  } else if (k === "cowboy") {
    const hat = lam(0x8a5a2b);
    box(W * 1.7, H * 0.05, D * 1.7, hat, 0, H * 0.97, 0);
    box(W * 0.8, H * 0.26, D * 0.8, hat, 0, H * 1.12, 0);
    box(W * 0.82, H * 0.05, D * 0.82, lam(0x2a1a0e), 0, H * 1.02, 0);
  }
  // Mounted on the neck pivot so a hat turns with the head (driver look, 2026-11-25).
  const gp = new THREE.Group(); gp.position.copy(driver.pivot); g.position.copy(driver.pivot).negate(); gp.add(g);
  gearGroup = gp; driver.seat.add(gp);
}
/** Boost flame colours: [normal boost, super boost] — the worn flame, else the stock orange + the monke's shot colour. */
const flameCols = () => { const f = KART[worn("flame")]; return f ? f.c : ["#ffb030", GLOW]; };
for (const wh of car.wheels) wh.hub0 = wh.w.children[0].material;
// blob shadow
const blob = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(0,0,0,0.55)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false), transparent: true, depthWrite: false }));
blob.rotation.x = -Math.PI / 2; blob.material.opacity = QUAL === "high" ? 0.45 : 1; scene.add(blob);
// underglow: the trim colour on the road under the car while boosting (additive)
const glowTex = canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
const underglow = new THREE.Mesh(new THREE.PlaneGeometry(16, 10), new THREE.MeshBasicMaterial({ map: glowTex, color: GLOW, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
underglow.rotation.x = -Math.PI / 2; scene.add(underglow);
// boost flame
const flame = boostFlame(0xffb030); car.chassis.add(flame);
if (HIGH) flame.material.blending = THREE.AdditiveBlending;
const flameHalo = halo(new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color: 0xffb030, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })));
flameHalo.position.set(EXHAUST[0].x - 2.4, EXHAUST[0].y, 0); flameHalo.visible = false; car.chassis.add(flameHalo);
// driver: the holder's 3D block monke
let driver = null;
// The cartoon monke (?toon=1) or the block monke; either way the same seat, scale rule and head pivot.
const pilotFor = (num) => (TOON ? toonDriver(num).catch(() => null) : Promise.resolve(null))
  .then((t) => t || loadImage(imageFor(num)).then(readGrid).then(buildMonke));
const PILOT_SIZE = TOON ? 4.6 : 3.9;
pilotFor(n).then((m) => {
  driver = m;
  const box = new THREE.Box3().setFromObject(driver.root), size = box.getSize(new THREE.Vector3());
  const s = PILOT_SIZE / Math.max(size.x, size.y, size.z);
  driver.root.scale.setScalar(s);
  const seat = new THREE.Group(); seat.add(driver.root);
  const c = box.getCenter(new THREE.Vector3());
  driver.root.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  seat.rotation.y = Math.PI / 2; seat.position.set(-0.9, 1.2, 0); // sitting low in the kart's bucket seat
  driver.seat = seat; driver.dims = { W: size.x * s, H: size.y * s, D: size.z * s };
  // Neck pivot in seat space: the head turns about it, and head gear turns with it.
  driver.pivot = driver.headGroup.position.clone().multiplyScalar(s).add(driver.root.position);
  driver.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  car.chassis.add(seat);
  gearKind = undefined; applyGear();
}).catch(() => {});

// ── Rival karts (2026-11-27) ── racer-rivals.js drives them; this draws them. Each seat holds another
// Saga Monke (seeded per track, never the player's own) in that monke's colours, with a garage paint job
// and rims on some. Off in the menu (rc:rivals = "0"). They never change the player's run or time.
let rivalsOn = store.get("rc:rivals") !== "0";
let rivals = null, raceK = 0, playerFinishK = null, place = null, bumpCd = 0;
const rivalCars = [];
function rivalLabel(text, colour) {
  const tex = canvasTex(256, 64, (g, w, h) => {
    g.font = "800 30px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const tw = Math.min(w - 8, g.measureText(text).width + 34);
    g.fillStyle = "rgba(10,12,18,0.72)"; g.beginPath(); if (g.roundRect) g.roundRect((w - tw) / 2, 10, tw, 44, 22); else g.rect((w - tw) / 2, 10, tw, 44); g.fill();
    g.fillStyle = colour; g.fillRect((w - tw) / 2 + 14, 26, 8, 12);
    g.fillStyle = "#fff"; g.fillText(text, w / 2 + 8, 33);
  }, false);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true }));
  sp.scale.set(9, 2.25, 1); sp.position.set(0, 7.2, 0); return sp;
}
function buildRivalCars() {
  const R = rng(hashSeed(`kart-rival-monkes:${COURSE}`)), used = new Set([n]);
  const paints = ["flames", "checker", "camo", "solana", "banana", "holo"], rims = [0xffc531, 0xe8eef5, 0x39ff88];
  for (let i = 0; i < RIVALS; i++) {
    let rn; do rn = 1 + Math.floor(R() * 9999); while (used.has(rn) || !imageFor(rn)); used.add(rn);
    const lk = weaponFor(rn), glow = lk.shot.color === "rainbow" ? "#ff4fd8" : lk.shot.color;
    const c = buildCar(false, { hull: lk.held.body, trim: lk.held.accent, glow, noShadow: !HIGH });
    c.root.rotation.order = "YXZ"; c.n = rn; c.glow = glow;
    if (R() < 0.55) { c.hull.map = paintTex(paints[Math.floor(R() * paints.length)]); c.hull.color.set(0xffffff); c.hull.needsUpdate = true; }
    if (R() < 0.45) { const hub = new THREE.MeshLambertMaterial({ color: rims[Math.floor(R() * rims.length)], flatShading: true }); for (const wh of c.wheels) wh.w.children[0].material = hub; }
    bakeKart(c);
    const fl = boostFlame(glow); c.chassis.add(fl); c.flame = fl;
    const sh = new THREE.Mesh(blob.geometry, blob.material); sh.rotation.x = -Math.PI / 2; scene.add(sh); c.blob = sh;
    c.label = rivalLabel(`#${rn}`, glow); c.root.add(c.label);
    c.spin = 0; c.pitch = 0; c.root.visible = false;
    scene.add(c.root); rivalCars.push(c);
    pilotFor(rn).then((m) => {
      const box = new THREE.Box3().setFromObject(m.root), size = box.getSize(new THREE.Vector3());
      const s = PILOT_SIZE / Math.max(size.x, size.y, size.z), seat = new THREE.Group(), ctr = box.getCenter(new THREE.Vector3());
      m.root.scale.setScalar(s); m.root.position.set(-ctr.x * s, -box.min.y * s, -ctr.z * s); seat.add(m.root);
      seat.rotation.y = Math.PI / 2; seat.position.set(-0.9, 1.2, 0); c.chassis.add(seat);
    }).catch(() => {});
  }
}
// A rival kart is ~25 parts; merged into one mesh per material it's ~6 draw calls (the player's kart
// keeps its parts: wheels spin and steer, kits and gear come and go). Plain tyres don't show a spin anyway.
function bakeKart(c) {
  c.root.updateMatrixWorld(true);
  const groups = new Map();
  c.root.traverse((o) => { if (o.isMesh) { if (!groups.has(o.material)) groups.set(o.material, []); groups.get(o.material).push(o); } });
  for (const [mat, list] of groups) {
    const parts = list.map((o) => { const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()); g.applyMatrix4(o.matrixWorld); return g; });
    const merged = new THREE.BufferGeometry();
    for (const name of ["position", "normal", "uv"]) {
      if (!parts.every((g) => g.attributes[name])) continue;
      const size = parts[0].attributes[name].itemSize, total = parts.reduce((t, g) => t + g.attributes[name].array.length, 0), arr = new Float32Array(total);
      let off = 0; for (const g of parts) { arr.set(g.attributes[name].array, off); off += g.attributes[name].array.length; }
      merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    const m = new THREE.Mesh(merged, mat); m.castShadow = HIGH; c.chassis.add(m);
    for (const o of list) o.parent.remove(o);
  }
  for (const wh of c.wheels) c.root.remove(wh.pivot);
  c.wheels = [];
}
function resetRivals() {
  raceK = 0; playerFinishK = null; place = null;
  rivals = rivalsOn ? createRivals(T, COURSE) : null;
  if (rivals && !rivalCars.length) buildRivalCars();
  for (const c of rivalCars) { c.root.visible = !!rivals; c.blob.visible = !!rivals; }
  $("pos").hidden = !rivals;
}
const _rv = new THREE.Vector3();
function drawRivals(al, dt) {
  if (!rivals) return;
  rivals.forEach((rv, i) => {
    const c = rivalCars[i], r = rv.run, p = rv.prev;
    const x = p.x + (r.x - p.x) * al, z = p.z + (r.z - p.z) * al, y = (Number.isFinite(p.y) ? p.y + (r.y - p.y) * al : r.y) ?? 0;
    const a = p.a + Math.atan2(Math.sin(r.a - p.a), Math.cos(r.a - p.a)) * al;
    const far = camera.position.distanceToSquared(_rv.set(x, y, z)) > 520 * 520;
    c.root.visible = c.blob.visible = !far;
    if (far) return;
    const along = Math.cos(r.a) * T.tan[r.idx][0] + Math.sin(r.a) * T.tan[r.idx][1];
    const wantPitch = r.air ? Math.max(-0.45, Math.min(0.45, Math.atan2(r.vy, Math.max(10, r.vf)))) : Math.atan(slopeAt(T, r.idx) * along);
    c.pitch += (wantPitch - c.pitch) * Math.min(1, dt * 8);
    c.root.position.set(x, y, z);
    c.root.rotation.set(0, -(a + (r.spin || 0) * (r.spinA || 0) + (r.slipA || 0) + (r.slideA || 0)), c.pitch, "YZX");
    c.chassis.rotation.x = -Math.max(-0.1, Math.min(0.1, (r.steer || 0) * speedOf(r) * 0.0014));
    c.spin += r.vf * dt / 1.35;
    for (const w of c.wheels) { w.w.rotation.z = -c.spin; if (w.front) w.pivot.rotation.y = -(r.steer || 0) * 0.45; }
    c.flame.visible = r.boost > 0; if (c.flame.visible) c.flame.scale.set(0.55, 0.45 + Math.random() * 0.35, 0.55);
    c.blob.position.set(x, y + 0.15, z); c.blob.rotation.z = -a;
    // the name tag only up close, so the road ahead stays clear
    const dx = x - run.x, dz = z - run.z, d = Math.hypot(dx, dz); c.label.visible = d > 25 && d < 160 && dx * Math.cos(run.a) + dz * Math.sin(run.a) > 0;
    if (state === "race" && r.drifting && Math.random() < 0.3) puff(x - Math.cos(a) * 3.2, y + 0.8, z - Math.sin(a) * 3.2, "#e8e8e8", 1.8 + Math.random(), 0.6, 0, 2.2, 0);
  });
}
const ORD = (k) => k + (["th", "st", "nd", "rd"][(k % 100 > 10 && k % 100 < 14) ? 0 : k % 10 < 4 ? k % 10 : 0]);

// ── Particles: drift smoke + sparks ──
const puffTex = canvasTex(32, 32, (g, w, h) => { const gr = g.createRadialGradient(16, 16, 1, 16, 16, 16); gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, w, h); }, false);
const puffs = [];
for (let i = 0; i < 110; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; scene.add(s); puffs.push({ s, life: 0, t: 0, vx: 0, vy: 0, vz: 0 }); }
const ADD = THREE.AdditiveBlending, NORMAL = THREE.NormalBlending;
let puffIx = 0;
function puff(x, y, z, colour, size, life, vx = 0, vy = 2, vz = 0, glow = false) {
  const p = puffs[puffIx++ % puffs.length];
  const bl = glow && HIGH ? ADD : NORMAL; if (p.s.material.blending !== bl) { p.s.material.blending = bl; p.s.material.needsUpdate = true; }
  p.s.visible = true; p.s.position.set(x, y, z); p.s.material.color.set(colour); p.s.scale.setScalar(size);
  p.life = life; p.t = 0; p.vx = vx; p.vy = vy; p.vz = vz; p.size = size;
}

// Skid marks: a ring of dark quads laid under the rear wheels while drifting.
const SKIDS = 480;
const skidMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.6, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x15151a, transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), SKIDS);
skidMesh.count = 0; skidMesh.frustumCulled = false; scene.add(skidMesh);
let skidIx = 0; const skidLast = [null, null];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();
function skid(k, x, z, a, y = 0) {
  const last = skidLast[k];
  if (last) {
    const dx = x - last[0], dz = z - last[1], len = Math.hypot(dx, dz);
    if (len < 0.8) return;
    if (len < 6) {
      _m.compose(_v.set((x + last[0]) / 2, y + 0.11, (z + last[1]) / 2), _q.setFromEuler(_e.set(0, -Math.atan2(dz, dx), 0)), _s.set(len, 1, 1));
      skidMesh.setMatrixAt(skidIx % SKIDS, _m); skidIx++;
      skidMesh.count = Math.min(SKIDS, skidIx); skidMesh.instanceMatrix.needsUpdate = true;
    }
  }
  skidLast[k] = [x, z];
}
function clearSkids() { skidIx = 0; skidMesh.count = 0; skidLast[0] = skidLast[1] = null; }

// Speed lines: streaks from the screen edges, from 75% of top speed and strongest on boost.
const lines = document.getElementById("lines"), lctx = lines.getContext("2d");
const streaks = Array.from({ length: 34 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), w: 1 + Math.random() * 2 }));
function drawLines(spd, boosting, dt) {
  const w = innerWidth, h = innerHeight;
  if (lines.width !== w || lines.height !== h) { lines.width = w; lines.height = h; } else lctx.clearRect(0, 0, w, h);
  const k = Math.max(0, (spd - V_MAX * 0.75) / (V_BOOST - V_MAX * 0.75)) + (boosting ? 0.35 : 0);
  if (k <= 0.02 || state !== "race") return;
  const cx = w / 2, cy = h * 0.42, R0 = Math.hypot(w, h) * 0.5;
  lctx.lineCap = "round";
  for (const st of streaks) {
    st.r += dt * (1.6 + k * 2.4); if (st.r > 1) { st.r = Math.random() * 0.2; st.a = Math.random() * Math.PI * 2; }
    const r1 = R0 * (0.55 + st.r * 0.5), r2 = r1 + R0 * (0.08 + k * 0.14), ca = Math.cos(st.a), sa = Math.sin(st.a);
    lctx.strokeStyle = boosting ? `rgba(255,214,120,${Math.min(0.55, k * 0.5)})` : `rgba(255,255,255,${Math.min(0.4, k * 0.4)})`;
    lctx.lineWidth = st.w;
    lctx.beginPath(); lctx.moveTo(cx + ca * r1, cy + sa * r1); lctx.lineTo(cx + ca * r2, cy + sa * r2); lctx.stroke();
  }
}

// ── Sound ──
let ac = null, engine = null;
function audio() { if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } } if (ac?.state === "suspended") ac.resume(); return ac; }
function tone(f0, f1, dur, type = "square", vol = 0.08, delay = 0) {
  if (!soundOn) return; const a = audio(); if (!a) return;
  const t = a.currentTime + delay, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function noiseBuf(a) { const len = a.sampleRate, b = a.createBuffer(1, len, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; return b; }
function startEngine() {
  const a = audio(); if (!a || engine) return;
  const o1 = a.createOscillator(), o2 = a.createOscillator(), lp = a.createBiquadFilter(), g = a.createGain();
  o1.type = "sawtooth"; o2.type = "square"; o2.detune.value = 9; lp.type = "lowpass"; lp.frequency.value = 600; g.gain.value = 0;
  o1.connect(lp); o2.connect(lp); lp.connect(g).connect(a.destination); o1.start(); o2.start();
  const ns = a.createBufferSource(), nf = a.createBiquadFilter(), ng = a.createGain();
  ns.buffer = noiseBuf(a); ns.loop = true; nf.type = "bandpass"; nf.frequency.value = 1800; nf.Q.value = 0.8; ng.gain.value = 0;
  ns.connect(nf).connect(ng).connect(a.destination); ns.start();
  // wind (rises with speed²), wall scrape (bright noise), drift charge (sine climbing with the charge)
  const ws = a.createBufferSource(), wf = a.createBiquadFilter(), wg = a.createGain();
  ws.buffer = noiseBuf(a); ws.loop = true; wf.type = "lowpass"; wf.frequency.value = 900; wg.gain.value = 0;
  ws.connect(wf).connect(wg).connect(a.destination); ws.start();
  const ss = a.createBufferSource(), sf = a.createBiquadFilter(), sg = a.createGain();
  ss.buffer = noiseBuf(a); ss.loop = true; sf.type = "highpass"; sf.frequency.value = 2600; sg.gain.value = 0;
  ss.connect(sf).connect(sg).connect(a.destination); ss.start();
  const dc = a.createOscillator(), dg = a.createGain();
  dc.type = "sine"; dc.frequency.value = 300; dg.gain.value = 0; dc.connect(dg).connect(a.destination); dc.start();
  engine = { o1, o2, lp, g, ng, wf, wg, sg, dc, dg };
}
function setEngine(spd, drifting, boosting, scraping = false, charge = 0) {
  if (!engine || !ac) return;
  const t = ac.currentTime, k = Math.min(1.4, spd / V_MAX), on = soundOn && state === "race" && !paused;
  engine.o1.frequency.setTargetAtTime(48 + k * 120 + (boosting ? 30 : 0), t, 0.05);
  engine.o2.frequency.setTargetAtTime(96 + k * 240, t, 0.05);
  engine.lp.frequency.setTargetAtTime(500 + k * 1600, t, 0.08);
  engine.g.gain.setTargetAtTime(on ? 0.035 + k * 0.03 : 0, t, 0.08);
  engine.ng.gain.setTargetAtTime(on && drifting ? 0.06 : 0, t, 0.05);
  const kw = Math.min(1.2, spd / V_BOOST);
  engine.wg.gain.setTargetAtTime(on ? kw * kw * 0.07 + (boosting ? 0.02 : 0) : 0, t, 0.1);
  engine.wf.frequency.setTargetAtTime(500 + kw * 1800, t, 0.1);
  engine.sg.gain.setTargetAtTime(on && scraping ? 0.05 : 0, t, 0.03);
  engine.dc.frequency.setTargetAtTime(260 + charge * 520, t, 0.05);
  engine.dg.gain.setTargetAtTime(on && drifting && charge > 0.1 ? 0.025 : 0, t, 0.04);
}
const sfx = {
  beep: (hi) => tone(hi ? 880 : 440, hi ? 880 : 440, hi ? 0.45 : 0.18, "square", 0.08),
  wall: () => { tone(110, 50, 0.18, "sawtooth", 0.12); },
  pad: () => { tone(300, 1200, 0.35, "sawtooth", 0.05); },
  boost: (s) => { tone(200, 900 + s * 400, 0.3, "triangle", 0.08); },
  lap: () => [660, 880].forEach((f, i) => tone(f, f, 0.14, "square", 0.06, i * 0.1)),
  finish: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.2, "square", 0.06, i * 0.1)),
  air: () => { tone(500, 900, 0.25, "sine", 0.04); },
  spin: () => { tone(600, 1400, 0.18, "triangle", 0.05); },
  slip: () => { tone(900, 200, 0.4, "sawtooth", 0.06); tone(300, 600, 0.2, "square", 0.03, 0.1); },
  oil: () => { tone(160, 90, 0.35, "sine", 0.08); },
  horn: (id) => {
    if (id === "kart_horn_honk") { tone(420, 380, 0.16, "square", 0.08); tone(420, 380, 0.2, "square", 0.08, 0.2); }
    else if (id === "kart_horn_monke") { tone(380, 620, 0.18, "sine", 0.1); tone(380, 620, 0.18, "sine", 0.1, 0.22); tone(700, 300, 0.35, "sine", 0.1, 0.46); }
    else if (id === "kart_horn_air") { tone(233, 233, 0.6, "sawtooth", 0.07); tone(294, 294, 0.6, "sawtooth", 0.05); }
  },
  land: (k) => { tone(90, 40, 0.16 + k * 0.1, "triangle", 0.1 + k * 0.06); },
};
const buzz = (ms) => {
  if (!opt.vibe) return;
  try { navigator.vibrate?.(ms); } catch { /* not allowed */ }
  try { gamepad()?.vibrationActuator?.playEffect?.("dual-rumble", { duration: Math.min(250, ms * 2), strongMagnitude: Math.min(1, ms / 60), weakMagnitude: Math.min(1, ms / 25) })?.catch?.(() => {}); } catch { /* no rumble */ }
};

// ── HUD ──
const $ = (id) => document.getElementById(id);
const fmt = (ms) => { if (ms == null) return "--"; const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r.toFixed(2).padStart(5, "0")}`; };
let toastTimer = 0, deltaTimer = 0;
function toast(text, small = "", ms = 1500) { $("toast").innerHTML = `${text}${small ? `<small>${small}</small>` : ""}`; $("toast").classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("on"), ms); }
function showDelta(sec) {
  const el = $("delta"); el.textContent = `${sec < 0 ? "−" : "+"}${Math.abs(sec).toFixed(2)}`;
  el.className = `on ${sec < 0 ? "good" : "bad"}`; clearTimeout(deltaTimer); deltaTimer = setTimeout(() => el.classList.remove("on"), 1600);
}
function countPop(text) { const el = $("count"); el.textContent = text; el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
function post(m) {
  // A demo race never reaches a board (owner 2026-11-23: demos don't count); the garage may still ask.
  if (DEMO && (m.event === "clear" || m.event === "cup")) return;
  if (TESTER) { testerPost("racer", { v: RV, ...m }); return; }
  const s = JSON.stringify({ type: "racer", v: RV, ...m });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (parent !== window) parent.postMessage(s, location.origin);
}
const card = $("card"), menu = $("menu");
const HOW = {
  arrows: "<b>◀ ▶</b> under your left thumb to steer.<br>Right thumb: hold <b>DRIFT</b> in a turn, let go to <b>boost</b> · <b>BRAKE</b> above it.<br>Controls can be changed in the ‖ menu",
  pads: "Left thumb: slide to <b>steer</b>.<br>Right thumb: hold <b>DRIFT</b> in a turn, let go to <b>boost</b> · <b>BRAKE</b> above it.<br>Controls can be changed in the ‖ menu",
  tilt: "<b>Tilt</b> the phone to steer.<br>Hold <b>DRIFT</b> in a turn, let go to <b>boost</b> · <b>BRAKE</b> above it.<br>Hold the phone how you'll race when the countdown starts",
  swipe: "Drag left / right anywhere to steer.<br>Drag far to <b>drift</b> · let go of a drift for a <b>boost</b>.<br>Two fingers = brake · ⚡ pads boost",
};
const HINT = {
  arrows: "◀ ▶ to steer · hold DRIFT in a turn, let go to boost · tap DRIFT right before GO for a start boost",
  pads: "Slide left thumb to steer · hold DRIFT in a turn, let go to boost · tap DRIFT right before GO for a start boost",
  tilt: "Tilt to steer · hold DRIFT in a turn, let go to boost · tap DRIFT right before GO for a start boost",
  swipe: "Drag left / right to steer · drag far to drift · hold a drift longer for a bigger boost · tap right before GO for a start boost",
};
// Controller mode (2026-12-28, PlaySolana PSG1: a touch screen with built-in controls). The pad already
// drove the kart; now the first pad input also hides the touch pads / arrows and switches the hint and
// the title card's how-to to the controller; a touch or a key brings the touch controls back.
// Presentation only: input, the sim and replays are unchanged.
let padMode = false;
const PAD_HOW = "🎮 stick or D-pad steer · A / X / Y / L / R drift (let go to boost) · B or ↓ brake · Start pause";
const howText = () => padMode ? PAD_HOW : isTouch ? HOW[ctrl] : "← → steer · Shift drift (let go to boost)<br>↓ brake · Esc pause<br>🎮 stick steer · A / RB / RT drift · B / LT brake · Start pause";
function setHint() { if (isTouch) $("hint").textContent = padMode ? PAD_HOW : HINT[ctrl]; }
function setPadMode(on) {
  if (on === padMode) return;
  padMode = on;
  document.body.classList.toggle("pad", on);
  showPads(); setHint();
  // The tap-only "Portrait or Landscape?" card: a controller player (the PSG1 screen doesn't rotate)
  // gets it out of the way without a choice being saved.
  if (on) document.querySelector(".landpick")?.remove();
  const how = card.querySelector(".how"); if (how) how.innerHTML = howText();
}
addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.pointerType === "mouse") setPadMode(false); }, { capture: true });
addEventListener("keydown", () => setPadMode(false), { capture: true });
function showCard(html, onAct) {
  card.innerHTML = html; card.hidden = false; card.className = "card";
  card.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); onAct(b.dataset.act); }));
}

// ── Input (2026-11-13 controls pass) ──
// Touch has three schemes, picked in the pause menu (rc:ctrl):
//   pads  (default) left side = floating thumb stick for steering only (dead zone + curve, the
//         stick follows the thumb past full lock); right side = DRIFT and BRAKE buttons.
//   tilt  tilt the phone to steer (zeroed at the countdown); same DRIFT/BRAKE buttons.
//   swipe the old scheme: drag anywhere, drag far = drift, two fingers = brake.
//   arrows (2026-12-03) ◀ ▶ buttons under the left thumb (steering eases in, so a tap is a small
//         correction); same DRIFT/BRAKE buttons. Left-handed mirrors all of it (‖ menu).
// Before this, steering hard always started a drift and the brake was an invisible second finger.
const input = { steer: 0, gas: 1, brake: 0, drift: false };
const keys = new Set();
const touches = new Map(); let steerId = null, steerX0 = 0;
const wheel = $("wheel"), pads = $("pads"), arrows = $("arrows"), driftBtn = $("drift"), brakeBtn = $("brake");
let hornAt = 0;
function honk() { const id = worn("horn"); if (!id || performance.now() - hornAt < 700) return; hornAt = performance.now(); audio(); sfx.horn(id); }
$("horn").addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); honk(); });
const STEER_SPAN = () => Math.min(innerWidth, 520) * 0.2;
const CTRLS = ["pads", "arrows", "tilt", "swipe"];
let ctrl = CTRLS.includes(store.get("rc:ctrl")) ? store.get("rc:ctrl") : "pads";
setHint();
const held = { drift: new Set(), brake: new Set(), left: new Set(), right: new Set() };
let arrowSteer = 0;
function applyLayout() {
  document.body.classList.toggle("lefty", opt.lefty);
  document.body.style.setProperty("--bs", String({ s: 0.82, m: 1, l: 1.2 }[opt.bsize]));
}
applyLayout();
const DEAD = 0.08, curve = (d) => { const a = Math.abs(d); return a < DEAD ? 0 : Math.sign(d) * Math.min(1, ((a - DEAD) / (1 - DEAD)) ** 1.25); };
let tiltG = null, tilt0 = 0;
addEventListener("deviceorientation", (e) => {
  if (e.gamma == null) return;
  // Portrait: gamma is left/right tilt. Landscape: beta, signed by which way the phone is turned.
  const ang = screen.orientation?.angle ?? 0;
  tiltG = ang === 90 ? e.beta : ang === 270 || ang === -90 ? -e.beta : e.gamma;
});
const zeroTilt = () => { tilt0 = tiltG ?? 0; };
function showPads() {
  const on = isTouch && !padMode && (state === "race" || state === "count");
  pads.hidden = !(on && ctrl !== "swipe"); arrows.hidden = !(on && ctrl === "arrows");
  document.body.classList.toggle("arrowson", !arrows.hidden);
}
function setStick(dx) { wheel.firstElementChild.style.transform = `translateX(${Math.max(-1, Math.min(1, dx)) * 26}px)`; }
for (const [btn, set] of [[driftBtn, held.drift], [brakeBtn, held.brake], [$("left"), held.left], [$("right"), held.right]]) {
  btn.addEventListener("pointerdown", (e) => { e.stopPropagation(); e.preventDefault(); audio(); notePress(); set.add(e.pointerId); btn.classList.add("on"); try { btn.setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ } if (set === held.brake) buzz(5); });
  const up = (e) => { set.delete(e.pointerId); if (!set.size) btn.classList.remove("on"); };
  btn.addEventListener("pointerup", up); btn.addEventListener("pointercancel", up); btn.addEventListener("lostpointercapture", up);
}
view.addEventListener("pointerdown", (e) => {
  audio(); notePress();
  touches.set(e.pointerId, e);
  // The stick lives on the side away from the buttons (left normally, right when left-handed).
  const stickSide = opt.lefty ? e.clientX > innerWidth * 0.38 : e.clientX < innerWidth * 0.62;
  const steerZone = ctrl === "swipe" || (ctrl === "pads" && stickSide);
  // Tilt: a tap on the open screen makes the current angle straight ahead.
  if (ctrl === "tilt" && (state === "race" || state === "count") && touches.size === 1) { zeroTilt(); toast("TILT CENTRED"); }
  if (steerId === null && steerZone) { steerId = e.pointerId; steerX0 = e.clientX; wheel.style.display = "block"; wheel.style.left = `${e.clientX}px`; wheel.style.top = `${e.clientY}px`; setStick(0); }
  view.setPointerCapture?.(e.pointerId);
});
view.addEventListener("pointermove", (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, e);
  if (e.pointerId !== steerId) return;
  let dx = (e.clientX - steerX0) / STEER_SPAN();
  if (ctrl === "pads" && Math.abs(dx) > 1.1) { steerX0 = e.clientX - Math.sign(dx) * 1.1 * STEER_SPAN(); dx = Math.sign(dx) * 1.1; wheel.style.left = `${steerX0}px`; }
  setStick(dx);
});
const lift = (e) => { touches.delete(e.pointerId); if (e.pointerId === steerId) { steerId = null; wheel.style.display = "none"; } };
view.addEventListener("pointerup", lift); view.addEventListener("pointercancel", lift);
addEventListener("keydown", (e) => {
  if (!e.repeat) notePress();
  keys.add(e.key.toLowerCase());
  if (e.key === "Escape") { e.preventDefault(); menu.hidden ? openMenu() : resume(); }
  if ((e.key === "h" || e.key === "H") && !e.repeat) honk();
  if ((e.key === "Enter" || e.key === " ") && !card.hidden) card.querySelector("button.go")?.click();
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
// Controller (2026-11-13: an 8BitDo had no way to drift — it needed RT+RB together or button 2, whose
// label differs between Xbox and Nintendo layouts). Gas is automatic, so every free button drifts:
// A X Y · LB RB · RT. Brake: B · LT · D-pad down. Steer: stick or D-pad. A/Start starts a race, Start pauses.
const PAD_DRIFT = [0, 2, 3, 4, 5, 7], PAD_BRAKE = [1, 6, 13];
const gamepad = () => [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected) ?? null;
const btn = (p, i) => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.3); };
let padPrev = [];
function pollPadButtons() {
  const pad = gamepad();
  if (!pad) { padPrev = []; return; }
  const now = pad.buttons.map((_, i) => btn(pad, i)), down = (i) => now[i] && !padPrev[i];
  if (now.some(Boolean) || pad.axes.some((v) => Math.abs(v) > 0.5)) setPadMode(true);
  if (now.some((v, i) => v && !padPrev[i])) notePress();
  if (down(10) || down(11)) honk();
  if (!card.hidden && menu.hidden) { if (down(0) || down(9)) card.querySelector("button.go")?.click(); }
  else if (down(9) && state !== "title") menu.hidden ? openMenu() : resume();
  padPrev = now;
}
const DRIFT_COMMIT = 0.42;
function readInput() {
  let steer = 0, brake = 0, drift = false;
  const st = touches.get(steerId);
  if (ctrl === "swipe") {
    if (st) { const dx = (st.clientX - steerX0) / STEER_SPAN(); steer = Math.max(-1, Math.min(1, dx)); drift = Math.abs(dx) > 0.82; }
    if (touches.size >= 2) brake = 1;
  } else {
    if (ctrl === "pads" && st) steer = curve((st.clientX - steerX0) / STEER_SPAN() * opt.sens);
    if (ctrl === "tilt" && tiltG != null) steer = curve((tiltG - tilt0) / 24 * opt.sens);
    if (ctrl === "arrows") {
      const want = (held.right.size ? 1 : 0) - (held.left.size ? 1 : 0);
      // Eases toward full lock (about 0.2 s at 1×; quicker with more sensitivity), back to straight a bit faster.
      arrowSteer += (want - arrowSteer) * Math.min(1, DT * (want ? 6 : 10) * opt.sens);
      steer = Math.abs(arrowSteer) < 0.01 ? 0 : arrowSteer;
    }
    if (held.drift.size) drift = true;
    if (held.brake.size) brake = 1;
  }
  if (keys.has("arrowleft") || keys.has("a")) steer -= 1;
  if (keys.has("arrowright") || keys.has("d")) steer += 1;
  if (keys.has("arrowdown") || keys.has("s")) brake = 1;
  if (keys.has("shift") || keys.has(" ")) drift = true;
  const pad = gamepad();
  if (pad) {
    const ax = pad.axes[0] || 0;
    if (Math.abs(ax) > 0.12) steer += ax;
    if (btn(pad, 14)) steer -= 1;
    if (btn(pad, 15)) steer += 1;
    if (PAD_BRAKE.some((i) => btn(pad, i))) brake = 1;
    if (PAD_DRIFT.some((i) => btn(pad, i))) drift = true;
  }
  // DRIFT only starts past about a third of full lock (racer-sim.js), so a press in a gentle bend did
  // nothing. Holding DRIFT while steering at all now commits to that much lock in the same direction.
  if (drift && ctrl !== "swipe" && Math.abs(steer) > 0.06 && Math.abs(steer) < DRIFT_COMMIT) steer = Math.sign(steer) * DRIFT_COMMIT;
  input.steer = Math.max(-1, Math.min(1, steer)); input.brake = brake; input.drift = drift; input.gas = brake ? 0 : 1;
  return input;
}

// ── Flow ──
let state = "title", paused = false, run = null, countT = 0, acc = 0, lastT = performance.now(), wallFx = 0;
const prevS = { x: 0, z: 0, y: 0, a: 0, ok: false };
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

// Phase 2 camera (2026-11-12): lower and closer than before (was 21 back / 10 up in portrait)
// and aimed far ahead so the car sits low on screen and the road rushes under it; eases with real frame time; widens with speed, more on boost;
// a slight shake near top speed.
// RV 6 (2026-11-24, owner: "needs smoothing out"): the car is drawn between physics steps (see frame),
// the camera turns on its own eased heading (half way toward where the kart is travelling, so a drift
// doesn't swing it), sits further back and higher in portrait (the kart filled half the screen and hid
// the road ahead), and no longer shakes all the time near top speed — only wall hits and a boost kick.
let lastCamT = 0, camYaw = null, tunK = 0;
// Camera choices (‖ menu): distance back, height, and where it looks, as factors on the normal camera.
const CAM = { normal: [1, 1, 1], near: [0.78, 0.85, 1], far: [1.22, 1.15, 1.06], low: [0.9, 0.6, 0.86] };
const CAM_NAME = { normal: "Normal", near: "Near", far: "Far", low: "Low" };
function placeCamera(snap) {
  if (window.__rcFreeCam) return; // ?debug test shots aim the camera themselves
  const now = performance.now(), dt = Math.min(0.05, (now - (lastCamT || now)) / 1000); lastCamT = now;
  const travel = run.a + 0.5 * Math.atan2(run.vl, Math.max(8, Math.abs(run.vf)));
  if (snap || camYaw == null) camYaw = travel;
  else camYaw += Math.atan2(Math.sin(travel - camYaw), Math.cos(travel - camYaw)) * (1 - Math.exp(-dt * 6));
  const a = camYaw, fx = Math.cos(a), fz = Math.sin(a), spd = speedOf(run), kv = Math.min(1.3, spd / V_MAX);
  const portrait = innerHeight > innerWidth;
  // In a tunnel the high portrait camera saw mostly ceiling: drop lower and closer while inside.
  tunK += ((run && inTunnel(T, run.idx, 2) ? 1 : 0) - tunK) * (snap ? 1 : 1 - Math.exp(-dt * 3));
  const [cb, cu] = CAM[opt.cam];
  const back = ((portrait ? 21 : 14) + kv * 2) * cb * (1 - 0.18 * tunK), up = (portrait ? 11 : 7.5) * cu * (1 - (portrait ? 0.45 : 0.3) * tunK);
  const want = new THREE.Vector3(run.x - fx * back, carY + up, run.z - fz * back);
  const look = new THREE.Vector3(run.x + fx * (portrait ? 30 : 24), (carY + T.y[(run.idx + 8) % T.N]) / 2 + 1 - (1 - CAM[opt.cam][2]) * up, run.z + fz * (portrait ? 30 : 24));
  if (snap) { camPos.copy(want); camLook.copy(look); }
  else { camPos.lerp(want, 1 - Math.exp(-dt * 7)); camLook.lerp(look, 1 - Math.exp(-dt * 12)); }
  camera.position.copy(camPos);
  const shake = wallFx + (run.boost > 0 ? 0.05 : 0);
  if (opt.shake && shake > 0 && state === "race") camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake * 0.6, (Math.random() - 0.5) * shake));
  camera.lookAt(camLook);
  // Portrait screens are narrow: a wider vertical view keeps the road and corners in sight.
  const fov = (portrait ? 78 : 60) + kv * 12 + (run.boost > 0 ? 9 : 0);
  camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * (run.boost > 0 ? 9 : 4))); camera.updateProjectionMatrix();
}

function newRace() {
  run = createRun(T); rec = CHECKED ? recorder(COURSE) : null; fairLine = "";
  acc = 0; countT = 0; prevS.ok = false;
  for (const p of puffs) { p.s.visible = false; p.life = 0; }
  clearSkids(); lastTier = 0; lastA = null; lastVf = 0; lean = 0;
  resetRivals();
  for (const k in sus) sus[k][0] = sus[k][1] = 0;
  placeCamera(true);
  updateHud();
}

// The track is fixed when the page loads (COURSE). A page left open past 00:00 UTC kept
// yesterday's track (owner 2026-11-14: "hasn't switched tracks yet"), so off the race the page
// reloads when a new track arrives (on the default track) or the picked track's week is over.
const newDay = () => !DEMO && (PICK ? !openDays().includes(PICK) : openDays().at(-1) !== COURSE);
function nextTrackLine() {
  const today = todayId(), sun = isSunday(today), next = nextTrackAt(isSunday(addDays(today, 1)) ? addDays(today, 1) : today);
  const m = Math.max(1, Math.round((next - Date.now()) / 60000));
  const at = new Date(next).toLocaleString(undefined, m > 20 * 60 ? { weekday: "short", hour: "numeric", minute: "2-digit" } : { hour: "numeric", minute: "2-digit" });
  const dur = m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`;
  return sun ? `Catch-up day: no new track · new week in ${dur}` : `New track in ${dur} (${at})`;
}
const offRace = () => state === "title" || state === "board" || state === "garage";
setInterval(() => {
  if (DEMO) return;
  if (newDay() && offRace()) { location.reload(); return; }
  const el = document.getElementById("nexttrack"); if (el) el.textContent = nextTrackLine();
}, 30_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && newDay() && offRace()) location.reload(); });

function title() {
  if (newDay()) { location.reload(); return; }
  state = "title"; showPads();
  showCard(`<div class="cols"><div class="ca">
    <h1>MONKEKART</h1>
    <div class="tag">${COURSE_NAME}</div>
    <div>MONKE #${n} <span class="dim">· <span class="swatch" style="background:${HULL}"></span>body <span class="swatch" style="background:${TRIM}"></span>trim</span></div>
    <div class="how">${howText()}</div>
    <div class="dim">${LAPS} laps${best ? ` · your best ${fmt(best)}` : ""}</div>
    <div class="dim" id="medaltargets">${medalLine()}</div>
    <div class="dim longtip">In the air, press <b>DRIFT</b> to spin · land it for a boost · dodge 🍌 peels (spin) and oil (no steering) before bends</div>
    ${TESTER ? `<div class="tag">${esc(testerLine(TESTER))}</div>` : ""}
    </div><div class="cb">
    ${WEEK ? weekPicker() : ""}
    ${WEEK ? `<div class="dim">${TESTER ? "Your times go on the TESTERS board" : `Your first race each day pays ${DAILY_PAY} 🍌`} · fastest time tops each track's board</div><div class="dim" id="nexttrack">${nextTrackLine()}</div>` : ""}
    ${DEMO ? `<div class="dim">The week's tracks, leaderboards and bananas are for Saga Monke holders · ${GET_APP} · <a href="/viewer/tester">Tester key?</a></div>` : ""}
    <div class="row acts"><button class="go" data-act="go">RACE</button><button data-act="board">BOARD</button>${DEMO ? "" : `<button data-act="cup">CUP</button>`}<button data-act="garage">GARAGE</button></div>
  </div></div>`, (act) => {
    if (newDay()) location.reload();
    else if (act === "go") countdown();
    else if (act === "board") boardCard();
    else if (act === "cup") cupBoardCard();
    else if (act.startsWith("day::")) { const d = act.slice(5); if (d !== COURSE && OPEN.includes(d)) location.href = dayUrl(d); }
    else if (act === "garage") garageCard();
  });
  card.classList.add("ttl");
  if (cupBoardFirst) { cupBoardFirst = false; cupBoardCard(); }
}
function medalLine() {
  if (!par) return "";
  const got = store.get(MEDAL_KEY);
  return `Medals: gold ${fmt(medalCut("g"))} · silver ${fmt(medalCut("s"))} · bronze ${fmt(medalCut("b"))}${MEDALS[got] ? ` · yours: ${MEDALS[got].toLowerCase()}` : ""}`;
}
const DAILY_PAY = 20, WEEK_N = 6;
// The week's six tracks: your best on each (this device), tap an open one to race it.
function weekPicker() {
  const days = weekDays(WEEK), bests = days.map((d) => Number(store.get(`rc:best:${RV}:${d}`)) || 0), got = bests.filter(Boolean);
  const chips = days.map((d, i) => {
    const open = OPEN.includes(d);
    return `<button class="wkd${d === COURSE ? " on" : ""}${bests[i] ? " done" : ""}" ${open ? `data-act="day::${d}"` : "disabled"}><span>${wdName(d)}</span><b>${bests[i] ? fmt(bests[i]) : open ? "RACE" : "soon"}</b></button>`;
  }).join("");
  return `<div class="wk">${chips}</div><div class="dim">WEEK CUP · your best on all ${WEEK_N} tracks added up${got.length ? ` · ${got.length}/${WEEK_N}${got.length === WEEK_N ? ` · ${fmt(got.reduce((a, b) => a + b, 0))}` : ""}` : ""} · closes Mon 3am Eastern${TESTER ? "" : `<br>Top 3 win 300 / 150 / 75 🍌 · finish all ${WEEK_N} for 50 🍌`}</div>`;
}
// This week's cup standings (worker racer.ts GET /api/racer/week): all six first, then by total.
function cupBoardCard() {
  const weekOf = new Date(`${weekDays(WEEK)[0]}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }).toUpperCase();
  showCard(`<h1>WEEK CUP</h1><div class="tag">WEEK OF ${esc(weekOf)}</div><div class="dim" id="cupnote">Your best on each of the ${WEEK_N} tracks, added up</div><div class="stats scroll" id="boardrows"><span>Loading…</span><b></b></div><div class="row acts"><button class="go" data-act="back">BACK</button></div>`, () => title());
  card.classList.add("cup");
  fetch(`/api/racer/week?week=${WEEK}${BOARD_Q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const rows = document.getElementById("boardrows"); if (!rows) return;
    const top = Array.isArray(d?.top) ? d.top : null;
    const note = document.getElementById("cupnote");
    if (note && Number.isFinite(d?.closes)) note.textContent = `Your best on each of the ${WEEK_N} tracks, added up · closes ${new Date(d.closes).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}`;
    rows.innerHTML = !top ? `<span>Board not open yet</span><b></b>` : !top.length ? `<span>No times yet this week, be first</span><b></b>`
      : top.slice(0, 10).map((r, i) => `<span>${i + 1}. ${esc(r.name || "Monke")}${OWN_MONKE && r.n === n ? " (you)" : ""}</span><b>${(r.done ?? WEEK_N) < WEEK_N ? `<span class="dim">${r.done}/${WEEK_N}</span> ` : ""}${fmt(r.t)}</b>`).join("");
  }).catch(() => { const rows = document.getElementById("boardrows"); if (rows) rows.innerHTML = `<span>Couldn't load the board</span><b></b>`; });
}
// Garage: pick a look per slot from what you own; buying happens in the app (bananas live there).
// One slot per tab (phase 1 made six slots — the old all-in-one card ran off a phone screen).
let garageTab = "paint";
function setsGrid() {
  const sets = garage.sets || [];
  if (!sets.length) return `<div class="dim">Sets open in the OnlyMonkes app</div>`;
  return `<div class="items sets scroll">${sets.map((st) => {
    const miss = st.pieces.filter((id) => !garage.owned.includes(id));
    const names = st.pieces.map((id) => `${garage.owned.includes(id) ? "✓ " : ""}${esc(KART[id].name)}`).join(" · ");
    const price = !miss.length ? "all yours" : miss.length < 2 ? "buy the last piece on its tab" : `${st.bananas} 🍌${st.usd ? ` + $${st.usd}` : ""} <span class="tag off">${Math.round((garage.setOff || 0) * 100)}% OFF</span>`;
    const act = miss.length >= 2 ? `buyset::${st.id}` : `wearset::${st.id}`;
    return `<button class="it set" data-act="${act}"><b>${esc(st.name)}</b>${!miss.length ? " — tap to wear all" : ""}<small class="dim">${names}</small><small>${price}</small></button>`;
  }).join("")}</div>`;
}
function garageCard(tab = garageTab) {
  state = "garage"; garageTab = SLOTS.includes(tab) ? tab : "paint";
  const tabs = `<div class="tabs">${SLOTS.map((sl) => `<button class="tab${sl === garageTab ? " on" : ""}" data-act="tab:${sl}">${sl.toUpperCase()}</button>`).join("")}</div>`;
  const items = Object.entries(KART).filter(([, v]) => v.slot === garageTab);
  const grid = garageTab === "sets" ? setsGrid() : `<div class="items scroll">${[[null, { name: "Stock" }], ...items].map(([id, v]) => {
    const own = !id || garage.owned.includes(id), on = (id ? worn(garageTab) === id : !worn(garageTab));
    const price = id && garage.prices[id] ? `<small class="price">${garage.prices[id]} 🍌${garage.usd ? ` + $${garage.usd}` : ""}</small>` : "";
    return `<button class="it${on ? " on" : ""}${own ? "" : " buy"}" data-act="${own ? "wear" : "buy"}:${garageTab}:${id || ""}">${esc(v.name)}${own ? (on ? " ✓" : "") : price}</button>`;
  }).join("")}</div>`;
  const note = !inApp ? `<div class="dim">The garage opens in the OnlyMonkes app · ${GET_APP}</div>`
    : !garage.canBuy ? `<div class="dim">Buy looks on your phone · looks only, never faster</div>`
    : `<div class="dim">${garage.balance != null ? `You have ${garage.balance} 🍌 · ` : ""}${garage.usd ? `pay the $ in SOL, USDC or SKR${garage.skrOff ? ` (SKR ${Math.round(garage.skrOff * 100)}% off)` : ""} · ` : ""}looks only, never faster</div>`;
  showCard(`<h1>GARAGE</h1>${tabs}${grid}${note}<div class="row acts"><button class="go" data-act="back">BACK</button></div>`, (act) => {
    const [what, slot, id] = String(act).split(":");
    if (what === "tab") garageCard(slot);
    else if (what === "wear") { if (id) kit[slot] = id; else delete kit[slot]; store.set("rc:kit", JSON.stringify(kit)); applyKit(); if (slot === "horn" && id) sfx.horn(id); garageCard(); }
    else if (what === "buy") { if (garage.canBuy) { post({ event: "buy", item: id, name: KART[id]?.name }); toast(garage.usd ? "PICK A CURRENCY" : "BUYING…"); } else toast("Buy on your phone"); }
    else if (what === "buyset") { if (garage.canBuy) { post({ event: "buySet", set: id }); toast("PICK A CURRENCY"); } else toast("Buy on your phone"); }
    else if (what === "wearset") { const st = (garage.sets || []).find((x) => x.id === id); if (st && st.pieces.every((p) => garage.owned.includes(p))) { for (const p of st.pieces) kit[KART[p].slot] = p; store.set("rc:kit", JSON.stringify(kit)); applyKit(); toast("WEARING", st.name); } garageCard(); }
    else title();
  });
  card.classList.add("gar");
}
if (inApp) post({ event: "garage" });
// Today's daily board (worker racer.ts, public GET while RACER_BOARD is "on").
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function boardCard() {
  const day = COURSE;
  showCard(`
    <div class="hd"><span>${esc(COURSE_NAME)}</span><span class="pill">BOARD</span></div>
    <div class="lb"><div class="lbh"><span>${TESTER ? "TESTERS · TOP 10" : "TRACK TOP 10"}</span><span id="lbme"></span></div><div id="lbrows"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div></div>
    ${par ? `<div class="foot">${medalLine()}</div>` : ""}
    <div class="acts"><button class="go" data-act="back">BACK</button></div>`, () => (state === "done" && result ? resultsBack() : title()));
  card.classList.add("res", "brd");
  fetch(`/api/racer/board?day=${day}${BOARD_Q}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    const top = Array.isArray(d?.top) ? d.top : null;
    if (!top && document.getElementById("lbrows")) { document.getElementById("lbrows").innerHTML = `<div class="lbmsg">Board not open yet</div>`; return; }
    const mine = OWN_MONKE ? top.findIndex((r) => r.n === n) + 1 : 0;
    renderBoard(top, mine, null);
  }).catch(() => renderBoard(null, 0, null));
}
// Back from the full board to the results of the race just run.
let resultsBack = () => title();

// Start boost: press in the last beat before GO (best within 0.35 s of it), or just after.
const GO_MS = 2100;
let goAt = 0, pressAt = null, launched = true;
function notePress() {
  if (state === "count" && pressAt === null) pressAt = performance.now();
  else if (state === "race" && !launched) doLaunch(performance.now());
}
function doLaunch(now) {
  if (launched || !run) return;
  launched = true;
  let q = 0;
  if (pressAt !== null) {
    const early = goAt - pressAt;
    q = early > 700 ? 0 : early > 350 ? 1 - (early - 350) / 350 : 1;
    if (early > 700) toast("TOO EARLY");
  } else if (now - goAt <= 200) q = 0.5;
  const s = launch(run, rec ? rec.boost(q) : q);
  if (s > 0.15) { sfx.boost(s); buzz(15); toast(q >= 0.95 ? "PERFECT START" : "GOOD START"); }
}

let asking = false;
/** A checked race asks the referee first, so its clock starts with the race. No answer: the race still runs, unchecked. */
async function countdown() {
  if (!fair) return startCount();
  if (asking) return; asking = true;
  audio(); card.hidden = true; state = "wait"; toast("GET READY");
  deal = await fair.begin().catch(() => null); asking = false; startCount();
}
function startCount() {
  lastReply = null;
  card.hidden = true; audio(); startEngine();
  newRace();
  state = "count"; countT = 0; pressAt = null; launched = false; goAt = performance.now() + GO_MS;
  zeroTilt(); setHint(); showPads();
  $("hint").classList.remove("gone"); setTimeout(() => $("hint").classList.add("gone"), 6000);
  [3, 2, 1].forEach((k, i) => setTimeout(() => { if (state === "count") { countPop(String(k)); sfx.beep(false); } }, i * 700));
  setTimeout(() => {
    if (state !== "count") return;
    countPop("GO!"); sfx.beep(true); state = "race"; if (++funnelRaces > 1) funnel.step("retry"); funnel.step("start");
    if (rivals) launchRivals(rivals);
    if (pressAt !== null) doLaunch(performance.now());
    else setTimeout(() => { if (!launched) launched = true; }, 220);
  }, GO_MS);
}

// ── Finish moves (garage phase 3): drawing only, after the race is over. ──
let finFx = null;
function startFinishMove() { const k = KART[worn("finish")]?.fin; finFx = k ? { k, t: 0, next: 0 } : null; }
function tickFinishMove(dt) {
  if (!finFx || !run) return;
  const f = finFx; f.t += dt; if (f.t > 4.5) { finFx = null; donutYaw = 0; return; }
  const x = run.x, z = run.z, y = carY, rnd = Math.random;
  if (f.k === "confetti") {
    if (f.t < 0.15) for (let i = 0; i < 40; i++) puff(x, y + 3, z, `hsl(${(rnd() * 360) | 0},95%,60%)`, 0.5 + rnd() * 0.4, 1.6 + rnd(), (rnd() - 0.5) * 22, 8 + rnd() * 12, (rnd() - 0.5) * 22, true);
  } else if (f.k === "fireworks") {
    if (f.t >= f.next && f.t < 3.2) {
      f.next = f.t + 0.55;
      // in front of the kart, where the chase camera looks
      const ca = Math.cos(run.a), sa = Math.sin(run.a), ahead = 18 + rnd() * 14, side = (rnd() - 0.5) * 16;
      const bx = x + ca * ahead - sa * side, bz = z + sa * ahead + ca * side, by = y + 9 + rnd() * 6, hue = (rnd() * 360) | 0;
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, e = (rnd() - 0.3) * 1.4; puff(bx, by, bz, `hsl(${hue},100%,${48 + rnd() * 12}%)`, 1.2, 1.4, Math.cos(a) * 11, e * 9, Math.sin(a) * 11, true); }
      sfx.beep(false);
    }
  } else if (f.k === "bananas") {
    if (f.t < 3) for (let i = 0; i < 3; i++) {
      const ca = Math.cos(run.a), sa = Math.sin(run.a), ahead = rnd() * 22 - 2, side = (rnd() - 0.5) * 20;
      puff(x + ca * ahead - sa * side, y + 11 + rnd() * 4, z + sa * ahead + ca * side, rnd() < 0.85 ? "#ffcc00" : "#7a5410", 1.5 + rnd() * 0.6, 1.1, 0, -11 - rnd() * 4, 0, false);
    }
  } else if (f.k === "donut") {
    donutYaw = f.t < 2.6 ? f.t * 7 : donutYaw;
    if (f.t < 2.6 && rnd() < 0.8) puff(x + (rnd() - 0.5) * 4, y + 0.8, z + (rnd() - 0.5) * 4, "#e8e8e8", 2 + rnd() * 1.5, 0.9, (rnd() - 0.5) * 4, 2.5, (rnd() - 0.5) * 4);
  }
}
let donutYaw = 0;
function finish(ms) {
  state = "done"; showPads(); startFinishMove(); if (rec) checkRace(ms); funnel.step("finish"); if (medalFor(ms) !== "x") funnel.step("medal");
  const lapBest = Math.min(...run.laps), isBest = !best || ms < best;
  prevBestMs = best;
  if (isBest) { best = ms; store.set(K.best, String(ms)); splits = run.cpTimes.slice(); store.set(K.splits, JSON.stringify(splits)); }
  if (!bestLap || lapBest < bestLap) { bestLap = lapBest; store.set(K.lap, String(lapBest)); }
  post({ event: "clear", course: COURSE, ms, laps: run.laps, n });
  computePar();
  const medal = medalFor(ms), prevBest = isBest ? prevBestMs : best;
  if (medalRank(medal) > medalRank(store.get(MEDAL_KEY))) store.set(MEDAL_KEY, medal);
  result = { ms, medal, rank: 0 };
  resultsBack = () => { resultsCard(ms, medal, isBest, prevBest, lapBest); if (result.reply) showBoard(result.reply); };
  setTimeout(() => resultsCard(ms, medal, isBest, prevBest, lapBest), finFx ? 2400 : 1400);
}

/** Test only: does this phone's own replay agree, and what does the referee say? Shown on the results card. */
function checkRace(ms) {
  const mine = rec, out = replay(rec.rec), say = (t) => { if (rec !== mine) return; fairLine = `TEST · this phone ${out.ms === ms ? "✅ matches" : `❌ ${out.error || fmt(out.ms)}`}<br>Referee: <b>${t}</b>`; const el = document.getElementById("fairV"); if (el) el.innerHTML = fairLine; };
  if (!deal) return say("didn't answer, so this race isn't checked");
  say("checking…");
  fair.send(deal, rec.rec, false).then((v) => say(v.offline ? (v.sent ? "⏳ sent, no answer yet" : "⏳ can't reach the referee, it will be sent later") : v.error ? `❌ refused: ${esc(v.error)}`
    : `${v.ms === ms ? "✅ agrees:" : "❌ got"} ${fmt(v.ms)} (${v.holder ? "holder" : `guest: ${esc(inApp ? guestWhy : "opened outside the app")}`})`));
}

// ── Results screen (2026-11-26) ──
let result = null, prevBestMs = null;
function resultsCard(ms, medal, isBest, prevBest, lapBest) {
  const delta = prevBest && !isBest ? ms - prevBest : isBest && prevBest ? ms - prevBest : null;
  const tiers = par ? ["g", "s", "b"].map((m) => `<div class="tier ${m}${medalRank(medal) >= medalRank(m) ? " got" : ""}">${MEDALS[m]}<b>${fmt(medalCut(m))}</b></div>`).join("") : "";
  const canShare = inApp && !DEMO && OWN_MONKE && !PREVIEW;
  showCard(`
    <div class="hd"><span>${esc(COURSE_NAME)}</span><span class="pill${place === 1 ? " win" : ""}">${place ? `${ORD(place).toUpperCase()} OF ${RIVALS + 1}` : "FINISH"}</span></div>
    <div class="hero">
      <div class="medal ${medal}">${medal === "x" ? "—" : MEDALS[medal][0]}</div>
      <div>
        <div class="time">${fmt(ms)}</div>
        <div class="sub">${isBest ? `<span class="chip best">NEW BEST</span>` : ""}${delta != null ? `<span class="chip ${delta <= 0 ? "up" : "down"}">${delta <= 0 ? "−" : "+"}${(Math.abs(delta) / 1000).toFixed(2)}s</span>` : ""}${medal !== "x" ? `<span>${MEDALS[medal].toLowerCase()} medal</span>` : par ? `<span>bronze at ${fmt(medalCut("b"))}</span>` : ""}</div>
      </div>
    </div>
    ${tiers ? `<div class="tiers">${tiers}</div>` : ""}
    <div class="laps">${run.laps.map((l, i) => `<div class="lap${l === lapBest ? " top" : ""}">LAP ${i + 1}<b>${fmt(l)}${l === lapBest ? " ★" : ""}</b></div>`).join("")}</div>
    <div class="lb" id="lb">${DEMO
      ? `<div class="lbmsg">The daily leaderboard and bananas are for Saga Monke holders<br>${GET_APP}</div>`
      : `<div class="lbh"><span>${TESTER ? "TESTERS · THIS TRACK" : "TRACK BOARD"}</span><span id="lbme"></span></div><div id="lbrows"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>`}</div>
    ${rec ? `<div class="lbmsg" id="fairV">${fairLine}</div>` : ""}<div class="earn" id="earn"></div>
    <div class="acts"><button class="go" data-act="again">RACE AGAIN</button>${canShare ? `<button data-act="share">SHARE</button>` : ""}<button data-act="board" ${canShare ? "" : 'style="grid-column:1/-1"'}>FULL BOARD</button></div>
  `, (act) => {
    if (act === "again") countdown();
    else if (act === "board") boardCard();
    else if (act === "share" && result) { post({ event: "share", day: COURSE, ms: result.ms, medal: result.medal, rank: result.rank }); toast("SHARING…"); }
  });
  card.classList.add("res");
  if (DEMO) return;
  if (lastReply) showBoard(lastReply);
  else setTimeout(() => { if (document.getElementById("lbrows")?.querySelector(".skel")) fallbackBoard(); }, 7000);
}
// No reply from the app (offline, board closed): show the public board without our rank.
function fallbackBoard() {
  fetch(`/api/racer/board?day=${COURSE}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (!document.getElementById("lbrows")?.querySelector(".skel")) return;
    renderBoard(Array.isArray(d?.top) ? d.top : [], 0, null);
  }).catch(() => renderBoard(null, 0, null));
}
function renderBoard(top, rank, best) {
  const rows = document.getElementById("lbrows"); if (!rows) return;
  if (!top) { rows.innerHTML = `<div class="lbmsg">Couldn't load the board</div>`; return; }
  if (!top.length) { rows.innerHTML = `<div class="lbmsg">No times yet on this track, you're the first</div>`; return; }
  const row = (r, i, me) => {
    const img = imageFor(r.n);
    return `<div class="lbrow p${i + 1}${me ? " me" : ""}" style="animation-delay:${Math.min(i, 10) * 40}ms"><span class="rk">${i + 1}</span>${img ? bustImg(r.n, 'alt="" loading="lazy"') : `<span class="av"></span>`}<span class="nm">${esc(r.name || `Monke #${r.n || "?"}`)}</span><span class="tm">${fmt(r.t)}</span></div>`;
  };
  let html = top.slice(0, 10).map((r, i) => row(r, i, rank === i + 1)).join("");
  if (!rank && best) html += `<div class="lbgap">···</div><div class="lbrow me"><span class="rk">—</span>${imageFor(n) ? bustImg(n, 'alt=""') : `<span class="av"></span>`}<span class="nm">Your best</span><span class="tm">${fmt(best)}</span></div>`;
  rows.innerHTML = html;
  const me = document.getElementById("lbme"); if (me) me.textContent = rank ? `YOU #${rank}` : best ? "TOP 10 MAKE IT" : "";
}

// Daily board: the app sends the race (worker racer.ts) and hands back
// { type: "racerRun", best, improved, rank, top, paid }; shown on the finish card.
let lastReply = null;
function showBoard(d) {
  if (state === "done" && !card.hidden && document.getElementById("lbrows")) {
    lastReply = null;
    if (result) { result.reply = d; if (d.rank) result.rank = d.rank; }
    renderBoard(Array.isArray(d.top) ? d.top : [], d.rank || 0, d.best);
    const earn = document.getElementById("earn");
    const fin = d.finisher?.bananas > 0 ? d.finisher.bananas : 0, wk = d.week && typeof d.week === "object" ? d.week : null;
    if (earn) earn.innerHTML = `${d.paid - fin > 0 ? `<span>+${d.paid - fin} 🍌 daily bananas</span>` : ""}${fin ? `<span>+${fin} 🍌 finished the week cup</span>` : ""}${d.prize?.bananas > 0 ? `<span>+${d.prize.bananas} 🍌 cup prize · #${d.prize.rank}</span>` : ""}${wk ? `<span>Week cup ${wk.done}/${wk.of || WEEK_N}${wk.done >= (wk.of || WEEK_N) ? ` · ${fmt(wk.t)}` : ""}${wk.rank ? ` · #${wk.rank}` : ""}</span>` : ""}`;
    return;
  }
  const slot = document.getElementById("board");
  if (state !== "done" || !slot || card.hidden) { lastReply = d; return; }
  lastReply = null;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  slot.replaceChildren(); slot.style.cssText = "display:grid;gap:8px;justify-items:center";
  if (d.paid > 0) slot.append(el("div", "tag", `+${d.paid} 🍌 DAILY BANANAS`));
  if (d.prize?.bananas > 0) slot.append(el("div", "tag", `+${d.prize.bananas} 🍌 CUP PRIZE · #${d.prize.rank} in ${d.prize.week}`));
  const board = el("div", "stats");
  const oldCup = typeof d.week === "string";
  board.append(el("span", null, oldCup ? "THIS WEEK'S CUP" : "TRACK BOARD"), el("b"));
  d.top.slice(0, 5).forEach((r, i) => board.append(el("span", null, `${i + 1}. ${r.name}`), el("b", null, fmt(r.t))));
  slot.append(board, el("div", d.improved && d.rank ? "tag" : "dim",
    oldCup ? (d.rank ? `${d.improved ? "NEW WEEK BEST · " : ""}#${d.rank} this week · best ${fmt(d.best)}` : `Your best this week ${fmt(d.best)} · top 10 make the board`)
      : d.rank ? `${d.improved ? "NEW DAY BEST · " : ""}#${d.rank} today · best ${fmt(d.best)}` : `Your best today ${fmt(d.best)} · top 10 make the board`));
}
if (inApp || TESTER) {
  const onHost = (e) => {
    if (!window.ReactNativeWebView && e.origin !== location.origin) return;
    let d = e.data;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch { return; } }
    if (d?.type === "gamesPass") { if (typeof d.why === "string") guestWhy = d.why.slice(0, 40); gotPass?.(d.pass); gotPass = null; return; }
    if (d?.type === "racerRun" && d.ok && Array.isArray(d.top) && d.day === COURSE) showBoard(d);
    if (d?.type === "racerGarage" && Array.isArray(d.owned)) {
      garage = { owned: d.owned.filter((id) => typeof id === "string" && KART[id]), balance: Number.isFinite(d.balance) ? d.balance : null, prices: d.prices && typeof d.prices === "object" ? d.prices : {}, usd: Number.isFinite(d.usd) && d.usd > 0 ? d.usd : 0, skrOff: Number.isFinite(d.skrOff) ? Math.max(0, Math.min(0.5, d.skrOff)) : 0, canBuy: !!d.canBuy,
        setOff: Number.isFinite(d.setOff) ? Math.max(0, Math.min(0.5, d.setOff)) : 0,
        sets: Array.isArray(d.sets) ? d.sets.filter((st) => st && typeof st.id === "string" && typeof st.name === "string" && Array.isArray(st.pieces) && st.pieces.length && st.pieces.every((id) => KART[id]))
          .map((st) => ({ id: st.id.slice(0, 40), name: st.name.slice(0, 40), pieces: st.pieces, bananas: Number.isFinite(st.bananas) ? st.bananas : 0, usd: Number.isFinite(st.usd) ? st.usd : 0 })) : [] };
      if (d.bought && KART[d.bought]) { kit[KART[d.bought].slot] = d.bought; store.set("rc:kit", JSON.stringify(kit)); toast("BOUGHT", KART[d.bought].name); }
      if (d.boughtSet) { const st = garage.sets.find((x) => x.id === d.boughtSet); if (st) { for (const p of st.pieces) if (garage.owned.includes(p)) kit[KART[p].slot] = p; store.set("rc:kit", JSON.stringify(kit)); toast("BOUGHT", st.name); } }
      if (d.error) toast(String(d.error).slice(0, 40));
      applyKit(); if (state === "garage") garageCard();
    }
  };
  addEventListener("message", onHost); document.addEventListener("message", onHost);
}

// The ‖ menu also opens on the title (settings before a race); Resume reads "Back" there.
function openMenu() { paused = true; touches.clear(); held.drift.clear(); held.brake.clear(); driftBtn.classList.remove("on"); brakeBtn.classList.remove("on"); steerId = null; wheel.style.display = "none"; renderMenu(); menu.hidden = false; }
function resume() { menu.hidden = true; paused = false; lastT = performance.now(); showPads(); }
const CTRL_NAME = { pads: "Stick", arrows: "Arrows ◀ ▶", tilt: "Tilt", swipe: "Swipe (old)" };
function renderMenu() {
  const onTitle = state === "title";
  $("menuh").textContent = onTitle ? "SETTINGS" : "PAUSED";
  $("resume").textContent = onTitle ? "Back" : "Resume"; $("restart").hidden = onTitle;
  $("restart").textContent = "Restart race"; $("sound").textContent = `Sound: ${soundOn ? "on" : "off"}`;
  $("ctrlbtn").textContent = `Controls: ${CTRL_NAME[ctrl]}`; $("rivalsbtn").textContent = `Rival karts: ${rivalsOn ? "on" : "off"}`;
  $("ctrlbtn").hidden = !isTouch;
  $("sensrow").hidden = !isTouch || ctrl === "swipe"; $("sens").value = String(opt.sens); $("sensv").textContent = `${opt.sens.toFixed(1)}×`;
  $("recentre").hidden = !isTouch || ctrl !== "tilt";
  $("leftybtn").hidden = !isTouch || ctrl === "swipe"; $("leftybtn").textContent = `Buttons: ${opt.lefty ? "left hand" : "right hand"}`;
  $("bsizebtn").hidden = !isTouch || ctrl === "swipe"; $("bsizebtn").textContent = `Button size: ${opt.bsize.toUpperCase()}`;
  $("vibebtn").textContent = `Vibration: ${opt.vibe ? "on" : "off"}`;
  $("cambtn").textContent = `Camera: ${CAM_NAME[opt.cam]}`; $("shakebtn").textContent = `Camera shake: ${opt.shake ? "on" : "off"}`;
}
$("ctrlbtn").addEventListener("click", () => { ctrl = CTRLS[(CTRLS.indexOf(ctrl) + 1) % CTRLS.length]; store.set("rc:ctrl", ctrl); zeroTilt(); renderMenu(); setHint(); });
$("sens").addEventListener("input", () => { opt.sens = Math.max(0.5, Math.min(2, parseFloat($("sens").value) || 1)); store.set("rc:sens", String(opt.sens)); $("sensv").textContent = `${opt.sens.toFixed(1)}×`; });
$("recentre").addEventListener("click", () => { zeroTilt(); toast("TILT CENTRED"); });
$("leftybtn").addEventListener("click", () => { opt.lefty = !opt.lefty; store.set("rc:lefty", opt.lefty ? "1" : "0"); applyLayout(); renderMenu(); });
$("bsizebtn").addEventListener("click", () => { opt.bsize = { s: "m", m: "l", l: "s" }[opt.bsize]; store.set("rc:bsize", opt.bsize); applyLayout(); renderMenu(); });
$("vibebtn").addEventListener("click", () => { opt.vibe = !opt.vibe; store.set("rc:vibe", opt.vibe ? "1" : "0"); renderMenu(); buzz(20); });
$("cambtn").addEventListener("click", () => { const ks = Object.keys(CAM); opt.cam = ks[(ks.indexOf(opt.cam) + 1) % ks.length]; store.set("rc:cam", opt.cam); renderMenu(); });
$("shakebtn").addEventListener("click", () => { opt.shake = !opt.shake; store.set("rc:shake", opt.shake ? "1" : "0"); renderMenu(); });
$("pause").addEventListener("click", openMenu);
landscapeButton($("landbtn"), "racer");
$("resume").addEventListener("click", resume);
$("restart").addEventListener("click", () => { menu.hidden = true; paused = false; countdown(); });
$("rivalsbtn").addEventListener("click", () => { rivalsOn = !rivalsOn; store.set("rc:rivals", rivalsOn ? "1" : "0"); renderMenu(); toast(`RIVALS ${rivalsOn ? "ON" : "OFF"}`, "from the next race"); });
$("sound").addEventListener("click", () => { soundOn = !soundOn; store.set("rc:sound", soundOn ? "1" : "0"); renderMenu(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && (state === "race" || state === "count")) openMenu(); });

function updateHud() {
  if (rivals) { const pl = place ?? playerPlace(run, rivals, playerFinishK); $("pos").firstElementChild.textContent = `${pl}/${RIVALS + 1}`; }
  $("lap").firstElementChild.textContent = `${Math.min(LAPS, run.lap + 1)}/${LAPS}`;
  $("time").firstElementChild.textContent = fmt(run.t * 1000);
  $("bestlap").firstElementChild.textContent = fmt(bestLap);
  $("speed").firstChild.nodeValue = String(Math.round(speedOf(run) * 1.6));
  const charge = run.boost > 0 ? 1 : Math.min(1, run.driftCharge / DRIFT_TIERS[DRIFT_TIERS.length - 1].charge);
  $("boostbar").firstElementChild.style.width = `${Math.round(charge * 100)}%`;
}

function handle(events) {
  for (const e of events) {
    if (e.type === "wall") { sfx.wall(); buzz(25); wallFx = Math.min(1.6, e.speed / 25); sparks(10); sus.heave[1] += Math.min(4, e.speed / 12); sus.roll[1] += (Math.random() - 0.5) * 1.5; }
    if (e.type === "air") sfx.air();
    if (e.type === "land") {
      const k = Math.min(1, e.impact / 50); sfx.land(k); buzz(10 + Math.round(k * 30)); sus.heave[1] -= 1.5 + k * 3; sus.pitch[1] += 0.3 + k * 0.5;
      for (let i = 0; i < 6 + k * 10; i++) puff(run.x + (Math.random() - 0.5) * 4, carY + 0.4, run.z + (Math.random() - 0.5) * 4, "#d9c7a0", 1 + Math.random(), 0.6, (Math.random() - 0.5) * 10, 2 + Math.random() * 3, (Math.random() - 0.5) * 10);
      if (e.bail) { sfx.wall(); buzz(40); toast("BAIL", "land the spin first"); sus.roll[1] += 2; }
      else if (e.spins > 0) { sfx.pad(); buzz(20); toast(e.spins > 1 ? `TRICK ×${e.spins}` : "TRICK BOOST", `${e.air.toFixed(1)}s air`); }
      else if (e.boost) { sfx.pad(); toast("AIR BOOST", `${e.air.toFixed(1)}s`); }
      else if (e.air > 1) toast("BIG AIR", `${e.air.toFixed(1)}s`);
    }
    if (e.type === "bounce") { sfx.air(); sfx.pad(); buzz(25); toast("BOUNCE!"); era?.bounce(e.i); sus.heave[1] += 4; }
    if (e.type === "pad") { sfx.pad(); buzz(15); toast("BOOST"); sus.pitch[1] += 0.9; sus.heave[1] += 1.2; }
    if (e.type === "driftBoost") { sfx.boost(e.s); buzz(8 + e.tier * 6); toast(["BOOST", "SUPER BOOST", "ULTRA BOOST"][e.tier - 1]); sus.pitch[1] += 0.4 + e.tier * 0.25; }
    if (e.type === "spin") { sfx.spin(); buzz(8); }
    if (e.type === "slip") { sfx.slip(); buzz(50); toast("SLIPPED!", "🍌"); sus.heave[1] += 2; }
    if (e.type === "oil") { sfx.oil(); buzz(30); toast("OIL!", "sliding"); }
    // ± against the best race on this track at the same checkpoint
    if (e.type === "checkpoint" && splits && Number.isFinite(splits[e.n - 1])) showDelta(run.t - splits[e.n - 1]);
    if (e.type === "lap") {
      if (run.lap < LAPS) { sfx.lap(); toast(run.lap === LAPS - 1 ? "FINAL LAP" : `LAP ${run.lap + 1}`, fmt(e.ms)); }
    }
    if (e.type === "finish") { sfx.finish(); buzz(60); if (rivals) { playerFinishK = raceK; place = playerPlace(run, rivals, raceK); } finish(e.ms); }
  }
}

const funnel = funnelMeter("racer", DEMO ? "demo" : TESTER ? "tester" : window.ReactNativeWebView ? "app" : "web");
let funnelRaces = 0;
const perf = perfMeter("racer", () => QUAL);
let kerbAt = 0;
function frame(now) {
  perf.frame(now, state === "race" && !paused);
  funnel.playing(state === "race" ? 1 : 0);
  pollPadButtons();
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  if (run && !paused && (state === "race" || state === "count" || state === "done")) {
    acc += dt;
    while (acc >= DT) {
      acc -= DT;
      prevS.x = run.x; prevS.z = run.z; prevS.y = run.y; prevS.a = run.a; prevS.ok = true;
      let inp = state === "race" ? (AUTO ? autopilot(run) : readInput()) : state === "done" ? { steer: 0, gas: 0, brake: 0.3, drift: false } : { steer: 0, gas: 0, brake: 0, drift: false };
      if (rec) inp = state === "race" ? rec.hold(inp) : state === "count" ? rec.idle() : inp;
      if (inp) handle(step(run, inp));
      if (rivals) {
        const racing = state === "race" || state === "done";
        const { bump } = stepRivals(rivals, run, racing, raceK);
        if (racing) raceK++;
        bumpCd -= DT;
        if (bump > 6 && state === "race" && bumpCd <= 0) { bumpCd = 0.5; tone(160, 90, 0.12, "square", 0.07); buzz(12); sus.roll[1] += (Math.random() - 0.5) * 1.2; }
      }
    }
    updateHud();
    // Kerb rumble: a light buzz every ~0.1 s while a wheel is on the red-and-white kerb at speed.
    if (state === "race" && !run.air && speedOf(run) > 30) {
      const sd = Math.abs(sideOf(T, run.idx, run.x, run.z));
      if (sd > ROAD_W / 2 - 1.2 && sd < ROAD_W / 2 + 2.4 && now - kerbAt > 110) { kerbAt = now; buzz(6); }
    }
  }
  // RV 6: draw the kart between the last two physics steps (120 Hz sim, 60/90/120 Hz screens judder otherwise)
  let real = null;
  if (run && prevS.ok && state !== "title") {
    const al = Math.max(0, Math.min(1, acc / DT)), da = Math.atan2(Math.sin(run.a - prevS.a), Math.cos(run.a - prevS.a));
    real = { x: run.x, z: run.z, y: run.y, a: run.a };
    run.x = prevS.x + (real.x - prevS.x) * al; run.z = prevS.z + (real.z - prevS.z) * al;
    if (Number.isFinite(real.y) && Number.isFinite(prevS.y)) run.y = prevS.y + (real.y - prevS.y) * al;
    run.a = prevS.a + da * al;
  }
  if (run) drawCar(dt);
  if (run && state !== "title") drawRivals(prevS.ok ? Math.max(0, Math.min(1, acc / DT)) : 1, dt);
  setEngine(run ? speedOf(run) : 0, run?.drifting, run?.boost > 0, !!run && run.hitWall > 0.1, run ? Math.min(1, run.driftCharge / DRIFT_TIERS[DRIFT_TIERS.length - 1].charge) : 0);
  drawLines(run ? speedOf(run) : 0, !!run && run.boost > 0, dt);
  padTex.offset.y -= dt * 1.6;
  if (river) river.tex.offset.y -= dt * 0.25;
  if (snowFx) snowFx(dt);
  if (era) era.tick(dt);
  renderer.render(scene, camera);
  if (real) Object.assign(run, real);
  requestAnimationFrame(frame);
}

let spin = 0, lastTier = 0, lastA = null, lastVf = 0, lean = 0, headYaw = 0, headNod = 0;
// Chassis springs: x = current, v = rate. Slightly under-damped so it settles with a little bounce.
const sus = { roll: [0, 0], pitch: [0, 0], heave: [0, 0] };
function spring(k, target, dt, K = 130, C = 15) { const s = sus[k]; s[1] += ((target - s[0]) * K - s[1] * C) * dt; s[0] += s[1] * dt; return s[0]; }
let fpsT = 0, fpsN = 0;
let carY = 0, carPitch = 0, trailAcc = 0, trailHue = 0;
// Garage trail: puffs out of the back while racing (looks only).
function trailTick(dt) {
  const tr = KART[worn("trail")];
  if (!tr || !run.started || state !== "race" || speedOf(run) < 20) return;
  trailAcc += dt * (run.boost > 0 ? 50 : 26);
  const ca = Math.cos(run.a), sa = Math.sin(run.a);
  while (trailAcc >= 1) {
    trailAcc -= 1; trailHue = (trailHue + 23) % 360;
    const c = tr.rainbow ? `hsl(${trailHue},95%,60%)` : tr.colors[Math.floor(Math.random() * tr.colors.length)];
    puff(run.x - ca * 4.6 + (Math.random() - 0.5), carY + 1 + Math.random() * 0.6, run.z - sa * 4.6 + (Math.random() - 0.5), c, 0.9 + Math.random() * 0.5, 0.55, -ca * 6, 1.5, -sa * 6, true);
  }
}
function sparks(nSp) {
  const sg = Math.sign(sideOf(T, run.idx, run.x, run.z)) || 1, nn = T.nor[run.idx];
  const x = run.x + nn[0] * sg * 2.6, z = run.z + nn[1] * sg * 2.6, ca = Math.cos(run.a), sa = Math.sin(run.a);
  for (let i = 0; i < nSp; i++) puff(x, carY + 1 + Math.random(), z, Math.random() < 0.5 ? "#ffd23f" : "#ff8a1a", 0.6 + Math.random() * 0.5, 0.3, -ca * 14 + (Math.random() - 0.5) * 16, 3 + Math.random() * 7, -sa * 14 + (Math.random() - 0.5) * 16);
}
function drawCar(dt) {
  carY = run.y ?? heightAt(T, run.idx, run.x, run.z);
  const along = Math.cos(run.a) * T.tan[run.idx][0] + Math.sin(run.a) * T.tan[run.idx][1];
  // In the air the nose follows the flight path (up off the lip, down into the landing).
  const wantPitch = run.air ? Math.max(-0.45, Math.min(0.45, Math.atan2(run.vy, Math.max(10, run.vf)))) : Math.atan(slopeAt(T, run.idx) * along);
  carPitch += (wantPitch - carPitch) * Math.min(1, dt * (run.air ? 5 : 8));
  car.root.position.set(run.x, carY, run.z);
  car.root.rotation.set(0, -(run.a + (run.spin || 0) * (run.spinA || 0) + (run.slipA || 0) + (run.slideA || 0)), carPitch, "YZX");
  trailTick(dt);
  // Suspension: the body rolls out of the turn, squats on throttle, dives on the brake,
  // bounces on grass, wall hits and boost kicks. The driver leans into the turn.
  if (dt > 0) {
    let da = lastA == null ? 0 : run.a - lastA; da = Math.atan2(Math.sin(da), Math.cos(da));
    const latA = run.vf * da / dt, lonA = (run.vf - lastVf) / dt;
    lastA = run.a; lastVf = run.vf;
    const r = spring("roll", -Math.max(-0.11, Math.min(0.11, latA * 0.0022)), dt);
    const pt = spring("pitch", Math.max(-0.07, Math.min(0.07, lonA * 0.0007)), dt, 110, 13);
    if (run.grass && speedOf(run) > 15 && Math.random() < 0.25) sus.heave[1] += (Math.random() - 0.3) * 3;
    const hv = spring("heave", 0, dt, 160, 11);
    car.chassis.rotation.set(r, donutYaw, pt, "YXZ");
    // body kits: monster/hover sit higher; the hover kit bobs and its pads pulse; rocket flames show on boost
    hoverT += dt;
    car.chassis.position.y = hv + chassisLift + (bodyKind === "hover" ? Math.sin(hoverT * 3) * 0.15 : 0);
    if (bodyGroup) for (const o of bodyGroup.children) {
      if (o.userData.rocketFlame) { o.visible = run.boost > 0; if (o.visible) o.scale.set(1, 0.7 + Math.random() * 0.6, 1); }
      if (o.userData.hoverPad) o.material.color.set(GLOW).multiplyScalar(0.75 + 0.25 * Math.sin(hoverT * 8));
    }
    lean += (Math.max(-0.25, Math.min(0.25, latA * 0.004)) - lean) * Math.min(1, dt * 6);
    if (driver?.seat) driver.seat.rotation.z = -lean * 0.6;
    // 2026-11-25: the driver looks into the corner (more in a drift) and nods over bumps, so a
    // turn shows a glimpse of the face instead of the head swinging round stiff. At the finish
    // he looks back toward the camera.
    if (driver?.headGroup) {
      const st = Math.max(-1, Math.min(1, run.steer || 0));
      const want = state === "done" ? 0.7 * Math.sign(Math.sin(performance.now() / 900) || 1) : -st * (run.drifting ? 0.55 : 0.4);
      headYaw += (want - headYaw) * Math.min(1, dt * (state === "done" ? 3 : 7));
      headNod += (Math.max(-0.12, Math.min(0.12, -hv * 0.05 - pt * 0.8)) - headNod) * Math.min(1, dt * 10);
      driver.headGroup.rotation.set(headNod, headYaw, 0, "YXZ");
      if (gearGroup) gearGroup.rotation.set(headNod, headYaw, 0, "YXZ");
    }
  }
  spin += run.vf * dt / 1.35;
  for (const w of car.wheels) { w.w.rotation.z = -spin; if (w.front) w.pivot.rotation.y = -run.steer * 0.45; }
  if (sun.castShadow) { sun.position.set(run.x + SUN_DIR.x * 120, carY + SUN_DIR.y * 120, run.z + SUN_DIR.z * 120); sun.target.position.set(run.x, carY, run.z); }
  underglow.position.set(run.x, carY + 0.14, run.z); underglow.rotation.z = -run.a;
  // a worn underglow is always on (brighter on boost) in its own colour; stock: the shot colour, boost only
  const ug = KART[worn("glow")];
  if (ug) underglow.material.color.copy(ug.c === "solana" ? solanaHue(performance.now() / 1000) : new THREE.Color(ug.c)); else underglow.material.color.set(GLOW);
  const ugOn = run.boost > 0 ? (HIGH ? 0.55 : 0.35) : ug ? (HIGH ? 0.32 : 0.22) : 0;
  underglow.material.opacity += (ugOn - underglow.material.opacity) * Math.min(1, dt * 10);
  underglow.visible = underglow.material.opacity > 0.02;
  // Auto quality: average fps over the first 4 s of racing; under 40 drops to low for good.
  if (QUAL !== "low" && !QP && state === "race" && fpsT < 4) {
    fpsT += dt; fpsN++;
    if (fpsT >= 4 && fpsN / fpsT < 40) { if (QUAL === "high") { setMid(); fpsT = 0; fpsN = 0; } else setLow(); }
  }
  blob.position.set(run.x, carY + 0.15, run.z); blob.rotation.z = -run.a;
  car.engine?.update(dt, { speed: speedOf(run) / V_MAX, drift: run.drifting ? run.driftCharge / DRIFT_TIERS[2].charge : 0, boost: run.boost });
  flame.visible = run.boost > 0; if (flame.visible) { flame.scale.set(0.55, 0.45 + Math.random() * 0.35, 0.55); flame.material.color.set(flameCols()[run.boost > 1 ? 1 : 0]); }
  flameHalo.visible = HIGH && flame.visible;
  if (flameHalo.visible) { flameHalo.material.color.copy(flame.material.color); flameHalo.scale.setScalar(5 + Math.random() * 2.5); }
  padGlow.opacity = 0.38 + 0.14 * Math.sin(performance.now() / 160);
  sway.value = performance.now() / 1000;
  // drift smoke and spark colour by charge (blue → yellow → pink)
  const spd = speedOf(run), ca = Math.cos(run.a), sa = Math.sin(run.a);
  if (state === "race" && (run.drifting || (run.grass && spd > 20)) && Math.random() < 0.7) {
    for (const side of [-1, 1]) {
      const x = run.x - ca * 3.2 - sa * side * 2.8, z = run.z - sa * 3.2 + ca * side * 2.8;
      puff(x, carY + 0.8, z, run.grass ? "#a08a60" : "#e8e8e8", 2.2 + Math.random() * 1.5, 0.7, (Math.random() - 0.5) * 3, 2.5, (Math.random() - 0.5) * 3);
    }
    if (run.drifting) {
      const tier = driftTier(run.driftCharge);
      if (tier > lastTier) { tone(500 + tier * 220, 900 + tier * 300, 0.12, "triangle", 0.06); buzz(6); }
      lastTier = tier;
      const c = ["#9aa4b0", "#6cf", "#ffd23f", "#ff4fd8"][tier];
      for (const side of [-1, 1]) puff(run.x - ca * 3 - sa * side * 2.8, carY + 0.6, run.z - sa * 3 + ca * side * 2.8, c, 0.9, 0.25, (Math.random() - 0.5) * 10, 4 + Math.random() * 4, (Math.random() - 0.5) * 10);
    }
  }
  if (!run.drifting) lastTier = 0;
  if (state === "race" && run.hitWall > 0.15 && spd > 25 && Math.random() < 0.6) sparks(2);
  if (state === "race" && !run.grass && (run.drifting || Math.abs(run.vl) > 9)) {
    for (const k of [0, 1]) { const side = k ? 1 : -1; skid(k, run.x - ca * 2.9 - sa * side * 2.8, run.z - sa * 2.9 + ca * side * 2.8, run.a, carY); }
  } else skidLast[0] = skidLast[1] = null;
  if (run.boost > 0 && Math.random() < 0.6) puff(run.x - ca * 6.5, carY + 2, run.z - sa * 6.5, flameCols()[run.boost > 1 ? 1 : 0], 1.6, 0.25, -ca * 8, 1, -sa * 8, true);
  if (state === "done") tickFinishMove(dt); else if (finFx) { finFx = null; donutYaw = 0; }
  for (const p of puffs) {
    if (p.life <= 0) continue;
    p.t += dt; if (p.t >= p.life) { p.life = 0; p.s.visible = false; continue; }
    p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
    p.s.material.opacity = 0.75 * (1 - p.t / p.life); p.s.scale.setScalar(p.size * (1 + p.t / p.life * 1.5));
  }
  wallFx = Math.max(0, wallFx - dt * 4);
  placeCamera(false);
}

function setMid() {
  QUAL = "mid"; sun.castShadow = false; blob.material.opacity = 1;
  renderer.setPixelRatio(Math.min(PIXELS.mid, window.devicePixelRatio || 1)); fit();
  try { localStorage.setItem("racer.q", "mid"); } catch {}
}
function setLow() {
  QUAL = "low"; HIGH = false; for (const h of halos) h.visible = false; sun.castShadow = false; blob.material.opacity = 1; flame.material.blending = NORMAL; flame.material.needsUpdate = true;
  renderer.setPixelRatio(Math.min(PIXELS.low, window.devicePixelRatio || 1)); fit();
  try { localStorage.setItem("racer.q", "low"); } catch {}
}

// ── Start ──
// Shaders compile in the background before the first frame (compileAsync uses the GPU driver's
// parallel compile where there is one) — the first render used to freeze the page ~0.5 s. Hidden
// pieces (drift smoke, sparks, flames, kit parts) are shown for the compile so their first
// appearance mid-race doesn't stall a frame either.
newRace();
$("loading").remove();
title();
async function warmShaders() {
  const hidden = [];
  scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch { /* the first frame compiles instead */ }
  for (const o of hidden) o.visible = false;
}
warmShaders().finally(() => requestAnimationFrame(frame));
// Par for the medals, once the title is up (about 0.1 s of CPU; cached per track after that).
if (!par) setTimeout(() => { computePar(); const el = document.getElementById("medaltargets"); if (el) el.innerHTML = medalLine(); }, 500);
if (AUTO) setTimeout(() => card.querySelector("button.go")?.click(), 600);
if (params.has("debug")) window.__rc = { era, propCount, get bridgeShare() { return onBridge.filter(Boolean).length / T.N; }, fakeFinish(ms, laps, reply) { run.laps = laps; state = "done"; finish(ms); if (reply) setTimeout(() => showBoard(reply), 2600); }, get par() { return par; }, get result() { return result; }, get run() { return run; }, get state() { return state; }, T, countdown, inApp, DEMO, camera, scene, groundY, river, finishMove() { state = "done"; startFinishMove(); }, get finFx() { return finFx; }, get rivals() { return rivals; }, get place() { return place; }, renderer };
