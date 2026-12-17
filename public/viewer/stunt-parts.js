// StuntMonke shared 3D helpers (2026-12-16): small mesh builders used by the game page
// (stunt.js), the rides (stunt-rides.js) and the maps (stunt-maps.js).
import * as THREE from "three";

export const S = 16;            // world units per metre
export const R = 6, WB = 20;    // wheel radius, wheelbase (units) — the riding rules' contact points
export function gradientTex(stops, w = 4, h = 256) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, h);
  stops.forEach(([t, col]) => gr.addColorStop(t, col));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export const lam = (c, extra = {}) => new THREE.MeshLambertMaterial({ color: c, ...extra });
export const std = (c, metal = 0, rough = 0.5) => new THREE.MeshStandardMaterial({ color: c, metalness: metal, roughness: rough });
export const V = (x, y, z = 0) => new THREE.Vector3(x, y, z);
export function tube(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a), len = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  return m;
}
export function curveTube(points, r, mat, seg = 40) {
  return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), seg, r, 12, false), mat);
}
export function box(w, h, d, mat) { return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); }
export function rand(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export const lerp = (a, b, t) => a + (b - a) * t;

/** A flat side-view shape (points in x/y) extruded across the bike, centred on z. */
export function slab(pts, depth, mat, z = 0) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 2 }), mat);
  m.position.z = z - depth / 2; return m;
}
/** A canvas texture drawn by fn(ctx, w, h). */
export function canvasTex(w, h, fn, repeat = false) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  fn(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
export const basic = (c, extra = {}) => new THREE.MeshBasicMaterial({ color: c, ...extra });
