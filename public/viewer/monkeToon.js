/**
 * The modelled monke (2026-12-13, owner: "smooth is just blocky rounded off" — wants detailed,
 * hand-made-looking characters). A cartoon Saga Monke built from shapes, not from the 16×16 art:
 * round head with the Saga face (two brow lobes over the eyes, a muzzle), real eyes, ears, body,
 * arms, hands, legs, feet and a curled tail, toon-shaded with an ink outline.
 *
 * Step 1 (this file): the base monke in every Fur. Outfits, hats, eyes and mouths come next as
 * separate trait parts, so any monke can be put together from its trait list.
 *
 *   const m = buildToonMonke({ fur: "Mocha", furTone, furDark, skin });
 *   scene.add(m.root);  // feet on y = 0, facing +z, about 26 units tall
 *   m.head, m.arms.L / m.arms.R (shoulder groups), m.hands.L / R — for posing.
 */
import * as THREE from "three";

const col = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

let GRAD = null;
function gradient() {
  if (GRAD) return GRAD;
  GRAD = new THREE.DataTexture(new Uint8Array([105, 175, 235, 255]), 4, 1, THREE.RedFormat);
  GRAD.minFilter = GRAD.magFilter = THREE.NearestFilter;
  GRAD.needsUpdate = true;
  return GRAD;
}
const INK = new THREE.MeshBasicMaterial({ color: 0x17101f, side: THREE.BackSide });
const OUTLINE = 0.16;

/** Furs that aren't plain colours. Solana is a gradient; Gold / AutonoMonke are metal. */
const SPECIAL = {
  Solana: { gradient: [[20, 241, 149], [153, 69, 255]] },
  "Gold Idol": { metal: true },
  AutonoMonke: { metal: true, seams: true },
  Zombie: { stitches: true },
};

/**
 * look: { fur: trait name, furTone: [r,g,b], furDark: [r,g,b], skin: [r,g,b] }
 * (furTone / furDark from box-outfits FUR_TONES, skin measured from the PFP by box-looks.)
 */
export function buildToonMonke(look) {
  const sp = SPECIAL[look.fur] || {};
  const mats = new Map();
  const toon = (c, opts = {}) => {
    const k = c.join() + JSON.stringify(opts);
    if (!mats.has(k)) {
      const m = new THREE.MeshToonMaterial({ color: col(c), gradientMap: gradient(), vertexColors: !!opts.vc });
      if (sp.metal && opts.metal !== false) m.emissive = col(c).multiplyScalar(0.04);
      mats.set(k, m);
    }
    return mats.get(k);
  };
  const furC = look.furTone, furD = look.furDark, skin = look.skin;
  const furM = () => toon(sp.gradient ? [255, 255, 255] : furC, { vc: !!sp.gradient });
  const furDM = () => toon(sp.gradient ? [255, 255, 255] : furD, { vc: !!sp.gradient });
  const skinM = toon(skin);
  const black = toon([20, 16, 28], { metal: false }), white = toon([255, 255, 255], { metal: false });

  const root = new THREE.Group();
  const gradientParts = [];
  /** A mesh with an ink outline (inverted hull, a fixed width in world units). */
  function part(geo, mat, { outline = true, solana = true } = {}) {
    const m = new THREE.Mesh(geo, mat);
    if (outline) {
      geo.computeBoundingBox();
      const s = new THREE.Vector3(); geo.boundingBox.getSize(s);
      const c = new THREE.Vector3(); geo.boundingBox.getCenter(c);
      const ink = new THREE.Mesh(geo, INK);
      ink.scale.set(1 + (2 * OUTLINE) / Math.max(s.x, 0.3), 1 + (2 * OUTLINE) / Math.max(s.y, 0.3), 1 + (2 * OUTLINE) / Math.max(s.z, 0.3));
      ink.position.copy(c).multiply(new THREE.Vector3(1 - ink.scale.x, 1 - ink.scale.y, 1 - ink.scale.z));
      m.add(ink);
    }
    if (mat.vertexColors && solana) gradientParts.push(m);
    return m;
  }
  const sphere = (r, sx = 1, sy = 1, sz = 1, seg = 28) => { const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)); g.scale(sx, sy, sz); return g; };
  const capsule = (r, len, seg = 16) => new THREE.CapsuleGeometry(r, len, 6, seg);

  // ── Head (centre at y = 17.5): cranium, the Saga face, eyes, nose, mouth, ears, a tuft ──
  const head = new THREE.Group(); head.position.y = 17.5; root.add(head);
  head.add(part(sphere(5.2, 1.06, 0.98, 0.96), furM()));
  // The Saga face: two rounded brow lobes over the eyes with a fur notch between them, and a
  // wide muzzle under them (the skin shape every Saga Monke has).
  for (const sx of [-1, 1]) {
    const lobe = part(sphere(2.55, 1, 1.0, 0.6), skinM); lobe.position.set(sx * 1.95, 0.75, 3.9); lobe.rotation.y = sx * 0.3; head.add(lobe);
  }
  const muzzle = part(sphere(3.4, 1.28, 0.86, 0.72), skinM); muzzle.position.set(0, -1.55, 3.75); head.add(muzzle);
  // eyes: glossy black ovals with a highlight
  for (const sx of [-1, 1]) {
    const eg = new THREE.CapsuleGeometry(0.62, 0.5, 4, 12); eg.scale(1.15, 1, 0.55); // a soft square, like the NFT's
    const eye = part(eg, black, { outline: false }); eye.position.set(sx * 2.05, 0.55, 5.18); eye.rotation.y = sx * 0.3; head.add(eye);
    const glint = part(sphere(0.24, 1, 1, 0.6, 12), white, { outline: false }); glint.position.set(sx * 2.05 + 0.3, 1.0, 5.55); head.add(glint);
  }
  // nose: two nostrils; mouth: a small smile
  for (const sx of [-1, 1]) { const n = part(sphere(0.24, 1.2, 0.8, 0.6, 12), toon(mix(skin, [40, 20, 20], 0.55), { metal: false }), { outline: false }); n.position.set(sx * 0.5, -1.05, 6.25); head.add(n); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.13, 8, 20, Math.PI * 0.8), toon(mix(skin, [40, 20, 20], 0.6), { metal: false }));
  smile.rotation.z = Math.PI + Math.PI * 0.1; smile.position.set(0, -1.7, 6.15); smile.rotation.x = -0.25; head.add(smile);
  // ears: fur cup with a skin inside
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(sx * 5.35, 0.4, 0.2); ear.rotation.y = sx * 0.35; head.add(ear);
    const cup = part(sphere(1.75, 0.55, 1, 1, 20), furDM()); ear.add(cup);
    const inner = part(sphere(1.15, 0.4, 0.85, 0.85, 16), skinM, { outline: false }); inner.position.x = sx * 0.35; ear.add(inner);
  }
  // a little tuft on top, in the darker fur (the Saga art's darker top-left rows)
  for (const [x, y, z, r] of [[-0.6, 5.05, 0.6, 1.1], [0.5, 5.25, 0.1, 0.95], [1.3, 4.85, -0.4, 0.8]]) {
    const t = part(sphere(r, 1, 1.25, 1, 16), furDM()); t.position.set(x, y, z); t.rotation.z = -0.3; head.add(t);
  }

  // ── Body: neck, torso, belly, arms + hands, legs + feet, tail ──
  const neck = part(capsule(1.6, 1.2), furM()); neck.position.y = 12.2; root.add(neck);
  const torso = part(sphere(4.1, 1, 1.12, 0.84), furM()); torso.position.y = 8.6; root.add(torso);
  const belly = part(sphere(2.7, 1, 1.15, 0.5), skinM, { outline: false }); belly.position.set(0, 8.2, 2.75); root.add(belly);
  const arms = {}, hands = {};
  for (const [k, sx] of [["L", -1], ["R", 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * 3.7, 11, 0); sh.rotation.z = sx * 0.32; root.add(sh);
    const upper = part(capsule(1.15, 2.6), furM()); upper.position.y = -2.1; sh.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -4.1; elbow.rotation.x = -0.35; sh.add(elbow);
    const fore = part(capsule(1.05, 2.3), furM()); fore.position.y = -1.8; elbow.add(fore);
    const hand = part(sphere(1.35, 1, 1, 0.9, 20), skinM); hand.position.y = -4; elbow.add(hand);
    arms[k] = sh; hands[k] = hand;
  }
  for (const sx of [-1, 1]) {
    const leg = part(capsule(1.35, 2.2), furM()); leg.position.set(sx * 1.85, 3.2, 0); root.add(leg);
    const foot = part(sphere(1.55, 1, 0.62, 1.5, 20), skinM); foot.position.set(sx * 2, 0.95, 0.8); root.add(foot);
  }
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.2, -3.1), new THREE.Vector3(0.6, 5.2, -5.6), new THREE.Vector3(2.2, 6.4, -7.4),
    new THREE.Vector3(3.4, 9.4, -7.2), new THREE.Vector3(2.4, 11.6, -6.2), new THREE.Vector3(0.9, 10.8, -5.6), new THREE.Vector3(1.3, 9.4, -5.9),
  ]);
  const tail = part(new THREE.TubeGeometry(curve, 48, 0.62, 10, false), furDM()); root.add(tail);
  const tip = part(sphere(0.62, 1, 1, 1, 12), furDM()); tip.position.copy(curve.getPoint(1)); root.add(tip);

  // ── Fur specials ──
  if (sp.seams) {
    // AutonoMonke: dark panel seams round the head and down the torso, a status light on the ear
    const seamM = toon(mix(furD, [0, 0, 0], 0.45), { metal: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.42, 0.1, 6, 48), seamM); ring.rotation.x = Math.PI / 2; ring.position.y = 1.9; head.add(ring);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(5.3, 0.1, 6, 48, Math.PI), seamM); ring2.rotation.y = Math.PI / 2; ring2.position.z = -0.4; head.add(ring2);
    const tr = new THREE.Mesh(new THREE.TorusGeometry(4.15, 0.1, 6, 48), seamM); tr.rotation.x = Math.PI / 2; tr.position.y = 9.6; tr.scale.set(1, 0.84, 1); root.add(tr);
    const led = part(sphere(0.32, 1, 1, 1, 10), toon([255, 60, 60], { metal: false }), { outline: false }); led.position.set(5.75, 1.1, 0.6); head.add(led);
  }
  if (sp.stitches) {
    // Zombie: a stitched scar across the cranium
    const st = toon([40, 34, 40], { metal: false });
    const scar = new THREE.Mesh(new THREE.TorusGeometry(5.32, 0.08, 6, 24, 0.9), st); scar.rotation.set(0.2, -0.5, 1.9); head.add(scar);
    for (let i = 0; i < 5; i++) {
      const a = 1.9 + i * 0.18, s2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), st);
      s2.position.set(Math.cos(a) * 3.6 - 0.3, Math.sin(a) * 3.6 + 1.9, 3.2 - i * 0.55); s2.lookAt(0, 0, 0); head.add(s2);
    }
  }
  if (sp.gradient) {
    // Solana: mint at the feet to purple at the top of the head, by height
    root.updateMatrixWorld(true);
    const [lo, hi] = sp.gradient, v = new THREE.Vector3();
    for (const m of gradientParts) {
      const pos = m.geometry.getAttribute("position"), cl = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        const t = Math.min(1, Math.max(0, (v.y - 2) / 20)), c = col(mix(lo, hi, t));
        cl.set([c.r, c.g, c.b], i * 3);
      }
      m.geometry.setAttribute("color", new THREE.BufferAttribute(cl, 3));
    }
  }
  return { root, head, arms, hands, tail };
}
