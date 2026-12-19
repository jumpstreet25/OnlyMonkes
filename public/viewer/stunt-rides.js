// StuntMonke rides (2026-12-16, Ashman): the 3D models for every ride in the Monke Shop. Speeds and
// prices are in stunt-sim.js RIDES. Every e-bike looks different: the Banana Bike and City Monke
// are Tuttio-style (e-moto, step-through e-moped), the Jungle Hopper / Storm Kong / Ultra Ape are
// light / big / supermoto electric dirt bikes in the Sur-Ron family, the Kong Kick is a dual-motor
// off-road e-scooter (KuKirin-style) and the Banana Board an electric skateboard. No brand marks.
//
// Every model puts its back wheel's middle at x 0 and its front wheel's at x WB, wheels touching
// y 0 (the riding rules' contact points). It returns { g, rear, front, r: wheel radius, seat: where
// the rider's hips go, stand: "scooter" | "board" | null, grips? }.
import * as THREE from "three";
import { R, WB, V, lam, std, tube, curveTube, box, slab, lerp, canvasTex } from "/viewer/stunt-parts.js";
import { bananaBrawler, bigBanana, paintBanana } from "/viewer/stunt-banana-variants.js";

export const PAINTS = {
  banana: { name: "Banana", frame: 0x1c1e24, accent: 0xffd23f, price: 0 },
  red: { name: "Lava Red", frame: 0xf2f2f2, accent: 0xe63946, price: 300 },
  blue: { name: "Ocean Blue", frame: 0x1c1e24, accent: 0x2f8cff, price: 300 },
  pink: { name: "Bubblegum", frame: 0xe91671, accent: 0xffd23f, price: 300 },
  green: { name: "Jungle", frame: 0x24301f, accent: 0x7dff4a, price: 500 },
  gold: { name: "Golden Monke", frame: 0xb8901f, accent: 0x1c1e24, price: 2000 },
};
export const MAT = {
  frame: std(0x1c1e24, 0.35, 0.4), accent: std(0xffd23f, 0.2, 0.35), metal: std(0xc9ced6, 0.9, 0.25), dark: std(0x2a2d34, 0.5, 0.45),
  tire: lam(0x17171c), tread: lam(0x2b2b33), rim: std(0x24262c, 0.6, 0.35), seat: std(0x15161a, 0, 0.8), gold: std(0xd9a425, 0.8, 0.3),
  grip: lam(0x26222e), white: lam(0xf4f4f0), wood: lam(0xc9935a),
  light: new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), tail: new THREE.MeshBasicMaterial({ color: 0xff3344 }),
  glow: new THREE.MeshBasicMaterial({ color: 0xffd23f }), cyan: new THREE.MeshBasicMaterial({ color: 0x9ff3ff }),
};
export function setPaint(id) {
  const p = PAINTS[id] || PAINTS.banana;
  MAT.frame.color.setHex(p.frame); MAT.accent.color.setHex(p.accent); MAT.glow.color.setHex(p.accent === 0x1c1e24 ? 0xffe08a : p.accent); paintBanana(p);
}

/** A wheel. o: { r, tyre (thickness), knobs (count, 0 = street), spokes: "cast6" | "cast5" | "wire", motor, disc, stripe } */
function wheel(o = {}) {
  const r = o.r ?? R, ty = o.tyre ?? 1.25, g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TorusGeometry(r - ty, ty, 12, 40), MAT.tire));
  const kn = o.knobs ?? 22;
  for (let i = 0; i < kn; i++) {
    const k = box(o.knobSize ?? 0.7, 0.5, ty * 2.15, MAT.tread), t = (i / kn) * Math.PI * 2;
    k.position.set(Math.cos(t) * (r - 0.05), Math.sin(t) * (r - 0.05), 0); k.rotation.z = t; g.add(k);
  }
  const rr = r - ty * 2.05;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.3, 8, 36), o.rimMat ?? MAT.rim); rim.scale.z = 3; g.add(rim);
  if (o.stripe) { const st = new THREE.Mesh(new THREE.TorusGeometry(rr + 0.25, 0.12, 6, 36), MAT.glow); st.position.z = ty * 0.9; g.add(st); }
  if (o.spokes === "wire") {
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2, z = i % 2 ? 0.5 : -0.5; g.add(tube(V(0, 0, z * 1.6), V(Math.cos(t) * rr, Math.sin(t) * rr, z * 0.3), 0.07, MAT.metal)); }
  } else {
    const n = o.spokes === "cast5" ? 5 : 6, sm = o.spokeMat ?? MAT.rim;
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; const s = box(o.spokes === "cast5" ? 0.8 : 0.5, rr, 0.6, sm); s.position.set(Math.cos(t) * rr / 2, Math.sin(t) * rr / 2, 0); s.rotation.z = t + Math.PI / 2; g.add(s); }
  }
  if (o.disc !== false) { const d = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(2.3, rr * 0.75), Math.min(2.3, rr * 0.75), 0.15, 24), MAT.metal); d.rotation.x = Math.PI / 2; d.position.z = ty + 0.3; g.add(d); }
  const hr = o.motor ? Math.min(1.9, rr * 0.7) : Math.min(0.8, rr * 0.4);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(hr, hr, ty * 2, 18), o.motor ? MAT.dark : MAT.metal); hub.rotation.x = Math.PI / 2; g.add(hub);
  if (o.motor) { const ring = new THREE.Mesh(new THREE.TorusGeometry(hr, 0.18, 6, 24), MAT.glow); ring.position.z = ty + 0.05; g.add(ring); }
  return g;
}
function wheels(g, o, r = o.r ?? R) {
  const rear = wheel({ ...o, motor: o.motor ?? true }); rear.position.set(0, r, 0); g.add(rear);
  const front = wheel({ ...o, motor: false }); front.position.set(WB, r, 0); g.add(front);
  return { rear, front };
}
/** The handlebars go in their own group so a barspin can turn them round the steering axis at x. */
function barsGroup(g, x) { const b = new THREE.Group(); b.name = "bars"; b.userData.x = x; g.add(b); return b; }
/** Wide bars with grips where the seated monke's hands are; dy lifts them for a taller bike. */
function mxBars(g0, dy = 0, mat = MAT.dark) {
  const g = barsGroup(g0, 16.4);
  for (const s of [-1, 1]) {
    g.add(tube(V(17, 17.4 + dy * 0.4, s * 1.2), V(16.4, 20.6 + dy, s * 1.4), 0.4, mat));
    g.add(curveTube([V(16.4, 20.6 + dy, s * 0.2), V(16.2, 21 + dy, s * 2.8), V(15.6, 21.6 + dy, s * 4.8)], 0.36, mat, 16));
    g.add(tube(V(15.6, 21.6 + dy, s * 4.8), V(14, 21.8 + dy, s * 4.8), 0.62, MAT.grip));
  }
  g.add(tube(V(16.3, 21.3 + dy, -2.2), V(16.3, 21.3 + dy, 2.2), 0.3, mat));
}
function invertedFork(g, top, upper = MAT.gold, lower = MAT.metal, fat = 0.85) {
  for (const z of [-2, 2]) {
    const t = V(top.x, top.y, z), mid = V(lerp(top.x, WB, 0.62), lerp(top.y, R, 0.62), z);
    g.add(tube(t, mid, fat, upper)); g.add(tube(mid, V(WB, R, z), fat * 0.58, lower));
  }
  g.add(box(2, 1.1, 5.2, MAT.dark).translateX(top.x).translateY(top.y));
}
function numberPlate(n, bg = "#ffffff") {
  return new THREE.MeshBasicMaterial({ map: canvasTex(64, 48, (x, w, h) => {
    x.fillStyle = bg; x.beginPath(); x.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = "#111"; x.font = "900 30px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(n, w / 2, h / 2 + 2);
  }), transparent: true });
}
const SIT_SEAT = V(6.6, 13.4);

// ── The old Banana Bike (Tuttio ICT-style e-moto). The game now builds the Banana Brawler (stunt-banana-variants.js) for "banana"; this one is kept for reference ──
function banana() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast6" });
  g.add(slab([[8, 5.6], [11.6, 5.2], [17.6, 13.4], [17.2, 16.4], [14.6, 16.6]], 3.4, MAT.frame));
  g.add(slab([[10.2, 7.2], [11.4, 7], [16.2, 13.6], [15.2, 14.4]], 3.6, MAT.accent));
  g.add(slab([[3.4, 12.2], [15.2, 15.2], [15.6, 16.6], [3, 13.8]], 2.4, MAT.frame));
  g.add(slab([[-0.8, 12.6], [3.6, 12.2], [8.6, 6.4], [7, 5.8]], 1.6, MAT.frame));
  for (const z of [-1.7, 1.7]) g.add(tube(V(9.6, 6.6, z), V(0, R, z), 0.7, MAT.dark));
  g.add(tube(V(3.4, 12.4, 0), V(5.4, 7, 0), 0.75, MAT.accent));
  g.add(curveTube([V(3.4, 12.4), V(4.1, 10.6), V(4.7, 8.8)], 0.95, MAT.metal, 12));
  g.add(slab([[-2.6, 13.3], [11, 13.3], [12.2, 14.1], [11.6, 14.6], [-2.2, 14.6], [-3, 14]], 3.6, MAT.seat));
  g.add(slab([[-2.3, 13.15], [11.2, 13.15], [11.4, 13.5], [-2.5, 13.5]], 3.8, MAT.accent));
  g.add(slab([[-5.4, 13.6], [-2.4, 13], [1, 13], [1, 13.4], [-2.2, 13.8], [-5.2, 14.2]], 2.8, MAT.frame));
  for (const z of [1.9, -1.9]) g.add(slab([[-3.4, 14.2], [-1.6, 14.2], [-2.6, 17.4], [-4.4, 17.2]], 0.5, MAT.metal, z));
  const tl = box(0.5, 0.8, 2, MAT.tail); tl.position.set(-5.5, 13.8, 0); g.add(tl);
  invertedFork(g, V(17, 17));
  g.add(slab([[16.6, 12.4], [20.4, 9.8], [26.4, 10.8], [26, 11.8], [20.6, 11.2], [17.2, 13.6]], 2.8, MAT.accent));
  g.add(slab([[17.2, 14.2], [19.6, 14.6], [20.4, 19.4], [18.4, 19.6]], 1.6, MAT.accent));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.4, 18), MAT.light); lamp.rotation.z = Math.PI / 2 - 0.2; lamp.position.set(20.25, 16.6, 0); g.add(lamp);
  mxBars(g);
  const crank = new THREE.Group(); crank.position.set(10.6, 6.8, 0); g.add(crank);
  for (const s of [-1, 1]) { const arm = box(0.5, 3, 0.4, MAT.metal); arm.position.set(0, s * 1.4, s * 2.3); crank.add(arm); const ped = box(1.8, 0.4, 1.4, MAT.dark); ped.position.set(0, s * 2.8, s * 2.9); crank.add(ped); }
  return { g, rear, front, r: R, seat: SIT_SEAT, crank };
}

// ── City Monke: Tuttio-style step-through e-moped (low frame, bench seat, basket, full fenders) ──
function city() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast5", knobs: 0, tyre: 1.35, rimMat: MAT.metal, spokeMat: MAT.metal });
  g.add(curveTube([V(17, 16), V(14.5, 10), V(11.5, 6.2), V(7, 6.4), V(4, 10.5), V(3, 12.6)], 1.35, MAT.frame, 48));   // step-through spine
  g.add(slab([[7.4, 6.6], [13.6, 6.6], [14.4, 7.6], [7, 7.6]], 5, MAT.accent));                                     // floor board
  g.add(slab([[0.4, 9.2], [6.2, 8.4], [5.2, 12.8], [0.6, 12.8]], 3.2, MAT.dark));                                  // battery under the seat
  for (const z of [-1.7, 1.7]) g.add(tube(V(6.6, 7.4, z), V(0, R, z), 0.65, MAT.dark));
  for (const z of [-1.9, 1.9]) g.add(tube(V(-0.6, 12.4, z), V(1.6, 7.4, z), 0.55, MAT.accent));                    // twin shocks
  g.add(slab([[-3.6, 13], [10.4, 13], [11.4, 14.4], [10.6, 15.2], [3.6, 15.2], [2.6, 16.2], [-3.4, 16.2], [-4, 14.6]], 3.8, MAT.seat)); // bench seat with a passenger step
  for (const z of [-1.8, 1.8]) g.add(tube(V(-6, 15.6, z), V(-2.6, 15.6, z), 0.3, MAT.metal));                     // rear rack
  g.add(box(3.6, 0.3, 4, MAT.metal).translateX(-4.3).translateY(15.6));
  const tl = box(0.5, 0.9, 2.4, MAT.tail); tl.position.set(-6.2, 15, 0); g.add(tl);
  // full fenders with mudflaps
  for (const [x, a0, a1] of [[0, 0.15, 0.95], [WB, 0.08, 0.72]]) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(R + 0.7, 0.45, 6, 28, Math.PI * (a1 - a0)), MAT.accent); f.position.set(x, R, 0); f.rotation.z = Math.PI * a0; f.scale.z = 4.2; g.add(f);
  }
  for (const z of [-1.6, 1.6]) g.add(tube(V(17, 17, z), V(WB, R, z), 0.55, MAT.metal));                           // plain fork
  g.add(tube(V(17, 16), V(17, 18.4), 0.6, MAT.frame));
  // swept cruiser bars, round headlight, mirrors, front basket
  const cb = barsGroup(g, 17);
  for (const s of [-1, 1]) {
    cb.add(curveTube([V(17, 18.4, 0), V(16.8, 19.6, s * 2.6), V(15.6, 21.4, s * 4.6), V(14, 21.8, s * 4.8)], 0.34, MAT.metal, 16));
    cb.add(tube(V(15.2, 21.7, s * 4.8), V(13.6, 21.8, s * 4.8), 0.62, MAT.grip));
    cb.add(tube(V(16, 21.6, s * 4.2), V(16.6, 25, s * 5), 0.15, MAT.metal));
    const mir = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.3, 14), MAT.metal); mir.rotation.z = Math.PI / 2; mir.position.set(16.7, 25.4, s * 5.1); cb.add(mir);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 16, 12), MAT.metal); lamp.position.set(18.6, 18.2, 0); g.add(lamp);
  const glass = new THREE.Mesh(new THREE.CircleGeometry(1.2, 16), MAT.light); glass.position.set(20.1, 18.2, 0); glass.rotation.y = Math.PI / 2; g.add(glass);
  const basket = new THREE.Group(); basket.position.set(20.4, 19.6, 0); g.add(basket);
  basket.add(box(5, 0.3, 5, MAT.wood).translateY(-2));
  for (const [x, z, w, d] of [[2.5, 0, 0.3, 5], [-2.5, 0, 0.3, 5], [0, 2.5, 5, 0.3], [0, -2.5, 5, 0.3]]) basket.add(box(w, 4, d, MAT.wood).translateX(x).translateZ(z));
  const banana = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.5, 8, 16, Math.PI * 0.8), lam(0xffd23f)); banana.position.set(0, 0.4, 0); banana.rotation.z = 0.6; basket.add(banana);
  return { g, rear, front, r: R, seat: SIT_SEAT };
}

// ── Jungle Hopper: light electric dirt bike (slim frame, silver battery box, wire wheels, high fender) ──
function hopper() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "wire", tyre: 0.95, knobs: 26, knobSize: 0.6, motor: false });
  g.add(tube(V(16.8, 16.4), V(9.8, 6.4), 0.7, MAT.metal));
  g.add(tube(V(16.8, 16.6), V(3.4, 13.2), 0.6, MAT.metal));
  g.add(tube(V(9.8, 6.4), V(3.4, 13.2), 0.55, MAT.metal));
  g.add(slab([[9.4, 8.2], [15.4, 14.6], [14.6, 15.6], [5.4, 12.6]], 3, std(0xb8bec8, 0.85, 0.3)));               // battery box
  g.add(slab([[9.2, 10], [13, 13.6], [12.4, 14.4], [7.4, 12.6]], 3.3, MAT.accent));                               // side panel
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 3, 18), MAT.dark); motor.rotation.x = Math.PI / 2; motor.position.set(9.4, 7.2, 0); g.add(motor);
  g.add(tube(V(9.4, 8.6, 1.7), V(0, R + 1.6, 1.7), 0.15, MAT.dark)); g.add(tube(V(9.4, 5.8, 1.7), V(0, R - 1.6, 1.7), 0.15, MAT.dark)); // chain
  for (const z of [-1.6, 1.6]) g.add(tube(V(9.4, 7.2, z), V(0, R, z), 0.5, MAT.metal));
  g.add(tube(V(3.6, 12.8), V(6.4, 7.6), 0.55, MAT.accent));
  g.add(slab([[-2.4, 13.4], [11.2, 13.6], [12, 14.4], [-2.2, 14.6]], 2.6, MAT.seat));
  g.add(slab([[-6.4, 15.8], [-2.2, 13.6], [1, 13.6], [1, 14], [-2, 14.4], [-6.2, 16.4]], 2.4, MAT.accent));        // upswept tail
  const tl = box(0.4, 0.6, 1.6, MAT.tail); tl.position.set(-6.4, 15.6, 0); g.add(tl);
  invertedFork(g, V(17, 17.2), MAT.dark, MAT.gold, 0.7);
  g.add(slab([[16.4, 16.2], [21.6, 15.4], [24.4, 16.4], [21.4, 16.6], [16.8, 17]], 3, MAT.accent));                // high front fender
  g.add(slab([[17.6, 17.8], [19.6, 17.4], [20.2, 21], [18.4, 21.2]], 1.4, MAT.white));                             // number plate
  const lamp = box(0.4, 1.2, 2.2, MAT.light); lamp.position.set(20.3, 19, 0); g.add(lamp);
  mxBars(g, 0, MAT.metal);
  return { g, rear, front, r: R, seat: SIT_SEAT };
}

// ── Storm Kong: big electric MX bike (big plastics, tall seat, number boards, chunky knobbies) ──
function storm() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "wire", tyre: 1.45, knobs: 20, knobSize: 1, rimMat: MAT.dark });
  g.add(tube(V(16.8, 16.4), V(9.6, 5.6), 0.8, MAT.dark));
  g.add(slab([[7.6, 4.2], [13.4, 4.2], [14.6, 6.4], [7.2, 6]], 4, MAT.metal));                                     // skid plate
  g.add(slab([[8.6, 6.8], [15.6, 11.4], [18, 16.4], [17.4, 18], [12, 18], [6.4, 13.8]], 4.6, MAT.accent));        // big shrouds
  g.add(slab([[11.4, 11.4], [15.6, 13], [16.6, 15.6], [12.6, 15.8]], 4.9, MAT.dark));                              // vents
  for (let i = 0; i < 3; i++) g.add(box(3.6, 0.3, 5, MAT.accent).translateX(14 - i * 0.2).translateY(13.4 + i * 0.8));
  for (const z of [-1.9, 1.9]) g.add(tube(V(9.6, 6.6, z), V(0, R, z), 0.85, MAT.metal));
  g.add(tube(V(4.2, 13.8), V(6.4, 7.4), 0.95, MAT.gold));
  g.add(slab([[-2.8, 14.6], [11.4, 14.8], [12.4, 15.8], [-2.6, 16]], 4, MAT.seat));                                 // tall seat
  g.add(slab([[-7.4, 17.4], [-2.6, 14.4], [3.6, 13.4], [4, 14.6], [-2.4, 15.4], [-7, 18]], 4.2, MAT.frame));       // tail
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 4), numberPlate("99")); plate.position.set(0.6, 11.8, 2.6); g.add(plate);
  const plate2 = plate.clone(); plate2.position.z = -2.6; plate2.rotation.y = Math.PI; g.add(plate2);
  g.add(slab([[1.4, 9.4], [6.2, 9.2], [5.8, 14.2], [-1.2, 14.2]], 4.4, MAT.frame));                                 // side panels
  const tl = box(0.4, 0.7, 2, MAT.tail); tl.position.set(-7.4, 17.2, 0); g.add(tl);
  invertedFork(g, V(17.2, 18.2), MAT.gold, MAT.metal, 1);
  g.add(slab([[16.4, 17.4], [22.4, 16.4], [25.6, 17.6], [22.2, 18], [16.8, 18.4]], 3.6, MAT.frame));
  const fplate = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.4), numberPlate("99")); fplate.position.set(20, 20.6, 0); fplate.rotation.y = Math.PI / 2 - 0.2; g.add(fplate);
  const lamp = box(0.4, 1, 1.8, MAT.light); lamp.position.set(20.4, 18.6, 0); g.add(lamp);
  mxBars(g, 1.2, MAT.dark);
  return { g, rear, front, r: R, seat: V(6.4, 14.6) };
}

// ── Ultra Ape: electric supermoto rocket (slicks, pointed fairing, glow strips, twin LED eyes) ──
function ultra() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast5", knobs: 0, tyre: 1.15, stripe: true, spokeMat: MAT.accent });
  g.add(slab([[6.4, 5.6], [13.8, 5.2], [19.6, 14.6], [21.4, 16], [17.8, 18.6], [13, 16.6], [5.4, 12.6]], 4.2, MAT.frame));  // fairing
  g.add(slab([[8, 7.2], [13.2, 7], [17.6, 13.4], [16.4, 14.2], [8.6, 10]], 4.5, MAT.accent));
  for (const [a, b] of [[V(8.6, 8.6), V(16.6, 14.8)], [V(9.4, 6.6), V(13.6, 6.4)]]) for (const z of [-2.35, 2.35]) g.add(tube(V(a.x, a.y, z), V(b.x, b.y, z), 0.18, MAT.glow));
  for (const z of [-2.3, 2.3]) g.add(slab([[14.6, 10.4], [17.4, 9.6], [16.8, 11.4]], 0.6, MAT.dark, z * 1.1));    // winglets
  g.add(slab([[-1.6, 13.2], [11, 13.2], [12.4, 14], [-1.6, 14.6]], 3.4, MAT.seat));
  g.add(slab([[-6.8, 16.6], [-1.6, 13.4], [2, 13], [2, 14.4], [-1.2, 15.6], [-6.2, 17.8]], 3, MAT.frame));          // raised tail
  const bar = box(0.4, 0.4, 3, MAT.tail); bar.position.set(-6.7, 17.1, 0); g.add(bar);
  g.add(slab([[9.6, 7], [10.4, 7.6], [0.6, R + 0.8], [0, R - 0.6]], 1.4, MAT.metal, 2.1));                         // single-sided swingarm
  invertedFork(g, V(17.4, 17), MAT.gold, MAT.metal, 0.8);
  g.add(slab([[16.8, 12.6], [21, 10.6], [24.6, 11.2], [21, 12.2], [17.4, 13.8]], 2.6, MAT.accent));
  for (const y of [15.6, 16.6]) { const eye = box(0.3, 0.45, 3.4, MAT.cyan); eye.position.set(21.3, y, 0); eye.rotation.z = -0.5; g.add(eye); }
  g.add(slab([[18.2, 17.6], [20.6, 16.6], [19.6, 19.4], [18, 19.6]], 3.6, std(0x9fd8ff, 0.2, 0.1)));               // screen
  mxBars(g, -0.4, MAT.dark);
  return { g, rear, front, r: R, seat: SIT_SEAT };
}

// ── Kong Kick: dual-motor off-road e-scooter (wide deck, swingarms + springs, tall stem, T-bar) ──
function scooter() {
  const r = 3.7, g = new THREE.Group(), wo = { r, tyre: 1.25, knobs: 16, knobSize: 0.8, spokes: "cast6", motor: true };
  const rear = wheel(wo), fm = wheel(wo); rear.position.set(0, r, 0); fm.position.set(WB, r, 0); g.add(rear, fm);   // a motor in each wheel
  g.add(slab([[2.4, 4.4], [17, 4.4], [17.6, 5.6], [2, 5.6]], 6.4, MAT.frame));                                      // deck
  g.add(slab([[2.6, 5.7], [16.6, 5.7], [16.6, 6], [2.6, 6]], 6, MAT.seat));                                         // grip tape
  for (const z of [-3.4, 3.4]) g.add(tube(V(3, 4.6, z), V(16.6, 4.6, z), 0.18, MAT.glow));                         // deck lights
  for (const z of [-1.8, 1.8]) { g.add(tube(V(3, 5, z), V(0, r, z), 0.55, MAT.dark)); g.add(tube(V(16.4, 5, z), V(WB, r, z), 0.55, MAT.dark)); }
  for (const [a, b] of [[V(-1.6, 8.6), V(2.8, 5.4)], [V(21.6, 8.8), V(17.4, 5.4)]]) for (const z of [-2, 2]) { g.add(tube(V(a.x, a.y, z), V(b.x, b.y, z), 0.55, MAT.accent)); g.add(tube(V(a.x, a.y, z), V(lerp(a.x, b.x, 0.5), lerp(a.y, b.y, 0.5), z), 0.75, MAT.metal)); }
  g.add(slab([[-4.2, 7.6], [-1.6, 8.8], [2.6, 8.6], [2.6, 9.2], [-1.4, 9.6], [-4.4, 8.4]], 4, MAT.accent));         // rear fender
  const tl = box(0.4, 0.6, 2, MAT.tail); tl.position.set(-4.4, 8, 0); g.add(tl);
  g.add(slab([[18.6, 7.8], [21.4, 8.6], [23.6, 7.6], [23.6, 8.2], [21.4, 9.4], [18.6, 8.6]], 3.6, MAT.accent));
  g.add(curveTube([V(17.6, 5.6), V(17.4, 9), V(16.4, 14), V(15.6, 17.4)], 0.85, MAT.frame, 20));                    // stem
  g.add(box(1.8, 1.4, 2.4, MAT.dark).translateX(17.3).translateY(8.2));                                              // folding clamp
  const lamp = box(0.5, 1.2, 2.4, MAT.light); lamp.position.set(18, 12.2, 0); g.add(lamp);
  const tb = barsGroup(g, 15.6);
  tb.add(tube(V(15.6, 17.6, -5), V(15.6, 17.6, 5), 0.38, MAT.dark));                                                // T-bar
  for (const s of [-1, 1]) tb.add(tube(V(15.6, 17.6, s * 3.4), V(15.6, 17.6, s * 5.6), 0.62, MAT.grip));
  tb.add(box(1.2, 0.9, 2.2, MAT.cyan).translateX(15.6).translateY(18.2));                                             // display
  return { g, rear, front: fm, r, seat: V(9.8, 6 + 4.6), stand: "scooter" };
}

// ── Banana Board: electric skateboard (kicktails, trucks, glowing wheels, battery under the deck) ──
function board() {
  const r = 1.7, g = new THREE.Group(), mk = () => {
    const w = new THREE.Group();
    for (const z of [-3.6, 3.6]) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1.6, 16), MAT.accent); t.rotation.x = Math.PI / 2; t.position.z = z; w.add(t);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.7, 10), MAT.metal); hub.rotation.x = Math.PI / 2; hub.position.z = z; w.add(hub);
      const dot = box(0.5, 0.5, 1.8, MAT.dark); dot.position.set(r * 0.6, 0, z); w.add(dot);
    }
    return w;
  };
  const rear = mk(), front = mk(); rear.position.set(0, r, 0); front.position.set(WB, r, 0); g.add(rear, front);
  for (const x of [0, WB]) { g.add(box(1.4, 0.8, 7.2, MAT.metal).translateX(x).translateY(r + 0.3)); g.add(box(2.6, 0.9, 2.4, MAT.dark).translateX(x).translateY(r + 1.1)); }
  g.add(slab([[-3, 5.6], [-0.6, 3.6], [20.6, 3.6], [23, 5.6], [23, 6.2], [20.6, 4.4], [-0.6, 4.4], [-3, 6.2]], 6.2, MAT.frame)); // deck with kicktails
  g.add(slab([[-0.4, 4.5], [20.4, 4.5], [20.4, 4.75], [-0.4, 4.75]], 6.3, MAT.seat));                              // grip tape
  g.add(slab([[3.6, 2.4], [16.4, 2.4], [16.4, 3.5], [3.6, 3.5]], 4.4, MAT.dark));                                  // battery
  for (const z of [-2.3, 2.3]) g.add(tube(V(4, 2.9, z), V(16, 2.9, z), 0.14, MAT.glow));
  const stripe = slab([[2, 4.8], [18, 4.8], [18, 4.95], [2, 4.95]], 1.4, MAT.accent); g.add(stripe);
  return { g, rear, front, r, seat: V(10, 4.8 + 4.6), stand: "board" };
}

// ── Big Banana (Ashman, 2026-12-17): a real banana with wheels and handlebars, the fastest ride in the shop ──
// (the old Big Banana model, unused: the game now builds the Banana Café look from stunt-banana-variants.js)
function bigbanana() {
  const g = new THREE.Group(), { rear, front } = wheels(g, { spokes: "cast6", tyre: 1.4 });
  const peel = lam(0xffd23f), ridge = lam(0xf0b81c), stemM = lam(0x5b4a1c), tipM = lam(0x2a1d0f);
  const spine = [V(-5.5, 18.6), V(-1.5, 15.4), V(4, 13.4), V(10, 13), V(16, 14.4), V(20.6, 17.4), V(22.6, 20.8)];
  g.add(curveTube(spine, 3.1, peel, 56));
  g.add(curveTube(spine.map((p) => V(p.x, p.y + 0.9)), 2.1, ridge, 40));                       // the ridge down the back
  g.add(tube(V(-5.5, 18.6), V(-7.8, 20.6), 1.1, stemM)); g.add(box(1.8, 1.4, 2, stemM).translateX(-8.4).translateY(21.2));   // stem
  const tip = new THREE.Mesh(new THREE.SphereGeometry(1.5, 12, 10), tipM); tip.position.set(22.9, 21.2, 0); g.add(tip);          // the dark tip
  for (const z of [-2.4, 2.4]) g.add(tube(V(8, 12, z), V(0, R, z), 0.7, MAT.dark));            // swing arm
  g.add(tube(V(3.4, 15.6, 0), V(2, 9, 0), 0.8, MAT.accent));                                   // rear shock
  for (const z of [-1.8, 1.8]) g.add(tube(V(17, 17.6, z), V(WB, R, z), 0.8, MAT.metal));       // fork
  g.add(box(2, 1.1, 5.2, MAT.dark).translateX(17).translateY(17.6));
  mxBars(g, 1.2);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 10), MAT.light); lamp.position.set(21.4, 18.4, 0); g.add(lamp);
  const tl = box(0.5, 0.9, 2, MAT.tail); tl.position.set(-4.6, 17, 0); g.add(tl);
  return { g, rear, front, r: R, seat: V(7.6, 14.4) };
}

// ── Inferno rides (Ashman, 2026-12-17): the top skateboard and scooter for the Inferno levels. Fixed hot paint (the shop paints never touch them) ──
const HOT = {
  frame: std(0x17090a, 0.5, 0.35), accent: std(0xff5a1a, 0.3, 0.3), core: new THREE.MeshBasicMaterial({ color: 0xffc93c }), flame: new THREE.MeshBasicMaterial({ color: 0xff7a1a }),
  hot: new THREE.MeshBasicMaterial({ color: 0xff3b1a }), nozzle: std(0x3a3a42, 0.9, 0.25),
};
function retheme(g) {
  g.traverse((o) => { if (!o.isMesh) return; if (o.material === MAT.frame) o.material = HOT.frame; else if (o.material === MAT.accent) o.material = HOT.accent; else if (o.material === MAT.glow) o.material = HOT.core; });
}
/** A flame tongue pointing back (−x), as a flat shape seen from the side. */
function flameTongue(x, y, len, h, z, mat = HOT.flame) {
  return slab([[x, y], [x - len * 0.35, y + h * 0.7], [x - len * 0.55, y + h * 0.35], [x - len, y + h * 0.1], [x - len * 0.6, y - h * 0.1], [x - len * 0.4, y - h * 0.45], [x, y - h * 0.3]], 0.25, mat, 0);
}
function rocketNozzle(g, x, y, r, z) {
  const n = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.35, 3.4, 14), HOT.nozzle); n.rotation.z = Math.PI / 2; n.position.set(x, y, z); g.add(n);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 1.3, 0.18, 8, 16), HOT.core); ring.rotation.y = Math.PI / 2; ring.position.set(x - 1.7, y, z); g.add(ring);
  const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 1.1, r * 5, 14), HOT.flame); cone.rotation.z = Math.PI / 2; cone.position.set(x - 1.7 - r * 2.5, y, z); g.add(cone);
  const hot = new THREE.Mesh(new THREE.ConeGeometry(r * 0.55, r * 3, 12), HOT.core); hot.rotation.z = Math.PI / 2; hot.position.set(x - 1.7 - r * 1.5, y, z); g.add(hot);
}
// Magma Deck: the Banana Board in black and molten orange — a flame down each side of the deck, a rocket under the tail, glowing underbody
function infboard() {
  const b = board(), g = b.g;
  retheme(g);
  for (const z of [-3.2, 3.2]) { g.add(flameTongue(19.6, 4.2, 15, 1.7, z)); g.add(flameTongue(15, 4.1, 8, 0.9, z, HOT.core)); }
  rocketNozzle(g, -0.4, 4.1, 0.75, 0);
  g.add(slab([[3.4, 2.2], [16.6, 2.2], [16.6, 2.5], [3.4, 2.5]], 5, HOT.hot));        // underglow
  for (const x of [0, WB]) g.add(box(1.5, 0.35, 7.6, HOT.accent).translateX(x).translateY(1.55));   // glowing trucks
  return b;
}
// Hellfire Kick: the Kong Kick with twin rockets out the back, a flame-orange deck and stem
function infkick() {
  const b = scooter(), g = b.g;
  retheme(g);
  for (const z of [-2.1, 2.1]) rocketNozzle(g, -2.6, 8.4, 0.85, z);
  for (const z of [-3.3, 3.3]) { g.add(flameTongue(17, 5, 14, 1.7, z)); g.add(flameTongue(13, 4.9, 7, 0.9, z, HOT.core)); }
  g.add(slab([[2.6, 3.6], [16.6, 3.6], [16.6, 4], [2.6, 4]], 5.6, HOT.hot));          // underglow
  return b;
}

export const BUILDERS = { banana: bananaBrawler, city, hopper, storm, ultra, bigbanana: bigBanana, scooter, board, infboard, infkick };
export function buildRide(id) {
  const b = (BUILDERS[id] || banana)(), bars = b.g.getObjectByName("bars");
  if (bars) { const x = bars.userData.x; for (const o of bars.children) o.position.x -= x; bars.position.x = x; b.bars = bars; }  // pivot on the steering axis
  return b;
}

// Shared pieces for the redesigned Banana Bike variants (stunt-banana-variants.js).
export { wheel, wheels, mxBars, invertedFork, barsGroup, SIT_SEAT };
