// MonkeCaves cNFT art (2026-12-19, owner: "cartoon 3D, quality, something users want to show off; no OnlyMonkes logos").
// Renders each item as a hero shot with the game's own toon parts (caves-3d.js ART) and the cartoon Saga Monkes
// (toonFor.js). Driven by render.mjs: window.__shot(name) draws one image and returns when it is ready.
import { ART } from "/viewer/caves-3d.js";
import { buildToonFor } from "/viewer/toonFor.js";
import { finishAmmoColour } from "/viewer/caves-weapons.js";
const { THREE, part, G, tm, sph, toonMat, gunModel, ramp } = ART;

const SIZE = 1024;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(SIZE, SIZE); renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.append(renderer.domElement);
ramp();

const TAU = Math.PI * 2;
const lcg = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const col = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);

function gradTex(stops, w = 512, h = 512, radial = true) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
  const grd = radial ? g.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h * 0.5, w * 0.78) : g.createLinearGradient(0, 0, 0, h);
  stops.forEach(([o, k]) => grd.addColorStop(o, Array.isArray(k) ? `rgb(${k.join(",")})` : k)); g.fillStyle = grd; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.5)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const glow = (c, size, op = 0.9) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op })); s.scale.set(size, size, 1); return s; };

function stage({ top, mid, bottom, ray = [255, 230, 140], podium = [60, 120, 70], podiumR = 1.25, sparkle = 40, seed = 3, floorY = 0 }) {
  const scene = new THREE.Scene();
  scene.background = gradTex([[0, top], [0.55, mid], [1, bottom]]);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a7a8a, 1.5));
  const key = new THREE.DirectionalLight(0xfff0d0, 2.6); key.position.set(3, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(col(ray), 1.8); rim.position.set(-5, 3, -3); scene.add(rim);
  // light rays
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU, m = new THREE.Mesh(new THREE.PlaneGeometry(0.5 + (i % 3) * 0.3, 14), new THREE.MeshBasicMaterial({ color: col(ray), transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(Math.cos(a) * 1.5, 4 + floorY, -4 + Math.sin(a) * 0.5); m.rotation.z = a - Math.PI / 2 + 1.1; scene.add(m);
  }
  if (podiumR) {
    const p = new THREE.Group();
    p.add(part(G.cyl, tm(podium), { pos: [0, -0.18, 0], scale: [podiumR, 0.36, podiumR] }));
    p.add(part(G.cyl, tm(podium.map((v) => Math.min(255, v * 1.25))), { pos: [0, 0.03, 0], scale: [podiumR * 0.86, 0.1, podiumR * 0.86] }));
    p.add(part(G.cyl, tm([255, 196, 30]), { pos: [0, 0.11, 0], scale: [podiumR * 0.88, 0.04, podiumR * 0.88] }));
    p.position.y = floorY; scene.add(p);
  }
  const rnd = lcg(seed);
  for (let i = 0; i < sparkle; i++) {
    const s = glow([255, 240, 170], 0.1 + rnd() * 0.22, 0.5 + rnd() * 0.5);
    s.position.set((rnd() - 0.5) * 5, floorY + rnd() * 3.6, -0.5 + (rnd() - 0.5) * 3); scene.add(s);
  }
  return scene;
}
const atp = (o, x, y, z) => { o.position.set(x, y, z); return o; };
const cam = (fov = 30) => new THREE.PerspectiveCamera(fov, 1, 0.1, 200);
const place = (c, pos, look) => { c.position.set(...pos); c.lookAt(...look); return c; };

// ── Items ─────────────────────────────────────────────────────────────────────────────────
const GOLD = [255, 200, 40], GOLD_D = [170, 110, 10], YEL = [255, 217, 61];
const HELD = (body, accent, t = "pistol") => ({ held: { t, body, accent, hand: "#7a5034" } });

function bananaClipModel(level) {
  const g = new THREE.Group(), band = (y, mat, w) => g.add(part(rbox(w, 0.1, 0.4, 0.04, 0.02), mat, { pos: [0, y, 0.02] }));
  if (level === 1) g.add(bananaMag(1, 1));
  if (level === 2) {
    for (const [dx, rz] of [[-0.3, 0.1], [0.3, -0.1]]) { const m = bananaMag(1.05, 2); m.position.x = dx; m.rotation.z = rz; g.add(m); }
    band(-0.12, mcMat("silver"), 0.62);
  }
  if (level === 3) {
    for (const [dx, rz, dz] of [[-0.5, 0.18, -0.04], [0, 0, 0.0], [0.5, -0.18, -0.04]]) { const m = bananaMag(1.12, 3); m.position.set(dx, 0, dz); m.rotation.z = rz; g.add(m); }
    band(-0.14, mcMat("gold"), 1.0);
    g.add(part(G.sph, new THREE.MeshBasicMaterial({ color: col([255, 90, 120]) }), { out: false, pos: [0, -0.14, 0.26], scale: [0.09, 0.09, 0.09] }));
  }
  return g;
}
function keyModel() {
  const g = new THREE.Group();
  const gold = tm(GOLD);
  g.add(part(new THREE.TorusGeometry(1, 0.34, 12, 28), gold, { pos: [0, 0.7, 0], scale: [0.5, 0.5, 0.5] }));
  g.add(part(G.sph, tm(GOLD_D), { pos: [0, 0.7, 0], scale: [0.2, 0.2, 0.2] }));
  g.add(part(G.cyl, gold, { pos: [0, -0.2, 0], scale: [0.11, 1.35, 0.11] }));
  for (const [y, w] of [[-0.62, 0.42], [-0.86, 0.32], [-0.38, 0.26]]) g.add(part(G.box, gold, { pos: [w / 2 + 0.05, y, 0], scale: [w, 0.15, 0.13] }));
  for (const sd of [-1, 1]) g.add(part(G.sph, tm(YEL), { pos: [sd * 0.46, 0.95, 0], scale: [0.12, 0.12, 0.12] }));
  return g;
}
function crownModel() {
  const g = new THREE.Group(), gold = tm(GOLD);
  g.add(part(G.cyl, gold, { pos: [0, 0, 0], scale: [0.5, 0.26, 0.5] }));
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.add(part(G.cone, gold, { pos: [Math.cos(a) * 0.4, 0.26, Math.sin(a) * 0.4], scale: [0.12, 0.34, 0.12] })); g.add(part(G.sph, tm([230, 50, 70]), { pos: [Math.cos(a) * 0.4, 0.46, Math.sin(a) * 0.4], scale: [0.065, 0.065, 0.065] })); }
  g.add(part(G.sph, tm([60, 200, 240]), { pos: [0, 0.02, 0.5], scale: [0.09, 0.09, 0.09] }));
  return g;
}


// ── Hero models (art-only; richer than the in-game guns) ─────────────────────────────────
const matcapTex = (stops) => { const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d"); const r = g.createRadialGradient(95, 80, 8, 128, 128, 128); stops.forEach(([o, k]) => r.addColorStop(o, k)); g.fillStyle = r; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const MC = {
  gold: matcapTex([[0, "#fffdf0"], [0.18, "#ffe27a"], [0.5, "#e8a21c"], [0.78, "#8a4f08"], [0.92, "#c98a1e"], [1, "#fbd35a"]]),
  bronze: matcapTex([[0, "#ffe9cf"], [0.2, "#e9a566"], [0.5, "#b8692c"], [0.8, "#5c2e10"], [0.93, "#a3591f"], [1, "#d98c4a"]]),
  silver: matcapTex([[0, "#ffffff"], [0.2, "#eef1f6"], [0.5, "#b4bcca"], [0.8, "#58627a"], [0.93, "#9aa5ba"], [1, "#dde3ee"]]),
  chrome: matcapTex([[0, "#ffffff"], [0.2, "#dfe7f5"], [0.5, "#7d8eae"], [0.8, "#2a3350"], [1, "#a9bde0"]]),
};
// Finishes sold in the shop (match caves-3d.js bodyMaterial): holo = rainbow sheen, neon = dark body with a hot rim, camo = blotches.
MC.holo = matcapTex([[0, "#ffffff"], [0.16, "#9ff0ff"], [0.32, "#ff9de6"], [0.5, "#ffe98a"], [0.68, "#8dffb4"], [0.84, "#a98bff"], [1, "#ff8fd0"]]);
MC.neon = matcapTex([[0, "#6a2a8c"], [0.3, "#1a1030"], [0.7, "#0d0a1c"], [0.9, "#ff2bd6"], [1, "#2de2ff"]]);
MC.chrome = (() => { // hard horizon: bright sky over a dark ground, a bounce light at the bottom and a soft-box streak
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  let k = g.createLinearGradient(0, 0, 0, 256); [[0, "#ffffff"], [0.28, "#eaf4ff"], [0.5, "#a8cffa"], [0.64, "#4f86d6"], [0.655, "#10141c"], [0.76, "#2a2420"], [0.88, "#7a7266"], [0.96, "#e2dccd"], [1, "#ffffff"]].forEach(([o, h]) => k.addColorStop(o, h));
  g.fillStyle = k; g.fillRect(0, 0, 256, 256);
  g.save(); g.globalAlpha = 0.85; g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(88, 70, 14, 52, -0.5, 0, TAU); g.fill(); g.restore();
  const v = g.createRadialGradient(128, 128, 70, 128, 128, 128); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)"); g.fillStyle = v; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
})();
const camoTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"); g.fillStyle = "#6f8f3a"; g.fillRect(0, 0, 512, 512); let sd = 7; const r = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (const [k, n, sz] of [["#3b2f1a", 14, 1], ["#c9b46a", 12, 0.9], ["#1c2a12", 14, 0.8], ["#4f6a2a", 10, 1.1]]) { g.fillStyle = k; for (let i = 0; i < n; i++) { const x = r() * 512, y = r() * 512, w = (40 + r() * 70) * sz, h = (22 + r() * 40) * sz, a = r() * 3; for (const dx of [0, -512, 512]) for (const dy of [0, -512, 512]) { g.beginPath(); g.ellipse(x + dx, y + dy, w, h, a, 0, TAU); g.fill(); } } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.9, 0.9); t.colorSpace = THREE.SRGBColorSpace; return t; })();
const mcMat = (k) => { if (k === "camo") { const m = toonMat([255, 255, 255]); m.map = camoTex; return m; } return new THREE.MeshMatcapMaterial({ matcap: MC[k] }); };
function rbox(w, h, d, r = 0.06, bevel = 0.025) {
  const sh = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(d - bevel * 2) / 2); return g;
}
const CYL = new THREE.CylinderGeometry(1, 1, 1, 24);
const cylX = (r, len) => { const g = new THREE.CylinderGeometry(r, r, len, 24); g.rotateZ(Math.PI / 2); return g; };
function bananaTube(pts, r = 0.17) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 28, r, 14, false); }
const TIER = { 1: "bronze", 2: "silver", 3: "gold" };
// The hero guns and banana magazines live in the game (caves-3d.js); the art draws the very same models.
const bananaMag = (h = 1, level = 1) => ART.bananaMag(h, mcMat(TIER[level] || "bronze"));
function monkegun(type = "pistol", fin = "gold", magLevel = 1) {
  const bodyM = mcMat(fin);
  return ART.heroGun(type, { bodyM, dark: tm([40, 34, 58]), wood: bodyM, magM: mcMat(TIER[magLevel] || "bronze") });
}

const TRACER_COLS_IDX = [0, 1, 2, 3, 4, 5, 6, 7];
const SHOTS = {
  clip_1: () => clipShot(1), clip_2: () => clipShot(2), clip_3: () => clipShot(3),
  unlock_full: () => {
    const scene = stage({ top: [255, 214, 120], mid: [70, 150, 90], bottom: [18, 52, 38], seed: 5 });
    const k = keyModel(); k.scale.setScalar(1.35); k.position.set(0, 2.1, 0); k.rotation.set(0.1, -0.5, 0.35); scene.add(k);
    scene.add(atp(glow(GOLD, 4.2, 0.55), 0, 2.1, -0.6));
    // cave mouth behind
    const arch = part(G.sph, tm([40, 34, 56]), { pos: [0, 2.2, -3.2], scale: [2.6, 2.9, 0.8] }); scene.add(arch);
    const inner = part(G.sph, tm([12, 10, 22]), { out: false, pos: [0, 2.0, -2.35], scale: [1.7, 2.1, 0.4] }); scene.add(inner);
    const c = place(cam(32), [0, 2.4, 11.5], [0, 1.9, 0]);
    return { scene, camera: c };
  },
  unlock_royale: () => {
    const scene = stage({ top: [255, 120, 140], mid: [140, 40, 70], bottom: [30, 10, 26], ray: [255, 190, 150], podium: [120, 40, 60], seed: 8 });
    for (const sd of [-1, 1]) {
      const gn = monkegun("rifle", "gold", 3); gn.position.set(-0.9, 0.1, 0);   // centre the rifle on its pivot
      if (sd < 0) { gn.rotation.y = Math.PI; gn.position.x = 0.9; }
      const pivot = new THREE.Group(); pivot.add(gn); pivot.scale.setScalar(1.25); pivot.rotation.z = sd * 0.5; pivot.position.set(0, 1.85, sd * 0.2); scene.add(pivot);
    }
    const cr = crownModel(); cr.scale.setScalar(1.7); cr.position.set(0, 3.7, 0.4); cr.rotation.x = 0.2; scene.add(cr);
    scene.add(atp(glow([255, 160, 120], 5, 0.5), 0, 2.4, -0.7));
    return { scene, camera: place(cam(32), [0, 2.5, 12], [0, 2.3, 0]) };
  },
  collection: () => {
    const scene = stage({ top: [255, 226, 130], mid: [78, 150, 96], bottom: [14, 44, 34], seed: 11, podiumR: 0, sparkle: 70 });
    scene.add(part(G.cyl, tm([58, 108, 68]), { pos: [0, -0.2, 0], scale: [6.4, 0.4, 3.2] })); scene.add(part(G.cyl, tm([255, 200, 40]), { pos: [0, 0.03, 0], scale: [6.5, 0.06, 3.3] }));
    [["rifle", 0, 4.3, 1.1, "gold", 0.0, -0.12], ["pistol", -3.3, 1.9, 1.2, "chrome", 0.25, 0.05], ["cannon", 3.2, 1.9, 1.1, "gold", -0.25, -0.05]].forEach(([t, x, y, sc, f, ry, rz]) => {
      const gn = monkegun(t, f, { pistol: 2, rifle: 3, cannon: 1 }[t]); gn.scale.setScalar(sc); gn.rotation.set(0, ry, rz); gn.position.set(x - (t === "rifle" ? 0.1 : 0.5) * sc, y, t === "rifle" ? -0.5 : 0.8); scene.add(gn);
      scene.add(atp(glow(GOLD, 4, 0.35), x, y, -1.2));
    });
    scene.add(atp(glow(GOLD, 14, 0.35), 0, 2.8, -3));
    return { scene, camera: place(cam(34), [0, 3.6, 19], [0, 2.7, 0]) };
  },
  founders_pack: foundersShot,
  ...Object.fromEntries(["chrome", "gold", "holo", "neon", "camo"].map((f) => [`finish_${f}`, () => finishShot(f)])),
  ...Object.fromEntries(["pistol", "rifle", "cannon", "staff", "tube", "blade"].map((t) => [`gun_${t}`, () => gunLookShot(t)])),
  flash_pack: flashShot, spark_pack: sparkShot, kill_pack: killShot, cross_pack: crossShot, hud_pack: hudShot,
  bundle_jungle: () => bundleShot("jungle"), bundle_neon: () => bundleShot("neon"),
  tracer_fan: tracerShot,
  ...Object.fromEntries(TRACER_COLS_IDX.map((i) => [`tracer_${i}`, () => tracerTile(i)])),
};
const FINISH_STAGE = {
  chrome: { top: [96, 124, 176], mid: [34, 52, 92], bottom: [6, 10, 26], ray: [170, 205, 255], glow: [190, 220, 255] },
  gold: { top: [255, 226, 130], mid: [200, 130, 40], bottom: [48, 22, 10], ray: [255, 220, 120], glow: GOLD },
  holo: { top: [255, 190, 240], mid: [120, 110, 220], bottom: [20, 16, 60], ray: [180, 240, 255], glow: [255, 200, 255] },
  neon: { top: [60, 24, 90], mid: [24, 14, 56], bottom: [6, 4, 18], ray: [255, 43, 214], glow: [255, 43, 214] },
  camo: { top: [190, 214, 130], mid: [86, 120, 62], bottom: [18, 40, 24], ray: [230, 240, 160], glow: [190, 230, 120] },
};
const basic = (c) => new THREE.MeshBasicMaterial({ color: c.isColor ? c : col(c) });
// A trail behind a bullet that flies toward +x: a cone whose tip points back (tracers only, never the finishes' own ammo).
function trailCone(scene, x, y, z, len, r, c, op = 1) {
  const m = new THREE.MeshBasicMaterial({ color: c.isColor ? c : col(c), transparent: op < 1, opacity: op, depthWrite: false });
  scene.add(part(G.cone, m, { out: false, pos: [x - len / 2, y, z], rot: [0, 0, Math.PI / 2], scale: [r * 2, len, r * 2] }));
}
// The art shows the game's own gun: same model, same materials (caves-3d.js gunModel/bodyMaterial), hands left out.
const GUN_DEF = { held: { t: "rifle", body: "#ffd23f", accent: "#6b4a1a", hand: "#7a5034" } };
function gameGun(type, finish, scale, x, y, yaw = -0.25) {
  const w = { held: { ...GUN_DEF.held, t: type } }, g = gunModel(w, { finish }, { hands: false });
  g.scale.setScalar(scale); g.rotation.set(0.05, -Math.PI / 2 - yaw, 0.04); g.position.set(x, y, 0);
  g.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(g); g.position.x += x - (bb.min.x + bb.max.x) / 2; g.updateMatrixWorld(true); const m = new THREE.Vector3(); g.userData.muzzle.getWorldPosition(m);
  return { g, muzzle: m };
}
// A shot as the game draws it: a bright core and a soft glow (a ring for holo). No streak: that is the tracer's job.
function ammoShot(scene, f, i, x, y, z, r) {
  const c = finishAmmoColour(f, i, 0), k = (v) => Math.min(255, v * 1.05 + 12);
  const glowK = f === "neon" ? 8 : f === "gold" ? 6.5 : 5.2;
  if (f === "holo") {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 2, r * 0.42, 12, 40), basic(c.map(k))); ring.position.set(x, y, z); ring.rotation.y = Math.PI / 2 - 0.85; scene.add(ring);
  } else scene.add(part(G.sph, basic(c.map(k)), { out: false, pos: [x, y, z], scale: [r, r, r] }));
  scene.add(atp(glow(c, r * glowK * 2, 0.9), x, y, z - 0.05));
}
function finishShot(f) {
  const st = FINISH_STAGE[f], scene = stage({ top: st.top, mid: st.mid, bottom: st.bottom, ray: st.ray, seed: 40 + f.length, sparkle: f === "neon" || f === "holo" ? 70 : 36, podiumR: 0 });
  const { g, muzzle } = gameGun("rifle", f, 5.3, -2.7, 1.1);
  scene.add(g);
  if (f === "neon") scene.add(atp(glow(st.glow, 8, 0.4), 0.2, 2.0, -1.4));
  [0, 1, 2].forEach((i) => ammoShot(scene, f, i, muzzle.x + 0.9 + i * 1.15, muzzle.y + 0.05 + i * 0.08, 0.4, 0.3 - i * 0.035));
  return { scene, camera: place(cam(44), [0, 2.1, 14.5], [0, 1.9, 0]) };
}
// Tracer tiles: each shows one gun firing one tracer colour (a bullet with its coloured trail behind it).
const TRACER_COLS = [[255, 59, 59], [255, 159, 28], [255, 225, 74], [76, 255, 122], [45, 226, 255], [77, 124, 255], [192, 77, 255], [255, 95, 208]];
const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
function tracerTile(i) {
  const c = TRACER_COLS[i], type = ["pistol", "rifle", "cannon"][i % 3];
  const scene = stage({ top: mixc(c, [255, 255, 255], 0.35), mid: c.map((v) => Math.round(v * 0.42)), bottom: c.map((v) => Math.round(v * 0.08)), ray: c, seed: 90 + i, sparkle: 34, podiumR: 0 });
  const sc = { pistol: 6.2, rifle: 5.0, cannon: 5.4 }[type];
  const { g, muzzle } = gameGun(type, "chrome", sc, -2.7, 0.45);
  scene.add(g);
  const bx = 3.4, by = muzzle.y + 0.15, r = 0.5;
  trailCone(scene, bx - 0.3, by, 0.2, bx - muzzle.x, r * 0.8, c, 0.85); trailCone(scene, bx - 0.3, by, 0.22, (bx - muzzle.x) * 0.9, r * 0.35, [255, 255, 255]);
  scene.add(atp(glow(c, 3.4, 0.9), bx, by, 0.2)); scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [bx, by, 0.7], scale: [r, r, r] })); scene.add(atp(glow([255, 255, 255], 1.4, 0.8), bx, by, 0.9));
  scene.add(atp(glow(c, 2.2, 0.8), muzzle.x + 0.1, muzzle.y, 0.4));
  return { scene, camera: place(cam(40), [-0.2, 1.8, 13.5], [-0.2, 1.5, 0]) };
}
function tracerShot() { // the middle tile of the pack image: all eight colours fanned from one muzzle
  const scene = stage({ top: [90, 70, 150], mid: [34, 28, 78], bottom: [8, 6, 22], ray: [255, 160, 240], seed: 77, sparkle: 80, podiumR: 0 });
  const { g: gn, muzzle: mz } = gameGun("pistol", "chrome", 6.0, -3.4, 0.25); scene.add(gn);
  TRACER_COLS.forEach((c, i) => { const a = (i - 3.5) * 0.17, len = 6.8, x0 = mz.x + 0.2, y0 = mz.y; const cx = x0 + Math.cos(a) * len / 2, cy = y0 + Math.sin(a) * len / 2;
    scene.add(part(G.cyl, basic(c), { out: false, pos: [cx, cy, 0.3], rot: [0, 0, Math.PI / 2 + a], scale: [0.2, len, 0.2] }));
    scene.add(atp(glow(c, 2.2, 0.6), x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, 0.2)); });
  scene.add(atp(glow([255, 255, 255], 2.6, 0.7), mz.x + 0.2, mz.y, 0.3));
  return { scene, camera: place(cam(46), [0, 1.3, 14], [0, 1.1, 0]) };
}
// ── Gun looks, effect packs, crosshairs, HUD frames and sets (2026-12-22) ───────────────────────
const GUN_STAGE = {
  pistol: { top: [255, 214, 120], mid: [214, 120, 40], bottom: [52, 22, 10], ray: [255, 220, 130], scale: 10.5 },
  rifle: { top: [150, 200, 255], mid: [50, 100, 190], bottom: [8, 18, 50], ray: [170, 215, 255], scale: 8.6 },
  cannon: { top: [255, 150, 130], mid: [170, 50, 56], bottom: [40, 8, 16], ray: [255, 170, 150], scale: 9.4 },
  staff: { top: [220, 170, 255], mid: [100, 56, 190], bottom: [20, 10, 52], ray: [220, 180, 255], scale: 10.4, tilt: 0.42 },
  tube: { top: [150, 240, 220], mid: [30, 130, 130], bottom: [6, 30, 36], ray: [170, 255, 230], scale: 9.0 },
  blade: { top: [170, 190, 240], mid: [80, 100, 170], bottom: [12, 16, 40], ray: [190, 210, 255], scale: 9.4 },
};
function gunLookShot(type) {
  const st = GUN_STAGE[type], scene = stage({ ...st, seed: 120 + type.length, sparkle: 44, podiumR: 0 });
  const { g, muzzle } = gameGun(type, "chrome", st.scale, 0, 1.0);
  if (st.tilt) g.rotation.z = st.tilt;
  scene.add(g); scene.add(atp(glow(st.ray, 7, type === "blade" ? 0.15 : 0.35), 0, 1.6, -1.4)); scene.add(atp(glow(st.ray, 2.4, type === "blade" ? 0.35 : 0.7), muzzle.x + 0.1, muzzle.y, 0.4));
  return { scene, camera: place(cam(44), [0, 2.1, 14.5], [0, 1.9, 0]) };
}
const PAL8 = TRACER_COLS;
function starBurst(scene, x, y, z, c, size) {
  scene.add(atp(glow(c, size * 2.4, 0.8), x, y, z - 0.05));
  for (const r of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) scene.add(part(G.box, basic(r % (Math.PI / 2) ? mixc(c, [255, 255, 255], 0.2) : mixc(c, [255, 255, 255], 0.55)), { out: false, pos: [x, y, z], rot: [0, 0, r], scale: [size * (r % (Math.PI / 2) ? 0.7 : 1.1), size * 0.11, size * 0.11] }));
  scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [x, y, z + 0.05], scale: [size * 0.16, size * 0.16, size * 0.16] }));
}
function sparkCluster(scene, x, y, z, c, seed, size = 1) {
  const rnd = lcg(seed);
  scene.add(atp(glow(c, size * 2.6, 0.8), x, y, z - 0.02));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + rnd() * 0.3, len = size * (0.6 + rnd() * 0.9), r = size * (0.035 + rnd() * 0.035);
    scene.add(part(G.cyl, basic(i % 4 === 0 ? [255, 255, 255] : c), { out: false, pos: [x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2, z], rot: [0, 0, a - Math.PI / 2], scale: [r * 2, len, r * 2] }));
    scene.add(part(G.sph, basic(c), { out: false, pos: [x + Math.cos(a) * len, y + Math.sin(a) * len, z], scale: [r * 2.2, r * 2.2, r * 2.2] }));
  }
  scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [x, y, z + 0.02], scale: [size * 0.16, size * 0.16, size * 0.16] }));
}
const CROSS_SHAPES = {
  plus: [[-3, 0], [-2, 0], [2, 0], [3, 0], [0, -3], [0, -2], [0, 2], [0, 3]],
  dot: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]],
  ring: [[-3, -1], [-3, 0], [-3, 1], [3, -1], [3, 0], [3, 1], [-1, -3], [0, -3], [1, -3], [-1, 3], [0, 3], [1, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]],
  diamond: [[-3, 0], [-2, -1], [-1, -2], [0, -3], [1, -2], [2, -1], [3, 0], [2, 1], [1, 2], [0, 3], [-1, 2], [-2, 1]],
  chevron: [[-3, -3], [-2, -2], [-1, -1], [3, -3], [2, -2], [1, -1], [0, 0], [-3, 3], [-2, 2], [3, 3], [2, 2]],
};
function crossGlyph(scene, shape, x, y, z, c, pitch) {
  scene.add(atp(glow(c, pitch * 9, 0.35), x, y, z - 0.1));
  for (const [px, py] of CROSS_SHAPES[shape]) scene.add(part(G.box, basic(c), { out: false, pos: [x + px * pitch, y - py * pitch, z], scale: [pitch * 0.86, pitch * 0.86, pitch * 0.4] }));
}
const HUD_THEMES = { jungle: { bg: [18, 38, 26], edge: [63, 155, 85] }, gold: { bg: [38, 29, 10], edge: [255, 196, 30] }, neon: { bg: [20, 8, 31], edge: [255, 43, 214], glow: [45, 226, 255] }, chrome: { bg: [34, 38, 46], edge: [214, 230, 255] } };
function hudBar(scene, theme, x, y, z, w = 8) {
  const t = HUD_THEMES[theme];
  if (t.glow) scene.add(atp(glow(t.glow, w * 0.9, 0.35), x, y, z - 0.2));
  scene.add(part(G.box, basic(t.edge), { out: false, pos: [x, y + 0.5, z + 0.02], scale: [w, 0.12, 0.3] }));
  scene.add(part(rbox(w, 1.05, 0.3, 0.12, 0.03), tm(t.bg), { pos: [x, y, z] }));
  const pills = [[255, 90, 100], [60, 230, 190], [255, 210, 63], [240, 240, 255]];
  pills.forEach((c, i) => { const px = x - w / 2 + 2.2 + i * ((w - 3.0) / 4); scene.add(part(G.sph, basic(c), { out: false, pos: [px - 0.45, y + 0.08, z + 0.2], scale: [0.2, 0.2, 0.2] })); scene.add(part(G.box, basic(mixc(c, [0, 0, 0], 0.35)), { out: false, pos: [px + 0.2, y + 0.08, z + 0.2], scale: [0.7, 0.14, 0.06] })); });
  scene.add(part(G.sph, tm([66, 58, 90]), { pos: [x - w / 2 + 0.75, y, z + 0.18], scale: [0.36, 0.36, 0.2] }));
}
function flashShot() {
  const scene = stage({ top: [150, 100, 220], mid: [48, 30, 100], bottom: [8, 6, 24], ray: [255, 200, 120], seed: 131, sparkle: 70, podiumR: 0 });
  const { g, muzzle } = gameGun("pistol", "chrome", 9.0, -3.6, 0.3); scene.add(g);
  const cols = PAL8.map((c, i) => (i === 0 ? [255, 242, 160] : c));
  cols.forEach((c, i) => starBurst(scene, muzzle.x + 1.7 + (i % 4) * 1.9 - (i > 3 ? 0.9 : 0), muzzle.y + 1.55 - Math.floor(i / 4) * 2.9 + 0.25, 0.4, c, i % 2 ? 1.5 : 1.75));
  starBurst(scene, muzzle.x + 0.2, muzzle.y, 0.5, [255, 242, 160], 1.2);
  return { scene, camera: place(cam(46), [0.4, 1.4, 14], [0.4, 1.0, 0]) };
}
function sparkShot() {
  const scene = stage({ top: [70, 78, 100], mid: [30, 34, 52], bottom: [6, 6, 14], ray: [180, 200, 255], seed: 141, sparkle: 20, podiumR: 0 });
  scene.add(part(G.box, tm([52, 58, 78]), { pos: [0, 1.6, -0.6], scale: [11.5, 6.6, 0.5] }));
  for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) scene.add(part(G.box, tm([64, 72, 96]), { out: false, pos: [-4.7 + k * 1.9 + (r % 2) * 0.9, 0.2 + r * 2.2, -0.31], scale: [1.7, 1.0, 0.1] }));
  const SP = [[255, 210, 63], [255, 59, 208], [45, 226, 255], [124, 255, 107], [255, 106, 61], [255, 255, 255]];
  SP.forEach((c, i) => sparkCluster(scene, -3.2 + (i % 3) * 3.2, 2.9 - Math.floor(i / 3) * 2.9, 0.1, c, 150 + i, 1.15));
  return { scene, camera: place(cam(40), [0, 1.6, 14.5], [0, 1.6, 0]) };
}
function killShot() {
  const scene = stage({ top: [255, 214, 120], mid: [190, 90, 60], bottom: [40, 14, 24], ray: [255, 220, 150], seed: 161, sparkle: 60, podiumR: 0 });
  const coin = part(G.cyl, new THREE.MeshMatcapMaterial({ matcap: MC.gold }), { pos: [0, 1.7, 0], rot: [Math.PI / 2, 0, 0], scale: [1.5, 0.3, 1.5] }); scene.add(coin);
  scene.add(part(G.cyl, new THREE.MeshMatcapMaterial({ matcap: MC.bronze }), { out: false, pos: [0, 1.7, 0.18], rot: [Math.PI / 2, 0, 0], scale: [1.05, 0.06, 1.05] }));
  scene.add(atp(glow(GOLD, 6, 0.6), 0, 1.7, -0.5));
  [[2.6, [255, 210, 63]], [3.5, [124, 255, 107]], [4.4, [45, 226, 255]], [5.3, [255, 59, 208]]].forEach(([r, c], i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.11 - i * 0.012, 10, 72, Math.PI * 1.35), basic(c)); ring.position.set(0, 1.7, -0.1 - i * 0.05); ring.rotation.z = -0.6 + i * 0.5; scene.add(ring);
    scene.add(atp(glow(c, 2.0, 0.8), Math.cos(-0.6 + i * 0.5 + Math.PI * 1.35) * r, 1.7 + Math.sin(-0.6 + i * 0.5 + Math.PI * 1.35) * r, 0));
  });
  return { scene, camera: place(cam(40), [0, 1.8, 15], [0, 1.7, 0]) };
}
function crossShot() {
  const scene = stage({ top: [60, 80, 110], mid: [26, 34, 56], bottom: [6, 8, 18], ray: [150, 220, 255], seed: 171, sparkle: 24, podiumR: 0 });
  const ZS = [["plus", [76, 255, 122]], ["dot", [255, 225, 74]], ["ring", [45, 226, 255]], ["diamond", [255, 95, 208]], ["chevron", [255, 126, 60]]];
  scene.add(part(rbox(9.4, 5.8, 0.4, 0.3, 0.05), tm([20, 24, 40]), { pos: [0, 1.7, -0.7] }));
  [[-2.9, 3.0], [2.9, 3.0], [-2.9, 0.3], [2.9, 0.3]].forEach(([x, y], i) => crossGlyph(scene, ZS[i + 1][0], x, y + 0.2, 0, ZS[i + 1][1], 0.34));
  crossGlyph(scene, "plus", 0, 1.7, 0.1, [255, 255, 255], 0.24);
  return { scene, camera: place(cam(44), [0, 1.7, 14], [0, 1.7, 0]) };
}
function hudShot() {
  const scene = stage({ top: [80, 120, 100], mid: [30, 56, 52], bottom: [6, 16, 20], ray: [200, 255, 220], seed: 181, sparkle: 20, podiumR: 0 });
  ["jungle", "gold", "neon", "chrome"].forEach((t, i) => hudBar(scene, t, 0, 4.1 - i * 1.7, 0, 9));
  return { scene, camera: place(cam(36), [0, 2.1, 15], [0, 2.1, 0]) };
}
function bundleShot(kind) {
  const jungle = kind === "jungle";
  const scene = stage(jungle ? { top: [200, 224, 130], mid: [70, 120, 56], bottom: [14, 36, 22], ray: [230, 245, 160], seed: 191, sparkle: 56, podiumR: 0 } : { top: [70, 28, 110], mid: [28, 14, 62], bottom: [6, 4, 20], ray: [255, 43, 214], seed: 192, sparkle: 80, podiumR: 0 });
  const { g, muzzle } = gameGun("rifle", jungle ? "camo" : "neon", 7.0, -2.3, 2.4); scene.add(g);
  if (jungle) {
    starBurst(scene, muzzle.x + 0.4, muzzle.y, 0.5, [255, 242, 160], 1.4);
    [[255, 59, 59], [76, 255, 122], [255, 225, 74]].forEach((c, i) => { const y = muzzle.y + 0.7 - i * 0.7; trailCone(scene, muzzle.x + 3.9, y, 0.3, 2.5, 0.26, c, 0.9); scene.add(atp(glow(c, 1.8, 0.9), muzzle.x + 3.9, y, 0.3)); scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [muzzle.x + 3.9, y, 0.5], scale: [0.2, 0.2, 0.2] })); });
  } else {
    sparkCluster(scene, muzzle.x + 1.7, muzzle.y + 0.3, 0.4, [45, 226, 255], 201, 1.1); sparkCluster(scene, muzzle.x + 3.3, muzzle.y - 0.6, 0.4, [255, 59, 208], 202, 0.85);
    crossGlyph(scene, "ring", muzzle.x + 3.0, muzzle.y + 1.9, 0.3, [255, 43, 214], 0.17);
  }
  if (!jungle) hudBar(scene, "neon", 0, -1.7, 0.4, 8.4);
  return { scene, camera: place(cam(44), [0, 1.5, 14.5], [0, 1.1, 0]) };
}

function clipShot(level) {
  const tints = { 1: { top: [255, 226, 130], mid: [92, 168, 98], bottom: [20, 58, 40], podium: [70, 130, 80] }, 2: { top: [210, 232, 255], mid: [80, 130, 190], bottom: [16, 34, 66], podium: [70, 100, 150] }, 3: { top: [255, 214, 90], mid: [190, 110, 40], bottom: [52, 22, 10], podium: [150, 90, 30] } }[level];
  const scene = stage({ ...tints, seed: 20 + level, sparkle: 26 + level * 16, podiumR: 1.9 });
  const m = bananaClipModel(level); const sc = [3.1, 2.9, 2.4][level - 1]; m.scale.setScalar(sc); m.position.set(0, 2.25 + (level === 3 ? 0.15 : 0), 0); m.rotation.set(0.0, -0.5, 0.1); scene.add(m);
  scene.add(atp(glow(level === 3 ? GOLD : [255, 240, 170], 4.4 + level * 0.8, 0.5), 0, 2.4, -0.8));
  // tier pips on the podium front
  for (let i = 0; i < level; i++) scene.add(part(G.sph, tm(level === 3 ? GOLD : level === 2 ? [205, 214, 228] : [176, 108, 48]), { pos: [(i - (level - 1) / 2) * 0.55, 0.12, 1.55], scale: [0.2, 0.2, 0.2] }));
  return { scene, camera: place(cam(30), [0, 2.4, 12.5], [0, 2.0, 0]) };
}

async function foundersShot() {
  const scene = stage({ top: [255, 232, 140], mid: [80, 158, 100], bottom: [10, 38, 28], seed: 31, podiumR: 0, sparkle: 110, floorY: 0 });
  scene.add(part(G.cyl, tm([40, 84, 56]), { out: false, pos: [0, -0.2, 0], scale: [11, 0.3, 8] }));
  // halo behind the leader
  const halo = part(new THREE.TorusGeometry(3.3, 0.16, 12, 60), tm(GOLD), { pos: [0, 4.6, -4.4] }); scene.add(halo);
  scene.add(part(new THREE.TorusGeometry(2.7, 0.07, 10, 60), tm([255, 236, 150]), { out: false, pos: [0, 4.6, -4.35] }));
  scene.add(atp(glow(GOLD, 17, 0.6), 0, 4.6, -4.8));
  const step = (x, r, h, z, c = [64, 112, 74]) => { scene.add(part(G.cyl, tm(c), { pos: [x, h / 2 - 0.05, z], scale: [r, h + 0.1, r] })); scene.add(part(G.cyl, tm([255, 200, 40]), { pos: [x, h + 0.02, z], scale: [r * 1.03, 0.07, r * 1.03] })); };
  step(0, 2.1, 2.3, -3.0, [56, 100, 68]); step(-4.6, 1.8, 1.3, -2.4); step(4.6, 1.8, 1.3, -2.4);
  step(0, 1.5, 0.4, 2.6, [70, 120, 80]); step(-2.7, 1.5, 0.4, 0.8, [70, 120, 80]); step(2.7, 1.5, 0.4, 0.8, [70, 120, 80]);
  // The Founding Team, each in the monke they log in with. Nifty: bare #189 (Mocha fur, Saylor Lasers eyes only).
  const crew = [
    { n: 8982, x: 0, y: 2.3, z: -3.0, s: 4.8, ry: 0 },
    { n: 2223, x: -4.6, y: 1.3, z: -2.4, s: 4.0, ry: 0.2 }, { n: 58, x: 4.6, y: 1.3, z: -2.4, s: 4.0, ry: -0.2 },
    { n: 8856, x: -2.7, y: 0.4, z: 0.8, s: 3.5, ry: 0.2 }, { n: 2431, x: 2.7, y: 0.4, z: 0.8, s: 3.5, ry: -0.2 },
    { n: 189, x: 0, y: 0.4, z: 2.6, s: 3.3, ry: 0, only: ["Eyes"] },
  ];
  for (const c of crew) {
    const m = await buildToonFor(c.n, { lod: 1, only: c.only });
    if (!m) { console.log("no toon for", c.n); continue; }
    const box = new THREE.Box3().setFromObject(m.root), sc = c.s / (box.max.y - box.min.y);
    const holder = new THREE.Group(); holder.add(m.root); m.root.scale.setScalar(sc);
    holder.position.set(c.x, c.y, c.z); holder.rotation.y = c.ry; scene.add(holder);
    if (m.arms?.R) m.arms.R.rotation.set(window.__ax ?? -1.0, window.__ay ?? 0, window.__az ?? -0.35);
    scene.updateMatrixWorld(true);
    // the Golden Monkegun, raised in the hand (placed in the world so the hand's scale can't shrink it)
    const hp = new THREE.Vector3(); (m.hands?.R || m.root).getWorldPosition(hp);
    const gn = monkegun("pistol", "gold", 3); gn.position.set(0.5, 0.26, 0);
    const pivot = new THREE.Group(); pivot.add(gn); pivot.scale.setScalar(0.85); pivot.rotation.set(0, window.__gy ?? -0.5, window.__gz ?? 0.12); pivot.position.copy(hp); pivot.position.z += 0.1; scene.add(pivot);
  }
  return { scene, camera: place(cam(36), [0, 3.6, 19.5], [0, 2.0, -0.6]) };
}

function frameOverlay() {
  const c = document.createElement("canvas"); c.width = c.height = 1024; const g = c.getContext("2d");
  const rr = (m, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.roundRect(m, m, 1024 - 2 * m, 1024 - 2 * m, 44); g.stroke(); };
  rr(14, 28, "#17101f"); rr(14, 20, "#ffc41e"); rr(14, 6, "#fff3b0"); rr(34, 3, "#17101f"); rr(44, 2, "rgba(255,230,140,.8)");
  g.fillStyle = "#ffc41e"; g.strokeStyle = "#17101f"; g.lineWidth = 4;
  for (const [x, y] of [[40, 40], [984, 40], [40, 984], [984, 984]]) { g.beginPath(); g.arc(x, y, 17, 0, TAU); g.fill(); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sc = new THREE.Scene(); sc.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false })));
  return sc;
}
window.__shot = async (name) => {
  const { scene, camera } = await SHOTS[name]();
  renderer.render(scene, camera);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  renderer.render(scene, camera);
  if (name === "founders_pack") { renderer.autoClear = false; renderer.render(frameOverlay(), new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.autoClear = true; }
  return true;
};
window.__tracerSet = async () => { // eight square tiles + a 3x3 collage (centre = the fan), as JPEG data URLs
  const tiles = [], jpg = () => renderer.domElement.toDataURL("image/jpeg", 0.93);
  for (const i of TRACER_COLS_IDX) { await window.__shot(`tracer_${i}`); tiles.push(jpg()); }
  await window.__shot("tracer_fan"); const fan = jpg();
  const T = 512, cv = document.createElement("canvas"); cv.width = cv.height = T * 3; const g = cv.getContext("2d");
  const load = (u) => new Promise((r) => { const im = new Image(); im.onload = () => r(im); im.src = u; });
  const order = [0, 1, 2, 3, "fan", 4, 5, 6, 7];
  for (let k = 0; k < 9; k++) g.drawImage(await load(order[k] === "fan" ? fan : tiles[order[k]]), (k % 3) * T, Math.floor(k / 3) * T, T, T);
  return { tiles, collage: cv.toDataURL("image/jpeg", 0.93) };
};
window.__ready = true;
