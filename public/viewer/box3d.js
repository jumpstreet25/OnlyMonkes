/**
 * Monke KO in cartoon 3D (2026-12-17, owner: "same 3D cartoon changes" as MonkeKart / Monke 3D).
 * The default view; ?view=2d keeps the pixel game. Only the drawing lives here: the same rules
 * (box-sim.js), controls, sounds, HUD and replays run underneath, and each frame box.js hands over
 * the fight state and its 2D poses (foePose / mePose), which this module turns into the scene.
 * - You: your own Saga Monke as the cartoon monke (toonFor.js, your traits), seen from behind, in
 *   boxing gloves in your outfit's colours (box-outfits.js fighterLook).
 * - Him: the opponent's cartoon model (box-toonCast.js), original characters, not Saga Monkes.
 * - The ring is OnlyMonkes blue. Loaded on demand (three.js only downloads with the game).
 */
import * as THREE from "three";
import { buildToonFor, bake } from "/viewer/toonFor.js";
import { buildToonMonke } from "/viewer/monkeToon.js";
import { buildToonFoe, toonKit, ARM } from "/viewer/box-toonCast.js";

const DEG = Math.PI / 180;
const NAVY = 0x0e1a33, INKC = 0x17101f;
const FOE_SCALE = 1.2, ME_SCALE = 0.78, ME_Z = 24;
// A plain brown monke for burned numbers / 1/1s not modelled yet (and before your art is in).
const STAND_IN = { fur: "Brown", furTone: [125, 84, 56], furDark: [96, 62, 40], skin: [238, 204, 168] };

/** Your monke in gloves, its arms ready for reach(). Falls back to the stand-in monke. */
async function buildMe(n, gloveC, lod) {
  const m = (n && (await buildToonFor(n, { lod }).catch(() => null))) || buildToonMonke({ ...STAND_IN, lod });
  const K = toonKit(lod);
  m.gloves = {};
  for (const k of ["L", "R"]) {
    m.hands[k].visible = false;
    const g = K.glove(gloveC); g.position.y = -ARM.fore; m.elbows[k].add(g); m.gloves[k] = g;
  }
  // ~140 parts → a few meshes: each forearm, each upper arm, the head, the rest (the arms move,
  // so they are merged on their own)
  for (const k of ["L", "R"]) { bake(m.elbows[k]); bake(m.arms[k], m.elbows[k]); }
  bake(m.head);
  bake(m.root, [m.head, m.arms.L, m.arms.R]);
  return m;
}

const _d = new THREE.Vector3(), _u = new THREE.Vector3(), _q = new THREE.Vector3(), _w = new THREE.Vector3(), _x = new THREE.Vector3(), _m = new THREE.Matrix4(), _p = new THREE.Vector3();
const _Y = new THREE.Vector3(), _Z = new THREE.Vector3();
/**
 * Two-bone arm: points the shoulder group so its glove lands on target (both in the fighter's
 * root space), the elbow bending toward pole. Arms hang along −y and the elbow bends toward +z
 * (box-toonCast.js / monkeToon.js layout), upper arm ARM.upper, forearm ARM.fore.
 */
export function reach(sh, el, target, pole) {
  const a = ARM.upper, b = ARM.fore;
  _d.copy(target).sub(sh.position);
  const dist = Math.min(a + b - 0.05, Math.max(1.5, _d.length()));
  _d.normalize();
  const cosA = (a * a + dist * dist - b * b) / (2 * a * dist), alpha = Math.acos(Math.max(-1, Math.min(1, cosA)));
  _q.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  _u.copy(_d).multiplyScalar(Math.cos(alpha)).addScaledVector(_q, Math.sin(alpha)); // upper arm
  const elbowP = _p.copy(sh.position).addScaledVector(_u, a);
  const hand = _w.copy(sh.position).addScaledVector(_d, dist); // target pulled in to reach
  _w.copy(hand).sub(elbowP).normalize(); // forearm
  const bend = Math.acos(Math.max(-1, Math.min(1, _u.dot(_w))));
  // shoulder frame: local −y = upper arm, local +z = the way the forearm bends
  _Y.copy(_u).negate();
  _Z.copy(_w).addScaledVector(_u, -_w.dot(_u));
  if (_Z.lengthSq() < 1e-6) _Z.copy(_q);
  _Z.normalize();
  _x.crossVectors(_Y, _Z).normalize();
  _m.makeBasis(_x, _Y, _Z); sh.quaternion.setFromRotationMatrix(_m);
  el.rotation.set(-bend, 0, 0);
}

/** A cartoon impact star (yellow, ink outline), shown where a punch lands. */
function starBurst() {
  const s = new THREE.Shape();
  for (let i = 0; i < 16; i++) { const r = i % 2 ? 1.1 : 2.6, a = (i / 16) * Math.PI * 2; s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r); }
  const geo = new THREE.ShapeGeometry(s);
  const g = new THREE.Group();
  const ink = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: INKC, depthTest: false })); ink.scale.setScalar(1.22); ink.renderOrder = 10;
  const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffd23f, depthTest: false })); fill.renderOrder = 11;
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.8, 12), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false })); core.renderOrder = 12;
  g.add(ink, fill, core); g.visible = false;
  return g;
}

/** The ring: blue canvas, white posts with blue pads, white and blue ropes, a crowd in the dark. */
function buildRing(scene) {
  const K = toonKit(0.6);
  const ring = new THREE.Group(); scene.add(ring);
  const cv = document.createElement("canvas"); cv.width = cv.height = 256;
  const g = cv.getContext("2d");
  g.fillStyle = "#6CB4EE"; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "#9fd0f6"; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 70, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 3; g.strokeRect(8, 8, 240, 240);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(64, 64), new THREE.MeshLambertMaterial({ map: tex }));
  floor.rotation.x = -Math.PI / 2; floor.position.z = 6; ring.add(floor);
  const apron = new THREE.Mesh(new THREE.BoxGeometry(66, 4, 66), new THREE.MeshBasicMaterial({ color: 0x1d3f73 })); apron.position.set(0, -2.02, 6); ring.add(apron);
  const postM = K.toon([240, 244, 250]), padM = K.toon([108, 180, 238]);
  for (const [x, z] of [[-31, -26], [31, -26]]) {
    const p = K.part(new THREE.CylinderGeometry(0.9, 0.9, 20, 10), postM); p.position.set(x, 10, z); ring.add(p);
    const pad = K.part(new THREE.BoxGeometry(2.6, 14, 2.6), padM); pad.position.set(x, 11, z); ring.add(pad);
  }
  [[255, 255, 255], [108, 180, 238], [255, 255, 255]].forEach((c, i) => {
    const y = 8 + i * 4.5, m = K.toon(c);
    const back = K.part(new THREE.CylinderGeometry(0.42, 0.42, 62, 8), m); back.rotation.z = Math.PI / 2; back.position.set(0, y, -26); ring.add(back);
    for (const x of [-31, 31]) { const s = K.part(new THREE.CylinderGeometry(0.42, 0.42, 60, 8), m); s.rotation.x = Math.PI / 2; s.position.set(x, y, 4); ring.add(s); }
  });
  // crowd: rows of round heads and shoulders in navy-blue shades
  const crowd = new THREE.Group(); scene.add(crowd);
  const headG = new THREE.SphereGeometry(1.5, 8, 6), bodyG = new THREE.SphereGeometry(2.1, 8, 6); bodyG.scale(1, 0.8, 0.7);
  let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const shades = [0x203a66, 0x274a80, 0x1a2f55, 0x2f5893, 0x22406f];
  const N = 120, heads = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial(), N), bodies = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial(), N);
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const row = i % 5, x = -78 + rnd() * 156, y = 6 + row * 5.2, z = -44 - row * 6;
    o.position.set(x, y + 2.6, z); o.scale.setScalar(0.9 + rnd() * 0.3); o.updateMatrix(); heads.setMatrixAt(i, o.matrix);
    o.position.y = y; o.updateMatrix(); bodies.setMatrixAt(i, o.matrix);
    c.setHex(shades[Math.floor(rnd() * shades.length)]); heads.setColorAt(i, c); bodies.setColorAt(i, c);
  }
  crowd.add(heads, bodies);
  return { crowd };
}

// one renderer per canvas: a new opponent rebuilds the scene, never the WebGL context
const renderers = new WeakMap();
/** The 3D ring. Resolves once both fighters are built. */
export async function createRing3D(canvas, { n, meLook, cast, castId }) {
  let renderer = renderers.get(canvas);
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderers.set(canvas, renderer);
  }
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NAVY);
  scene.fog = new THREE.Fog(NAVY, 70, 130);
  scene.add(new THREE.AmbientLight(0xffffff, 1.35));
  const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(10, 40, 34); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fd0ff, 0.9); rim.position.set(-30, 20, -40); scene.add(rim);
  const { crowd } = buildRing(scene);

  const me = await buildMe(n, meLook?.gloves || [230, 60, 70], 0.6);
  me.root.rotation.y = Math.PI; me.root.position.z = ME_Z; me.root.scale.setScalar(ME_SCALE); scene.add(me.root);
  const foe = buildToonFoe(cast, { id: castId, lod: 0.7 });
  for (const k of ["L", "R"]) { bake(foe.elbows[k]); bake(foe.arms[k], foe.elbows[k]); }
  bake(foe.head); bake(foe.root, [foe.head, foe.arms.L, foe.arms.R]);
  foe.root.scale.setScalar(FOE_SCALE); scene.add(foe.root);
  const headY = foe.head.position.y;
  const star = starBurst(); scene.add(star);
  let starT = 0, wasFlash = false;

  const cam = new THREE.PerspectiveCamera(50, 9 / 16, 0.5, 300);
  const look = new THREE.Vector3(), tmp = new THREE.Vector3(), zAxis = new THREE.Vector3(0, 0, 1), spin = new THREE.Quaternion();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const pole = (sx, y = -1, z = -0.5) => V(sx, y, z).normalize();
  const lerpV = (a, b, k) => a.clone().lerp(b, Math.max(0, Math.min(1, k)));

  function poseFoe(p, down) {
    const r = foe.root;
    if (down) {
      r.position.set(0, 2.2, -6); r.rotation.set(-1.4, 0, 0.12);
      reach(foe.arms.L, foe.elbows.L, V(-6.5, 12, -1), pole(-1)); reach(foe.arms.R, foe.elbows.R, V(6.5, 12, -1), pole(1));
      return;
    }
    r.position.set(p.x * 0.24, -p.y * 0.05 - p.crouch * 0.14, (p.s - 1) * 30);
    r.rotation.set(-(p.s - 1) * 0.35, 0, -p.lean * DEG * 1.3);
    foe.head.position.set(p.hdx * 0.16, headY - p.hdy * 0.12, 0);
    for (const [k, q, sx] of [["L", p.L, -1], ["R", p.R, 1]]) {
      const t = V(q.x * 0.2, 6 - q.y * 0.2 + (q.s - 1.15) * 11, 1.8 + (q.s - 1.15) * 9);
      reach(foe.arms[k], foe.elbows[k], t, pole(sx, -1, -0.4));
    }
  }

  // Your arms by screen side: from behind, the monke's "R" arm (its own left) is on screen left.
  const ARM_OF = { L: "R", R: "L" };
  function poseMe(mp, M, punch, down, won) {
    const r = me.root, kk = punch ? Math.max(0, punch.k) : 0;
    r.position.set(Math.max(-7, Math.min(7, mp.x * 0.24)), -mp.crouch * 0.28 - (down ? 3 : 0), ME_Z - kk * 2.2); // a dodge, or a step aside when he is down
    const twist = punch ? (punch.side === "L" ? -1 : 1) * 0.22 * kk : 0;
    r.rotation.set(down ? 0.35 : kk * 0.08, Math.PI + twist, mp.lean * DEG * 1.5);
    for (const side of ["L", "R"]) {
      const k = ARM_OF[side], sx = k === "L" ? -1 : 1; // root-space x of this arm
      let t = V(sx * 3.3, 14.2, 3.6), pl = pole(sx, -1, -0.2);
      if (M?.act === "block") t = V(sx * 0.9, 16.3, 5.3);
      if (M?.tired && M?.act !== "block") t.y -= 2.2;
      if (punch && punch.side === side) {
        const w = punch.k < 0 ? Math.min(1, -punch.k * 4) : 1, s = Math.max(0, punch.k);
        if (punch.kind === "hook") { t = lerpV(lerpV(t, V(sx * 5.6, 13.6, 1.4), w), V(-sx * 1.4, 15.6, 6.9), s); pl = pole(sx, 0.3, -0.3); }
        else if (punch.kind === "upper") { t = lerpV(lerpV(t, V(sx * 2.2, 8.4, 3.6), w), V(sx * 0.7, 18.6, 5.6), s); pl = pole(sx, -1, 0.3); }
        else t = lerpV(t, V(sx * 0.5, 15.2, 8.6), s);
      }
      if (down) { t = V(sx * 2.6, 6.8, 3.2); pl = pole(sx); }
      if (won) { t = V(sx * 3.0, 23, 1.2); pl = pole(sx, 0.2, -0.6); }
      reach(me.arms[k], me.elbows[k], t, pl);
    }
  }

  /**
   * One frame. foeP / meP: the 2D poses (box.js); M: your fight state; punch: { side, kind, k }
   * (k < 0 winding up, 0–1 out and back).
   */
  function render({ W, H, land, foeP, foeDown, meP, M, punch, meDown, meWon, flashFoe, flashMe, shake, frame }) {
    const k = Math.min(1.75, devicePixelRatio || 1);
    const cw = canvas.clientWidth || W * 2, ch = canvas.clientHeight || H * 2;
    if (canvas.width !== Math.round(cw * k) || canvas.height !== Math.round(ch * k)) renderer.setSize(Math.round(cw * k), Math.round(ch * k), false);
    cam.aspect = cw / ch; cam.fov = land ? 32 : 40; cam.updateProjectionMatrix();

    poseFoe(foeP, foeDown);
    poseMe(meP, M, punch, meDown, meWon);
    for (const m of foe.mats) m.emissive.setScalar(flashFoe ? 0.42 : 0);
    crowd.position.y = Math.floor(frame / 10) % 2 ? 0.35 : 0;

    // camera over your shoulders, a little shake on big hits
    const sx = shake ? (frame % 2 ? 1 : -1) * shake * 0.35 : 0, sy = flashMe ? 0.4 : 0;
    // high enough that his face shows over your head (your monke is smaller, nearer, lower)
    if (land) { cam.position.set(sx, 40 + sy, 76); look.set(0, 14, -2); }
    else { cam.position.set(sx, 37 + sy, 74); look.set(0, 13.5, -2); }
    cam.lookAt(look);

    // impact star on his head when your punch lands
    if (flashFoe && !wasFlash) { starT = 9; foe.head.getWorldPosition(tmp); star.position.copy(tmp).add(V((frame % 7 - 3) * 0.7, 1.5, 6)); }
    wasFlash = flashFoe;
    star.visible = starT > 0;
    if (starT > 0) { star.scale.setScalar(0.7 + (9 - starT) * 0.12); star.quaternion.copy(cam.quaternion).multiply(spin.setFromAxisAngle(zAxis, starT * 0.3)); starT--; }

    renderer.render(scene, cam);
  }
  function dispose() {
    scene.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); } });
  }
  return { render, dispose, canvas };
}

/**
 * Cartoon portraits (head and shoulders, transparent) for the HUD, the VS card and the roster:
 * { me, foes: { [castId]: dataURL } }. One small renderer, made and thrown away here.
 */
export async function portraits({ n, meLook, casts }) {
  const cv = document.createElement("canvas"), S = 192;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(S, S, false); r.outputColorSpace = THREE.SRGBColorSpace; r.setClearColor(0x000000, 0);
  const cam = new THREE.PerspectiveCamera(30, 1, 1, 200);
  const shot = (root, headY) => {
    const sc = new THREE.Scene();
    sc.add(new THREE.AmbientLight(0xffffff, 1.5)); const l = new THREE.DirectionalLight(0xffffff, 2.0); l.position.set(10, 30, 40); sc.add(l);
    root.rotation.y = 0.3; sc.add(root);
    cam.position.set(0, headY + 0.5, 34); cam.lookAt(0, headY - 2.2, 0);
    r.render(sc, cam);
    return cv.toDataURL("image/png");
  };
  const out = { me: null, foes: {} };
  try {
    if (n !== undefined) { const m = await buildMe(n, meLook?.gloves || [230, 60, 70], 0.7); out.me = shot(m.root, 17.5); }
    for (const [id, c] of Object.entries(casts || {})) { const f = buildToonFoe(c, { id, lod: 0.7 }); out.foes[id] = shot(f.root, f.head.position.y); }
  } finally { r.dispose(); r.forceContextLoss?.(); }
  return out;
}
