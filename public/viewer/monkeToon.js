/**
 * The modelled monke (2026-12-13, owner: "smooth is just blocky rounded off" — wants detailed,
 * hand-made-looking characters). A cartoon Saga Monke built from shapes, not from the 16×16 art:
 * round head with the Saga face (two brow lobes over the eyes, a muzzle), real eyes, ears, body,
 * arms, hands, legs, feet and a curled tail, toon-shaded with an ink outline.
 *
 * Step 1: the base monke in every Fur. Step 2 (monkeToonTraits.js): every Head, Eyes, Mouth and
 * Clothing trait as its own part, so any monke is put together from its trait list.
 *
 *   const m = buildToonMonke({ fur: "Mocha", furTone, furDark, skin }, { Head, Eyes, Mouth, Clothing });
 *   scene.add(m.root);  // feet on y = 0, facing +z, about 26 units tall
 *   m.head, m.arms.L / m.arms.R (shoulder groups), m.hands.L / R — for posing.
 */
import * as THREE from "three";
import { paintMouth, addTraits, applyWave2 } from "/viewer/monkeToonTraits.js";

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
const OUTLINE = 0.26; // thick ink, like the app logo

/** Furs that aren't plain colours. Solana is a gradient; Gold / AutonoMonke are metal. */
const SPECIAL = {
  Solana: { gradient: [[20, 241, 149], [153, 69, 255]] },
  "Gold Idol": { metal: true },
  AutonoMonke: { metal: true, seams: true }, // seams only when the NFT pixels are not given
  Zombie: { stitches: true },
};

/**
 * look: { fur: trait name, furTone: [r,g,b], furDark: [r,g,b], skin: [r,g,b] }
 * (furTone / furDark from box-outfits FUR_TONES, skin measured from the PFP by box-looks.)
 */
export function buildToonMonke(look, traits = {}) {
  const sp = SPECIAL[look.fur] || {};
  const mats = new Map();
  const toon = (c, opts = {}) => {
    const k = c.join() + JSON.stringify(opts);
    if (!mats.has(k)) {
      const m = new THREE.MeshToonMaterial({ color: col(c), gradientMap: gradient(), vertexColors: !!opts.vc, side: opts.side ? THREE.DoubleSide : THREE.FrontSide });
      if (sp.metal && opts.metal !== false) m.emissive = col(c).multiplyScalar(0.04);
      mats.set(k, m);
    }
    return mats.get(k);
  };
  let furC = look.furTone, furD = look.furDark, skin = look.skin;
  // Gold Idol's pure yellows wash out under light: deepen them toward the NFT's orange-gold.
  // Tech Noir (wave 3, AutonoMonke fur): each NFT is its own patchwork of silver plating and fur
  // patches, so with the NFT's pixels (look.px, 16×16 [r,g,b,a]) the fur is coloured from them.
  // Every Tech Noir face is the same tan (measuring it can catch an eye trait's glow).
  const patchPx = look.fur === "AutonoMonke" && Array.isArray(look.px) ? look.px : null;
  if (look.fur === "AutonoMonke") { skin = [239, 211, 172]; furC = [150, 149, 136]; furD = [118, 117, 106]; }
  if (look.fur === "Gold Idol") { furC = [236, 160, 18]; furD = [205, 120, 10]; skin = [255, 206, 92]; }
  // Wave 2 1/1 (look.wave2, a spec from monkeToonWave2.js): its own face colour, and fur that can
  // be striped row by row like the art (each fur vertex gets its pixel row; the shader picks the
  // colour, so the stripes stay crisp)
  const w2 = look.wave2 || null;
  if (w2?.skin) skin = w2.skin;
  if (w2?.fur) { furC = w2.fur; furD = w2.furDark || w2.fur; }
  let stripeM = null;
  if (w2?.stripes) {
    // The fur is the art wrapped round the monke: each point of fur works out its pixel row (by
    // height: head rows from the eyes, row 9, at 1.07 a row; body rows from the shoulders, row 13
    // at y 12, 1.25 a row) and, on the head and body, its column (by angle round it; the art is a 3/4 view of
    // the monke's right side, −x). Rows alternate the two stripe colours; a painted pixel
    // (spec.candles) replaces the fur there. Arms, legs and tail take the stripes only.
    stripeM = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient() });
    const data = new Uint8Array(16 * 16 * 4);
    for (const c of w2.candles || []) for (let q = c.col; q < c.col + (c.w || 1); q++) data.set([...c.c, 255], (c.row * 16 + q) * 4);
    const pix = new THREE.DataTexture(data, 16, 16); pix.magFilter = pix.minFilter = THREE.NearestFilter; pix.colorSpace = THREE.SRGBColorSpace; pix.needsUpdate = true;
    const U = { uDark: { value: col(w2.stripes.dark) }, uLight: { value: col(w2.stripes.light) }, uPix: { value: pix }, uGlass: { value: w2.glass ? 0.2 : 1 } };
    if (w2.glass) stripeM.transparent = true;
    stripeM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "attribute vec3 ppos;\nattribute float ppart;\nvarying vec3 vP;\nvarying float vPart;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = ppos; vPart = ppart;");
      sh.fragmentShader = `uniform vec3 uDark; uniform vec3 uLight; uniform sampler2D uPix; uniform float uGlass; varying vec3 vP; varying float vPart;
vec3 furAt() {
  float row, col = -1.0, ang = atan(-vP.x, vP.z);  // 0 at the front, + toward the monke's right (−x)
  if (vPart < 0.5 || vPart > 2.5) {                 // head (head space); 3 = all-glass head parts
    // row 8 ends at the top of the brow patches (y 3.3) so rows 5–7 lie on the fur above them,
    // where the art shows them; the eye row (9) is at the eyes (y 0.8)
    row = vP.y >= 3.3 ? 8.0 - (vP.y - 3.3) / 0.8 : vP.y >= 0.8 ? 9.5 - (vP.y - 0.8) / 1.667 : 9.5 + (0.8 - vP.y) / 1.07;
    // the face's columns run straight across (1.2 units each, the brow V between cols 8 and 9),
    // on the front of the head and its own rows (5–11) only
    if (vP.z > 0.0 && row < 12.0) col = max(4.0, 9.0 + vP.x / 1.2);
  } else {                                          // body (root space); 2 = limbs: stripes only
    row = 13.0 + (12.0 - vP.y) / 1.25;                // row 12 is the neck, under the head
    if (vPart < 1.5 && ang > 0.0) {
      float r = floor(row), L = r <= 12.0 ? 5.0 : r == 13.0 ? 4.0 : 3.0, R = r <= 12.0 ? 7.0 : r == 13.0 ? 8.0 : 9.0;
      col = L + (2.6 - ang) / 2.4 * (R + 1.0 - L);
      if (col < L || col >= R + 1.0) col = -1.0;    // behind the back edge or past the front: no pixel
    }
  }
  vec3 fur = mod(floor(row), 2.0) < 0.5 ? uLight : uDark;
  if (col >= 0.0 && row >= 0.0 && row < 16.0) { vec4 p = texture2D(uPix, (vec2(floor(col), floor(row)) + 0.5) / 16.0); fur = mix(fur, p.rgb, p.a); }
  return fur;
}
` + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= furAt();\n// glass back: the back half of the head and body (not the limbs) lets the candles show through\nif (vPart > 2.5) diffuseColor.a *= uGlass * 0.6; else if (vPart < 1.5) diffuseColor.a *= mix(1.0, uGlass, smoothstep(0.8, -1.2, vP.z));");
    };
    stripeM.customProgramCacheKey = () => "om-chartfur3";
    stripeM.userData.key = "chartfur:" + JSON.stringify(w2.stripes) + JSON.stringify(w2.candles || []);
  }
  const vcFur = !!sp.gradient || !!patchPx;
  const furM = () => stripeM || toon(vcFur ? [255, 255, 255] : furC, { vc: vcFur });
  const furDM = () => stripeM || toon(vcFur ? [255, 255, 255] : furD, { vc: vcFur });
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

  // ── Head (centre at y = 17.5), drawn after the OnlyMonkes app logo monke: wide cranium, the
  //    heart-shaped brow patches meeting in a V, a big jaw-heavy muzzle with nostrils and a toothy
  //    grin, big low ears with a warm inside, a spiky tuft and spiky cheek fur ──
  const head = new THREE.Group(); head.position.y = 17.5; root.add(head);
  const skull = part(sphere(5.3, 1.14, 0.97, 0.98), furM()); head.add(skull);
  for (const sx of [-1, 1]) {
    const lobe = part(sphere(2.7, 1.02, 0.92, 0.6), skinM); lobe.position.set(sx * 2.05, 0.95, 3.95); lobe.rotation.set(0, sx * 0.32, -sx * 0.12); head.add(lobe);
  }
  // muzzle: its grin and nostrils are painted on (a canvas wrapped round the sphere, front = u 0.25)
  const mc = document.createElement("canvas"); mc.width = 1024; mc.height = 512;
  const g = mc.getContext("2d"), hexc = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  g.fillStyle = hexc(skin); g.fillRect(0, 0, 1024, 512);
  paintMouth(g, traits.Mouth);
  const mtex = new THREE.CanvasTexture(mc); mtex.colorSpace = THREE.SRGBColorSpace; mtex.anisotropy = 4;
  const muzzleM = new THREE.MeshToonMaterial({ color: 0xffffff, map: mtex, gradientMap: gradient() });
  const muzzle = part(sphere(3.5, 1.32, 0.92, 0.8, 40), muzzleM); muzzle.position.set(0, -1.9, 3.95); head.add(muzzle);
  // eyes: glossy soft squares with a highlight (the NFT's square eyes)
  const eyes = [];
  for (const sx of [-1, 1]) {
    const eg = new THREE.CapsuleGeometry(0.62, 0.5, 4, 12); eg.scale(1.15, 1, 0.55);
    const eye = part(eg, black, { outline: false }); eye.position.set(sx * 2.1, 0.8, 5.35); eye.rotation.y = sx * 0.32; head.add(eye);
    const glint = part(sphere(0.24, 1, 1, 0.6, 12), white, { outline: false }); glint.position.set(sx * 2.1 + 0.3, 1.25, 5.7); head.add(glint);
    eyes.push({ sx, eye, glint });
  }
  // ears: big and low, fur rim, skin inside with a warm centre
  const earIn = w2?.plainEar ? skinM : toon(mix(skin, [196, 112, 70], 0.45), { metal: false });
  const earShells = [], earInners = [], cheekFur = [];
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(sx * 5.75, -0.5, 0.5); ear.rotation.y = sx * 0.45; head.add(ear);
    const shell = part(sphere(2.35, 0.5, 1.02, 0.95, 24), skinM); ear.add(shell); earShells.push(shell);
    const inner = part(sphere(1.45, 0.32, 0.82, 0.72, 18), earIn, { outline: false }); inner.position.set(sx * 0.55, -0.1, 0.15); ear.add(inner); earInners.push(inner);
  }
  // spiky tuft swept back and to the side, and spiky cheek fur at the jaw
  const tuft = [];
  for (const [x, y, z, h, rz, rx] of [[-0.9, 5.0, 0.9, 3.4, 0.55, -0.5], [0.6, 5.2, 0.3, 3.0, -0.15, -0.7], [1.9, 4.7, -0.2, 2.4, -0.7, -0.6]]) {
    const c = new THREE.ConeGeometry(1.0, h, 10); c.translate(0, h / 2, 0);
    const t = part(c, furM()); t.position.set(x, y - 0.6, z); t.rotation.set(rx, 0, rz); head.add(t); tuft.push(t);
  }
  for (const sx of [-1, 1]) for (const [y, z, h, a] of [[-2.2, 2.2, 2.2, 0.55], [-3.2, 1.4, 1.8, 0.85]]) {
    const c = new THREE.ConeGeometry(0.85, h, 8); c.translate(0, h / 2, 0);
    const t = part(c, furM()); t.position.set(sx * 4.9, y, z); t.rotation.z = -sx * (Math.PI / 2 + a); head.add(t); cheekFur.push(t);
  }

  // ── Body: neck, torso, belly, arms + hands, legs + feet, tail ──
  const neck = part(capsule(1.6, 1.2), furM()); neck.position.y = 12.2; root.add(neck);
  const torso = part(sphere(4.1, 1, 1.12, 0.84), furM()); torso.position.y = 8.6; root.add(torso);
  const belly = part(sphere(2.7, 1, 1.15, 0.5), skinM, { outline: false }); belly.position.set(0, 8.2, 2.75); root.add(belly);
  const arms = {}, hands = {}, elbows = {};
  for (const [k, sx] of [["L", -1], ["R", 1]]) {
    const sh = new THREE.Group(); sh.position.set(sx * 3.7, 11, 0); sh.rotation.z = sx * 0.32; root.add(sh);
    const upper = part(capsule(1.15, 2.6), furM()); upper.position.y = -2.1; sh.add(upper);
    const elbow = new THREE.Group(); elbow.position.y = -4.1; elbow.rotation.x = -0.35; sh.add(elbow);
    const fore = part(capsule(1.05, 2.3), furM()); fore.position.y = -1.8; elbow.add(fore);
    const hand = part(sphere(1.35, 1, 1, 0.9, 20), skinM); hand.position.y = -4; elbow.add(hand);
    arms[k] = sh; hands[k] = hand; elbows[k] = elbow;
  }
  const legs = [], feet = [];
  for (const sx of [-1, 1]) {
    const leg = part(capsule(1.35, 2.2), furM()); leg.position.set(sx * 1.85, 3.2, 0); root.add(leg); legs.push(leg);
    const foot = part(sphere(1.55, 1, 0.62, 1.5, 20), skinM); foot.position.set(sx * 2, 0.95, 0.8); root.add(foot); feet.push(foot);
  }
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 6.2, -3.1), new THREE.Vector3(0.6, 5.2, -5.6), new THREE.Vector3(2.2, 6.4, -7.4),
    new THREE.Vector3(3.4, 9.4, -7.2), new THREE.Vector3(2.4, 11.6, -6.2), new THREE.Vector3(0.9, 10.8, -5.6), new THREE.Vector3(1.3, 9.4, -5.9),
  ]);
  const tail = part(new THREE.TubeGeometry(curve, 48, 0.62, 10, false), furDM()); root.add(tail);
  const tip = part(sphere(0.62, 1, 1, 1, 12), furDM()); tip.position.copy(curve.getPoint(1)); root.add(tip);

  // ── Fur specials ──
  if (sp.seams && !patchPx) {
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
  // ── Traits (Head / Eyes / Mouth / Clothing), from monkeToonTraits.js ──
  addTraits({ gradient: gradient(), part, toon, sphere, capsule, root, head, arms, elbows, hands, legs, feet, eyes, tuft, belly, skin, furC, furD, metalFur: !!sp.metal }, traits);

  const eyeBars = [];
  if (w2) applyWave2({ part, toon, root, head, arms, eyes, tuft, eyeBars }, w2);
  if (w2?.glass) for (const t of tuft) t.visible = true; // the hairstyle comes back as a glass outline
  if (stripeM) {
    // where each fur vertex is: head space on the head, root space elsewhere, and which part
    root.updateMatrixWorld(true);
    const limbs = new Set();
    for (const g of [...Object.values(arms), ...legs, ...feet, tail, tip]) g.traverse((o) => limbs.add(o));
    const v = new THREE.Vector3();
    root.traverse((m) => {
      if (!m.isMesh || m.material !== stripeM) return;
      let onHead = false;
      for (let o = m; o; o = o.parent) if (o === head) onHead = true;
      const allGlass = w2.glass && (tuft.includes(m) || cheekFur.includes(m));
      const pos = m.geometry.getAttribute("position"), pp = new Float32Array(pos.count * 3), part = new Float32Array(pos.count).fill(allGlass ? 3 : onHead ? 0 : limbs.has(m) ? 2 : 1);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (onHead) head.worldToLocal(v);
        pp.set([v.x, v.y, v.z], i * 3);
      }
      m.geometry.setAttribute("ppos", new THREE.BufferAttribute(pp, 3));
      m.geometry.setAttribute("ppart", new THREE.BufferAttribute(part, 1));
    });
  }
  const anim = { eyes: [], tubes: [] };
  if (stripeM && w2.glass) {
    // Glass back (spec.glass): each painted candle is a solid tube straight through the monke,
    // front to back, so the front stays the NFT and the back shows the same chart, mirrored,
    // through the glass. The inside is lined dark so the tubes stand out. spec.glass.eyeTubes:
    // the eyes go through too and glow out of the back of the head.
    root.updateMatrixWorld(true);
    const lining = new THREE.MeshToonMaterial({ color: col([30, 31, 44]), gradientMap: gradient(), side: THREE.BackSide });
    lining.userData.key = "lining";
    for (const m of [neck, torso]) { const l = new THREE.Mesh(m.geometry, lining); l.scale.setScalar(0.985); m.add(l); }
    // a dark wall across the middle of the head and body, so the face, muzzle and belly (which
    // sit partly inside) don't show through the glass; the tubes cross it
    const wallM = new THREE.MeshToonMaterial({ color: col([30, 31, 44]), gradientMap: gradient(), side: THREE.DoubleSide });
    // Glass parts show only their outline: a depth-only copy drawn first hides the far side of the
    // ink shell, so just the rim is left, then the smoked glass goes over. The ears are clear glass
    // (outline only) and the hairstyle is back as glass.
    const depthM = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }); depthM.userData = { key: "glass-depth", renderOrder: 0.5 };
    const inkG = new THREE.MeshBasicMaterial({ color: 0x17101f, side: THREE.BackSide, transparent: true }); inkG.userData = { key: "glass-ink", renderOrder: 0.6 };
    const earG = new THREE.MeshToonMaterial({ color: col(w2.stripes.light), gradientMap: gradient(), transparent: true, opacity: 0.08 }); earG.userData = { key: "glass-ear", renderOrder: 1 };
    stripeM.userData.renderOrder = 1;
    for (const e of earShells) e.material = earG;
    for (const e of earInners) e.visible = false;
    for (const m of [skull, neck, torso, ...tuft, ...cheekFur, ...earShells]) {
      m.renderOrder = 1;
      for (const c of m.children) if (c.isMesh && c.material.side === THREE.BackSide && c.material !== lining) { c.material = inkG; c.renderOrder = 0.6; }
      const d = new THREE.Mesh(m.geometry, depthM); d.renderOrder = 0.5; m.add(d);
    }
    wallM.userData.key = "lining-wall";
    for (const [space, rx, ry, pos] of [[head, 5.8, 4.95, [0, 0, 0.9]], [root, 4.0, 4.5, [0, 8.6, 0.6]], [root, 1.45, 2.3, [0, 12.2, 0.4]]]) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(1, 40), wallM); w.scale.set(rx, ry, 1); w.position.set(...pos); space.add(w);
    }
    const ray = new THREE.Raycaster(), tubeM = new Map();
    const matFor = (c, glow, opacity = 1) => {
      const k = c.join() + glow + "/" + opacity;
      if (!tubeM.has(k)) {
        const mm = new THREE.MeshToonMaterial({ color: col(c), emissive: col(c), emissiveIntensity: glow, gradientMap: gradient(), transparent: opacity < 1, opacity });
        mm.userData.key = "tube:" + k; tubeM.set(k, mm);
        if (opacity < 1) mm.userData.renderOrder = -1; // see-through tubes draw before the glass
      }
      return tubeM.get(k);
    };
    // depth of a shell at (x, y) in the given space, front and back surface
    const through = (meshes, space, x, y) => {
      const zs = [];
      for (const dz of [-1, 1]) {
        const o = new THREE.Vector3(x, y, dz * 40), d = new THREE.Vector3(0, 0, -dz);
        space.localToWorld(o); d.transformDirection(space.matrixWorld);
        ray.set(o, d); const h = ray.intersectObjects(meshes, false)[0];
        if (h) zs.push(space.worldToLocal(h.point.clone()).z);
      }
      return zs.length === 2 ? zs : null;
    };
    // a tube fits inside the shell at all four corners (shrunk until it does), so it never pokes out
    const tube = (space, meshes, x, y, w, h, c, glow, opacity = 1, maxZ = 1e9) => {
      for (let k = 0; k < 6; k++, w *= 0.85, h *= 0.9) {
        let lo = -1e9, hi = 1e9, ok = true;
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
          const z = through(meshes, space, x + dx * w / 2, y + dy * h / 2); if (!z) { ok = false; break; }
          lo = Math.max(lo, z[0]); hi = Math.min(hi, z[1], maxZ);
        }
        if (!ok || hi - lo < 0.5) continue;
        const len = (hi - lo) - 0.25, t = new THREE.Mesh(new THREE.BoxGeometry(w, h, len), matFor(c, glow, opacity));
        t.position.set(x, y, (lo + hi) / 2); t.renderOrder = t.material.userData.renderOrder || 0; space.add(t); anim.tubes.push(t); return { t, lo, hi, w, h, len };
      }
    };
    for (const c of w2.candles || []) {
      const w = c.w || 1;
      if (c.on === "head") {
        if (w2.glass.brain !== false) continue; // the brain's crown shows the top chart instead
        const y = c.row >= 8 ? 0.8 + (9 - c.row) * 1.07 : 3.3 + (7.5 - c.row) * 0.8;
        tube(head, [skull], (c.col + w / 2 - 9) * 1.2, y, w * 1.2 * 0.92, (c.row >= 8 ? 1.07 : 0.8) * 0.9, c.c, 0.25);
      } else {
        // the pixel's spot on the body (same mapping as the fur shader), then straight through
        const L = c.row <= 12 ? 5 : c.row === 13 ? 4 : 3, R = c.row <= 12 ? 7 : c.row === 13 ? 8 : 9;
        const ang = 2.6 - (c.col + w / 2 - L) / (R + 1 - L) * 2.4, y = 12 - (c.row + 0.5 - 13) * 1.25;
        const d = new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang)), o = new THREE.Vector3(0, y, 0).addScaledVector(d, 30);
        root.localToWorld(o); ray.set(o, d.clone().negate().transformDirection(root.matrixWorld));
        const hit = ray.intersectObjects([neck, torso], false)[0]; if (!hit) continue;
        const p = root.worldToLocal(hit.point.clone());
        tube(root, [neck, torso], p.x * 0.9, y, 1.15 * w, 1.25 * 0.9, c.c, 0.25);
      }
    }

    // ── The brain (owner 2026-12-15, option C): a cartoon brain floating in the glass head with the
    // chart standing on it as a crown of candle tubes, rising left to right as you look from behind
    // (the kart camera), and a spine of candles from the back up through the neck into it. ──
    const brain = new THREE.Group(); brain.position.set(0, 1.9, -0.9); head.add(brain);
    const brainM = new THREE.MeshToonMaterial({ color: col(mix(w2.skin || skin, [255, 190, 220], 0.4)), emissive: col(mix(w2.skin || skin, [255, 190, 220], 0.4)), emissiveIntensity: 0.45, gradientMap: gradient() });
    brainM.userData.key = "brain";
    for (const sx of [-1, 1]) {
      // a hemisphere with wandering folds: the radius dips along a few wavy grooves
      const g = new THREE.SphereGeometry(1, 48, 32), pa = g.getAttribute("position"), v = new THREE.Vector3();
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i);
        const th = Math.atan2(v.z, v.x) * sx, ph = Math.acos(Math.max(-1, Math.min(1, v.y)));
        const fold = Math.abs(Math.sin(5 * ph + 1.6 * Math.sin(3 * th + sx)) * Math.sin(4 * th + 1.3 * Math.sin(5 * ph)));
        v.multiplyScalar(1 - 0.16 * Math.pow(1 - fold, 3)); // narrow deep grooves between plump folds
        if (v.x * sx < 0) v.x *= 0.45; // flat inner face where the halves meet
        pa.setXYZ(i, v.x, v.y, v.z);
      }
      g.computeVertexNormals();
      const h = part(g, brainM); h.scale.set(1.5, 1.45, 2.4); h.position.set(sx * 0.9, 0, 0); brain.add(h);
    }
    // the crown: the top-of-head chart (green bar, green | red) as a rising row of candle tubes
    const crown = [];
    const seq = [[G0(), 0.6], [G0(), 0.85], [R0(), 0.55], [G0(), 1.1], [G0(), 1.35], [R0(), 0.8], [G0(), 1.6]];
    function G0() { return w2.eyes?.color || [73, 191, 0]; }
    function R0() { return [191, 0, 0]; }
    seq.forEach(([c, hgt], i) => {
      const x = 2.1 - i * 0.7;                       // +x (viewer's left from behind) → −x (right)
      const top = 1.45 * Math.sqrt(Math.max(0.05, 1 - Math.pow((Math.abs(x) - 0.9) / 1.5, 2))) - 0.2;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.55, hgt, 0.55), matFor(c, 0.35).clone()); // own material: it pulses
      t.geometry.translate(0, hgt / 2, 0); t.position.set(x, top, -0.4); brain.add(t);
      t.userData.red = c[0] > c[1]; crown.push(t);
    });
    anim.brain = brain; anim.crown = crown;
    // the spine: candle "vertebrae" from the middle of the back up the neck into the brain
    const spine = [];
    const spineAt = [[6.6, -2.2], [8.0, -2.4], [9.4, -2.3], [10.8, -1.8], [12.0, -0.9], [13.2, -0.8], [14.4, -0.9], [15.6, -1.0]];
    spineAt.forEach(([y, z], i) => {
      const c = i === 3 ? [191, 0, 0] : G0();       // red at the shoulders, like the art
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.7, 0.85), matFor(c, 0.3)); t.position.set(-0.2, y, z); root.add(t); spine.push(t);
    });
    // the top of the spine reaches into the head and plugs into the brain stem
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.9, 10), brainM); stem.position.set(0, -2.45, -0.1); brain.add(stem);
    anim.spine = spine;
    if (w2.glass.eyeTubes) {
      // eye tubes: a see-through green tube round a bright core, and a soft glow where each
      // comes out on the back of the head
      const ec = w2.eyes?.color || [73, 191, 0], core = ec.map((v) => Math.min(255, v + 110));
      const coreM = new THREE.MeshBasicMaterial({ color: col(core) }); coreM.userData.key = "eyecore";
      const N = 32, halo = new Uint8Array(N * N * 4);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const dx = (i + 0.5) / N * 2 - 1, dy = (j + 0.5) / N * 2 - 1, a = Math.max(0, 1 - Math.hypot(dx, dy));
        halo.set([...core, Math.round(255 * a * a * a)], (j * N + i) * 4);
      }
      const haloT = new THREE.DataTexture(halo, N, N); haloT.colorSpace = THREE.SRGBColorSpace; haloT.magFilter = haloT.minFilter = THREE.LinearFilter; haloT.needsUpdate = true;
      const haloM = new THREE.MeshBasicMaterial({ map: haloT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 });
      haloM.userData.key = "eyehalo"; haloM.userData.renderOrder = 1;
      for (const e of eyes) {
        const zb = through([skull], head, e.eye.position.x, e.eye.position.y);
        const r = tube(head, [skull], e.eye.position.x, e.eye.position.y, 1.9, 0.9, ec, 0.9, 0.8, zb ? zb[0] + 1.3 : -1.2); // a short glowing bar just inside the glass, clear of the brain
        if (!r) continue;
        anim.tubes.pop(); anim.eyes.push(r.t);
        const c = new THREE.Mesh(new THREE.BoxGeometry(r.w * 0.7, r.h * 0.55, r.len + 0.1), coreM); c.position.copy(r.t.position); head.add(c); anim.eyes.push(c);
        const z = through([skull], head, r.t.position.x, r.t.position.y);
        const g = new THREE.Mesh(new THREE.PlaneGeometry(r.w * 1.6, r.h * 2.4), haloM);
        g.position.set(r.t.position.x, r.t.position.y, (z ? z[0] : r.lo) - 0.08); g.rotation.y = Math.PI; g.renderOrder = 1; head.add(g); anim.eyes.push(g);
      }
    }
  }
  if (patchPx) {
    // Map each fur vertex onto the NFT art: head points onto the head pixels, body points onto
    // the 3 visible body rows. Skin and background pixels fall back to the plating colour.
    root.updateMatrixWorld(true);
    const bg = patchPx[0][0], near = (a, b, d) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < d;
    const pick = (row, c) => {
      const r = Math.min(15, Math.max(0, Math.floor(row))), q = Math.min(15, Math.max(0, Math.floor(c))), px = patchPx[r][q];
      if (px[3] < 128 || near(px, bg, 40) || near(px, skin, 60) || near(px, [0, 0, 0], 60)) return furC;
      // bright, grey plating reads white under the lights: bring it down to brushed metal
      const hi = Math.max(px[0], px[1], px[2]), lo = Math.min(px[0], px[1], px[2]);
      return hi > 140 && hi - lo < 40 ? px.slice(0, 3).map((x) => Math.round(x * 0.8)) : px;
    };
    const v = new THREE.Vector3(), hl = new THREE.Vector3();
    for (const m of gradientParts) {
      const pos = m.geometry.getAttribute("position"), cl = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        let c;
        // the art is a 3/4 view, face toward the right: its columns run from the face (front)
        // round the side to the back of the head, so a point takes the column for its angle
        // round the body (both sides take the visible side's colours)
        if (v.y > 13.0) { hl.copy(v); head.worldToLocal(hl); const ang = Math.abs(Math.atan2(hl.x, hl.z)); c = pick(8.5 - hl.y * 0.72, 10.4 - (Math.min(ang, 2.2) / 2.2) * 5.8); }
        else { const ang = Math.abs(Math.atan2(v.x, v.z)); c = pick(12.3 + (12.6 - v.y) * 0.9, 8.6 - (Math.min(ang, 2.4) / 2.4) * 5.2); }
        const cc = col(c); cl.set([cc.r, cc.g, cc.b], i * 3);
      }
      m.geometry.setAttribute("color", new THREE.BufferAttribute(cl, 3));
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
  // Live parts (kart): the eyes look into the turn and blink; the candle tubes sway against it with a
  // little lag and bob over bumps. They are kept out of the kart's part-merge (userData.keep).
  let update = null;
  if (anim.eyes.length || anim.tubes.length || anim.brain) {
    for (const b of eyeBars) anim.eyes.push(b);
    for (const o of [...anim.eyes, ...anim.tubes, ...(anim.spine || []), ...(anim.brain ? [anim.brain] : [])]) { o.userData.keep = true; o.userData.base = o.position.clone(); o.userData.sy = o.scale.y; }
    const B = { x: 0, vx: 0, y: 0, vy: 0, z: 0, vz: 0, roll: 0, vroll: 0, sq: 1, vsq: 0, spin: 0, wasAir: false, pulse: 0, flare: 0, wasHit: false };
    let look = 0, sway = 0, swayV = 0, bob = 0, nextBlink = 2 + Math.random() * 3, blinkT = -1;
    update = (dt, { steer = 0, heave = 0, drift = false, boost = false, brake = false, air = false, trick = false, hit = false } = {}) => {
      dt = Math.min(dt, 0.05);
      look += (-steer * (drift ? 0.7 : 0.5) - look) * Math.min(1, dt * 8);
      swayV += ((steer * 0.35 - sway) * 60 - swayV * 7) * dt; sway += swayV * dt;  // spring: lags, overshoots a little
      bob += (Math.max(-0.4, Math.min(0.4, heave * 0.2)) - bob) * Math.min(1, dt * 10);
      nextBlink -= dt; if (nextBlink <= 0) { blinkT = 0; nextBlink = 2.5 + Math.random() * 3.5; }
      let lid = 1; if (blinkT >= 0) { blinkT += dt; lid = blinkT < 0.07 ? 1 - blinkT / 0.07 : blinkT < 0.16 ? (blinkT - 0.07) / 0.09 : 1; lid = Math.max(0.08, lid); if (blinkT >= 0.16) blinkT = -1; }
      for (const o of anim.eyes) { o.position.x = o.userData.base.x + look * 0.45; o.scale.y = o.userData.sy * lid; }
      for (const o of anim.tubes) { o.position.x = o.userData.base.x + sway; o.position.y = o.userData.base.y + bob; }
      if (anim.brain) {
        // cartoony jar physics: springs that lag and overshoot
        const spr = (k, c, tgt, p, v) => v + ((tgt - p) * k - v * c) * dt;
        B.vx = spr(70, 5, steer * 0.9, B.x, B.vx); B.x += B.vx * dt;                  // sloshes out of the turn
        B.vroll = spr(60, 5, -steer * 0.35 * (drift ? 1.6 : 1), B.roll, B.vroll); B.roll += B.vroll * dt;
        if (air) B.vy += (1.4 - B.y) * 8 * dt; B.vy = spr(80, 6, air ? 0.9 : 0, B.y, B.vy); B.y += B.vy * dt;  // floats up in the air
        if (B.wasAir && !air) B.vsq -= 6;                                            // squish on landing
        B.vsq = spr(120, 8, 1, B.sq, B.vsq); B.sq += B.vsq * dt;
        if (brake || (hit && !B.wasHit)) { B.vz += (hit ? 9 : 3) * dt * 60 * 0.02; B.flare = 1; } // lurch forward, red flares
        B.vz = spr(70, 6, 0, B.z, B.vz); B.z += B.vz * dt;
        if (trick) B.spin += dt * 9; else B.spin += (Math.round(B.spin / (Math.PI * 2)) * Math.PI * 2 - B.spin) * Math.min(1, dt * 6);
        B.wasAir = air; B.wasHit = hit;
        B.pulse += ((boost ? 1 : 0) - B.pulse) * Math.min(1, dt * 6); B.flare = Math.max(0, B.flare - dt * 2.5);
        const b = anim.brain, bb = b.userData.base;
        b.position.set(bb.x + Math.max(-0.8, Math.min(0.8, B.x)), bb.y + B.y + bob * 0.5, bb.z + Math.max(-0.7, Math.min(0.9, B.z)));
        b.rotation.set(0, B.spin, B.roll);
        b.scale.set(1 + (1 - B.sq) * 0.6, B.sq, 1 + (1 - B.sq) * 0.6);
        const tt = performance.now() / 1000;
        anim.crown.forEach((c, i) => {
          const pump = c.userData.red ? 0 : B.pulse * (0.35 + 0.25 * Math.sin(tt * 14 + i));
          c.scale.y = 1 + pump + (c.userData.red ? B.flare * 0.5 : 0);
          c.material.emissiveIntensity = c.userData.red ? 0.35 + B.flare * 1.2 : 0.35 + B.pulse * 0.8;
        });
        anim.spine.forEach((o, i) => {   // bends with the brain, more toward the top
          const f = i / (anim.spine.length - 1);
          o.position.x = o.userData.base.x + B.x * f * f * 0.9; o.position.z = o.userData.base.z + B.z * f * f * 0.6;
        });
      }
    };
  }
  return { root, head, arms, hands, elbows, legs, feet, tail, tip, eyes, update };
}
