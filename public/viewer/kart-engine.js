// MonkeKart logo engine (2026-12-17, owner: "the engine block/shape would be the 3d logo").
// The engine behind the seat is the Saga Monkes mark built in 3D: the block is the logo's blocky face
// silhouette (two brow lobes with the notch, face, chin) extruded, with a glowing face panel on the back
// that the chase camera sees all race, and the ear as its own small glowing block on the left. On top a
// finned V-twin rises out of the two brow lobes and an air filter sits in the notch; two chrome pipes
// run back to the exhausts the boost flames come out of. Shape redrawn from the logo's block grid (our
// own geometry, no Saga Monkes file). Kart space: x forward, y up, z to the driver's right.
import * as THREE from "three";

const U = 0.38;                          // one logo block
const DEPTH = 1.05;                      // block thickness (front to back)
const BACK_X = -3.85;                    // the glowing face sits here, just ahead of the rear bumper
const BASE_Y = 1.0;                      // chin bottom, on the floor tray
const Z0 = -2 * U;                       // logo x = 0 lands here (the ear's gap and bar take x -2…-1)
export const EXHAUST = [{ x: -4.02, y: 1.38, z: -1.72 }, { x: -4.02, y: 1.38, z: 1.72 }];

// The face, as an outline on the logo's block grid (y up), clockwise from the top-left corner.
const FACE = [[0, 5], [2, 5], [2, 4], [4, 4], [4, 5], [6, 5], [6, 1], [5, 1], [5, 0], [1, 0], [1, 1], [0, 1]];
const EAR = [[-2, 4], [-1, 4], [-1, 2], [-2, 2]];

/** Moves every corner of a clockwise right-angled outline d blocks inwards. */
function inset(pts, d) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const n1 = [Math.sign(e1[1]), -Math.sign(e1[0])], n2 = [Math.sign(e2[1]), -Math.sign(e2[0])];
    return [p[0] + d * (n1[0] + n2[0]), p[1] + d * (n1[1] + n2[1])];
  });
}
const shape = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, y], i) => (i ? s.lineTo(x * U, y * U) : s.moveTo(x * U, y * U))); s.closePath(); return s; };
/** Extrudes a logo outline backwards: the outline's front face looks at the chase camera (−x). */
function slab(pts, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shape(pts), { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 4 });
  g.rotateY(-Math.PI / 2);               // extrusion +z → −x, outline x → kart +z
  return g;
}

const INK = new THREE.MeshBasicMaterial({ color: 0x071226, side: THREE.BackSide });
/** A mesh with an ink outline (inverted hull), like the cartoon monkes. */
function inked(geo, mat, w = 0.07) {
  const m = new THREE.Mesh(geo, mat);
  geo.computeBoundingBox();
  const s = new THREE.Vector3(), c = new THREE.Vector3(); geo.boundingBox.getSize(s); geo.boundingBox.getCenter(c);
  const ink = new THREE.Mesh(geo, INK);
  ink.scale.set(1 + (2 * w) / Math.max(s.x, 0.2), 1 + (2 * w) / Math.max(s.y, 0.2), 1 + (2 * w) / Math.max(s.z, 0.2));
  ink.position.copy(c).multiply(new THREE.Vector3(1 - ink.scale.x, 1 - ink.scale.y, 1 - ink.scale.z));
  m.add(ink);
  return m;
}

/**
 * gloss(colour, shininess, reflectivity) and mat(colour) are the kart's own material makers, so the
 * engine shines like the rest of the kart. glow: the engine light colour (OnlyMonkes blue stock).
 * Returns { root, update(dt, { speed, drift, boost }) }.
 */
export function buildLogoEngine({ gloss, mat, glow = 0x6cb4ee, lod = 1 } = {}) {
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const seg = (n, min = 6) => Math.max(min, Math.round(n * lod));
  const metal = gloss(0x232a3a, 40, 0.05), chrome = gloss(0xe6ebf2, 140, 0.55), dark = mat(0x14161c), black = mat(0x0b0c10);
  const rim = new THREE.MeshBasicMaterial({ color: glow }), face = new THREE.MeshBasicMaterial({ color: 0xeaf6ff }), fins = new THREE.MeshBasicMaterial({ color: glow });
  const add = (o, x = 0, y = 0, z = 0) => { o.position.set(x, y, z); body.add(o); return o; };

  // the block: the logo face, with a dark frame, a blue glowing rim and the white glowing face panel
  add(inked(slab(FACE, DEPTH, 0.07), metal), BACK_X + DEPTH, BASE_Y, Z0);
  add(new THREE.Mesh(slab(inset(FACE, 0.3), 0.06, 0), rim), BACK_X - 0.05, BASE_Y, Z0);
  add(new THREE.Mesh(slab(inset(FACE, 0.48), 0.06, 0), face), BACK_X - 0.09, BASE_Y, Z0);
  // the ear: its own small block on the left, same frame + glow
  add(inked(slab(EAR, DEPTH * 0.7, 0.05), metal), BACK_X + DEPTH * 0.7, BASE_Y, Z0);
  add(new THREE.Mesh(slab(inset(EAR, 0.18), 0.06, 0), rim), BACK_X - 0.03, BASE_Y, Z0);
  add(new THREE.Mesh(slab(inset(EAR, 0.3), 0.06, 0), face), BACK_X - 0.07, BASE_Y, Z0);
  // bolts round the frame
  const bolt = new THREE.CylinderGeometry(0.06, 0.06, 0.1, 6); bolt.rotateZ(Math.PI / 2);
  for (const [lx, ly] of [[0.16, 4.84], [5.84, 4.84], [0.16, 1.16], [5.84, 1.16], [1.16, 0.16], [4.84, 0.16], [2.6, 3.84], [3.4, 3.84]]) add(new THREE.Mesh(bolt, chrome), BACK_X - 0.1, BASE_Y + ly * U, Z0 + lx * U);

  // V-twin: a finned cylinder out of each brow lobe, leaning outwards, glowing between the fins
  const cylX = BACK_X + DEPTH * 0.5, topY = BASE_Y + 5 * U;
  const cylinders = [];
  for (const [lx, lean] of [[1, -0.5], [5, 0.5]]) {
    const c = new THREE.Group(); c.position.set(cylX, topY - 0.12, Z0 + lx * U); c.rotation.x = lean; body.add(c);
    const put = (o, y) => { o.position.y = y; c.add(o); return o; };
    put(inked(new THREE.CylinderGeometry(0.36, 0.42, 1.05, seg(14)), dark, 0.05), 0.5);
    for (let i = 0; i < 4; i++) {
      put(inked(new THREE.CylinderGeometry(0.64, 0.64, 0.11, seg(18)), metal, 0.03), 0.24 + i * 0.21);
      put(new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.1, seg(18)), fins), 0.345 + i * 0.21);
    }
    put(inked(new THREE.CylinderGeometry(0.68, 0.68, 0.22, seg(18)), chrome, 0.05), 1.12);
    cylinders.push(c);
  }
  // air filter in the notch: chrome stem, black pleated drum, chrome lids
  const fz = Z0 + 3 * U, fy = BASE_Y + 4 * U;
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.42, seg(12)), chrome), cylX, fy + 0.2, fz);
  const drum = new THREE.CylinderGeometry(0.42, 0.42, 0.42, seg(24, 12));
  { // pleats: push every other column of vertices in
    const p = drum.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), r = Math.hypot(p.getX(i), p.getZ(i)); if (r > 0.3) { const k = 1 - 0.07 * (Math.cos(a * seg(24, 12)) > 0 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
    drum.computeVertexNormals();
  }
  add(inked(drum, black, 0.05), cylX, fy + 0.62, fz);
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.08, seg(20)), chrome), cylX, fy + 0.4, fz);
  add(inked(new THREE.CylinderGeometry(0.47, 0.47, 0.1, seg(20)), chrome, 0.04), cylX, fy + 0.86, fz);

  // exhaust: a chrome pipe from each side of the block, down and back to the tail pipes
  const pipe = (pts) => add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg(20), 0.15, seg(8), false), chrome));
  for (const [e, side, edge] of [[EXHAUST[0], -1, Z0], [EXHAUST[1], 1, Z0 + 6 * U]])
    pipe([[cylX + 0.15, BASE_Y + 1.5 * U, edge - side * 0.1], [cylX - 0.05, BASE_Y + 1.35 * U, edge + side * 0.32], [BACK_X + 0.2, BASE_Y + 0.42, e.z], [e.x + 0.12, e.y, e.z]]);
  const tip = new THREE.CylinderGeometry(0.21, 0.19, 0.3, seg(12)); tip.rotateZ(Math.PI / 2);
  for (const e of EXHAUST) add(inked(tip, chrome, 0.04), e.x + 0.12, e.y, e.z);

  // ── life: shakes at idle, settles into a buzz with speed; the face and fins glow with the revs,
  //    brighten while a drift charges, flash white on a boost ──
  const base = new THREE.Color(glow), dim = base.clone().multiplyScalar(0.55), hot = new THREE.Color(0xffffff), tmp = new THREE.Color();
  const faceBase = new THREE.Color(0xeaf6ff), faceDim = new THREE.Color(0xa9cbe8);
  let t = 0, charge = 0;
  function update(dt, { speed = 0, drift = 0, boost = 0 } = {}) {
    t += dt;
    const k = Math.min(1, Math.max(0, speed));
    charge += ((drift > 0 ? Math.min(1, drift) : 0) - charge) * Math.min(1, dt * 6);
    const amp = 0.035 * (1 - k) + 0.012 + (boost > 0 ? 0.02 : 0), hz = 11 + k * 16;
    body.position.y = Math.sin(t * hz * 6.283) * amp;
    for (let i = 0; i < cylinders.length; i++) cylinders[i].scale.y = 1 + Math.sin(t * hz * 6.283 + i * Math.PI) * amp * 0.9;
    const lit = Math.min(1, 0.35 + k * 0.45 + charge * 0.5);
    tmp.copy(dim).lerp(base, lit); if (boost > 0) tmp.lerp(hot, 0.55 + Math.random() * 0.25); else if (charge > 0.05) tmp.lerp(hot, charge * 0.35 * (0.7 + 0.3 * Math.sin(t * 22)));
    rim.color.copy(tmp); fins.color.copy(tmp);
    face.color.copy(faceDim).lerp(faceBase, boost > 0 ? 1 : 0.55 + lit * 0.45);
  }
  update(0);
  return { root, update };
}
