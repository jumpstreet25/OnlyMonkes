/**
 * Trait parts for the modelled monke (monkeToon.js), step 2 (2026-12-15). Every Head, Eyes, Mouth
 * and Clothing trait of the Saga Monkes is its own part, modelled after the NFT pixel art (colours
 * read off a sample monke that wears only that trait), in the same toon + ink style as the base.
 *
 * buildToonMonke calls paintMouth (the mouth is painted on the muzzle) and addTraits (everything
 * else). Head-space numbers: head centre at the origin, cranium radii HR, face toward +z.
 */
import * as THREE from "three";

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const HR = [6.04, 5.14, 5.19];
const INK = "#17101f";

// ── Mouth: painted on the muzzle canvas (1024×512, the face front is x = 256) ──
export function paintMouth(g, mouth) {
  const cx = 256;
  g.fillStyle = INK;
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(cx + sx * 22, 205, 13, 9, sx * -0.35, 0, Math.PI * 2); g.fill(); }
  g.lineJoin = g.lineCap = "round";
  if (mouth === "Beaming") {
    // the app logo's big toothy grin
    g.beginPath();
    g.moveTo(cx - 150, 268);
    g.quadraticCurveTo(cx, 300, cx + 150, 262);
    g.bezierCurveTo(cx + 110, 370, cx - 100, 380, cx - 150, 268);
    g.closePath();
    g.fillStyle = "#ffffff"; g.fill();
    g.lineWidth = 13; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.moveTo(cx - 95, 312); g.quadraticCurveTo(cx, 338, cx + 95, 306); g.lineWidth = 4; g.strokeStyle = "#2a2440"; g.stroke();
    g.lineWidth = 7; g.strokeStyle = INK;
    for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(cx + sx * 150, 266); g.quadraticCurveTo(cx + sx * 172, 250, cx + sx * 168, 232); g.stroke(); }
    return;
  }
  if (mouth === "OwO") {
    // a small "w" mouth with a pink open middle
    g.beginPath(); g.ellipse(cx, 300, 30, 26, 0, 0, Math.PI * 2); g.fillStyle = "#f0a8d8"; g.fill();
    g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.ellipse(cx, 312, 16, 10, 0, 0, Math.PI * 2); g.fillStyle = "#e0609a"; g.fill();
    g.beginPath(); g.moveTo(cx - 62, 268); g.quadraticCurveTo(cx - 32, 300, cx, 274); g.quadraticCurveTo(cx + 32, 300, cx + 62, 268);
    g.lineWidth = 10; g.stroke();
    return;
  }
  // None (and Doobie, whose joint is a 3D part): a closed, cheeky smile
  g.beginPath(); g.moveTo(cx - 112, 262); g.quadraticCurveTo(cx, 318, cx + 112, 256);
  g.lineWidth = 12; g.strokeStyle = INK; g.stroke();
  g.lineWidth = 7;
  for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(cx + sx * 112, 259); g.quadraticCurveTo(cx + sx * 128, 248, cx + sx * 126, 234); g.stroke(); }
}

// ── small helpers ──
function unlit(c, { opacity = 1, add = false } = {}) {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace),
    transparent: opacity < 1 || add, opacity, depthWrite: !(opacity < 1 || add),
    blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
}
/** A capsule from a to b. */
function rod(k, a, b, r, mat, opts) {
  const d = V().subVectors(b, a), len = d.length();
  const m = k.part(new THREE.CapsuleGeometry(r, Math.max(0.01, len), 4, 10), mat, opts);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(UP, d.normalize());
  return m;
}
/** A cone (or blade, flat in x) standing on p, pointing along dir. */
function spike(k, p, dir, r, h, mat, { flat = 1, opts } = {}) {
  const g = new THREE.ConeGeometry(r, h, 12); g.translate(0, h / 2, 0); g.scale(flat, 1, 1);
  const m = k.part(g, mat, opts);
  m.position.copy(p);
  m.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
  return m;
}
/** A point on the cranium's midline, s = angle from the front (+z) up over the top. */
function midline(s, lift = 0) {
  const p = V(0, HR[1] * Math.sin(s), HR[2] * Math.cos(s));
  const n = V(0, p.y / HR[1] ** 2, p.z / HR[2] ** 2).normalize();
  return { p: p.addScaledVector(n, lift), n };
}
/** A point on the cranium: a = elevation, lon = angle from the front toward +x. */
function headPt(a, lon, lift = 0) {
  const p = V(HR[0] * Math.cos(a) * Math.sin(lon), HR[1] * Math.sin(a), HR[2] * Math.cos(a) * Math.cos(lon));
  const n = V(p.x / HR[0] ** 2, p.y / HR[1] ** 2, p.z / HR[2] ** 2).normalize();
  return { p: p.addScaledVector(n, lift), n };
}
/** A surface patch f(u, v) → Vector3, u and v in 0..1, with uvs. */
function patch(f, nu = 14, nv = 18) {
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = f(i / nu, j / nv); pos.push(p.x, p.y, p.z); uv.push(i / nu, 1 - j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, c = a + nu + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function canvasTex(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// ── Clothing frame: a shell over the torso (sphere slice, open at neck and hips) ──
const SH = { cy: 8.4, r: [4.45, 4.75, 3.85], t0: 0.17 * Math.PI, t1: 0.8 * Math.PI };
/** Shell point by angles: phi around (front = π/2), t from the top. */
function shellAt(phi, t, grow = 0) {
  return V(-(SH.r[0] + grow) * Math.cos(phi) * Math.sin(t), SH.cy + (SH.r[1] + grow) * Math.cos(t), (SH.r[2] + grow) * Math.sin(phi) * Math.sin(t));
}
/** Shell point in front at (x, y), lifted along the normal. */
function shellFront(x, y, lift = 0) {
  const nx = x / SH.r[0], ny = (y - SH.cy) / SH.r[1];
  const p = V(x, y, SH.r[2] * Math.sqrt(Math.max(0.02, 1 - nx * nx - ny * ny)));
  const n = V(p.x / SH.r[0] ** 2, (p.y - SH.cy) / SH.r[1] ** 2, p.z / SH.r[2] ** 2).normalize();
  return { p: p.addScaledVector(n, lift), n };
}
function shell(k, mat) {
  const g = new THREE.SphereGeometry(1, 36, 24, 0, Math.PI * 2, SH.t0, SH.t1 - SH.t0);
  g.scale(...SH.r);
  const m = k.part(g, mat); m.position.y = SH.cy; k.root.add(m);
  return m;
}
/** A band round the shell at angle t (collar or hem). */
function band(k, t, tube, mat) {
  const rx = SH.r[0] * Math.sin(t), rz = SH.r[2] * Math.sin(t);
  const g = new THREE.TorusGeometry(rx, tube, 8, 40); g.rotateX(Math.PI / 2); g.scale(1, 1, rz / rx);
  const m = k.part(g, mat); m.position.y = SH.cy + SH.r[1] * Math.cos(t); k.root.add(m);
  return m;
}
/** An open front: inner panel(s) with a V that narrows downward, and lapel edges. */
function openFront(k, layers, lapelMat, { top = 0.5, bottom = 0.26, lapel = 0.3 } = {}) {
  const w = (t) => top + (bottom - top) * ((t - SH.t0) / (SH.t1 - SH.t0));
  for (const [mat, f0, f1] of layers) {
    const ta = SH.t0 + (SH.t1 - SH.t0) * f0, tb = SH.t0 + (SH.t1 - SH.t0) * f1;
    const g = patch((u, v) => { const t = ta + (tb - ta) * v; return shellAt(Math.PI / 2 + (u * 2 - 1) * w(t), t, 0.06); });
    const m = k.part(g, mat, { outline: false }); k.root.add(m);
  }
  for (const sx of [-1, 1]) {
    const pts = []; for (let i = 0; i <= 12; i++) { const t = SH.t0 + (SH.t1 - SH.t0) * (i / 12); pts.push(shellAt(Math.PI / 2 - sx * w(t), t, 0.12)); }
    k.root.add(k.part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, lapel, 8, false), lapelMat));
  }
}
function sleeves(k, mat, { long = true, cuff = null, r = 1.42 } = {}) {
  for (const s of ["L", "R"]) {
    const sh = k.arms[s];
    const cap = k.part(k.sphere(1.62, 1, 1, 1, 18), mat); sh.add(cap);
    if (!long) { const sl = k.part(k.capsule(r + 0.05, 1.2), mat); sl.position.y = -1.3; sh.add(sl); continue; }
    const up = k.part(k.capsule(r, 2.6), mat); up.position.y = -2.1; sh.add(up);
    const fo = k.part(k.capsule(r - 0.1, 2.1), mat); fo.position.y = -1.7; k.elbows[s].add(fo);
    if (cuff) { const c = k.part(new THREE.TorusGeometry(r - 0.12, 0.3, 8, 20).rotateX(Math.PI / 2), cuff); c.position.y = -3.0; k.elbows[s].add(c); }
  }
}
/** A flat decal on the shell front: a slightly bent plane with a canvas texture. */
function decal(k, x, y, w, h, draw, lift = 0.1) {
  const g = new THREE.PlaneGeometry(w, h, 8, 8), pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) { const px = pos.getX(i); pos.setZ(i, -(px * px) / (2 * SH.r[0] * 0.9)); }
  g.computeVertexNormals();
  const tex = canvasTex(256, Math.round(256 * h / w), draw);
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ map: tex, transparent: true, alphaTest: 0.4, gradientMap: k.gradient }));
  const { p, n } = shellFront(x, y, lift);
  m.position.copy(p); m.lookAt(p.clone().add(n.setY(n.y * 0.4)));
  k.root.add(m);
  return m;
}
function hood(k, mat) {
  const g = new THREE.TorusGeometry(2.5, 1.1, 10, 28); g.scale(1.2, 1, 1);
  const m = k.part(g, mat); m.position.set(0, 12.7, -1.7); m.rotation.x = Math.PI / 2 - 0.55; k.root.add(m);
}
function drawstrings(k, mat) {
  for (const sx of [-1, 1]) {
    k.root.add(rod(k, V(sx * 0.9, 12.4, 3.2), V(sx * 1.05, 10.0, 3.95), 0.14, mat));
    const knot = k.part(k.sphere(0.26, 1, 1, 1, 10), mat); knot.position.set(sx * 1.05, 9.9, 4.0); k.root.add(knot);
  }
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };

const CLOTHING = {
  Hoodiegate(k) {
    const o = k.toon([255, 102, 0], { metal: false }), d = k.toon([214, 78, 0], { metal: false }), w = k.toon([250, 236, 222], { metal: false });
    shell(k, o); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.42, d); sleeves(k, o, { cuff: d }); hood(k, o); drawstrings(k, w);
    decal(k, 0, 6.3, 4.4, 2.0, (g, W, H) => { rr(g, 6, 6, W - 12, H - 12, 30); g.fillStyle = "#d64e00"; g.fill(); g.lineWidth = 9; g.strokeStyle = INK; g.stroke(); });
  },
  "Beige Cardigan"(k) {
    const c = k.toon([222, 198, 156], { metal: false }), d = k.toon([190, 166, 124], { metal: false });
    shell(k, c); band(k, SH.t1, 0.34, d); sleeves(k, c, { cuff: d });
    openFront(k, [[k.toon([234, 238, 230], { metal: false, side: true }), 0, 1]], d, { top: 0.55, bottom: 0.14 });
    const b = k.toon([120, 82, 50], { metal: false });
    for (let i = 0; i < 3; i++) { const t = SH.t0 + (SH.t1 - SH.t0) * (0.45 + i * 0.17); const p = shellAt(Math.PI / 2 - (0.55 + (0.14 - 0.55) * (0.45 + i * 0.17)) - 0.12, t, 0.2); const m = k.part(k.sphere(0.24, 1, 1, 0.6, 10), b, { outline: false }); m.position.copy(p); k.root.add(m); }
  },
  "Solana Pullover"(k) {
    const p = k.toon([136, 0, 255], { metal: false }), d = k.toon([100, 0, 200], { metal: false });
    shell(k, p); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.4, d); sleeves(k, p, { cuff: d });
    decal(k, 1.5, 6.4, 3.0, 2.2, (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, "#9945ff"); gr.addColorStop(0.5, "#4fa8f0"); gr.addColorStop(1, "#14f195");
      g.fillStyle = gr; g.strokeStyle = INK; g.lineWidth = 6;
      for (let i = 0; i < 3; i++) { const y = 18 + i * (H - 36) / 3; g.beginPath(); g.moveTo(40, y + 40); g.lineTo(W - 10, y + 40); g.lineTo(W - 40, y); g.lineTo(10, y); g.closePath(); g.fill(); g.stroke(); }
    });
  },
  "Band Hoodie"(k) {
    const b = k.toon([30, 30, 32], { metal: false }), d = k.toon([52, 52, 56], { metal: false });
    shell(k, b); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.42, d); sleeves(k, b, { cuff: d }); hood(k, b); drawstrings(k, k.toon([200, 200, 200], { metal: false }));
    decal(k, 1.4, 7.4, 2.6, 2.6, (g, W, H) => {
      g.beginPath(); g.moveTo(W * 0.62, 10); g.lineTo(W * 0.2, H * 0.55); g.lineTo(W * 0.48, H * 0.55); g.lineTo(W * 0.36, H - 10); g.lineTo(W * 0.82, H * 0.4); g.lineTo(W * 0.54, H * 0.4); g.closePath();
      g.fillStyle = "#e8f000"; g.fill(); g.lineWidth = 9; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke();
    });
  },
  "IP Deal"(k) {
    const w = k.toon([250, 252, 250], { metal: false }), d = k.toon([222, 228, 224], { metal: false });
    shell(k, w); band(k, SH.t1, 0.3, d); band(k, SH.t0, 0.34, d); sleeves(k, w, { long: false });
    decal(k, 1.9, 6.6, 1.7, 1.7, (g, W, H) => { rr(g, 10, 10, W - 20, H - 20, 40); g.fillStyle = "#12b450"; g.fill(); g.lineWidth = 10; g.strokeStyle = INK; g.stroke(); g.fillStyle = "#fff"; g.font = "bold 110px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("IP", W / 2, H / 2 + 6); });
  },
  "Denim Jacket"(k) {
    const j = k.toon([48, 156, 255], { metal: false }), d = k.toon([26, 110, 214], { metal: false });
    shell(k, j); band(k, SH.t1, 0.36, d); sleeves(k, j, { cuff: d });
    openFront(k, [[k.toon([242, 240, 228], { metal: false, side: true }), 0, 1]], d, { top: 0.5, bottom: 0.3, lapel: 0.34 });
    for (const sx of [-1, 1]) decal(k, sx * 2.55, 9.4, 1.5, 1.1, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 18); g.fillStyle = "#1a6ed6"; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); g.beginPath(); g.arc(W / 2, H * 0.62, 14, 0, 7); g.fillStyle = "#d8d2b0"; g.fill(); });
  },
  "Graphic Tee"(k) {
    const b = k.toon([26, 26, 28], { metal: false }), d = k.toon([48, 48, 52], { metal: false });
    shell(k, b); band(k, SH.t1, 0.3, d); band(k, SH.t0, 0.34, d); sleeves(k, b, { long: false });
    decal(k, 1.3, 7.2, 2.8, 2.5, (g, W, H) => {
      g.beginPath(); g.moveTo(W / 2, H - 16); g.bezierCurveTo(-30, H * 0.5, W * 0.18, -20, W / 2, H * 0.28); g.bezierCurveTo(W * 0.82, -20, W + 30, H * 0.5, W / 2, H - 16);
      g.fillStyle = "#ff7a96"; g.fill(); g.lineWidth = 10; g.strokeStyle = INK; g.stroke();
    });
  },
  "Bomber Jacket"(k) {
    const o = k.toon([112, 122, 82], { metal: false }), d = k.toon([72, 80, 52], { metal: false });
    shell(k, o); band(k, SH.t1, 0.42, d); band(k, SH.t0, 0.46, d); sleeves(k, o, { cuff: d });
    openFront(k, [[k.toon([238, 236, 224], { metal: false, side: true }), 0, 0.2], [k.toon([226, 26, 26], { metal: false, side: true }), 0.2, 1]], o, { top: 0.42, bottom: 0.34, lapel: 0.32 });
    for (const sx of [-1, 1]) k.root.add(rod(k, V(sx * 2.7, 7.6, 3.2), V(sx * 2.4, 6.0, 3.45), 0.14, d));
  },
  "Event Fleece"(k) {
    const p = k.toon([150, 84, 246], { metal: false }), d = k.toon([112, 98, 236], { metal: false });
    shell(k, p); band(k, SH.t1, 0.4, d); band(k, SH.t0, 0.5, d); sleeves(k, p, { cuff: d });
    openFront(k, [[k.toon([24, 24, 26], { metal: false, side: true }), 0, 0.55]], d, { top: 0.36, bottom: 0.04, lapel: 0.22 });
    decal(k, 2.3, 6.4, 1.6, 1.1, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 16); g.fillStyle = "#ffffff"; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); });
  },
  "Air Monke"(k) {
    const r = k.toon([200, 34, 40], { metal: false }), w = k.toon([250, 236, 236], { metal: false });
    shell(k, r); band(k, SH.t1, 0.3, w); band(k, SH.t0, 0.36, w);
    for (const s of ["L", "R"]) { const t = k.part(new THREE.TorusGeometry(1.5, 0.26, 8, 20).rotateY(Math.PI / 2), w); t.position.y = -0.1; k.arms[s].add(t); }
    decal(k, 0, 8.2, 3.2, 2.6, (g, W, H) => { g.fillStyle = "#fff"; g.strokeStyle = INK; g.lineWidth = 10; g.font = "900 190px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.strokeText("23", W / 2, H / 2 + 8); g.fillText("23", W / 2, H / 2 + 8); });
  },
  HazMonke(k) {
    const n = k.toon([150, 240, 0], { metal: false }), d = k.toon([104, 196, 0], { metal: false }), l = k.toon([206, 255, 90], { metal: false });
    shell(k, n); band(k, SH.t1, 0.4, d); band(k, SH.t0, 0.56, d); sleeves(k, n, { cuff: d, r: 1.5 });
    const zp = []; for (let i = 0; i <= 8; i++) zp.push(shellAt(Math.PI / 2, SH.t0 + (SH.t1 - SH.t0) * (i / 8), 0.08));
    k.root.add(k.part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(zp), 16, 0.22, 6, false), l));
    decal(k, 2.1, 9.0, 1.8, 1.8, (g, W, H) => {
      g.beginPath(); g.arc(W / 2, H / 2, W / 2 - 8, 0, 7); g.fillStyle = "#ff6a00"; g.fill(); g.lineWidth = 9; g.strokeStyle = INK; g.stroke();
      g.beginPath(); g.moveTo(W / 2, 46); g.lineTo(W - 52, H - 62); g.lineTo(52, H - 62); g.closePath(); g.fillStyle = "#ffe600"; g.fill(); g.lineWidth = 7; g.stroke();
      g.fillStyle = INK; g.fillRect(W / 2 - 7, 92, 14, 52); g.beginPath(); g.arc(W / 2, 166, 9, 0, 7); g.fill();
    });
  },
  Cypherpunk(k) {
    const j = k.toon([94, 88, 62], { metal: false }), t = k.toon([156, 146, 104], { metal: false }), d = k.toon([62, 58, 42], { metal: false });
    shell(k, j); band(k, SH.t1, 0.4, d); band(k, SH.t0, 0.62, t); sleeves(k, j, { cuff: t });
    openFront(k, [[k.toon([92, 92, 124], { metal: false, side: true }), 0, 1]], t, { top: 0.32, bottom: 0.22, lapel: 0.26 });
    for (const sx of [-1, 1]) decal(k, sx * 2.6, 6.6, 1.6, 1.4, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 14); g.fillStyle = "#9c9268"; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke(); g.fillStyle = "#5e583e"; g.fillRect(14, 14, W - 28, 30); });
  },
  "AI Agent"(k) {
    const b = k.toon([28, 28, 34], { metal: false }), w = k.toon([248, 248, 250], { metal: false });
    shell(k, b); band(k, SH.t1, 0.3, b); sleeves(k, b, { cuff: w });
    openFront(k, [[k.toon([248, 248, 250], { metal: false, side: true }), 0, 1]], k.toon([44, 44, 52], { metal: false }), { top: 0.5, bottom: 0.12, lapel: 0.36 });
    decal(k, 0, 9.6, 1.1, 4.0, (g, W, H) => {
      g.beginPath(); g.moveTo(W * 0.3, 6); g.lineTo(W * 0.7, 6); g.lineTo(W * 0.62, H * 0.16); g.lineTo(W * 0.86, H * 0.8); g.lineTo(W / 2, H - 6); g.lineTo(W * 0.14, H * 0.8); g.lineTo(W * 0.38, H * 0.16); g.closePath();
      g.fillStyle = "#7a3240"; g.fill(); g.lineWidth = 14; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke();
    }, 0.18);
    decal(k, -2.7, 9.6, 0.9, 0.5, (g, W, H) => { g.fillStyle = "#fff"; g.beginPath(); g.moveTo(10, H - 6); g.lineTo(W * 0.3, 8); g.lineTo(W * 0.55, H * 0.5); g.lineTo(W * 0.8, 8); g.lineTo(W - 10, H - 6); g.closePath(); g.fill(); g.lineWidth = 10; g.strokeStyle = INK; g.stroke(); });
  },
  "Gold Chain"(k) {
    // no shirt: a thick gold curb chain draped over the chest
    const a = k.toon([255, 190, 24], { metal: false }), b = k.toon([232, 140, 0], { metal: false });
    const T = { cy: 8.6, r: [4.1, 4.59, 3.44] };
    const at = (phi) => {
      const y = 12.3 - 2.4 * Math.max(0, Math.cos(phi)) ** 1.5, ny = (y - T.cy) / T.r[1], s = Math.sqrt(Math.max(0.05, 1 - ny * ny));
      return V(T.r[0] * s * Math.sin(phi) * 1.08, y, T.r[2] * s * Math.cos(phi) * 1.12);
    };
    const N = 30;
    for (let i = 0; i < N; i++) {
      const phi = -Math.PI * 0.62 + (i / (N - 1)) * Math.PI * 1.24, p = at(phi), q = at(phi + 0.01);
      const link = k.part(new THREE.TorusGeometry(0.42, 0.17, 8, 14), i % 2 ? a : b, { outline: false });
      link.position.copy(p);
      link.quaternion.setFromUnitVectors(V(1, 0, 0), q.sub(p).normalize());
      link.rotateX(i % 2 ? 0 : Math.PI / 2);
      k.root.add(link);
    }
  },
};

// ── Head ──
function mohawk(k, cols, { from = 0.95, to = 2.35, n = 5, h = 3.2, grow = 0.6, sweep = 0.35, flat = 0.5, r = 1.15 } = {}) {
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), s = from + (to - from) * f, { p, n: nr } = midline(s, -0.3);
    const dir = nr.clone().add(V(0, 0, -sweep)).normalize();
    k.head.add(spike(k, p, dir, r, h * (1 + grow * Math.sin(f * Math.PI)), cols[i % cols.length], { flat }));
  }
}
function headphones(k, shellC, padC, { tube = 0.48, cup = 2.5 } = {}) {
  const s = k.toon(shellC, { metal: false }), p = k.toon(padC, { metal: false });
  const bandG = new THREE.TorusGeometry(6.9, tube, 10, 40, Math.PI); bandG.scale(1, 0.95, 1);
  const b = k.part(bandG, s); b.position.set(0, -0.6, 0.2); b.rotation.x = -0.12; k.head.add(b);
  for (const sx of [-1, 1]) {
    const c = k.part(new THREE.CylinderGeometry(cup, cup, 1.5, 28).rotateZ(Math.PI / 2), s); c.position.set(sx * 7.0, -0.7, 0.4); k.head.add(c);
    const pad = k.part(new THREE.CylinderGeometry(cup * 0.92, cup * 0.92, 0.7, 28).rotateZ(Math.PI / 2), p); pad.position.set(sx * 6.2, -0.7, 0.4); k.head.add(pad);
    const cap = k.part(new THREE.CylinderGeometry(cup * 0.55, cup * 0.55, 0.3, 24).rotateZ(Math.PI / 2), p, { outline: false }); cap.position.set(sx * 7.8, -0.7, 0.4); k.head.add(cap);
  }
}
const HEAD = {
  Rufio(k) { k.tuft.forEach((t) => (t.visible = false)); mohawk(k, [k.toon([156, 80, 92], { metal: false }), k.toon([128, 62, 74], { metal: false })], { h: 3.0 }); },
  "Solana Punk"(k) {
    k.tuft.forEach((t) => (t.visible = false));
    mohawk(k, [[153, 69, 255], [180, 140, 255], [100, 160, 255], [60, 210, 230], [20, 241, 149]].map((c) => k.toon(c, { metal: false })), { h: 4.0, grow: 0.5 });
  },
  ToxiHawk(k) {
    k.tuft.forEach((t) => (t.visible = false));
    mohawk(k, [k.toon([172, 255, 0], { metal: false }), k.toon([120, 210, 0], { metal: false })], { from: 0.75, to: 2.3, n: 6, h: 4.6, grow: 0.7, sweep: -0.45, r: 1.25 });
  },
  "Mullet Gang"(k) {
    k.tuft.forEach((t) => (t.visible = false));
    const p = k.toon([232, 28, 112], { metal: false }), d = k.toon([186, 18, 88], { metal: false }), l = k.toon([244, 120, 170], { metal: false });
    const cap = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, 0.5 * Math.PI); cap.scale(HR[0] * 1.07, HR[1] * 1.1, HR[2] * 1.07);
    const c = k.part(cap, p); c.rotation.x = -0.62; c.position.y = 0.2; k.head.add(c);
    for (const [s, h, col] of [[0.95, 2.8, l], [1.3, 3.4, p], [1.65, 3.6, d], [2.0, 3.2, p], [2.35, 2.6, d]]) {
      const { p: pt, n } = midline(s, 0.2);
      k.head.add(spike(k, pt, n.clone().add(V(0, -0.2, -0.9)).normalize(), 1.3, h, col, { flat: 0.6 }));
    }
    for (const sx of [-1, 1]) for (const [a, lon] of [[0.65, 1.0], [0.3, 1.7]]) {
      const { p: pt, n } = headPt(a, sx * lon, 0.1);
      k.head.add(spike(k, pt, n.clone().add(V(0, -0.1, -0.8)).normalize(), 1.05, 2.6, sx < 0 ? d : p, { flat: 0.6 }));
    }
    const back = k.part(k.sphere(1, 4.2, 4.6, 2.0), p); back.position.set(0, -2.2, -4.3); back.rotation.x = 0.22; k.head.add(back);
    for (const x of [-2.2, 0, 2.2]) k.head.add(spike(k, V(x, -5.4, -4.6), V(x * 0.15, -1, -0.5), 1.2, 2.4, x ? d : p, { flat: 0.6 }));
  },
  "Trainer Cap"(k) {
    // worn backwards like the NFT (red crown, white front panel, red brim), turned a little to the
    // side so the brim shows from the front
    k.tuft.forEach((t) => (t.visible = false));
    const r = k.toon([232, 12, 12], { metal: false }), w = k.toon([244, 252, 252], { metal: false }), d = k.toon([190, 10, 10], { metal: false });
    const cap = new THREE.Group(); cap.position.y = 1.7; cap.rotation.set(-0.1, -1.15, 0.08); k.head.add(cap);
    const domeG = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, 0.5 * Math.PI); domeG.scale(6.35, 4.3, 6.0);
    cap.add(k.part(domeG, r));
    const panelG = new THREE.SphereGeometry(1, 24, 14, 1.5 * Math.PI - 0.85, 1.7, 0.08 * Math.PI, 0.42 * Math.PI); panelG.scale(6.42, 4.36, 6.07);
    cap.add(k.part(panelG, w, { outline: false }));
    const seam = k.toon([150, 8, 8], { metal: false });
    for (const a of [0.35, -0.35, Math.PI / 2 + 0.2, -Math.PI / 2 - 0.2]) {
      const sg = new THREE.TorusGeometry(1, 0.025, 4, 24, Math.PI / 2); sg.rotateY(Math.PI / 2); sg.rotateX(0); sg.scale(1, 4.32, 6.02);
      const sm = new THREE.Mesh(sg, seam); sm.rotation.y = a + Math.PI; sm.scale.x = 6.36; cap.add(sm);
    }
    const brimG = new THREE.CylinderGeometry(3.6, 3.6, 0.32, 28, 1, false, Math.PI / 2, Math.PI); brimG.scale(1, 1, 1.45);
    const brim = k.part(brimG, d); brim.position.set(0, -0.15, -5.2); brim.rotation.x = 0.14; cap.add(brim);
    const btn = k.part(k.sphere(0.5, 1, 0.6, 1, 12), r); btn.position.set(0, 4.3, 0); cap.add(btn);
  },
  Headphones(k) { headphones(k, [224, 242, 234], [160, 206, 188]); },
  SquatchBeats(k) { headphones(k, [40, 38, 44], [74, 72, 80], { tube: 0.62, cup: 2.8 }); },
  Halo(k) {
    const h = k.part(new THREE.TorusGeometry(3.3, 0.36, 10, 40).rotateX(Math.PI / 2), unlit([252, 238, 160]));
    h.position.set(0, 8.4, -0.3); h.rotation.x = -0.18; k.head.add(h);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.9, 10, 40).rotateX(Math.PI / 2), unlit([255, 230, 120], { opacity: 0.22, add: true }));
    glow.position.copy(h.position); glow.rotation.copy(h.rotation); k.head.add(glow);
  },
  Horns(k) {
    const r = k.toon([232, 14, 14], { metal: false });
    for (const sx of [-1, 1]) {
      const { p, n } = headPt(0.95, sx * 0.55, -0.2);
      const base = spike(k, p, n.clone().add(V(sx * 0.15, 0.4, 0.2)), 1.05, 2.0, r);
      k.head.add(base);
      const tipP = p.clone().addScaledVector(n.clone().add(V(sx * 0.15, 0.4, 0.2)).normalize(), 1.5);
      k.head.add(spike(k, tipP, V(sx * 0.55, 1, -0.15), 0.62, 1.9, r));
    }
  },
  Crown(k) {
    k.tuft.forEach((t) => (t.visible = false));
    const g1 = k.toon([246, 176, 24], { metal: false }), g2 = k.toon([214, 132, 8], { metal: false });
    const crown = new THREE.Group(); crown.position.set(0, 5.0, 0.2); crown.rotation.set(-0.08, 0, 0.12); crown.scale.setScalar(1.25); k.head.add(crown);
    crown.add(k.part(new THREE.CylinderGeometry(2.7, 2.45, 1.5, 28, 1, true), new THREE.MeshToonMaterial({ color: g1.color, gradientMap: g1.gradientMap, side: THREE.DoubleSide })));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, tall = i === 0 ? 1.9 : 1.4;
      const sp = spike(k, V(Math.sin(a) * 2.55, 0.7, Math.cos(a) * 2.55), UP, 0.62, tall, i % 2 ? g2 : g1);
      crown.add(sp);
      const ball = k.part(k.sphere(0.3, 1, 1, 1, 10), g1); ball.position.set(Math.sin(a) * 2.55, 0.75 + tall, Math.cos(a) * 2.55); crown.add(ball);
    }
    const gem = k.part(k.sphere(0.42, 1, 1, 0.6, 12), k.toon([220, 20, 60], { metal: false })); gem.position.set(0, 0, 2.62); crown.add(gem);
  },
  Augmint(k) {
    // silver cyber plating over the back half of the head, two fins on top, a status light
    k.tuft.forEach((t) => (t.visible = false));
    const s = k.toon([184, 186, 174], { metal: false }), d = k.toon([128, 130, 120], { metal: false });
    const g = new THREE.SphereGeometry(1, 40, 24, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, 0.62 * Math.PI); g.scale(HR[0] * 1.05, HR[1] * 1.06, HR[2] * 1.05);
    k.head.add(k.part(g, k.toon([184, 186, 174], { metal: false, side: true })));
    for (const a of [0.2, 0.7]) {
      const L = Math.PI * 2 - 1.9, ring = new THREE.TorusGeometry(Math.cos(a), 0.02, 6, 48, L);
      ring.rotateX(Math.PI / 2); ring.rotateY(L / 2 - 1.5 * Math.PI); ring.scale(HR[0] * 1.065, 1, HR[2] * 1.065);
      const m = new THREE.Mesh(ring, d); m.position.y = HR[1] * 1.065 * Math.sin(a); k.head.add(m);
    }
    for (const sx of [-1, 1]) {
      const { p, n } = headPt(1.0, sx * 2.3, -0.2);
      k.head.add(spike(k, p, n.clone().add(V(0, 0.8, 0)), 1.25, 3.2, sx < 0 ? d : s, { flat: 0.4 }));
    }
    const led = k.part(k.sphere(0.32, 1, 1, 1, 10), unlit([80, 230, 255]), { outline: false }); led.position.copy(headPt(0.5, 1.75, 0.35).p); k.head.add(led);
  },
};

// ── Eyes ──
function visor(k, mat, { h = 2.0, arc = 2.5, y = 0.9 } = {}) {
  const g = new THREE.CylinderGeometry(6.05, 6.05, h, 40, 1, true, -arc / 2, arc); g.scale(1.1, 1, 1);
  const m = new THREE.Mesh(g, mat); m.position.y = y; k.head.add(m);
  const inkM = new THREE.MeshBasicMaterial({ color: 0x17101f });
  for (const dy of [h / 2, -h / 2]) {
    const t = new THREE.TorusGeometry(6.05, 0.14, 6, 40, arc); t.rotateX(Math.PI / 2); t.rotateY(arc / 2 - Math.PI / 2); t.scale(1.1, 1, 1);
    const e = new THREE.Mesh(t, inkM); e.position.y = y + dy; k.head.add(e);
  }
  k.eyes.forEach((e) => (e.eye.visible = e.glint.visible = false));
  return m;
}
function visorMat(draw, { lit = true } = {}) {
  const map = canvasTex(512, 64, draw);
  return lit ? new THREE.MeshToonMaterial({ map, side: THREE.DoubleSide }) : new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
}
function glowEyes(k, c, { narrow = false } = {}) {
  const m = unlit(c);
  for (const e of k.eyes) {
    e.eye.material = m;
    if (narrow) e.eye.scale.set(1.25, 0.45, 1);
    e.glint.visible = !narrow;
    const halo = new THREE.Mesh(k.sphere(1.25, 1.3, narrow ? 0.7 : 1, 0.3, 16), unlit(c, { opacity: 0.35, add: true }));
    halo.position.copy(e.eye.position).add(V(0, 0, 0.25)); halo.rotation.y = e.eye.rotation.y; k.head.add(halo);
  }
}
const EYES = {
  Wayfarers(k) {
    const black = k.toon([16, 14, 22], { metal: false }), shine = unlit([150, 150, 165]);
    const sh = new THREE.Shape();
    const P = [[-1.45, 0.8], [1.45, 0.8], [1.15, -0.78], [-1.05, -0.82]], rC = 0.32;
    sh.moveTo(P[0][0] + rC, P[0][1]); sh.lineTo(P[1][0] - rC, P[1][1]); sh.quadraticCurveTo(P[1][0], P[1][1], P[1][0] - 0.04, P[1][1] - rC);
    sh.lineTo(P[2][0] + 0.06, P[2][1] + rC); sh.quadraticCurveTo(P[2][0], P[2][1], P[2][0] - rC, P[2][1]); sh.lineTo(P[3][0] + rC, P[3][1]);
    sh.quadraticCurveTo(P[3][0], P[3][1], P[3][0] - 0.06, P[3][1] + rC); sh.lineTo(P[0][0] + 0.04, P[0][1] - rC); sh.quadraticCurveTo(P[0][0], P[0][1], P[0][0] + rC, P[0][1]);
    for (const sx of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
      if (sx < 0) g.scale(-1, 1, 1);
      const lens = k.part(g, black); lens.position.set(sx * 2.2, 0.95, 5.75); lens.rotation.y = sx * 0.3; k.head.add(lens);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.1), shine); gl.position.set(sx * 0.55, -0.05, 0.42); gl.rotation.z = -0.6; lens.add(gl);
      const gl2 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.6), shine); gl2.position.set(sx * 0.85, -0.2, 0.42); gl2.rotation.z = -0.6; lens.add(gl2);
      k.head.add(rod(k, V(sx * 3.55, 1.5, 5.1), V(sx * 6.0, 1.2, 0.9), 0.15, black));
    }
    k.head.add(rod(k, V(-0.85, 1.55, 6.15), V(0.85, 1.55, 6.15), 0.2, black));
  },
  "Drywall Missiles"(k) {
    visor(k, visorMat((g, W, H) => {
      const gr = g.createLinearGradient(0, 0, W, 0);
      [["#f4f4f4", 0], ["#ff2a2a", 0.12], ["#ff7a1a", 0.27], ["#ffd21a", 0.4], ["#b8ff2a", 0.5], ["#ffd21a", 0.6], ["#ff7a1a", 0.73], ["#ff2a2a", 0.88], ["#f4f4f4", 1]].forEach(([c, o]) => gr.addColorStop(o, c));
      g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(0, 8, W, 8);
    }));
  },
  SolShades(k) {
    visor(k, visorMat((g, W, H) => {
      const gr = g.createLinearGradient(0, 0, W, 0);
      [["#9945ff", 0], ["#5f8cf0", 0.25], ["#14d6a0", 0.42], ["#14f195", 0.5], ["#14d6a0", 0.58], ["#5f8cf0", 0.75], ["#9945ff", 1]].forEach(([c, o]) => gr.addColorStop(o, c));
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.fillStyle = INK; for (let y = 12; y < H; y += 14) g.fillRect(0, y, W, 5);
      g.fillRect(W / 2 - 6, 0, 12, H);
    }), { h: 1.9 });
  },
  Terminal(k) {
    visor(k, visorMat((g, W, H) => {
      g.fillStyle = "#18f0a0"; g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(200,170,255,0.55)"; for (let x = 0; x < W; x += 22) g.fillRect(x, 0, 3, H);
      g.fillStyle = "rgba(255,255,255,0.6)"; g.fillRect(0, 10, W, 6);
    }, { lit: false }), { h: 2.2 });
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 3.0, 40, 1, true, -1.2, 2.4).scale(1.1, 1, 1), unlit([24, 240, 160], { opacity: 0.18, add: true }));
    glow.position.y = 0.9; k.head.add(glow);
  },
  Glare(k) {
    const b = k.toon([22, 18, 30], { metal: false });
    for (const e of k.eyes) {
      e.eye.scale.set(1.35, 0.42, 1); e.eye.position.y = 0.65; e.glint.visible = false;
      k.head.add(rod(k, V(e.sx * 1.0, 1.75, 5.75), V(e.sx * 3.2, 2.25, 5.3), 0.2, b, { outline: false }));
    }
  },
  Demon(k) { glowEyes(k, [235, 18, 18]); },
  "Daemon Trader"(k) { glowEyes(k, [255, 16, 16], { narrow: true }); },
  Overclocked(k) {
    glowEyes(k, [110, 255, 20]);
    for (const e of k.eyes) {
      const haze = new THREE.Mesh(k.sphere(1.9, 1.4, 1, 0.35, 16), unlit([60, 140, 20], { opacity: 0.3, add: true }));
      haze.position.copy(e.eye.position).add(V(0, 0, 0.35)); haze.rotation.y = e.eye.rotation.y; k.head.add(haze);
    }
  },
  "Saylor Lasers"(k) {
    glowEyes(k, [255, 120, 0]);
    for (const e of k.eyes) {
      const dir = V(e.sx * 0.05, 0, 1).normalize(), len = 16;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.55, len, 14, 1, true), unlit([255, 130, 20], { opacity: 0.7, add: true }));
      beam.position.copy(e.eye.position).addScaledVector(dir, len / 2 + 0.3); beam.quaternion.setFromUnitVectors(UP, dir); k.head.add(beam);
      const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, len, 8, 1, true), unlit([255, 230, 170], { opacity: 0.9, add: true }));
      core.position.copy(beam.position); core.quaternion.copy(beam.quaternion); k.head.add(core);
    }
  },
};

// ── Mouth props (the mouth line itself is painted) ──
const MOUTH = {
  Doobie(k) {
    const p = V(2.85, -2.15, 6.05), dir = V(0.72, -0.18, 0.67).normalize(), len = 3.0;
    k.head.add(rod(k, p, p.clone().addScaledVector(dir, len), 0.3, k.toon([246, 246, 250], { metal: false })));
    const tipP = p.clone().addScaledVector(dir, len + 0.25);
    const tip = k.part(k.sphere(0.34, 1, 1, 1, 12), unlit([255, 110, 20])); tip.position.copy(tipP); k.head.add(tip);
    const pts = []; for (let i = 0; i <= 10; i++) pts.push(tipP.clone().add(V(Math.sin(i * 0.9) * 0.6 + i * 0.12, 0.3 + i * 0.75, -i * 0.08)));
    const smoke = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.2, 8, false), unlit([170, 170, 178], { opacity: 0.75 }));
    k.head.add(smoke);
  },
};

export const TRAIT_PARTS = { Head: Object.keys(HEAD), Eyes: Object.keys(EYES), Mouth: ["Beaming", "OwO", "Doobie"], Clothing: Object.keys(CLOTHING) };

export function addTraits(k, t) {
  const c = CLOTHING[t.Clothing];
  if (c) { if (t.Clothing !== "Gold Chain") k.belly.visible = false; c(k); }
  HEAD[t.Head]?.(k);
  EYES[t.Eyes]?.(k);
  MOUTH[t.Mouth]?.(k);
}
