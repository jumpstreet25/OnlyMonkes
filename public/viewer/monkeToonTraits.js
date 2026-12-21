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

// ── Clothing frame: a tailored garment (a lathe through a collar → shoulder → straight body → hem
//    profile, flattened front-to-back), so tops hang from the shoulders instead of curving in like
//    a ball. t runs 0 (collar) → 1 (hem); phi goes round the body, front = π/2. ──
const PROFILE = new THREE.SplineCurve([[2.3, 12.75], [3.0, 12.55], [3.8, 12.05], [4.38, 11.2], [4.58, 10.0], [4.62, 8.6], [4.6, 7.1], [4.56, 5.8], [4.5, 4.95]].map(([r, y]) => new THREE.Vector2(r, y)));
const ZS = 0.84, HEM_Y = 4.95;
const SH = { t0: 0, t1: 1 };
const prof = (t) => PROFILE.getPoint(Math.min(1, Math.max(0, t)));
const PROF_TABLE = Array.from({ length: 121 }, (_, i) => prof(i / 120));
/** The profile radius and slope dR/dy at height y. */
function profAtY(y) {
  let i = PROF_TABLE.findIndex((p) => p.y <= y); if (i < 0) i = PROF_TABLE.length - 1; if (i === 0) i = 1;
  const a = PROF_TABLE[i - 1], b = PROF_TABLE[i], f = (a.y - y) / ((a.y - b.y) || 1);
  return { R: a.x + (b.x - a.x) * Math.min(1, Math.max(0, f)), dR: (b.x - a.x) / ((b.y - a.y) || -1) };
}
function shellAt(phi, t, grow = 0) {
  const p = prof(t), R = p.x + grow;
  return V(-R * Math.cos(phi), p.y, R * ZS * Math.sin(phi));
}
/** Garment point in front at (x, y), lifted along the normal. */
function shellFront(x, y, lift = 0) {
  const { R, dR } = profAtY(y);
  const p = V(x, y, ZS * Math.sqrt(Math.max(0.05, R * R - x * x)));
  const n = V(x / (R * R), -dR / R, p.z / (ZS * ZS * R * R)).normalize();
  return { p: p.addScaledVector(n, lift), n };
}
function shell(k, mat) {
  const pts = PROF_TABLE.filter((_, i) => i % 4 === 0).reverse();
  const g = new THREE.LatheGeometry(pts, 44); g.scale(1, 1, ZS);
  const m = k.part(g, mat); k.root.add(m);
  return m;
}
/** A band round the garment at t (collar 0, hem 1). */
function band(k, t, tube, mat) {
  const p = prof(t);
  const g = new THREE.TorusGeometry(p.x, tube, 8, 44); g.rotateX(Math.PI / 2); g.scale(1, 1, ZS);
  const m = k.part(g, mat); m.position.y = p.y; k.root.add(m);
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
    if (!long) {
      const sl = k.part(k.capsule(r + 0.05, 1.2), mat); sl.position.y = -1.3; sh.add(sl);
      if (cuff) { const c = k.part(new THREE.TorusGeometry(r + 0.02, 0.24, 8, 20).rotateX(Math.PI / 2), cuff); c.position.y = -2.25; sh.add(c); }
      continue;
    }
    const up = k.part(k.capsule(r, 2.6), mat); up.position.y = -2.1; sh.add(up);
    const fo = k.part(k.capsule(r - 0.1, 2.1), mat); fo.position.y = -1.7; k.elbows[s].add(fo);
    if (cuff) { const c = k.part(new THREE.TorusGeometry(r - 0.12, 0.3, 8, 20).rotateX(Math.PI / 2), cuff); c.position.y = -3.0; k.elbows[s].add(c); }
  }
}
/** A flat decal on the shell front: a slightly bent plane with a canvas texture. */
function decal(k, x, y, w, h, draw, lift = 0.1) {
  const g = new THREE.PlaneGeometry(w, h, 8, 8), pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) { const px = pos.getX(i); pos.setZ(i, -(px * px) / (2 * 4.6 * ZS)); }
  g.computeVertexNormals();
  const tex = canvasTex(256, Math.round(256 * h / w), draw);
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ map: tex, transparent: true, alphaTest: 0.4, gradientMap: k.gradient }));
  const { p, n } = shellFront(x, y, lift);
  m.position.copy(p); m.lookAt(p.clone().add(n.setY(n.y * 0.4)));
  k.root.add(m);
  return m;
}
/** A hood lying down behind the neck; its rim shows either side of the neck from the front. */
function hood(k, mat, { r = 2.75, tube = 1.15, y = 12.9, z = -1.0, tilt = 0.32 } = {}) {
  const g = new THREE.TorusGeometry(r, tube, 10, 28); g.scale(1.22, 1, 1);
  const m = k.part(g, mat); m.position.set(0, y, z); m.rotation.x = Math.PI / 2 - tilt; k.root.add(m);
}
function drawstrings(k, mat) {
  for (const sx of [-1, 1]) {
    k.root.add(rod(k, V(sx * 0.9, 12.4, 3.2), V(sx * 1.05, 10.0, 3.95), 0.14, mat));
    const knot = k.part(k.sphere(0.26, 1, 1, 1, 10), mat); knot.position.set(sx * 1.05, 9.9, 4.0); k.root.add(knot);
  }
}
function pocket(k, col) {
  decal(k, 0, 6.3, 4.4, 2.0, (g, W, H) => { rr(g, 6, 6, W - 12, H - 12, 30); g.fillStyle = col; g.fill(); g.lineWidth = 9; g.strokeStyle = INK; g.stroke(); });
}
const rr = (g, x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
// Where the NFT puts a shirt logo: 1–2 pixels at the bottom front of the 3 visible shirt rows, i.e.
// small, on the upper chest just above the belly, toward the front side.
const LOGO = { x: 2.0, y: 10.2 };
const outlinePath = (g, w = 9) => { g.lineWidth = w; g.strokeStyle = INK; g.lineJoin = "round"; g.stroke(); };
/** A Saga-style pixel monke head (white on the shirt), for Air Monke. */
const PIXEL_MONKE = ["..WWWW..", ".WWWWWW.", "WWPPPPWW", "PWPKPKWP", "WWPPPPWW", ".WPPPPW.", "..WWWW.."];
function drawPixelMonke(g, W, H) {
  const c = W / 10, ox = c, oy = (H - c * PIXEL_MONKE.length) / 2;
  g.fillStyle = INK;
  PIXEL_MONKE.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ".") g.fillRect(ox + x * c - 5, oy + y * c - 5, c + 10, c + 10); }));
  const COL = { W: "#ffffff", P: "#ffd9de", K: "#1a1420" };
  PIXEL_MONKE.forEach((row, y) => [...row].forEach((ch, x) => { if (COL[ch]) { g.fillStyle = COL[ch]; g.fillRect(ox + x * c, oy + y * c, c + 1, c + 1); } }));
}
/** Rings round the torso / arms for a puffer jacket, with a gap at the front when unzipped. */
function baffle(k, t, tube, mat, gap) {
  const p = prof(t), L = Math.PI * 2 - 2 * gap;
  const g = new THREE.TorusGeometry(p.x + 0.15, tube, 10, 44, L); g.rotateX(Math.PI / 2); g.rotateY(-(Math.PI / 2 + gap)); g.scale(1, 1, ZS);
  const m = k.part(g, mat); m.position.y = p.y; k.root.add(m);
}

const CLOTHING = {
  Hoodiegate(k) {
    const o = k.toon([255, 102, 0], { metal: false }), d = k.toon([214, 78, 0], { metal: false }), w = k.toon([250, 236, 222], { metal: false });
    shell(k, o); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.42, d); sleeves(k, o, { cuff: d }); hood(k, o); drawstrings(k, w); pocket(k, "#d64e00");
  },
  "Beige Cardigan"(k) {
    const c = k.toon([222, 198, 156], { metal: false }), d = k.toon([190, 166, 124], { metal: false });
    shell(k, c); band(k, SH.t1, 0.34, d); sleeves(k, c, { cuff: d });
    openFront(k, [[k.toon([232, 226, 212], { metal: false, side: true }), 0, 1]], d, { top: 0.55, bottom: 0.14 });
    for (const sx of [-1, 1]) decal(k, sx * 2.7, 6.4, 1.5, 1.3, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 12); g.fillStyle = "#bea67c"; g.fill(); outlinePath(g, 8); g.fillStyle = "rgba(0,0,0,0.12)"; for (let x = 20; x < W - 16; x += 18) g.fillRect(x, 10, 5, H - 20); });
    const b = k.toon([120, 82, 50], { metal: false });
    for (let i = 0; i < 3; i++) { const f = 0.45 + i * 0.17, t = SH.t0 + (SH.t1 - SH.t0) * f; const p = shellAt(Math.PI / 2 - (0.55 + (0.14 - 0.55) * f) - 0.12, t, 0.2); const m = k.part(k.sphere(0.24, 1, 1, 0.6, 10), b, { outline: false }); m.position.copy(p); k.root.add(m); }
  },
  "Solana Pullover"(k) {
    const p = k.toon([136, 0, 255], { metal: false }), d = k.toon([100, 0, 200], { metal: false });
    shell(k, p); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.4, d); sleeves(k, p, { cuff: d });
    decal(k, LOGO.x - 0.2, LOGO.y, 2.8, 1.5, (g, W, H) => {
      // the NFT's three-pixel stripe: lavender, blue, mint
      ["#a98cff", "#5f8cf0", "#14f195"].forEach((c, i) => { g.fillStyle = c; g.fillRect(8 + i * (W - 16) / 3, 8, (W - 16) / 3 + 1, H - 16); });
      g.beginPath(); g.rect(8, 8, W - 16, H - 16); outlinePath(g, 8);
    });
  },
  "Band Hoodie"(k) {
    const b = k.toon([30, 30, 32], { metal: false }), d = k.toon([52, 52, 56], { metal: false });
    shell(k, b); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.42, d); sleeves(k, b, { cuff: d }); hood(k, b); drawstrings(k, k.toon([200, 200, 200], { metal: false })); pocket(k, "#26262a");
    decal(k, LOGO.x, LOGO.y, 2.1, 2.1, (g, W, H) => {
      g.beginPath(); g.moveTo(W * 0.62, 10); g.lineTo(W * 0.2, H * 0.55); g.lineTo(W * 0.48, H * 0.55); g.lineTo(W * 0.36, H - 10); g.lineTo(W * 0.82, H * 0.4); g.lineTo(W * 0.54, H * 0.4); g.closePath();
      g.fillStyle = "#e8f000"; g.fill(); outlinePath(g, 10);
    });
  },
  "IP Deal"(k) {
    const w = k.toon([250, 252, 250], { metal: false }), d = k.toon([222, 228, 224], { metal: false });
    shell(k, w); band(k, SH.t1, 0.3, d); band(k, SH.t0, 0.34, d); sleeves(k, w, { long: false, cuff: d });
    decal(k, LOGO.x, LOGO.y, 1.85, 1.85, (g, W, H) => { rr(g, 10, 10, W - 20, H - 20, 40); g.fillStyle = "#12b450"; g.fill(); outlinePath(g, 12); g.fillStyle = "#fff"; g.font = "bold 110px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("IP", W / 2, H / 2 + 6); });
  },
  "Denim Jacket"(k) {
    const j = k.toon([48, 156, 255], { metal: false }), d = k.toon([26, 110, 214], { metal: false });
    shell(k, j); band(k, SH.t1, 0.36, d); band(k, 0, 0.5, j); sleeves(k, j, { cuff: d });
    openFront(k, [[k.toon([242, 240, 228], { metal: false, side: true }), 0, 1]], d, { top: 0.5, bottom: 0.3, lapel: 0.34 });
    for (const sx of [-1, 1]) {
      const tip = shellAt(Math.PI / 2 - sx * 0.62, 0.17, 0.35), root2 = shellAt(Math.PI / 2 - sx * 0.95, 0.0, 0.45);
      k.root.add(rod(k, root2, tip, 0.42, j));
    }
    const yoke = []; for (let i = 0; i <= 16; i++) yoke.push(shellAt(Math.PI + 0.25 + (Math.PI - 0.5) * (i / 16), 0.24, 0.03));
    k.root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(yoke), 24, 0.07, 5, false), d));
    for (const sx of [-1, 1]) decal(k, sx * 2.55, 10.3, 1.4, 1.0, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 18); g.fillStyle = "#1a6ed6"; g.fill(); outlinePath(g, 8); g.beginPath(); g.arc(W / 2, H * 0.62, 14, 0, 7); g.fillStyle = "#d8d2b0"; g.fill(); });
  },
  "Graphic Tee"(k) {
    const b = k.toon([26, 26, 28], { metal: false }), d = k.toon([48, 48, 52], { metal: false });
    shell(k, b); band(k, SH.t1, 0.3, d); band(k, SH.t0, 0.34, d); sleeves(k, b, { long: false, cuff: d });
    decal(k, LOGO.x, LOGO.y, 2.2, 2.0, (g, W, H) => {
      g.beginPath(); g.moveTo(W / 2, H - 16); g.bezierCurveTo(-30, H * 0.5, W * 0.18, -20, W / 2, H * 0.28); g.bezierCurveTo(W * 0.82, -20, W + 30, H * 0.5, W / 2, H - 16);
      g.fillStyle = "#ff7a96"; g.fill(); outlinePath(g, 12);
    });
  },
  "Bomber Jacket"(k) {
    const o = k.toon([112, 122, 82], { metal: false }), d = k.toon([72, 80, 52], { metal: false });
    shell(k, o); band(k, SH.t1, 0.42, d); band(k, SH.t0, 0.46, d); sleeves(k, o, { cuff: d });
    openFront(k, [[k.toon([238, 236, 224], { metal: false, side: true }), 0, 0.3], [k.toon([226, 26, 26], { metal: false, side: true }), 0.3, 1]], o, { top: 0.42, bottom: 0.34, lapel: 0.32 });
    for (const sx of [-1, 1]) k.root.add(rod(k, V(sx * 2.7, 7.6, 3.2), V(sx * 2.4, 6.0, 3.45), 0.14, d));
    const zip = k.toon([186, 188, 192], { metal: false });
    for (const sx of [-1, 1]) { const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push(shellAt(Math.PI / 2 - sx * (0.42 + (0.34 - 0.42) * t - 0.06), t, 0.2)); } k.root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.07, 5, false), zip)); }
    const sp = k.part(new THREE.BoxGeometry(0.5, 1.5, 1.3), o); sp.position.set(1.15, -2.0, 0.35); k.arms.L.add(sp);
    const spz = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.1, 0.06), zip); spz.position.set(1.42, -2.0, 0.35); k.arms.L.add(spz);
  },
  "Event Fleece"(k) {
    // a purple pullover hoodie: lavender hood + collar, a black chest print with a white tag
    const p = k.toon([150, 84, 246], { metal: false }), l = k.toon([116, 108, 240], { metal: false }), d = k.toon([118, 60, 214], { metal: false });
    shell(k, p); band(k, SH.t1, 0.4, d); band(k, SH.t0, 0.48, l); sleeves(k, p, { cuff: d }); hood(k, l); drawstrings(k, k.toon([245, 245, 250], { metal: false })); pocket(k, "#7a3cd6");
    decal(k, LOGO.x - 0.1, LOGO.y, 2.4, 1.5, (g, W, H) => { rr(g, 8, 8, W - 16, H - 16, 14); g.fillStyle = "#1a1a1c"; g.fill(); outlinePath(g, 8); rr(g, W - 78, H - 62, 54, 36, 8); g.fillStyle = "#fff"; g.fill(); });
  },
  "Air Monke"(k) {
    // a red hoodie with a pixel Saga monke on the chest
    const r = k.toon([200, 34, 40], { metal: false }), d = k.toon([160, 24, 32], { metal: false }), w = k.toon([250, 236, 236], { metal: false });
    shell(k, r); band(k, SH.t1, 0.36, d); band(k, SH.t0, 0.42, d); sleeves(k, r, { cuff: d }); hood(k, r); drawstrings(k, w); pocket(k, "#a01820");
    decal(k, LOGO.x, LOGO.y, 2.5, 2.2, drawPixelMonke);
  },
  HazMonke(k) {
    // a baggy hazmat coverall: hood down and bunched behind the neck, a snap storm flap over the zip,
    // a radiation badge on the chest, taped cuffs and rubber gloves
    const n = k.toon([150, 240, 0], { metal: false }), d = k.toon([104, 196, 0], { metal: false }), l = k.toon([196, 255, 80], { metal: false });
    const tape = k.toon([200, 200, 206], { metal: false }), glove = k.toon([34, 104, 52], { metal: false });
    shell(k, n); band(k, SH.t1, 0.46, d); sleeves(k, n, { cuff: tape, r: 1.6 });
    hood(k, n, { r: 3.1, tube: 1.45, y: 13.4, z: -1.6, tilt: 0.75 });
    const fp = []; for (let i = 0; i <= 8; i++) fp.push(shellAt(Math.PI / 2 - 0.08, SH.t0 + (SH.t1 - SH.t0) * (i / 8), 0.14));
    k.root.add(k.part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fp), 16, 0.34, 8, false), l));
    const snap = k.toon([40, 60, 30], { metal: false });
    for (let i = 1; i < 8; i += 2) { const m = k.part(k.sphere(0.14, 1, 1, 0.6, 8), snap, { outline: false }); m.position.copy(shellAt(Math.PI / 2 - 0.08, SH.t0 + (SH.t1 - SH.t0) * (i / 8), 0.48)); k.root.add(m); }
    for (const sx of [-1, 1]) {
      const fold = []; for (let i = 0; i <= 6; i++) fold.push(shellAt(Math.PI / 2 + sx * (0.9 + 0.12 * Math.sin(i)), SH.t0 + (SH.t1 - SH.t0) * (0.45 + i * 0.07), 0.04));
      k.root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fold), 16, 0.07, 5, false), d));
    }
    decal(k, LOGO.x, LOGO.y + 0.3, 2.1, 2.1, (g, W, H) => {
      const cx = W / 2, cy = H / 2;
      g.beginPath(); g.arc(cx, cy, W / 2 - 8, 0, 7); g.fillStyle = "#ff6a00"; g.fill(); outlinePath(g, 9);
      g.beginPath(); g.arc(cx, cy, W / 2 - 26, 0, 7); g.fillStyle = "#ffe600"; g.fill();
      g.fillStyle = INK;
      for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * (Math.PI * 2 / 3); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, W / 2 - 40, a - 0.52, a + 0.52); g.closePath(); g.fill(); }
      g.beginPath(); g.arc(cx, cy, 24, 0, 7); g.fillStyle = "#ffe600"; g.fill(); g.beginPath(); g.arc(cx, cy, 15, 0, 7); g.fillStyle = INK; g.fill();
    });
    for (const s of ["L", "R"]) {
      const h = k.hands[s], gl = k.part(k.sphere(1.5, 1, 1, 0.95, 20), glove); gl.position.copy(h.position); h.parent.add(gl); h.visible = false;
      const cuff = k.part(new THREE.CylinderGeometry(1.25, 1.55, 1.1, 18), glove); cuff.position.copy(h.position).add(V(0, 1.15, 0)); h.parent.add(cuff);
    }
  },
  Cypherpunk(k) {
    // an unzipped puffy down jacket: quilted baffles, a fat collar, puffy sleeves, the shirt showing
    const a = k.toon([100, 94, 66], { metal: false }), b = k.toon([118, 110, 78], { metal: false }), t = k.toon([156, 146, 104], { metal: false });
    const gap = 0.36;
    shell(k, a);
    openFront(k, [[k.toon([92, 92, 124], { metal: false, side: true }), 0, 1]], t, { top: gap + 0.05, bottom: gap - 0.04, lapel: 0.24 });
    const N = 5;
    for (let i = 0; i < N; i++) baffle(k, 0.1 + 0.88 * (i / (N - 1)), 0.62, i % 2 ? a : b, gap);
    baffle(k, 0.0, 0.85, t, gap - 0.08);
    sleeves(k, a, { cuff: t, r: 1.55 });
    for (const s of ["L", "R"]) {
      for (const y of [-1.1, -2.5, -3.7]) { const r2 = k.part(new THREE.TorusGeometry(1.5, 0.5, 8, 20).rotateX(Math.PI / 2), b); r2.position.y = y; k.arms[s].add(r2); }
      for (const y of [-0.7, -2.0]) { const r2 = k.part(new THREE.TorusGeometry(1.4, 0.46, 8, 20).rotateX(Math.PI / 2), b); r2.position.y = y; k.elbows[s].add(r2); }
    }
  },
  "AI Agent"(k) {
    // a suit worn open: lapels roll down to the chest, then the jacket fronts hang apart over the
    // white shirt; a wide maroon tie, pocket square, trousers and black shoes
    const b = k.toon([26, 26, 34], { metal: false }), sat = k.toon([70, 70, 88], { metal: false }), w = k.toon([248, 248, 250], { metal: false });
    shell(k, b); band(k, 1, 0.3, b); sleeves(k, b, { cuff: w });
    const ROLL = 0.42, wv = (t) => (t < ROLL ? 0.56 - 0.16 * (t / ROLL) : 0.4 + 0.08 * ((t - ROLL) / (1 - ROLL)));
    k.root.add(k.part(patch((u, v) => shellAt(Math.PI / 2 + (u * 2 - 1) * wv(v), v, 0.06), 14, 24), k.toon([246, 246, 248], { metal: false, side: true }), { outline: false }));
    for (const sx of [-1, 1]) {
      const lap = []; for (let i = 0; i <= 10; i++) { const t = ROLL * (i / 10); lap.push(shellAt(Math.PI / 2 - sx * (wv(t) + 0.2), t, 0.16)); }
      const lg = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lap), 20, 0.7, 6, false); lg.scale(1, 1, 0.45); k.root.add(k.part(lg, sat));
      const edge = []; for (let i = 0; i <= 10; i++) { const t = ROLL + (1 - ROLL) * (i / 10); edge.push(shellAt(Math.PI / 2 - sx * (wv(t) + 0.03), t, 0.12)); }
      k.root.add(k.part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), 20, 0.2, 6, false), b));
      const notch = k.part(new THREE.ConeGeometry(0.45, 1.0, 3), sat); notch.position.copy(shellAt(Math.PI / 2 - sx * (wv(0) + 0.42), 0.09, 0.18)); notch.rotation.set(0.2, 0, sx * 1.9); k.root.add(notch);
      const collar = k.part(new THREE.ConeGeometry(0.45, 1.25, 3), w); collar.position.copy(shellAt(Math.PI / 2 - sx * 0.24, 0.05, 0.22)); collar.rotation.set(0.35, 0, -sx * 0.5 + Math.PI); k.root.add(collar);
    }
    // unfastened buttons on the jacket's left front, buttonholes on the right
    for (const t of [0.62, 0.8]) {
      const m = k.part(k.sphere(0.26, 1, 1, 0.6, 10), sat, { outline: false }); m.position.copy(shellAt(Math.PI / 2 - (wv(t) + 0.16), t, 0.16)); k.root.add(m);
    }
    // the tie: a raised knot, then a wide blade down to the belt line
    const tieM = k.toon([122, 46, 62], { metal: false });
    const knot = k.part(new THREE.CylinderGeometry(0.7, 0.45, 1.0, 6).scale(1, 1, 0.55), tieM); knot.position.copy(shellFront(0, 12.05, 0.35).p); knot.rotation.x = 0.35; k.root.add(knot);
    decal(k, 0, 9.1, 2.1, 5.2, (g, W, H) => {
      g.beginPath(); g.moveTo(W * 0.36, 4); g.lineTo(W * 0.64, 4); g.lineTo(W * 0.9, H * 0.86); g.lineTo(W / 2, H - 6); g.lineTo(W * 0.1, H * 0.86); g.closePath();
      g.fillStyle = "#7a2e3e"; g.fill(); outlinePath(g, 12);
      g.strokeStyle = "rgba(255,255,255,0.18)"; g.lineWidth = 10; for (let y = 60; y < H - 40; y += 70) { g.beginPath(); g.moveTo(W * 0.2, y + 30); g.lineTo(W * 0.8, y); g.stroke(); }
    }, 0.24);
    decal(k, -2.55, 10.5, 1.0, 0.55, (g, W, H) => { g.beginPath(); g.moveTo(10, H - 6); g.lineTo(W * 0.3, 8); g.lineTo(W * 0.55, H * 0.5); g.lineTo(W * 0.8, 8); g.lineTo(W - 10, H - 6); g.closePath(); g.fillStyle = "#fff"; g.fill(); outlinePath(g, 10); });
    for (const leg of k.legs) { const tr = k.part(k.capsule(1.55, 2.6), b); tr.position.copy(leg.position).add(V(0, 0.4, 0)); k.root.add(tr); }
    const shoe = k.toon([18, 18, 22], { metal: false });
    for (const f of k.feet) { const s2 = k.part(k.sphere(1.62, 1.04, 0.66, 1.54, 20), shoe); s2.position.copy(f.position); k.root.add(s2); f.visible = false; }
  },
  "Gold Chain"(k) {
    // no shirt: a heavy solid-gold curb chain round the base of the neck, polished so it catches
    // the light (Phong highlights instead of the flat toon steps)
    const gold = new THREE.MeshPhongMaterial({ color: new THREE.Color().setRGB(1, 0.72, 0.1, THREE.SRGBColorSpace), specular: 0xfff2c8, shininess: 70, emissive: new THREE.Color(0x3a2400) });
    const T = { cy: 8.6, r: [4.1, 4.59, 3.44] };
    const at = (phi) => {
      const y = 12.0 - 1.6 * Math.max(0, Math.cos(phi)) ** 1.5, ny = (y - T.cy) / T.r[1], s = Math.sqrt(Math.max(0.05, 1 - ny * ny));
      return V(T.r[0] * s * Math.sin(phi) * 1.12, y, T.r[2] * s * Math.cos(phi) * 1.2);
    };
    const N = 34;
    for (let i = 0; i < N; i++) {
      const phi = (i / N) * Math.PI * 2, p = at(phi), q = at(phi + 0.01);
      const lg = new THREE.TorusGeometry(0.62, 0.3, 12, 18); lg.scale(1.15, 1, 1);
      const link = k.part(lg, gold);
      link.position.copy(p);
      link.quaternion.setFromUnitVectors(V(1, 0, 0), q.sub(p).normalize());
      link.rotateX(i % 2 ? 0.25 : Math.PI / 2 + 0.25);
      k.root.add(link);
    }
  },

};

// ── Head ──
function mohawk(k, cols, { from = 0.95, to = 2.35, n = 5, h = 3.2, grow = 0.6, sweep = 0.35, flat = 0.78, r = 1.3 } = {}) {
  for (let i = 0; i < n; i++) {
    const f = i / (n - 1), s = from + (to - from) * f, { p, n: nr } = midline(s, -0.3);
    const dir = nr.clone().add(V(0, 0, -sweep)).normalize(), hh = h * (1 + grow * Math.sin(f * Math.PI)), c = cols[i % cols.length];
    k.head.add(spike(k, p, dir, r, hh, c, { flat }));
    // a shorter spike leaning out to each side, so the crest has width from the front
    for (const sx of [-1, 1]) k.head.add(spike(k, p.clone().add(V(sx * 0.55, -0.15, 0)), dir.clone().add(V(sx * 0.42, 0, 0)).normalize(), r * 0.78, hh * 0.62, c, { flat }));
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
/** One tier of the mullet: a band of hair wrapped round the back of the skull (arc = half-angle from straight back), its hem a row of spikes that sway as they hang (wave) and taper toward the neck. The lowest point is y0 - len. off pushes it out from the skull so tiers step. */
function hairBand(k, mat, { y0, len, arc, spikes, wave = 0.1, off = 0, rows = 10, cols = 72 }) {
  const build = (grow, extra) => {
    const pos = [], idx = [];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols, v = r / rows, ph = u * spikes, f = ph - Math.floor(ph), tri = 1 - Math.abs(2 * f - 1);
      const th = (u * 2 - 1) * arc + wave * Math.sin(v * Math.PI * 1.5 + ph * Math.PI) * v;
      const y = y0 - v * (len * (0.25 + 0.75 * tri) + extra * v), g = Math.max(0.8, Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.max(y, -4.9) / (HR[1] * 1.14), 2))));
      const rx = HR[0] * 1.12 * g + off + grow + 0.9 * v * v, rz = HR[2] * 1.12 * g + off + grow + 1.6 * v * v;
      pos.push(Math.sin(th) * rx, y, -Math.cos(th) * rz);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1; idx.push(a, b, d, b, e, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // an ink-coloured copy just behind and a touch longer shows as the outline round the spiky hem
  k.head.add(k.part(build(-0.12, 0.35), k.toon([23, 16, 31], { metal: false }), { outline: false }));
  k.head.add(k.part(build(0, 0), mat, { outline: false }));
}
/** A hair shell over the cranium, cut to a hairline: high at the front with a widow's peak down the forehead, down over the temples, above the ear at the sides, to the nape at the back. */
function hairShell(k, mat, { size = 1.12, front = 2.5, side = 1.4, back = -0.2, peak = 1.1, temple = 1.3, sideburn = 0 } = {}) {
  const g = new THREE.SphereGeometry(1, 96, 56); g.scale(HR[0] * size, HR[1] * (size + 0.02), HR[2] * size);
  const pos = g.attributes.position, idx = g.index.array, keep = [];
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lineAt = (x, z) => {
    const zn = z / (HR[2] * size), hs = side + (back - side) * (1 - ss(-0.55, -0.05, zn)), f = ss(0.12, 0.5, zn);
    // a widow's peak of hair down the middle of the forehead, and the hair coming down over the temples
    const band = ss(0.46, 0.56, zn) * (1 - ss(0.8, 0.92, zn));
    const dip = f * (peak * Math.exp(-Math.pow(x / 1.5, 2)) + temple * ss(2.6, 4.6, Math.abs(x))) + sideburn * band * ss(3.6, 5.0, Math.abs(x));
    return hs + (front - hs) * f - dip;
  };
  // vertices under the hairline are slid up onto it (staying on the ellipsoid) so the edge is smooth; triangles wholly under it are dropped
  const RX = HR[0] * size, RY = HR[1] * (size + 0.02), RZ = HR[2] * size, below = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const X = pos.getX(i), Y = pos.getY(i), Z = pos.getZ(i), L = lineAt(X, Z);
    if (Y < L) { below[i] = 1; const sc = Math.sqrt(Math.max(1e-4, 1 - (L / RY) ** 2)) / Math.sqrt(Math.max(1e-4, 1 - (Y / RY) ** 2)); pos.setXYZ(i, X * sc, L, Z * sc); }
  }
  for (let i = 0; i < idx.length; i += 3) if (!(below[idx[i]] && below[idx[i + 1]] && below[idx[i + 2]])) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  g.setIndex(keep); g.computeVertexNormals();
  const m = k.part(g, mat); k.head.add(m); return m;
}
/** Mullet Gang (the NFT's hot-pink hair): all-pink head with a widow's peak, swept-back spiky tufts and the light tuft at the front, and a tail of three wavy spiked tiers that stops above the shoulders. */
/**
 * A loose, tapered lock of hair along the points pts (head space): a tube that thins to a flick, with
 * a gentle S-wave across its path. Open at both ends, so it gets the normal ink outline.
 */
function hairLock(k, pts, mat, { r0 = 0.9, wave = 0.5, waves = 1.5, seg = 36, ring = 10, tip = 0.06, taper = 0.75, outline = true } = {}) {
  const curve = new THREE.CatmullRomCurve3(pts), pos = [], idx = [];
  const up = V(0, 0, 1), P = V(), T = V(), N = V(), B = V();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPointAt(t, P); curve.getTangentAt(t, T);
    N.crossVectors(T, up); if (N.lengthSq() < 1e-4) N.set(1, 0, 0); N.normalize(); B.crossVectors(T, N).normalize();
    const w = wave * Math.sin(t * Math.PI * 2 * waves) * Math.min(1, t * 3) * (0.4 + t);
    const r = Math.max(tip, r0 * Math.pow(1 - t, taper) * (t < 0.08 ? 0.6 + t * 5 : 1));
    for (let j = 0; j < ring; j++) {
      const q = (j / ring) * Math.PI * 2, c = Math.cos(q) * r, sn = Math.sin(q) * r * 0.55;
      pos.push(P.x + N.x * (c + w) + B.x * sn, P.y + N.y * (c + w) + B.y * sn, P.z + N.z * (c + w) + B.z * sn);
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < ring; j++) {
    const p0 = i * ring + j, p1 = i * ring + (j + 1) % ring, p2 = p0 + ring, p3 = p1 + ring;
    idx.push(p0, p1, p2, p1, p3, p2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = k.part(g, mat, { outline }); k.head.add(m); return m;
}
/** A curl: a loop in the y-z plane at x that closes on itself, centred c, turning forward (dz = 1) or back (dz = -1). */
function curlPts(c, rad, dz, turns = 0.85) {
  const out = [];
  for (let i = 1; i <= 6; i++) { const t = i / 6, th = -Math.PI / 2 + t * turns * Math.PI * 2, r = rad * (1 - 0.45 * t); out.push(V(c.x + 0.25 * t, c.y + Math.sin(th) * r + rad, c.z + dz * Math.cos(th) * r)); }
  return out;
}
/** Loose flowing, wavy locks: down each side over the top of the ear, behind it and curling round under the lobe, plus a few down the back after the spikes. */
function sideLocks(k, p, d, l) {
  for (const sx of [-1, 1]) {
    const pick = (i) => [p, d, l, d, p][(i + (sx < 0 ? 1 : 0)) % 5];
    [
      { y: 4.3, z: 0.5, x: 4.0, ear: 5.7, back: -2.8, drop: -3.1, r: 0.9, w: 0.6, n: 2.0, curl: 0.6 },
      { y: 4.0, z: -0.2, x: 4.6, ear: 5.8, back: -3.1, drop: -3.3, r: 0.85, w: 0.7, n: 2.4, curl: 0.65 },
      { y: 3.7, z: -0.8, x: 5.0, ear: 5.9, back: -3.4, drop: -3.5, r: 0.8, w: 0.65, n: 2.2, curl: 0.65 },
      { y: 3.4, z: -1.4, x: 5.2, ear: 5.9, back: -3.7, drop: -3.6, r: 0.75, w: 0.7, n: 2.5, curl: 0.6 },
      { y: 3.1, z: -2.0, x: 5.2, ear: 5.8, back: -4.0, drop: -3.7, r: 0.7, w: 0.65, n: 2.2, curl: 0.55 },
    ].forEach((o, i) => {
      const lobe = V(sx * (o.ear - 2.0), o.drop, o.back + 0.5);
      hairLock(k, [
        V(sx * o.x, o.y, o.z),
        V(sx * (o.ear - 0.4), 3.0 - i * 0.1, o.z - 0.6),
        V(sx * (o.ear - 0.3), 0.9, Math.min(o.back + 0.4, -2.5)),
        V(sx * (o.ear - 0.7), -0.9, o.back - 0.2),
        V(sx * (o.ear - 1.2), o.drop + 1.2, o.back - 0.4),
        lobe,
        ...curlPts(V(sx * (o.ear - 2.6), o.drop - 0.2, o.back + 1.5), o.curl, 1, 0.9),
      ], pick(i), { r0: o.r, wave: o.w, waves: o.n, seg: 64, tip: 0.14, taper: 0.55 });
    });
  }
}

/**
 * Strands lying on the crown around the spikes: swept back from the hairline over the temple, in layered
 * waves with a light highlight streak on top (like the reference's white wave lines), thin flicked tips
 * with a slight curl. Follows the skull so the hair is never flat.
 */
function crownStrands(k, p, d, l) {
  for (const sx of [-1, 1]) {
    const cols = sx < 0 ? [d, p, l, p] : [p, d, l, d];
    [
      { a: 1.1, lon: 0.4, sweep: 1.0, down: 0.5, w: 0.5 }, { a: 0.95, lon: 0.65, sweep: 1.15, down: 0.5, w: 0.6 },
      { a: 0.8, lon: 0.9, sweep: 1.2, down: 0.45, w: 0.55 }, { a: 0.62, lon: 1.15, sweep: 1.1, down: 0.35, w: 0.5 },
      { a: 1.22, lon: 0.15, sweep: 0.85, down: 0.45, w: 0.45 },
    ].forEach((o, i) => {
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const t = j / 8, lon = sx * (o.lon + t * o.sweep), el = o.a - t * o.down;
        const lift = 0.5 + 0.55 * Math.sin(t * Math.PI) + (j === 8 ? 0.9 : 0);
        pts.push(headPt(Math.max(0.1, el), lon, lift).p);
      }
      hairLock(k, pts, cols[i % cols.length], { r0: 0.95, wave: o.w, waves: 1.6 + (i % 3) * 0.4, seg: 40, ring: 8, tip: 0.15, taper: 0.45 });
      // a thin light highlight streak riding on it
      hairLock(k, pts.map((q) => q.clone().multiplyScalar(1.03).add(V(0, 0.2, 0))), l, { r0: 0.3, wave: o.w, waves: 1.6 + (i % 3) * 0.4, seg: 40, ring: 6, tip: 0.06, taper: 0.4, outline: false });
    });
  }
}
/**
 * Flow lines over the whole head (2026-12-21, owner: "the flatness around all the Mullet hair"): thin
 * wavy strands in the dark and light pinks that run from the crown down over the sides and back like
 * combed, rippling hair. They lie close to the skin of the hair so they read as waves of shadow and
 * highlight, not as extra locks. Keeps the face clear, and stays above the neck.
 */
function hairFlow(k, p, d, l, x) {
  const N = 26;
  for (let i = 0; i < N; i++) {
    const lon0 = 0.6 + (i / (N - 1)) * (2 * Math.PI - 1.2);          // everywhere but the face
    const sh = [d, x, l, p, d, l][i % 6], ph = i * 1.7;
    const side = Math.min(lon0, 2 * Math.PI - lon0), a0 = 1.2 - 0.08 * Math.sin(i * 2.3), a1 = side < 2.1 ? 0.5 : -0.1 - 0.25 * ((i * 37) % 10) / 10;
    const pts = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10;
      const lon = lon0 + 0.16 * Math.sin(t * Math.PI * 2.6 + ph) * (0.4 + t);
      const el = a0 + (a1 - a0) * Math.pow(t, 0.9);
      pts.push(headPt(el, lon, 0.42 + 0.3 * Math.sin(t * Math.PI) + (j === 10 ? 0.5 : 0)).p);
    }
    hairLock(k, pts, sh, { r0: 0.5, wave: 0.28, waves: 2.2, seg: 44, ring: 6, tip: 0.1, taper: 0.5, outline: false });
  }
}
/** A swirl: a spiral curl lying on the hair at (a, lon), turning outward, like a ringlet. */
function hairSwirl(k, a, lon, mat, rad = 0.95, dir = 1) {
  const { p, n } = headPt(a, lon, 0.55), u = V().crossVectors(n, V(0, 1, 0)).normalize(), v = V().crossVectors(n, u).normalize();
  const pts = [];
  for (let j = 0; j <= 14; j++) {
    const t = j / 14, th = dir * t * Math.PI * 2.6, r = rad * (0.15 + 0.85 * t);
    pts.push(p.clone().addScaledVector(u, Math.cos(th) * r).addScaledVector(v, Math.sin(th) * r).addScaledVector(n, 0.25 * t));
  }
  hairLock(k, pts, mat, { r0: 0.4, wave: 0, waves: 1, seg: 40, ring: 6, tip: 0.1, taper: 0.35 });
}
/** Spiky flicks over the back and back-sides of the head, like the crown spikes: rows from the crown down toward the nape, every spike swept down and back. */
function backSpikes(k, p, d, l, x) {
  const rows = [[1.0, 3.6, 0.42], [0.65, 3.4, 0.4], [0.3, 3.2, 0.38], [-0.05, 2.9, 0.36], [-0.4, 2.5, 0.34]];
  rows.forEach(([a, h, step], r) => {
    const span = r < 2 ? 1.65 : 0.95; // the lower rows stop behind the ears so they show from the back
    const n = Math.round((2 * span) / step);
    for (let i = 0; i <= n; i++) {
      const lon = Math.PI - span + (i / n) * 2 * span + (r % 2 ? step / 2 : 0) * 0.0, col = [p, d, l, d, x][(i + r) % 5];
      const { p: pt, n: nm } = headPt(a, lon + (r % 2) * step * 0.5, 0.15);
      const out = 0.55 * (1 - 0.85 * Math.abs(Math.sin(lon))); // toward the sides they hang down instead of out, so the ears stay clear
      const dir = nm.clone().multiplyScalar(out).add(V(0, -0.55 - r * 0.08, 0)).normalize();
      k.head.add(spike(k, pt, dir, 1.05, h * (0.85 + 0.3 * ((i * 7 + r * 3) % 5) / 4), col, { flat: 0.6 }));
    }
  });
}
function mulletGang(k) {
  const p = k.toon([232, 28, 112], { metal: false }), d = k.toon([186, 18, 88], { metal: false }), l = k.toon([244, 120, 170], { metal: false }), x = k.toon([150, 12, 72], { metal: false });
  hairShell(k, p, { sideburn: 3.4 });
  [[0.75, 3.0, l], [1.05, 3.8, p], [1.35, 4.2, d], [1.65, 4.2, p], [1.95, 3.8, d], [2.3, 3.0, p]].forEach(([s, h, col], i) => {
    const { p: pt, n } = midline(s, 0.1);
    k.head.add(spike(k, pt, n.clone().add(V(0, -0.1, -1.0)).normalize(), 1.45, h, col, { flat: 0.6 }));
    for (const sx of [-1, 1]) k.head.add(spike(k, pt.clone().add(V(sx * 1.6, -0.2, 0)), n.clone().add(V(sx * 0.35, -0.1, -0.9)).normalize(), 1.2, h * 0.8, sx < 0 ? d : (i % 2 ? p : l), { flat: 0.6 }));
  });
  for (const sx of [-1, 1]) for (const [a, lon, col, h] of [[0.75, 1.0, sx < 0 ? d : p, 2.4], [0.4, 1.55, sx < 0 ? p : d, 2.8], [0.05, 2.1, sx < 0 ? d : x, 3.0]]) {
    const { p: pt, n } = headPt(a, sx * lon, 0.1);
    k.head.add(spike(k, pt, n.clone().multiplyScalar(0.4).add(V(sx * 0.05, -0.5, -0.8)).normalize(), 1.15, h, col, { flat: 0.6 }));
  }
  hairFlow(k, p, d, l, x);
  backSpikes(k, p, d, l, x);
  crownStrands(k, p, d, l);
  for (const sx of [-1, 1]) {
    [[0.8, 0.95, 1], [0.85, 1.75, -1], [0.95, 2.1, 1]].forEach(([a, lon, dir], i) => hairSwirl(k, a, sx * lon, [l, d, p][i], 0.8, dir * sx));
  }
  sideLocks(k, p, d, l);
  // the tail: three tiers of wavy spiked hair, narrower toward the neck, all above the top of the shoulders (head-space y -5)
  hairBand(k, p, { y0: 0.2, len: 3.9, arc: 0.85, spikes: 6, wave: 0.2 });
  hairBand(k, d, { y0: -0.9, len: 3.9, arc: 0.68, spikes: 5, wave: 0.24, off: 0.5 });
  hairBand(k, x, { y0: -2.0, len: 2.9, arc: 0.5, spikes: 3, wave: 0.28, off: 1.0 });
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
  "Mullet Gang"(k) { k.tuft.forEach((t) => (t.visible = false)); mulletGang(k); },
  "Trainer Cap"(k) {
    // worn backwards like the NFT (red crown, white front panel, red brim), turned a little to the
    // side so the brim shows from the front
    k.tuft.forEach((t) => (t.visible = false));
    const r = k.toon([232, 12, 12], { metal: false }), w = k.toon([244, 252, 252], { metal: false }), d = k.toon([190, 10, 10], { metal: false });
    const cap = new THREE.Group(); cap.position.y = 1.7; cap.rotation.set(-0.1, -1.15, 0.08); k.head.add(cap);
    const domeG = new THREE.SphereGeometry(1, 36, 18, 0, Math.PI * 2, 0, 0.5 * Math.PI); domeG.scale(6.6, 6.2, 6.25);
    cap.add(k.part(domeG, r));
    const panelG = new THREE.SphereGeometry(1, 24, 14, 1.5 * Math.PI - 0.85, 1.7, 0.08 * Math.PI, 0.42 * Math.PI); panelG.scale(6.67, 6.28, 6.32);
    cap.add(k.part(panelG, w, { outline: false }));
    const seam = k.toon([150, 8, 8], { metal: false });
    for (const a of [0.35, -0.35, Math.PI / 2 + 0.2, -Math.PI / 2 - 0.2]) {
      const sg = new THREE.TorusGeometry(1, 0.025, 4, 24, Math.PI / 2); sg.rotateY(Math.PI / 2); sg.rotateX(0); sg.scale(1, 6.22, 6.27);
      const sm = new THREE.Mesh(sg, seam); sm.rotation.y = a + Math.PI; sm.scale.x = 6.62; cap.add(sm);
    }
    const brimG = new THREE.CylinderGeometry(3.6, 3.6, 0.32, 28, 1, false, Math.PI / 2, Math.PI); brimG.scale(1, 1, 1.45);
    const brim = k.part(brimG, d); brim.position.set(0, -0.15, -5.45); brim.rotation.x = 0.14; cap.add(brim);
    const btn = k.part(k.sphere(0.5, 1, 0.6, 1, 12), r); btn.position.set(0, 6.2, 0); cap.add(btn);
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
    // one smooth devil horn each side, curving up and out (a tapered sweep, not stacked cones)
    const r = k.toon([232, 14, 14], { metal: false });
    for (const sx of [-1, 1]) {
      const { p, n } = headPt(0.95, sx * 0.55, -0.35);
      const up = n.clone().add(V(sx * 0.15, 0.45, 0.2)).normalize();
      const curve = new THREE.QuadraticBezierCurve3(p, p.clone().addScaledVector(up, 2.0), p.clone().addScaledVector(up, 2.6).add(V(sx * 1.3, 0.9, -0.3)));
      const g = new THREE.TubeGeometry(curve, 20, 1, 12, false), pos = g.getAttribute("position");
      // taper: pull each ring toward the curve by its distance along it
      const v = new THREE.Vector3(), segs = 21, ring = 13;
      for (let i = 0; i < pos.count; i++) {
        const t = Math.floor(i / ring) / (segs - 1), c = curve.getPoint(Math.min(1, t)), rad = 1.0 * (1 - t) + 0.06 * t;
        v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(rad).add(c); pos.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      k.head.add(k.part(g, r));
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
    const s = k.toon([152, 152, 140], { metal: false }), d = k.toon([108, 108, 100], { metal: false });
    const g = new THREE.SphereGeometry(1, 40, 24, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, 0.62 * Math.PI); g.scale(HR[0] * 1.12, HR[1] * 1.42, HR[2] * 1.12);
    k.head.add(k.part(g, k.toon([152, 152, 140], { metal: false, side: true })));
    for (const a of [0.2, 0.7]) {
      const L = Math.PI * 2 - 1.9, ring = new THREE.TorusGeometry(Math.cos(a), 0.02, 6, 48, L);
      ring.rotateX(Math.PI / 2); ring.rotateY(L / 2 - 1.5 * Math.PI); ring.scale(HR[0] * 1.125, 1, HR[2] * 1.125);
      const m = new THREE.Mesh(ring, d); m.position.y = HR[1] * 1.43 * Math.sin(a); k.head.add(m);
    }
    for (const sx of [-1, 1]) {
      const { p, n } = headPt(1.0, sx * 2.3, -0.2);
      k.head.add(spike(k, p.clone().add(V(0, 2.1, 0)), n.clone().add(V(0, 0.8, 0)), 1.25, 3.2, sx < 0 ? d : s, { flat: 0.4 }));
    }
    const led = k.part(k.sphere(0.32, 1, 1, 1, 10), unlit([80, 230, 255]), { outline: false }); led.position.copy(headPt(0.5, 1.75, 0.35).p).multiply(V(1.14, 1.3, 1.14)); k.head.add(led);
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
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(0.22, h + 0.22, 0.22), inkM);
    e.position.set(sx * 6.05 * 1.1 * Math.sin(arc / 2), y, 6.05 * Math.cos(arc / 2)); e.rotation.y = sx * arc / 2; k.head.add(e);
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
/**
 * The Wayfarer frame: one shape for Wayfarers and the colour-lens sunglasses (SolShades, Drywall
 * Missiles). lens(sx) gives each side's lens material, rod the temple arms, bridge the nose piece.
 */
function wayfarerFrame(k, { lens, rod: rodM, bridge, bridgeR = 0.2, shine = unlit([150, 150, 165]), glare = true }) {
  const sh = new THREE.Shape();
    const P = [[-1.45, 0.8], [1.45, 0.8], [1.15, -0.78], [-1.05, -0.82]], rC = 0.32;
    sh.moveTo(P[0][0] + rC, P[0][1]); sh.lineTo(P[1][0] - rC, P[1][1]); sh.quadraticCurveTo(P[1][0], P[1][1], P[1][0] - 0.04, P[1][1] - rC);
    sh.lineTo(P[2][0] + 0.06, P[2][1] + rC); sh.quadraticCurveTo(P[2][0], P[2][1], P[2][0] - rC, P[2][1]); sh.lineTo(P[3][0] + rC, P[3][1]);
    sh.quadraticCurveTo(P[3][0], P[3][1], P[3][0] - 0.06, P[3][1] + rC); sh.lineTo(P[0][0] + 0.04, P[0][1] - rC); sh.quadraticCurveTo(P[0][0], P[0][1], P[0][0] + rC, P[0][1]);
    for (const sx of [-1, 1]) {
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.08, bevelSegments: 2 });
      if (sx < 0) {
        g.scale(-1, 1, 1); // a mirror turns the faces inside out: flip them back
        const ix = g.index; if (ix) for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } else { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) for (const at of Object.values(g.attributes)) { const n = at.itemSize; for (let c = 0; c < n; c++) { const t = at.array[(i + 1) * n + c]; at.array[(i + 1) * n + c] = at.array[(i + 2) * n + c]; at.array[(i + 2) * n + c] = t; } } }
        g.computeVertexNormals();
      }
      const lensM = k.part(g, lens(sx, g)); lensM.position.set(sx * 2.2, 0.95, 5.75); lensM.rotation.y = sx * 0.3; k.head.add(lensM);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.1), shine); gl.position.set(sx * 0.55, -0.05, 0.42); gl.rotation.z = -0.6; if (glare) lensM.add(gl);
      const gl2 = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.6), shine); gl2.position.set(sx * 0.85, -0.2, 0.42); gl2.rotation.z = -0.6; if (glare) lensM.add(gl2);
      k.head.add(rod(k, V(sx * 3.55, 1.5, 5.1), V(sx * 6.0, 1.2, 0.9), 0.15, rodM));
    }
    k.head.add(rod(k, V(-0.85, 1.55, 6.15), V(0.85, 1.55, 6.15), bridgeR, bridge));
}
/** A lens that fades from the nose colour (inner edge) out to the temple colour. */
function gradLens(stops) {
  const map = canvasTex(256, 4, (g, W, H) => { const gr = g.createLinearGradient(0, 0, W, 0); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
  const mat = new THREE.MeshBasicMaterial({ map });
  return (sx, g) => {
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[i * 2] = Math.max(0, Math.min(1, (sx * p.getX(i) + 1.45) / 2.9)); uv[i * 2 + 1] = 0.5; }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return mat;
  };
}
const EYES = {
  Wayfarers(k) {
    const black = k.toon([16, 14, 22], { metal: false });
    wayfarerFrame(k, { lens: () => black, rod: black, bridge: black });
  },
  "Drywall Missiles"(k) {
    wayfarerFrame(k, {
      lens: gradLens([[0, "#b8ff2a"], [0.3, "#ffd21a"], [0.62, "#ff7a1a"], [1, "#ff2a2a"]]),
      bridgeR: 0.36, rod: k.toon([255, 42, 42], { metal: false }), bridge: k.toon([184, 255, 42], { metal: false }),
    });
  },
  SolShades(k) {
    wayfarerFrame(k, {
      lens: gradLens([[0, "#14f195"], [0.3, "#14d6a0"], [0.62, "#5f8cf0"], [1, "#9945ff"]]),
      bridgeR: 0.36, rod: k.toon([153, 69, 255], { metal: false }), bridge: k.toon([20, 241, 149], { metal: false }),
    });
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
      const dir = V(e.sx * 0.05, 0, 1).normalize(), len = 8;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, len, 14, 1, true), unlit([255, 130, 20], { opacity: 0.7, add: true }));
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

/**
 * A Wave 2 1/1's eyes and head shape (spec from monkeToonWave2.js); its fur colours and painted
 * pixels are done in monkeToon.js.
 */
export function applyWave2(k, spec) {
  if (spec.noTuft) for (const t of k.tuft || []) t.visible = false;
  if (spec.eyes) {
    const m = k.toon(spec.eyes.color, { metal: false });
    for (const e of k.eyes) {
      e.eye.visible = e.glint.visible = false;
      const bar = k.part(new THREE.BoxGeometry(1.9, 0.9, 0.5), m);
      bar.position.copy(e.eye.position).add(V(0, 0, 0.05)); bar.rotation.y = e.eye.rotation.y; k.head.add(bar);
    }
  }
}

export function addTraits(k, t) {
  const c = CLOTHING[t.Clothing];
  if (c) { if (t.Clothing !== "Gold Chain") k.belly.visible = false; c(k); }
  HEAD[t.Head]?.(k);
  EYES[t.Eyes]?.(k);
  MOUTH[t.Mouth]?.(k);
}
