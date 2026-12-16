// MonkeKart test look (2026-12-15, owner: "MonkeKart first"): the modelled cartoon monke
// (monkeToon.js) in the driver's seat instead of the block monke, wearing that monke's own traits.
// Opened by ?toon=1 (onlymonkes.app/kart-test). Wave 2 1/1s are built from monkeToonWave2.js;
// one not described there yet returns null and the caller keeps the block monke.
import * as THREE from "three";
import { buildToonMonke } from "/viewer/monkeToon.js";
import { imageFor, loadImage, readGrid } from "/viewer/monkeModel.js";
import { looksFromGrid } from "/viewer/box-looks.js";
import { FUR_TONES } from "/viewer/box-outfits.js";
import { monkeTraits } from "/viewer/monke-traits.js";
import { WAVE2 } from "/viewer/monkeToonWave2.js";

export async function toonDriver(n) {
  const w2 = WAVE2[n], t = monkeTraits(n);
  if ((!t && !w2) || !imageFor(n)) return null;
  let m;
  if (w2) m = buildToonMonke({ fur: "Wave2", furTone: w2.fur || [90, 90, 90], furDark: w2.furDark || [70, 70, 70], skin: w2.skin, wave2: w2 });
  else {
    const g = readGrid(await loadImage(imageFor(n)));
    const lk = looksFromGrid(g.px, g.solid, FUR_TONES[t.Fur] || null);
    const { Fur, ...traits } = t;
    m = buildToonMonke({ fur: Fur, furTone: lk.fur, furDark: lk.furDark, skin: lk.skin, px: g.px }, traits);
  }
  // Sitting: thighs forward along +z, feet out front, hands forward on the wheel.
  m.legs.forEach((l) => { l.rotation.x = Math.PI / 2; l.position.y = 4.4; l.position.z = 2.0; });
  m.feet.forEach((f) => { f.position.y = 4.0; f.position.z = 5.2; });
  for (const k of ["L", "R"]) { m.arms[k].rotation.x = -1.05; if (m.elbows[k]) m.elbows[k].rotation.x = -0.35; }
  m.tail.visible = false; m.tip.visible = false; // the tail would poke through the seat
  m.headGroup = m.head;
  // ~140 parts (each with its ink shell) would be ~140 draw calls a monke. Merge the parts that share
  // a look: the head on its own (the driver's head turns), the rest of the body together.
  bake(m.head);
  bake(m.root, m.head);
  return m;
}

const matKey = (x) => [x.userData.key ?? "", x.type, x.color?.getHex(), x.vertexColors, x.map?.uuid, x.side, x.transparent, x.opacity, x.emissive?.getHex(), x.blending, x.depthWrite, x.gradientMap?.uuid ?? ""].join("|");
const ATTRS = ["position", "normal", "uv", "color", "ppos", "ppart"];
function bake(root, skip) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map(), parts = [], hidden = new Set();
  (function walk(o) {
    for (const c of [...o.children]) {
      if (c === skip || c.userData.keep) continue; // live parts (eyes, candle tubes) stay their own meshes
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
    const mm = new THREE.Mesh(merged, mat); mm.renderOrder = mat.userData.renderOrder || 0; root.add(mm);
  }
  // anything that isn't a merged mesh (sprites, lines) moves onto the root before its holder goes
  // (not from a hidden part: its ink outline used to be kept, so every kart had a tail outline on the seat)
  for (const o of parts) if (!hidden.has(o)) for (const c of [...o.children]) if (!keep.has(c) && c !== skip) root.attach(c);
  for (const o of parts) o.parent?.remove(o);
}
