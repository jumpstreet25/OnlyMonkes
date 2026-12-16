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
export async function buildToonFor(n, { lod = 1 } = {}) {
  const w2 = WAVE2[n], t = monkeTraits(n);
  if ((!t && !w2) || !imageFor(n)) return null;
  if (w2) return buildToonMonke({ fur: "Wave2", furTone: w2.fur || [90, 90, 90], furDark: w2.furDark || [70, 70, 70], skin: w2.skin, wave2: w2, lod });
  const g = readGrid(await loadImage(imageFor(n)));
  const lk = looksFromGrid(g.px, g.solid, FUR_TONES[t.Fur] || null);
  const { Fur, ...traits } = t;
  return buildToonMonke({ fur: Fur, furTone: lk.fur, furDark: lk.furDark, skin: lk.skin, px: g.px, lod }, traits);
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
