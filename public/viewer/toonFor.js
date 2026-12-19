// The cartoon monke for any Saga Monke number (2026-12-16): one place that turns a number into the
// modelled monke (monkeToon.js) wearing its own traits, for MonkeKart, Monke 3D and the MonkeMeme
// snapshot. Wave 2 1/1s come from monkeToonWave2.js; one not described there (and burned numbers)
// returns null, and the caller falls back to the block monke.
import * as THREE from "three";
import { buildToonMonke } from "/viewer/monkeToon.js";
import { imageFor, loadImage, readGrid } from "/viewer/monkeModel.js";
import { looksFromGrid } from "/viewer/box-looks.js";
import { FUR_TONES } from "/viewer/box-outfits.js";
import { monkeTraits } from "/viewer/monke-traits.js";
import { WAVE2 } from "/viewer/monkeToonWave2.js";

export function hasToon(n) { return !!(imageFor(n) && (WAVE2[n] || monkeTraits(n))); }

/** opts.lod (0–1): fewer segments for small on-screen monkes. */
export async function buildToonFor(n, { lod = 1, only } = {}) {
  const w2 = WAVE2[n], t0 = monkeTraits(n);
  // only: keep just these trait types (plus Fur), e.g. ["Eyes"] for a bare monke
  const t = only && t0 ? Object.fromEntries(Object.entries(t0).filter(([k]) => k === "Fur" || only.includes(k))) : t0;
  if ((!t && !w2) || !imageFor(n)) return null;
  if (w2) return buildToonMonke({ fur: "Wave2", furTone: w2.fur || [90, 90, 90], furDark: w2.furDark || [70, 70, 70], skin: w2.skin, wave2: w2, lod });
  const g = readGrid(await loadImage(imageFor(n)));
  const lk = looksFromGrid(g.px, g.solid, FUR_TONES[t.Fur] || null);
  const { Fur, ...traits } = t;
  return buildToonMonke({ fur: Fur, furTone: lk.fur, furDark: lk.furDark, skin: lk.skin, px: g.px, lod }, traits);
}

const matKey = (x) => [x.userData.key ?? "", x.type, x.color?.getHex(), x.vertexColors, x.map?.uuid, x.side, x.transparent, x.opacity, x.emissive?.getHex(), x.blending, x.depthWrite, x.gradientMap?.uuid ?? ""].join("|");
const ATTRS = ["position", "normal", "uv", "color", "ppos", "ppart"];
/**
 * Merges a monke's parts that share a look into one mesh each (~140 parts would be ~140 draw calls
 * a monke). skip: a group (or a list of them) to leave alone (merged on its own). A part with userData.keep stays as it
 * is (eyes that blink).
 */
export function bake(root, skip) {
  root.updateMatrixWorld(true);
  const skips = new Set([].concat(skip ?? []));
  const inv = root.matrixWorld.clone().invert(), groups = new Map(), parts = [], hidden = new Set();
  (function walk(o) {
    for (const c of [...o.children]) {
      if (skips.has(c) || c.userData.keep) continue;
      if (c.isMesh && !c.isSkinnedMesh && !Array.isArray(c.material)) {
        parts.push(c);
        if (c.visible) { const k = matKey(c.material); if (!groups.has(k)) groups.set(k, { mat: c.material, list: [] }); groups.get(k).list.push(c); }
        else { hidden.add(c); continue; } // hidden (the tail, eyes under a visor): drop it and everything on it
      }
      walk(c);
    }
  })(root);
  const keep = new Set(parts);
  for (const { mat, list } of groups.values()) {
    const geos = list.map((o) => { const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld)); return g; });
    const merged = new THREE.BufferGeometry();
    for (const name of ATTRS) {
      if (!geos.every((g) => g.attributes[name])) continue;
      const size = geos[0].attributes[name].itemSize, arr = new Float32Array(geos.reduce((t, g) => t + g.attributes[name].count * size, 0));
      let off = 0; for (const g of geos) { const a = g.attributes[name]; for (let i = 0; i < a.count; i++) for (let j = 0; j < size; j++) arr[off++] = a.getComponent(i, j); }
      merged.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    geos.forEach((g) => g.dispose());
    root.add(new THREE.Mesh(merged, mat));
  }
  // anything that isn't a merged mesh (sprites, lines) moves onto the root before its holder goes
  // (not from a hidden part: its ink outline used to be kept, so every kart had a tail outline on the seat)
  for (const o of parts) if (!hidden.has(o)) for (const c of [...o.children]) if (!keep.has(c) && !skips.has(c)) root.attach(c);
  for (const o of parts) o.parent?.remove(o);
}

const clamp01 = (x) => Math.max(0, Math.min(1, Number(x) || 0));
const DEG = Math.PI / 180;

/**
 * Drives a cartoon monke from a face (Monke 3D / Avatar talking): head turn, blinks and an open
 * mouth. face = { values: { jawOpen, eyeBlinkLeft, eyeBlinkRight }, headRotation: { x, y, z } } or
 * null; idle = slow blink and a little sway. Returns whether anything is still moving.
 */
export function driveToon(m, face, dt, idle, rate = 14) {
  if (!m.drive) {
    // an open mouth: a dark oval in the grin that opens with the jaw (hidden when shut)
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: 0x2a0d18 }));
    mouth.position.set(0, -2.75, 6.35); mouth.scale.set(1.7, 0.001, 0.6); mouth.visible = false; m.head.add(mouth);
    m.drive = { jaw: 0, bl: 0, br: 0, mouth, eyeY: m.eyes.map((e) => [e.eye.scale.y, e.glint.scale.y]), shown: m.eyes.map((e) => e.glint.visible) };
  }
  const d = m.drive, t = performance.now() / 1000, k = 1 - Math.exp(-dt * rate);
  let jaw = 0, bl = 0, br = 0, rx = 0, ry = 0, rz = 0;
  if (face) {
    const v = face.values || {}, r = face.headRotation || {};
    jaw = clamp01(v.jawOpen * 1.6); bl = clamp01(v.eyeBlinkLeft * 1.3); br = clamp01(v.eyeBlinkRight * 1.3);
    // mirror image of you; a whole head, so it can turn further than the block monke
    rx = Math.max(-25, Math.min(25, Number(r.x) || 0)) * DEG;
    ry = -Math.max(-60, Math.min(60, Number(r.y) || 0)) * DEG;
    rz = -Math.max(-20, Math.min(20, Number(r.z) || 0)) * DEG;
  } else if (idle) {
    bl = br = (t % 4) < 0.14 ? 1 : 0;
    rx = Math.sin(t * 0.8) * 0.04; ry = Math.sin(t * 0.45) * 0.15;
  }
  d.jaw += (jaw - d.jaw) * k; d.bl += (bl - d.bl) * Math.min(1, k * 2); d.br += (br - d.br) * Math.min(1, k * 2);
  d.mouth.visible = d.jaw > 0.04; d.mouth.scale.y = Math.max(0.001, d.jaw * 1.1);
  // the monke faces you, so its left eye (+x) is on screen right
  m.eyes.forEach((e, i) => { const s = 1 - (e.sx > 0 ? d.bl : d.br) * 0.92; e.eye.scale.y = d.eyeY[i][0] * s; e.glint.scale.y = d.eyeY[i][1] * s; e.glint.visible = d.shown[i] && s > 0.4; }); // (hidden eyes, e.g. a 1/1's bar eyes, stay hidden)
  const h = m.head.rotation;
  h.x += (rx - h.x) * k; h.y += (ry - h.y) * k; h.z += (rz - h.z) * k;
  return !!face || idle || Math.abs(rx - h.x) + Math.abs(ry - h.y) + Math.abs(rz - h.z) + Math.abs(jaw - d.jaw) > 0.002;
}

// ── Avatar Rooms: head and shoulders (owner 2026-12-15) ──
const BUST_CUT = 8.6;   // the cartoon's chest line (it stands ~25 tall, feet at 0)
const BUST_H = 18;      // on screen: fills a room cell (21 tall) above the name label

/**
 * The cartoon monke as a talking bust for an Avatar Room: { root, head, eyes, toon, clip, cut }.
 * root is centred on the bust (place and scale it like the block monke); everything under the chest
 * is clipped by clip (a world-space plane: call clipBust after moving or scaling root, and turn on
 * renderer.localClippingEnabled). null when this monke has no cartoon.
 */
export async function buildToonBust(n, { lod = 0.6 } = {}) {
  const m = await buildToonFor(n, { lod });
  if (!m) return null;
  m.legs.forEach((o) => { o.visible = false; }); m.feet.forEach((o) => { o.visible = false; });
  m.tail.visible = false; m.tip.visible = false;
  for (const e of m.eyes) { e.eye.userData.keep = true; e.glint.userData.keep = true; }
  bake(m.head); bake(m.root, m.head);
  driveToon(m, null, 0, false); // makes the mouth before anything moves
  const box = new THREE.Box3().setFromObject(m.root), top = box.max.y;
  const s = BUST_H / (top - BUST_CUT);
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  m.root.traverse((o) => {
    if (!o.isMesh) return;
    const x = o.material, c = x.clone();
    // clone() leaves out shader hooks (the 1/1s' chart fur is one)
    if (x.onBeforeCompile) { c.onBeforeCompile = x.onBeforeCompile; c.customProgramCacheKey = x.customProgramCacheKey; }
    c.clippingPlanes = [clip];
    o.material = c;
  });
  m.root.scale.setScalar(s);
  m.root.position.y = -((BUST_CUT + top) / 2) * s;
  const holder = new THREE.Group(); holder.add(m.root);
  return { ...m, root: holder, toon: true, clip, cutY: BUST_CUT };
}

const _v = new THREE.Vector3();
/** Moves the clip plane to the bust's chest line where it stands now. */
export function clipBust(b) {
  b.root.updateMatrixWorld(true);
  _v.set(0, b.cutY, 0).applyMatrix4(b.root.children[0].matrixWorld);
  b.clip.constant = -_v.y;
}
