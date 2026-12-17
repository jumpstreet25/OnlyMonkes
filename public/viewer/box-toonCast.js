/**
 * Monke KO opponents as cartoon 3D characters (2026-12-17, owner: "same 3D cartoon changes" as the
 * monkes). Original characters, not Saga Monkes: the same five as the pixel cast (box-cast.js) and
 * in its colours, modelled in the toon style of monkeToon.js (toon shading, thick ink outline).
 *
 *   const f = buildToonFoe(CAST.rugrat);
 *   scene.add(f.root);   // feet on y = 0, facing +z, about 26 units tall (like the monke)
 *   f.head, f.arms.L/R (shoulder groups), f.elbows.L/R, f.gloves.L/R, f.mats (for the hit flash)
 *
 * Arms are built like the monke's (shoulder at ±3.7, 11; elbow 4.1 down; glove 4 further), so one
 * arm solver (box3d.js reach) poses both fighters.
 */
import * as THREE from "three";

const col = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
let GRAD = null;
function gradient() {
  if (GRAD) return GRAD;
  GRAD = new THREE.DataTexture(new Uint8Array([105, 175, 235, 255]), 4, 1, THREE.RedFormat);
  GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter; GRAD.needsUpdate = true;
  return GRAD;
}
const INK = new THREE.MeshBasicMaterial({ color: 0x17101f, side: THREE.BackSide });
const OUTLINE = 0.26;
export const ARM = { upper: 4.1, fore: 4.0, shoulderX: 3.7, shoulderY: 11 };

/** Toon parts shared by the cast (and the gloves box3d puts on your monke). */
export function toonKit(lod = 1) {
  const mats = [], cache = new Map();
  const toon = (c) => {
    const k = c.join();
    if (!cache.has(k)) { const m = new THREE.MeshToonMaterial({ color: col(c), gradientMap: gradient() }); m.emissive = new THREE.Color(0); cache.set(k, m); mats.push(m); }
    return cache.get(k);
  };
  function part(geo, mat, outline = true) {
    const m = new THREE.Mesh(geo, mat);
    if (outline) {
      geo.computeBoundingBox();
      const s = new THREE.Vector3(), c = new THREE.Vector3(); geo.boundingBox.getSize(s); geo.boundingBox.getCenter(c);
      const ink = new THREE.Mesh(geo, INK);
      ink.scale.set(1 + (2 * OUTLINE) / Math.max(s.x, 0.3), 1 + (2 * OUTLINE) / Math.max(s.y, 0.3), 1 + (2 * OUTLINE) / Math.max(s.z, 0.3));
      ink.position.copy(c).multiply(new THREE.Vector3(1 - ink.scale.x, 1 - ink.scale.y, 1 - ink.scale.z));
      m.add(ink);
    }
    return m;
  }
  const L = Math.max(0.3, Math.min(1, lod)), n = (v, min = 6) => Math.max(min, Math.round(v * L));
  const sphere = (r, sx = 1, sy = 1, sz = 1, seg = 24) => { const g = new THREE.SphereGeometry(r, n(seg, 8), n(Math.round(seg * 0.75))); g.scale(sx, sy, sz); return g; };
  const capsule = (r, len, seg = 14) => new THREE.CapsuleGeometry(r, len, n(5, 3), n(seg, 8));
  const cone = (r, h, seg = 12) => { const g = new THREE.ConeGeometry(r, h, n(seg, 6)); g.translate(0, h / 2, 0); return g; };
  /** A boxing glove (padded ball, thumb, white cuff), its cuff toward +y (the forearm). */
  function glove(c) {
    const g = new THREE.Group();
    g.add(part(sphere(1.95, 1, 1.05, 1.1), toon(c)));
    const thumb = part(sphere(0.75, 1, 1.3, 0.9, 12), toon(mix(c, [0, 0, 0], 0.12))); thumb.position.set(1.4, 0.5, 0.6); g.add(thumb);
    const cuff = part(new THREE.CylinderGeometry(1.25, 1.35, 1.1, n(14, 8)), toon([240, 240, 244])); cuff.position.y = 1.9; g.add(cuff);
    return g;
  }
  return { mats, toon, part, sphere, capsule, cone, glove };
}

/** Eyes: glossy black with a glint, optional white sclera and a lid (half-shut = smug). */
function eyes(K, head, { x, y, z, r = 0.62, white = false, lid = null, look = 0, ry = 0.3 }) {
  for (const sx of [-1, 1]) {
    if (white) { const w = K.part(K.sphere(r * 1.45, 1, 1.1, 0.55, 16), K.toon([255, 255, 255])); w.position.set(sx * x, y, z - 0.15); w.rotation.y = sx * ry; head.add(w); }
    const e = K.part(new THREE.CapsuleGeometry(r, r * 0.8, 4, 12), K.toon([22, 16, 30]), false);
    e.geometry.scale(1.05, 1, 0.55); e.position.set(sx * x + look, y, z + (white ? 0.35 : 0)); e.rotation.y = sx * ry; head.add(e);
    const gl = K.part(K.sphere(r * 0.38, 1, 1, 0.6, 10), K.toon([255, 255, 255]), false); gl.position.set(sx * x + look + 0.28, y + 0.42, z + (white ? 0.75 : 0.35)); head.add(gl);
    if (lid) { const l = K.part(K.sphere(r * 1.6, 1.05, 0.55, 0.6, 14), K.toon(lid)); l.position.set(sx * x, y + r * 0.75, z + 0.25); l.rotation.set(-0.25, sx * ry, sx * -0.18); head.add(l); }
  }
}

const HEADS = {
  rugrat(K, head, c) {
    const G = c.palette.G, g = c.palette.g, Lt = c.palette.L, P = c.palette.P, p = c.palette.p;
    head.add(K.part(K.sphere(4.5, 1.06, 0.98, 1), K.toon(G)));
    const snout = K.part(K.sphere(2.5, 0.95, 0.78, 1.45), K.toon(Lt)); snout.position.set(0, -1.4, 3.7); head.add(snout);
    const nose = K.part(K.sphere(0.72, 1.2, 0.9, 1), K.toon(P)); nose.position.set(0, -0.85, 7.25); head.add(nose);
    for (const sx of [-1, 1]) {
      const t = K.part(new THREE.BoxGeometry(0.55, 0.9, 0.3), K.toon([250, 250, 250])); t.position.set(sx * 0.32, -3.05, 6.0); head.add(t);
      const ear = K.part(K.sphere(2.6, 1, 1, 0.32, 20), K.toon(g)); ear.position.set(sx * 3.7, 3.6, -0.4); ear.rotation.set(0, sx * 0.35, sx * -0.35); head.add(ear);
      const inner = K.part(K.sphere(1.85, 1, 1, 0.25, 16), K.toon(P), false); inner.position.set(sx * 3.85, 3.6, 0.05); inner.rotation.copy(ear.rotation); head.add(inner);
      for (const [dy, a] of [[0, 0.12], [-0.6, -0.12]]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.4, 4), K.toon([40, 34, 48]));
        w.rotation.z = Math.PI / 2 + a * sx; w.position.set(sx * 2.6, -1.3 + dy, 5.4); head.add(w);
      }
    }
    eyes(K, head, { x: 1.75, y: 0.9, z: 3.95, r: 0.58 });
    const brow = K.part(new THREE.BoxGeometry(1.4, 0.35, 0.3), K.toon(p)); brow.position.set(-1.8, 2.0, 4.0); brow.rotation.z = -0.35; head.add(brow);
  },
  hare(K, head, c) {
    const T = c.palette.T, C = c.palette.C, P = c.palette.P, B = c.palette.B;
    head.add(K.part(K.sphere(4.4, 1.0, 1.02, 0.98), K.toon(T)));
    const muzzle = K.part(K.sphere(2.6, 1.2, 0.85, 0.85), K.toon(C)); muzzle.position.set(0, -1.7, 3.5); head.add(muzzle);
    const nose = K.part(K.sphere(0.6, 1.3, 0.85, 0.9), K.toon(P)); nose.position.set(0, -0.9, 5.65); head.add(nose);
    for (const sx of [-1, 1]) {
      const t2 = K.part(new THREE.BoxGeometry(0.6, 1.0, 0.3), K.toon([255, 255, 255])); t2.position.set(sx * 0.34, -3.15, 5.25); head.add(t2);
      // tall ears; his left one has flopped over (nerves)
      const ear = new THREE.Group(); ear.position.set(sx * 1.9, 3.5, -0.4); ear.rotation.set(-0.1, 0, sx * (sx > 0 ? -0.25 : 0.2)); head.add(ear);
      const outer = K.part(K.capsule(1.05, 5.2), K.toon(T)); outer.position.y = 3.3; outer.geometry.scale(1, 1, 0.6); ear.add(outer);
      const inner = K.part(K.capsule(0.6, 4.2), K.toon(P), false); inner.position.set(0, 3.3, 0.45); inner.geometry.scale(1, 1, 0.5); ear.add(inner);
      if (sx < 0) { ear.rotation.z = 1.2; ear.position.y = 3.0; }
    }
    eyes(K, head, { x: 1.7, y: 0.9, z: 3.75, r: 0.5, white: true, look: 0.25 });
    // sweat drop
    const drop = K.part(K.sphere(0.6, 1, 1.25, 0.7, 12), K.toon(B)); drop.position.set(4.3, 2.6, 1.8); head.add(drop);
    const dt = K.part(K.cone(0.45, 0.8, 8), K.toon(B), false); dt.position.set(4.3, 3.15, 1.8); head.add(dt);
    for (const sx of [-1, 1]) { const ch = K.part(K.sphere(0.6, 1.3, 0.7, 0.4, 10), K.toon(mix(T, [236, 150, 170], 0.6)), false); ch.position.set(sx * 3.0, -1.1, 3.55); ch.rotation.y = sx * 0.6; head.add(ch); }
    },
  fox(K, head, c) {
    const O = c.palette.O, o = c.palette.o, W = c.palette.W, Y = c.palette.Y;
    head.add(K.part(K.sphere(4.5, 1.08, 0.95, 1), K.toon(O)));
    for (const sx of [-1, 1]) {
      const cheek = K.part(K.sphere(2.3, 1.1, 0.85, 0.85), K.toon(W)); cheek.position.set(sx * 2.4, -1.8, 2.6); head.add(cheek);
      const ear = K.part(K.cone(1.9, 4.4, 4), K.toon(O)); ear.position.set(sx * 2.9, 3.0, -0.4); ear.rotation.set(-0.15, Math.PI / 4, sx * -0.32); head.add(ear);
      const inner = K.part(K.cone(1.0, 2.8, 4), K.toon(o), false); inner.position.set(sx * 2.85, 3.35, 0.35); inner.rotation.copy(ear.rotation); head.add(inner);
    }
    const snout = K.part(K.sphere(2.0, 0.95, 0.75, 1.6), K.toon(W)); snout.position.set(0, -1.7, 4.0); head.add(snout);
    const top = K.part(K.sphere(1.8, 0.9, 0.6, 1.45), K.toon(O)); top.position.set(0, -0.9, 4.1); head.add(top);
    const nose = K.part(K.sphere(0.62, 1.2, 0.85, 1), K.toon([26, 20, 32])); nose.position.set(0, -1.05, 6.9); head.add(nose);
    eyes(K, head, { x: 1.85, y: 0.85, z: 3.9, r: 0.55, lid: O });
    for (const sx of [-1, 1]) { const iris = K.part(K.sphere(0.2, 1, 1, 0.6, 8), K.toon(Y), false); iris.position.set(sx * 1.85 - 0.18, 0.6, 4.35); head.add(iris); }
    // smirk
    const sm = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.12, 6, 16, 1.6), K.toon([40, 20, 24])); sm.position.set(0.5, -2.6, 5.1); sm.rotation.set(0.25, 0.3, Math.PI + 0.55); head.add(sm);
  },
  bulldog(K, head, c) {
    const T = c.palette.T, b = c.palette.b, W = c.palette.W, Cc = c.palette.C, Y = c.palette.Y;
    head.add(K.part(K.sphere(4.7, 1.18, 0.92, 1), K.toon(T)));
    for (const sx of [-1, 1]) {
      const jowl = K.part(K.sphere(2.3, 1.05, 0.95, 0.9), K.toon(W)); jowl.position.set(sx * 2.0, -2.5, 3.3); head.add(jowl);
      const ear = K.part(K.sphere(1.5, 1, 0.7, 0.4, 14), K.toon(b)); ear.position.set(sx * 4.9, 2.0, 0); ear.rotation.z = sx * -0.6; head.add(ear);
    }
    const jaw = K.part(K.sphere(2.2, 1.25, 0.7, 0.9), K.toon(mix(W, [200, 160, 150], 0.3))); jaw.position.set(0, -3.9, 3.4); head.add(jaw);
    for (const sx of [-1, 1]) { const fang = K.part(K.cone(0.38, 1.0, 8), K.toon([255, 255, 255])); fang.position.set(sx * 1.25, -3.6, 4.85); head.add(fang); }
    const nose = K.part(K.sphere(1.0, 1.35, 0.85, 0.9), K.toon(c.palette.N)); nose.position.set(0, -0.8, 5.25); head.add(nose);
    eyes(K, head, { x: 2.0, y: 0.95, z: 4.1, r: 0.48 });
    for (const sx of [-1, 1]) { const brow = K.part(new THREE.BoxGeometry(1.6, 0.45, 0.4), K.toon(b)); brow.position.set(sx * 2.0, 1.85, 4.15); brow.rotation.z = sx * 0.3; head.add(brow); }
    // flat cap with a yellow badge
    const cap = K.part(new THREE.CylinderGeometry(4.7, 5.1, 1.7, 24), K.toon(Cc)); cap.position.set(0, 3.3, -0.2); cap.scale.set(1.12, 1, 1); head.add(cap);
    const brim = K.part(new THREE.BoxGeometry(6.2, 0.4, 2.6), K.toon(c.palette.c)); brim.position.set(0, 2.55, 4.4); brim.rotation.x = 0.12; head.add(brim);
    const badge = K.part(new THREE.BoxGeometry(1.4, 1.0, 0.3), K.toon(Y)); badge.position.set(0, 3.4, 4.55); head.add(badge);
  },
  puffer(K, head, c) {
    const Y = c.palette.Y, y = c.palette.y, s = c.palette.s, W = c.palette.W, O = c.palette.O;
    head.add(K.part(K.sphere(5.6, 1.05, 1, 1), K.toon(Y)));
    const belly = K.part(K.sphere(4.2, 1.1, 0.75, 0.6), K.toon(W)); belly.position.set(0, -2.2, 3.2); head.add(belly);
    const spike = K.toon(s);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, el = (i % 2 ? 0.25 : -0.15);
      const sp = K.part(K.cone(0.55, 1.6, 6), spike, false);
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el) + 0.25, Math.sin(a) * Math.cos(el) * 0.6 - 0.35).normalize();
      sp.position.copy(dir.clone().multiplyScalar(5.3)); sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); head.add(sp);
    }
    for (const [x, yy] of [[0, 5.7], [-2.6, 5.0], [2.6, 5.0]]) { const sp = K.part(K.cone(0.55, 1.7, 6), spike, false); sp.position.set(x, yy, 0); sp.rotation.z = -x * 0.15; head.add(sp); }
    eyes(K, head, { x: 2.3, y: 1.3, z: 5.0, r: 0.75, white: true, ry: 0.4 });
    const lips = K.part(new THREE.TorusGeometry(0.95, 0.42, 8, 16), K.toon(O)); lips.position.set(0, -1.1, 5.75); lips.scale.set(1.2, 0.8, 1); head.add(lips);
    for (const sx of [-1, 1]) { const fin = K.part(K.sphere(1.7, 0.35, 1, 0.8, 12), K.toon(y)); fin.position.set(sx * 5.8, -0.6, 0.5); fin.rotation.z = sx * 0.4; head.add(fin); }
  },
};

/** One opponent from its box-cast.js entry. */
export function buildToonFoe(c, { lod = 1, id = c.id } = {}) {
  const K = toonKit(lod);
  const fur = c.fur, furD = mix(fur, [0, 0, 0], 0.22), shirt = c.shirt || fur, trim = c.trim || [240, 240, 240];
  const root = new THREE.Group();
  // legs, shoes, trunks with a waistband
  for (const sx of [-1, 1]) {
    const leg = K.part(K.capsule(1.35, 2.0), K.toon(fur)); leg.position.set(sx * 1.85, 3.0, 0); root.add(leg);
    const shoe = K.part(K.sphere(1.6, 1, 0.7, 1.45, 18), K.toon([44, 38, 52])); shoe.position.set(sx * 2.0, 0.9, 0.7); root.add(shoe);
  }
  const trunks = K.part(K.sphere(3.9, 1.12, 0.62, 0.85), K.toon(c.shorts || [60, 60, 200])); trunks.position.y = 5.3; root.add(trunks);
  const band = K.part(new THREE.TorusGeometry(3.7, 0.42, 8, 28), K.toon([236, 236, 244]), false); band.rotation.x = Math.PI / 2; band.scale.set(1.12, 0.85, 1); band.position.y = 6.6; root.add(band);
  // body in the shirt: tank top / hi-vis vest / velvet jacket
  const neck = K.part(K.capsule(1.6, 1.1), K.toon(fur)); neck.position.y = 12.2; root.add(neck);
  const torso = K.part(K.sphere(4.1, 1, 1.12, 0.84), K.toon(shirt)); torso.position.y = 9.4; root.add(torso);
  if (c.vest) for (const y of [8.2, 10.2]) { const st = new THREE.Mesh(new THREE.TorusGeometry(4.0, 0.28, 6, 32), K.toon(trim)); st.rotation.x = Math.PI / 2; st.scale.set(1.02, 0.86, 1); st.position.y = y; root.add(st); }
  if (c.jacket) {
    const shirtFront = K.part(K.cone(1.7, 3.4, 3), K.toon([244, 240, 236]), false); shirtFront.rotation.x = Math.PI; shirtFront.position.set(0, 12.6, 3.35); shirtFront.scale.set(1, 1, 0.3); root.add(shirtFront);
    for (const sx of [-1, 1]) { const lap = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.2, 0.35), K.toon(trim)); lap.position.set(sx * 1.25, 10.9, 3.45); lap.rotation.z = sx * 0.4; root.add(lap); }
    const hem = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.25, 6, 32), K.toon(trim)); hem.rotation.x = Math.PI / 2; hem.position.y = 6.4; hem.scale.set(1.08, 0.86, 1); root.add(hem);
  }
  if (!c.vest && !c.jacket) {
    const neckTrim = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.22, 6, 24, Math.PI), K.toon(trim)); neckTrim.position.set(0, 12.3, 1.9); neckTrim.rotation.set(0.35, 0, Math.PI); root.add(neckTrim);
  }
  if (c.emblem) {
    // the shirt's arrow (down for paper hands, up for the pump), as a raised badge on the chest
    const up = c.emblem[0] === "..W..";
    const ar = K.part(K.cone(1.1, 1.6, 3), K.toon(trim)); ar.scale.set(1, 1, 0.3); ar.position.set(0, up ? 10.3 : 9.0, 3.65); if (!up) ar.rotation.z = Math.PI; root.add(ar);
    const stem = K.part(new THREE.BoxGeometry(0.8, 1.3, 0.3), K.toon(trim), false); stem.position.set(0, up ? 9.2 : 10.1, 3.6); root.add(stem);
  }
  // arms (sleeves for the jacket) and gloves
  const arms = {}, elbows = {}, gloves = {};
  const sleeve = c.jacket ? shirt : fur;
  for (const [k, sx] of [["L", -1], ["R", 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * ARM.shoulderX, ARM.shoulderY, 0); root.add(sh);
    const pad = K.part(K.sphere(1.6, 1, 1, 1, 14), K.toon(shirt)); sh.add(pad);
    const upper = K.part(K.capsule(1.1, 2.6), K.toon(sleeve)); upper.position.y = -2.1; sh.add(upper);
    const el = new THREE.Group(); el.position.y = -ARM.upper; sh.add(el);
    const fore = K.part(K.capsule(1.0, 2.3), K.toon(c.jacket ? shirt : fur)); fore.position.y = -1.8; el.add(fore);
    const gl = K.glove(c.gloves || [210, 58, 58]); gl.position.y = -ARM.fore; el.add(gl);
    if (c.gloveLines) for (const dy of [-0.5, 0.4]) { const ln = new THREE.Mesh(new THREE.TorusGeometry(1.98, 0.07, 4, 24), K.toon([150, 150, 160])); ln.rotation.x = Math.PI / 2; ln.position.y = dy; gl.add(ln); }
    arms[k] = sh; elbows[k] = el; gloves[k] = gl;
  }
  const head = new THREE.Group(); head.position.y = id === "puffer" ? 17.0 : 17.3; root.add(head);
  (HEADS[id] || HEADS.rugrat)(K, head, c);
  // tails
  const tailM = K.toon(c.tail || furD);
  if (c.tailKind === "rat") {
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 5.5, -3), new THREE.Vector3(1.5, 3.5, -6), new THREE.Vector3(4.5, 2.5, -7), new THREE.Vector3(6.5, 5.5, -6.5), new THREE.Vector3(6, 9, -5.5)]);
    root.add(K.part(new THREE.TubeGeometry(curve, 40, 0.42, 8, false), tailM));
  } else if (c.tailKind === "fox") {
    const t = new THREE.Group(); t.position.set(1.5, 5.5, -3); t.rotation.set(-0.7, 0, -0.9); root.add(t);
    const big = K.part(K.sphere(2.2, 1, 2.3, 1), tailM); big.position.y = 4.2; t.add(big);
    const tip = K.part(K.sphere(1.5, 1, 1.4, 1), K.toon(c.tailTip || [248, 244, 236])); tip.position.y = 8.6; t.add(tip);
  } else if (c.tailKind === "puff") {
    const p = K.part(K.sphere(1.6), tailM); p.position.set(0, 5.6, -3.8); root.add(p);
  } else if (c.tailKind === "fin") {
    const fin = K.part(K.cone(2.2, 3.4, 4), tailM); fin.position.set(0, 6.0, -3.5); fin.rotation.x = -Math.PI / 2 - 0.3; fin.scale.set(1, 1, 0.35); root.add(fin);
  }
  return { root, head, arms, elbows, gloves, mats: K.mats, kit: K };
}
