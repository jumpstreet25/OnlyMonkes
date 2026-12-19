// StuntMonke Banana Bike redesigns (2026-12-19, Ash): three upgraded looks that keep the banana style.
// Same rules as every ride in stunt-rides.js: rear wheel middle at x 0, front at x WB, wheels touch y 0, and the
// builder returns { g, rear, front, r, seat, crank? } with the handlebars in a group named "bars".
//   peelRocket    one smooth banana-shaped body, a brown stem for a tail light and a dark banana tip at the nose
//   bananaCafe    café racer: steel trellis frame, banana fuel tank, wire wheels, gold rims
//   bananaBrawler tough enduro: banana-curved high front fender, fat knobby tyres, skid plate, hand guards
import * as THREE from "three";
import { R, WB, V, tube, curveTube, box, slab, std } from "/viewer/stunt-parts.js";
import { MAT, wheels, mxBars, invertedFork, SIT_SEAT } from "/viewer/stunt-rides.js";

const phys = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.34, metalness: 0.04, clearcoat: 1, clearcoatRoughness: 0.12, ...o });
const glowY = (m) => { m.emissive.copy(m.color).multiplyScalar(0.38); return m; };   // the game's lights are flat, so the peel glows a little to stay banana yellow
const PEEL = glowY(phys(0xffd21f)), PEEL_DEEP = glowY(phys(0xf2b705)), STEM = std(0x5a3a14, 0, 0.7), TIP = std(0x25190d, 0.1, 0.6);
const STEEL = std(0x15171c, 0.7, 0.32), CHROME = std(0xdfe3ea, 1, 0.12), GOLD = std(0xe2b03a, 0.95, 0.22), CREAM = phys(0xfff0b8, { roughness: 0.5 });

/** A tapered five-ridged tube along a side-view curve: the banana. rFn(t) is the radius from 0 (tail) to 1 (nose). */
function banana(points, rFn, mat, { zs = 0.9, n = 72, m = 40, ridge = 0.06 } = {}) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y]) => V(x, y, 0))), pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), tg = curve.getTangent(t), nx = -tg.y, ny = tg.x, r = rFn(t);
    for (let j = 0; j < m; j++) { const a = (j / m) * Math.PI * 2, k = 1 + ridge * Math.cos(5 * a); pos.push(c.x + nx * Math.cos(a) * r * k, c.y + ny * Math.cos(a) * r * k, Math.sin(a) * r * k * zs); }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m), c = (i + 1) * m + j, d = (i + 1) * m + ((j + 1) % m); idx.push(a, b, c, b, d, c); }
  for (const [ring, flip, p] of [[0, 1, curve.getPoint(0)], [n, 0, curve.getPoint(1)]]) {   // close both ends
    const ci = pos.length / 3; pos.push(p.x, p.y, 0);
    for (let j = 0; j < m; j++) { const a = ring * m + j, b = ring * m + ((j + 1) % m); flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
/** Banana profile: round blunt ends, fullest a little past the middle. */
const prof = (full, a = 0.5) => (t) => full * (0.16 + 0.84 * Math.pow(Math.sin(Math.PI * (0.03 + 0.94 * t)), a));
const ball = (r, mat, x, y, z = 0) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), mat); m.position.set(x, y, z); return m; };
const disc = (r, h, mat, x, y, z = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), mat); m.rotation.z = Math.PI / 2; m.position.set(x, y, z); return m; };
const stripe = (pts, r, mat) => curveTube(pts.map(([x, y, z]) => V(x, y, z)), r, mat, 40);

// ── A: Peel Rocket ──
export function peelRocket() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast6", stripe: true, tyre: 1.3, disc: false, rimMat: std(0x20232a, 0.8, 0.3) });
  const spine = [-6.2, -2.4, 1.4, 5.2, 9, 13, 16.6, 19.2].map((x) => [x, 9.2 + 0.046 * (x - 6.6) ** 2]);   // one smooth banana crescent
  g.add(banana(spine, prof(3.2, 0.5), PEEL, { zs: 0.95 }));                                   // the banana body
  g.add(banana(spine.map(([x, y]) => [x, y + 0.2]), (t) => prof(3.2, 0.5)(t) * 0.5, PEEL_DEEP, { zs: 1.3, ridge: 0 }));   // darker ridge line down the middle
  g.add(tube(V(-5.9, 16.2), V(-8.4, 18.6), 0.95, STEM)); g.add(box(1.8, 1.3, 2.2, STEM).translateX(-9.1).translateY(19.2));          // stem
  const tl = box(0.5, 0.5, 2.2, MAT.tail); tl.position.set(-10, 19.2, 0); g.add(tl);
  g.add(ball(1.25, TIP, 19.5, 16.3));                                                           // the dark banana tip, front
  g.add(slab([[-3, 13.9], [10.8, 13.9], [12.2, 14.7], [11.4, 15.3], [-2.8, 15.3], [-3.8, 14.6]], 3.4, MAT.seat));          // seat
  g.add(slab([[-2.8, 13.75], [11, 13.75], [11.2, 14], [-3, 14]], 3.6, PEEL));                  // yellow piping
  for (const z of [-2.3, 2.3]) g.add(tube(V(9, 8.6, z), V(0, R, z), 0.55, STEEL));              // swing arm
  for (const z of [-2.5, 2.5]) { g.add(tube(V(1.6, 12.4, z), V(5.2, 8.6, z), 0.7, MAT.accent)); g.add(tube(V(1.6, 12.4, z), V(3.4, 10.5, z), 0.95, GOLD)); }   // rear shocks
  invertedFork(g, V(17.6, 19.2), STEEL, CHROME, 0.85);
  g.add(banana([[15.6, 13.4], [19, 14.6], [23.4, 14], [26.8, 11.4]], prof(1.15, 0.6), PEEL, { zs: 2.4 })); g.add(ball(1.0, TIP, 27, 11.2));                  // banana-curved front fender
  g.add(disc(1.45, 0.5, MAT.light, 21.3, 19.3)); g.add(disc(1.9, 0.35, TIP, 20.9, 19.3));       // headlight in a dark ring
  mxBars(g, 0.8, STEEL);
  const crank = new THREE.Group(); crank.position.set(10.8, 6.4, 0); g.add(crank);
  for (const s of [-1, 1]) { const arm = box(0.5, 3, 0.4, MAT.metal); arm.position.set(0, s * 1.4, s * 2.6); crank.add(arm); const ped = box(1.8, 0.4, 1.4, STEEL); ped.position.set(0, s * 2.8, s * 3.2); crank.add(ped); }
  return { g, rear, front, r: R, seat: SIT_SEAT, crank };
}

// ── B: Banana Café ──
export function bananaCafe() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "wire", knobs: 0, tyre: 1.15, rimMat: GOLD, disc: false });
  const tank = [[7.6, 14.7], [11.2, 15.4], [14.8, 16.2], [17.4, 18.4]];
  g.add(banana(tank, prof(2.4, 0.6), PEEL, { zs: 1.15 }));                                      // banana fuel tank
  g.add(banana([[-6.6, 16.6], [-3.6, 15.2], [0.6, 14.9], [4.2, 14.6]], prof(1.7, 0.6), PEEL, { zs: 1.4 }));                    // banana tail cowl
  g.add(tube(V(-6.4, 16.7), V(-8.2, 18), 0.8, STEM)); g.add(ball(1.1, TIP, -8.6, 18.3));
  g.add(slab([[-2.2, 13.4], [8.4, 13.4], [9.4, 14.3], [8.4, 14.7], [-2.6, 14.7], [-3.4, 14]], 3, MAT.seat));                      // seat
  for (const z of [-2, 2]) {                                                                // steel trellis
    g.add(tube(V(17, 16.4, z), V(9.2, 13.4, z), 0.5, STEEL)); g.add(tube(V(17, 16.4, z), V(11.6, 7.4, z), 0.55, STEEL));
    g.add(tube(V(9.2, 13.4, z), V(11.6, 7.4, z), 0.45, STEEL)); g.add(tube(V(9.2, 13.4, z), V(1.2, 12.6, z), 0.5, STEEL));
    g.add(tube(V(11.6, 7.4, z), V(0, R, z * 1.1), 0.5, STEEL)); g.add(tube(V(1.2, 12.6, z), V(0, R, z * 1.1), 0.4, STEEL));
  }
  g.add(banana([[9.4, 12.6], [12.6, 10.4], [12.2, 6.8]], prof(2.7, 0.55), PEEL, { zs: 1.35 })); g.add(ball(0.9, TIP, 12.2, 6.3));   // the battery is a banana
  g.add(disc(1.5, 0.6, GOLD, 10.8, 8.4, 0));
  invertedFork(g, V(17.2, 17.2), CHROME, CHROME, 0.7);
  g.add(slab([[17.6, 12.6], [20.6, 11.2], [24.6, 11.6], [24.4, 12.4], [21, 12.2], [18.2, 13.4]], 3.1, PEEL));                      // short fender
  g.add(ball(1.9, CHROME, 20.4, 17.6)); g.add(disc(1.55, 0.5, MAT.light, 21.9, 17.6)); g.add(disc(1.9, 0.3, TIP, 21.5, 17.6));
  mxBars(g, -0.4, CHROME);
  return { g, rear, front, r: R, seat: SIT_SEAT };
}

// ── C: Banana Brawler ──
export function bananaBrawler() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast5", tyre: 1.7, knobs: 26, knobSize: 0.9, rimMat: std(0x20232a, 0.8, 0.3), stripe: true, disc: false });
  g.add(banana([[-7, 17.6], [-3.6, 15.6], [1.2, 14.4], [6, 14.2], [11.6, 15], [15.6, 16.4]], prof(2.2, 0.6), PEEL, { zs: 1.2 }));     // banana seat + tank in one
  g.add(tube(V(-6.8, 17.6), V(-9, 19.4), 0.9, STEM)); g.add(box(2, 1.5, 2.4, STEM).translateX(-9.6).translateY(20)); const tl = box(0.5, 0.6, 2.2, MAT.tail); tl.position.set(-10.1, 20, 0); g.add(tl);
  g.add(slab([[-2, 15.4], [9.6, 15.4], [10.6, 16.2], [9.6, 16.6], [-2.4, 16.6], [-3, 16]], 2.8, MAT.seat));
  g.add(slab([[5.2, 5.4], [11.6, 5.4], [15.6, 9], [14.4, 11.4], [8.6, 11.4], [4.6, 8.4]], 3.6, STEEL));                           // frame / motor block
  g.add(slab([[7.6, 6.6], [11, 6.6], [13.4, 9], [8.8, 9.4]], 3.9, PEEL_DEEP));                                                   // skid plate, banana yellow
  g.add(slab([[4.4, 5], [11.8, 5], [12.2, 5.8], [4.6, 6]], 4.2, MAT.metal));
  for (const z of [-2.6, 2.6]) g.add(tube(V(9, 7.6, z), V(0, R, z), 0.7, STEEL));
  g.add(tube(V(3, 14.2, 0), V(4.6, 8.4, 0), 0.9, MAT.accent));
  invertedFork(g, V(17.2, 18.8), PEEL, CHROME, 1.05);
  g.add(banana([[14.6, 13.2], [17.8, 14.4], [22.4, 14.2], [26.4, 11.6]], (t) => prof(1.25, 0.6)(t), PEEL, { zs: 2.3 }));   // the high banana fender
  g.add(ball(1.15, TIP, 26.6, 11.3));
  g.add(banana([[16.4, 15.4], [18, 18], [19.4, 21]], prof(1.7, 0.6), PEEL, { zs: 1.7 }));                                          // banana-shaped front cowl
  g.add(disc(1.7, 0.5, MAT.light, 20.2, 19.6, 0)); g.add(disc(2.1, 0.3, TIP, 19.8, 19.6));
  mxBars(g, 1, STEEL);
  const bars = g.getObjectByName("bars"); for (const s of [-1, 1]) bars.add(slab([[14, 21], [15.6, 22.8], [16.6, 22.4], [15.2, 20.6]], 0.5, PEEL, s * 5.2));   // hand guards
  const crank = new THREE.Group(); crank.position.set(10.4, 7, 0); g.add(crank);
  for (const s of [-1, 1]) { const arm = box(0.5, 3, 0.4, MAT.metal); arm.position.set(0, s * 1.4, s * 2.6); crank.add(arm); const ped = box(1.8, 0.4, 1.4, STEEL); ped.position.set(0, s * 2.8, s * 3.2); crank.add(ped); }
  return { g, rear, front, r: R, seat: V(6.6, 15.4), crank };
}
/** The Big Banana (Inferno ride) is the Banana Café look. Its peel is always banana yellow: the shop paints only recolour the starter bike. */
export function bigBanana() {
  const r = bananaCafe(), fixed = new Map([[PEEL, glowY(phys(0xffd21f))], [PEEL_DEEP, glowY(phys(0xf2b705))]]);
  r.g.traverse((o) => { if (o.isMesh && fixed.has(o.material)) o.material = fixed.get(o.material); });
  return r;
}
export const VARIANTS = { peelRocket, bananaCafe, bananaBrawler, bigBanana };
/** The shop paints recolour the banana parts: the accent colour (or the frame colour when the accent is dark, like Golden Monke). */
export function paintBanana(p) {
  const c = p.accent === 0x1c1e24 ? p.frame : p.accent;
  PEEL.color.setHex(c); PEEL_DEEP.color.setHex(c).multiplyScalar(0.9); glowY(PEEL); glowY(PEEL_DEEP);
}
