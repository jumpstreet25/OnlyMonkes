// MonkeCaves cNFT art (2026-12-19, owner: "cartoon 3D, quality, something users want to show off; no OnlyMonkes logos").
// Renders each item as a hero shot with the game's own toon parts (caves-3d.js ART) and the cartoon Saga Monkes
// (toonFor.js). Driven by render.mjs: window.__shot(name) draws one image and returns when it is ready.
import { ART } from "/viewer/caves-3d.js";
import { buildToonFor } from "/viewer/toonFor.js";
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
function bananaMag(h = 1, level = 1) {
  // A metal magazine in the shape of a banana: the tier sets the metal (I bronze, II silver, III gold), a yellow
  // banana-peel band wraps the middle, the foot ends in a little brown stem. Top (y = +0.5h) is the part that
  // slots into a gun; the curve bends forward (+x) as it goes down.
  const g = new THREE.Group(), metal = mcMat(TIER[level] || "bronze"), dark = tm([40, 34, 58]);
  const pts = [[0, 0.5], [0.02, 0.25], [0.08, 0], [0.18, -0.25], [0.32, -0.5]].map(([x, y]) => new THREE.Vector3(x * h, y * h, 0));
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeAt = (t0, t1, r, mat, out = true) => { const sub = []; for (let k = 0; k <= 14; k++) sub.push(curve.getPoint(t0 + (t1 - t0) * k / 14)); const m = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sub), 16, r, 14, false), mat, { out }); m.scale.z = 0.82; g.add(m); return m; };
  tubeAt(0.04, 0.97, 0.17, metal);
  const top = curve.getPoint(0.02), bot = curve.getPoint(1.0);
  g.add(part(rbox(0.33, 0.06, 0.26, 0.03, 0.015), metal, { pos: [top.x, top.y + 0.01, 0] }));   // feed lip
  for (const dz of [-0.06, 0.06]) g.add(part(G.cyl, tm([232, 178, 60]), { pos: [top.x + 0.02, top.y + 0.1, dz], scale: [0.04, 0.09, 0.04] }));
  const tg = curve.getTangent(1), ang = Math.atan2(tg.y, tg.x) + Math.PI / 2;   // end cap squared to the curve
  g.add(part(rbox(0.38, 0.09, 0.3, 0.035, 0.015), metal, { pos: [bot.x + tg.x * 0.02, bot.y + tg.y * 0.02, 0], rot: [0, 0, ang] }));
  g.add(part(G.sph, tm([110, 72, 20]), { pos: [bot.x + tg.x * 0.1, bot.y + tg.y * 0.1, 0], scale: [0.06, 0.06, 0.05] }));   // banana stem tip
  return g;
}
function monkegun(type = "pistol", fin = "gold", magLevel = 1) {
  const bodyM = mcMat(fin), dark = tm([40, 34, 58]), wood = bodyM, g = new THREE.Group();
  const add = (geo, mat, pos, rot, out = true) => { const m = part(geo, mat, { pos, rot, out }); g.add(m); return m; };
  const gem = (x, y, z, c = [90, 220, 255]) => { const m = part(G.sph, new THREE.MeshBasicMaterial({ color: col(c) }), { pos: [x, y, z], scale: [0.075, 0.075, 0.075], out: false }); g.add(m); const l = glow(c, 0.5, 0.7); l.position.set(x, y, z + 0.12); g.add(l); };
  if (type === "pistol") {
    add(rbox(1.25, 0.34, 0.3, 0.12), bodyM, [0.05, 0.2, 0]);                 // slide
    add(rbox(0.9, 0.2, 0.28, 0.08), dark, [-0.12, 0.0, 0]);                  // frame
    add(cylX(0.1, 0.62), bodyM, [0.98, 0.2, 0]);                             // barrel
    for (const x of [0.78, 1.0, 1.2]) add(cylX(0.135, 0.06), dark, [x, 0.2, 0]);
    add(cylX(0.12, 0.14), bodyM, [1.3, 0.2, 0]);
    for (const x of [-0.42, -0.3, -0.18, -0.06]) add(rbox(0.05, 0.22, 0.32, 0.02, 0.01), dark, [x, 0.22, 0], null, false);
    add(rbox(0.1, 0.07, 0.08, 0.02), dark, [0.62, 0.42, 0]);                 // sights
    add(rbox(0.1, 0.09, 0.08, 0.02), dark, [-0.5, 0.42, 0]);
    add(rbox(0.38, 0.72, 0.27, 0.12), wood, [-0.52, -0.26, 0], [0, 0, 0.28]);  // grip
    for (const y of [-0.12, -0.26, -0.4]) add(rbox(0.3, 0.035, 0.29, 0.015, 0.008), dark, [-0.52 + (y + 0.26) * -0.27, y, 0], [0, 0, 0.28], false);
    add(new THREE.TorusGeometry(0.15, 0.035, 8, 20, Math.PI * 1.1), dark, [-0.02, -0.12, 0], [0, 0, Math.PI * 0.95], false);
    add(rbox(0.05, 0.16, 0.06, 0.02, 0.01), dark, [-0.04, -0.07, 0], null, false);
    gem(0.2, 0.22, 0.16);
    const m = bananaMag(0.62, magLevel); m.position.set(-0.33, -0.9, 0); m.rotation.z = 0.28; g.add(m);
  } else if (type === "rifle") {
    add(rbox(1.9, 0.3, 0.28, 0.1), bodyM, [0.1, 0.18, 0]);
    add(rbox(0.9, 0.22, 0.26, 0.08), dark, [0.55, -0.04, 0]);                // handguard
    add(cylX(0.075, 1.0), bodyM, [1.55, 0.2, 0]);
    for (const x of [1.2, 1.5, 1.8]) add(cylX(0.11, 0.07), dark, [x, 0.2, 0]);
    add(cylX(0.1, 0.16), bodyM, [2.12, 0.2, 0]);
    add(rbox(0.8, 0.34, 0.26, 0.1), wood, [-1.2, 0.04, 0], [0, 0, -0.12]);   // stock
    add(rbox(0.3, 0.12, 0.24, 0.05), dark, [-1.62, -0.06, 0], [0, 0, -0.12]);
    add(cylX(0.1, 0.62), dark, [0.1, 0.5, 0]); add(cylX(0.13, 0.14), bodyM, [0.42, 0.5, 0]); add(cylX(0.13, 0.14), bodyM, [-0.22, 0.5, 0]);
    add(rbox(0.12, 0.2, 0.08, 0.03), dark, [0.1, 0.36, 0]);
    add(rbox(0.3, 0.58, 0.24, 0.1), wood, [-0.45, -0.34, 0], [0, 0, 0.3]);
    gem(0.5, 0.2, 0.15, [255, 120, 140]);
    const m = bananaMag(0.75, magLevel); m.position.set(0.0, -0.55, 0); m.rotation.z = 0.18; g.add(m);
  } else {
    add(cylX(0.3, 1.6), bodyM, [0.5, 0.1, 0]);
    for (const x of [0.0, 0.5, 1.0]) add(cylX(0.36, 0.12), dark, [x, 0.1, 0]);
    add(cylX(0.42, 0.28), bodyM, [1.4, 0.1, 0]); add(cylX(0.3, 0.1), dark, [1.55, 0.1, 0]);
    add(new THREE.SphereGeometry(0.4, 22, 16), bodyM, [-0.4, 0.1, 0]);
    add(rbox(0.36, 0.7, 0.3, 0.1), wood, [-0.1, -0.5, 0], [0, 0, 0.12]);
    gem(0.5, 0.42, 0.0, [255, 150, 60]);
    const m = bananaMag(0.7, magLevel); m.position.set(0.5, -0.55, 0.0); m.rotation.z = 0.05; g.add(m);
  }
  return g;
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
  tracer_fan: tracerShot,
  ...Object.fromEntries(TRACER_COLS_IDX.map((i) => [`tracer_${i}`, () => tracerTile(i)])),
};
const FINISH_STAGE = {
  chrome: { top: [214, 230, 255], mid: [90, 120, 176], bottom: [14, 22, 50], ray: [200, 225, 255], glow: [190, 220, 255] },
  gold: { top: [255, 226, 130], mid: [200, 130, 40], bottom: [48, 22, 10], ray: [255, 220, 120], glow: GOLD },
  holo: { top: [255, 190, 240], mid: [120, 110, 220], bottom: [20, 16, 60], ray: [180, 240, 255], glow: [255, 200, 255] },
  neon: { top: [60, 24, 90], mid: [24, 14, 56], bottom: [6, 4, 18], ray: [255, 43, 214], glow: [255, 43, 214] },
  camo: { top: [190, 214, 130], mid: [86, 120, 62], bottom: [18, 40, 24], ray: [230, 240, 160], glow: [190, 230, 120] },
};
const hsl = (h, s2 = 1, l = 0.6) => new THREE.Color().setHSL(h, s2, l);
const basic = (c) => new THREE.MeshBasicMaterial({ color: c.isColor ? c : col(c) });
// A trail behind a bullet that flies toward +x: a cone whose tip points back, plus a bright core line.
function trailCone(scene, x, y, z, len, r, c, op = 1) {
  const m = new THREE.MeshBasicMaterial({ color: c.isColor ? c : col(c), transparent: op < 1, opacity: op, depthWrite: false });
  scene.add(part(G.cone, m, { out: false, pos: [x - len / 2, y, z], rot: [0, 0, Math.PI / 2], scale: [r * 2, len, r * 2] }));
}
// The ammo each finish fires (same bolts the game draws), shown as three bullets with trails flying right.
function finishAmmo(scene, f, x0, y, z = 0.3) {
  const xs = [x0, x0 + 2.05, x0 + 4.1];
  xs.forEach((x, i) => {
    const r = 0.34 - i * 0.04;
    if (f === "chrome") {
      trailCone(scene, x, y, z, 2.1, r, [210, 226, 250], 0.85); trailCone(scene, x, y, z + 0.01, 1.4, r * 0.5, [255, 255, 255]);
      scene.add(part(G.sph, mcMat("chrome"), { pos: [x, y, z], scale: [r * 1.15, r * 1.15, r * 1.15] })); scene.add(atp(glow([210, 230, 255], 1.7, 0.45), x, y, z - 0.1));
    } else if (f === "gold") {
      trailCone(scene, x, y, z, 2.2, r, [255, 196, 40], 0.85); trailCone(scene, x, y, z + 0.01, 1.5, r * 0.5, [255, 244, 170]);
      scene.add(part(G.sph, mcMat("gold"), { pos: [x, y, z], scale: [r * 1.15, r * 1.15, r * 1.15] })); scene.add(atp(glow(GOLD, 1.9, 0.55), x, y, z - 0.1));
      for (let k = 0; k < 3; k++) scene.add(atp(glow([255, 240, 160], 0.35, 0.9), x - 0.7 - k * 0.6, y + (k % 2 ? 0.28 : -0.26), z));
    } else if (f === "neon") {
      const c = i % 2 ? [45, 226, 255] : [255, 43, 214];
      trailCone(scene, x, y, z, 2.4, r, c, 0.8); trailCone(scene, x, y, z + 0.01, 1.7, r * 0.45, [255, 255, 255]);
      scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [x, y, z], scale: [r, r, r] })); scene.add(atp(glow(c, 2.6, 0.9), x, y, z - 0.1));
    } else if (f === "holo") {
      for (let k = 0; k < 5; k++) {
        const rr = 0.46 - k * 0.05, ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.075, 10, 34), basic(hsl(((i * 0.11) + k * 0.13) % 1, 1, 0.68)));
        ring.position.set(x - k * 0.62, y, z); ring.rotation.y = Math.PI / 2; ring.material.transparent = true; ring.material.opacity = 1 - k * 0.15; scene.add(ring);
      }
      scene.add(atp(glow([255, 255, 255], 0.9, 0.9), x, y, z)); scene.add(atp(glow(hsl(i * 0.27 % 1, 1, 0.7).toArray().map((v) => v * 255), 2.4, 0.5), x - 0.6, y, z - 0.1));
    } else {
      const cols = [[58, 46, 24], [201, 180, 106], [111, 143, 58]];
      cols.forEach((c, k) => trailCone(scene, x, y + (k - 1) * r * 0.55, z - k * 0.01, 2.1 - k * 0.3, r * 0.6, c));
      scene.add(part(G.sph, mcMat("camo"), { pos: [x, y, z], scale: [r * 1.2, r * 1.2, r * 1.2] }));
    }
  });
}
function finishShot(f) {
  const st = FINISH_STAGE[f], scene = stage({ top: st.top, mid: st.mid, bottom: st.bottom, ray: st.ray, seed: 40 + f.length, sparkle: f === "neon" || f === "holo" ? 70 : 36, podiumR: 0 });
  const gn = monkegun("rifle", f, 2); gn.scale.setScalar(1.3); gn.position.set(-3.2, 1.55, 0); gn.rotation.set(0.04, -0.3, 0.07);
  scene.add(gn);
  scene.add(atp(glow(st.glow, 8, f === "neon" ? 0.7 : 0.45), 0.4, 2.1, -1.4));
  finishAmmo(scene, f, 1.15, 2.05);
  return { scene, camera: place(cam(46), [-0.1, 2.3, 14], [-0.1, 1.95, 0]) };
}
// Tracer tiles: each shows one gun firing one tracer colour (a bullet with its coloured trail behind it).
const TRACER_COLS = [[255, 59, 59], [255, 159, 28], [255, 225, 74], [76, 255, 122], [45, 226, 255], [77, 124, 255], [192, 77, 255], [255, 95, 208]];
const mixc = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
function tracerTile(i) {
  const c = TRACER_COLS[i], type = ["pistol", "rifle", "cannon"][i % 3];
  const scene = stage({ top: mixc(c, [255, 255, 255], 0.35), mid: c.map((v) => Math.round(v * 0.42)), bottom: c.map((v) => Math.round(v * 0.08)), ray: c, seed: 90 + i, sparkle: 34, podiumR: 0 });
  const sc = { pistol: 1.45, rifle: 1.05, cannon: 1.3 }[type], off = { pistol: 0.45, rifle: 1.0, cannon: 0.7 }[type];
  const gn = monkegun(type, "chrome", 2); gn.scale.setScalar(sc); gn.position.set(-3.9 + off * sc * 0.5, 1.0, 0); gn.rotation.set(0.05, -0.3, 0.03); scene.add(gn);
  const mx = -3.9 + (type === "pistol" ? 1.45 : type === "rifle" ? 2.3 : 1.75) * sc * 0.93, my = 1.0 + (type === "pistol" ? 0.2 : type === "rifle" ? 0.2 : 0.1) * sc * 1.0;
  const bx = 3.4, by = my + 0.45, r = 0.5;
  trailCone(scene, bx - 0.3, by, 0.2, bx - mx, r * 0.8, c, 0.85); trailCone(scene, bx - 0.3, by, 0.22, (bx - mx) * 0.9, r * 0.35, [255, 255, 255]);
  scene.add(atp(glow(c, 3.4, 0.9), bx, by, 0.2)); scene.add(part(G.sph, basic([255, 255, 255]), { out: false, pos: [bx, by, 0.7], scale: [r, r, r] })); scene.add(atp(glow([255, 255, 255], 1.4, 0.8), bx, by, 0.9));
  scene.add(atp(glow(c, 2.2, 0.8), mx + 0.1, my, 0.4));
  return { scene, camera: place(cam(40), [-0.2, 1.8, 13.5], [-0.2, 1.5, 0]) };
}
function tracerShot() { // the middle tile of the pack image: all eight colours fanned from one muzzle
  const scene = stage({ top: [90, 70, 150], mid: [34, 28, 78], bottom: [8, 6, 22], ray: [255, 160, 240], seed: 77, sparkle: 80, podiumR: 0 });
  const gn = monkegun("pistol", "chrome", 2); gn.scale.setScalar(1.2); gn.position.set(-4.3, 0.2, 0.4); scene.add(gn);
  TRACER_COLS.forEach((c, i) => { const a = (i - 3.5) * 0.17, len = 6.8, x0 = -2.4, y0 = 0.75; const cx = x0 + Math.cos(a) * len / 2, cy = y0 + Math.sin(a) * len / 2;
    scene.add(part(G.cyl, basic(c), { out: false, pos: [cx, cy, 0.3], rot: [0, 0, Math.PI / 2 + a], scale: [0.2, len, 0.2] }));
    scene.add(atp(glow(c, 2.2, 0.6), x0 + Math.cos(a) * len, y0 + Math.sin(a) * len, 0.2)); });
  scene.add(atp(glow([255, 255, 255], 2.6, 0.7), -2.3, 0.75, 0.3));
  return { scene, camera: place(cam(46), [0, 1.3, 14], [0, 1.1, 0]) };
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
