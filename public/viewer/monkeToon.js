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
    const U = { uDark: { value: col(w2.stripes.dark) }, uLight: { value: col(w2.stripes.light) }, uPix: { value: pix }, uWin: { value: w2.window ? 1 : 0 } };
    if (w2.window) stripeM.transparent = true;
    stripeM.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = "attribute vec3 ppos;\nattribute float ppart;\nvarying vec3 vP;\nvarying float vPart;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvP = ppos; vPart = ppart;");
      sh.fragmentShader = `uniform vec3 uDark; uniform vec3 uLight; uniform sampler2D uPix; uniform float uWin; varying vec3 vP; varying float vPart;
vec3 furAt() {
  float row, col = -1.0, ang = atan(-vP.x, vP.z);  // 0 at the front, + toward the monke's right (−x)
  if (vPart < 0.5) {                                // head (head space)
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
` + sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= furAt();\n// glass window (spec.window): a band at eye height across the back of the head, with a dark rim\nif (uWin > 0.5 && vPart < 0.5) { float band = smoothstep(-0.4, 0.1, vP.y) * (1.0 - smoothstep(1.6, 2.1, vP.y)) * smoothstep(-0.8, -1.8, vP.z) * (1.0 - smoothstep(3.6, 4.4, abs(vP.x))); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.07, 0.06, 0.1), clamp(band * (1.0 - band) * 4.0, 0.0, 1.0)); diffuseColor.a *= mix(1.0, 0.22, smoothstep(0.55, 0.9, band)); }");
    };
    stripeM.customProgramCacheKey = () => "om-chartfur-w";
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
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group(); ear.position.set(sx * 5.75, -0.5, 0.5); ear.rotation.y = sx * 0.45; head.add(ear);
    ear.add(part(sphere(2.35, 0.5, 1.02, 0.95, 24), skinM));
    const inner = part(sphere(1.45, 0.32, 0.82, 0.72, 18), earIn, { outline: false }); inner.position.set(sx * 0.55, -0.1, 0.15); ear.add(inner);
  }
  // spiky tuft swept back and to the side, and spiky cheek fur at the jaw
  const tuft = [];
  for (const [x, y, z, h, rz, rx] of [[-0.9, 5.0, 0.9, 3.4, 0.55, -0.5], [0.6, 5.2, 0.3, 3.0, -0.15, -0.7], [1.9, 4.7, -0.2, 2.4, -0.7, -0.6]]) {
    const c = new THREE.ConeGeometry(1.0, h, 10); c.translate(0, h / 2, 0);
    const t = part(c, furM()); t.position.set(x, y - 0.6, z); t.rotation.set(rx, 0, rz); head.add(t); tuft.push(t);
  }
  for (const sx of [-1, 1]) for (const [y, z, h, a] of [[-2.2, 2.2, 2.2, 0.55], [-3.2, 1.4, 1.8, 0.85]]) {
    const c = new THREE.ConeGeometry(0.85, h, 8); c.translate(0, h / 2, 0);
    const t = part(c, furM()); t.position.set(sx * 4.9, y, z); t.rotation.z = -sx * (Math.PI / 2 + a); head.add(t);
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
      const pos = m.geometry.getAttribute("position"), pp = new Float32Array(pos.count * 3), part = new Float32Array(pos.count).fill(onHead ? 0 : limbs.has(m) ? 2 : 1);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
        if (onHead) head.worldToLocal(v);
        pp.set([v.x, v.y, v.z], i * 3);
      }
      m.geometry.setAttribute("ppos", new THREE.BufferAttribute(pp, 3));
      m.geometry.setAttribute("ppart", new THREE.BufferAttribute(part, 1));
    });
  }
  // ── Wave 2 extras for the kart (owner 2026-12-16): the hairstyle as candles and one big candle
  // down the back, both opaque and chunky so they read from the kart camera. ──
  const live = { eyes: [], crest: [], spine: [] };
  if (w2?.crest || w2?.spine) root.updateMatrixWorld(true);
  const G = w2?.eyes?.color || [73, 191, 0], RED = [191, 0, 0];
  const candleM = (c) => { const m = new THREE.MeshToonMaterial({ color: col(c), emissive: col(c), emissiveIntensity: 0.15, gradientMap: gradient() }); m.userData.key = "candle:" + c.join() + ":" + Math.random(); m.userData.base = c; return m; };
  if (w2?.crest) {
    // The original OnlyMonkes spiky tuft, made of candles: chunky bars fanned over the top of the
    // head and swept back like the tuft, rising left to right as you see it from behind.
    const seq = [[G, 1.3], [G, 1.7], [RED, 1.2], [G, 2.1], [G, 2.6]];
    seq.forEach(([c, h], i) => {
      const x = 1.8 - i * 0.9, y = 5.14 * Math.sqrt(1 - (x / 6.04) ** 2) - 0.45;
      const g = new THREE.BoxGeometry(0.85, h, 0.85); g.translate(0, h / 2, 0);
      const b = part(g, candleM(c)); b.position.set(x, y, -0.4); b.rotation.set(-0.38, 0, -x * 0.1); head.add(b);
      b.userData.red = c === RED; live.crest.push(b);
    });
  }
  if (w2?.spine) {
    // One big green candle up the back, stopping at the base of the skull where a spine would.
    // It's a stack of thin slices on the curve of the back and neck, so it can bend: it leans
    // into turns, squashes on bumps and landings, and whips a little on boost.
    const ray = new THREE.Raycaster();
    const N = 16, y0 = 5.6, y1 = 14.6, mat = candleM(G);
    for (let i = 0; i < N; i++) {
      const y = y0 + (y1 - y0) * (i + 0.5) / N;
      const o = new THREE.Vector3(0, y, -30), d = new THREE.Vector3(0, 0, 1);
      root.localToWorld(o); d.transformDirection(root.matrixWorld); ray.set(o, d);
      const h = ray.intersectObjects([torso, neck], false)[0]; if (!h) continue;
      const p = root.worldToLocal(h.point.clone()).add(new THREE.Vector3(0, 0, -0.25));
      const sl = new THREE.Mesh(new THREE.BoxGeometry(1.5, (y1 - y0) / N + 0.08, 0.9), mat);
      sl.position.copy(p); sl.userData.t = (i + 0.5) / N; root.add(sl); live.spine.push(sl);
    }
    // tilt each slice along the curve
    live.spine.forEach((sl, i) => { const a = live.spine[Math.max(0, i - 1)].position, b = live.spine[Math.min(live.spine.length - 1, i + 1)].position; sl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); });
  }
  if (w2?.window) {
    // behind the window: a dark inside and the cube eyes, seen from the back (they move and blink
    // with the front ones)
    const dark = new THREE.MeshToonMaterial({ color: col([22, 22, 32]), gradientMap: gradient(), side: THREE.BackSide }); dark.userData.key = "window-inside";
    const lin = new THREE.Mesh(skull.geometry, dark); lin.scale.setScalar(0.985); skull.add(lin);
    const wall = new THREE.Mesh(new THREE.CircleGeometry(1, 40), dark.clone()); wall.material.side = THREE.DoubleSide; wall.material.userData.key = "window-wall";
    wall.scale.set(5.8, 4.95, 1); wall.position.set(0, 0, 0.9); head.add(wall);
    const em = candleM(G); em.emissiveIntensity = 0.5;
    for (const e of eyes) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.85, 0.85), em);
      c.position.set(e.eye.position.x, e.eye.position.y, -3.6); head.add(c); eyeBars.push(c);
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
  // Live parts in the kart (driver.update from the race loop; kept out of the part-merge): the eyes
  // look into the turn and blink, the spine sways in sections, the crest pumps and glows on boost
  // and flashes green when you pass someone, red when you're passed.
  let update = null;
  live.eyes = eyeBars;
  if (live.eyes.length || live.crest.length || live.spine.length) {
    for (const o of [...live.eyes, ...live.crest, ...live.spine]) { o.userData.keep = true; o.userData.bp = o.position.clone(); o.userData.br = o.rotation.clone(); o.userData.sy = o.scale.y; }
    let look = 0, sway = 0, swayV = 0, nextBlink = 2 + Math.random() * 3, blinkT = -1, pulse = 0, flash = 0, flashC = null, lastPlace = 0;
    const tmp = new THREE.Color();
    let bob = 0, bobV = 0, wasAir = false, whip = 0;
    update = (dt, { steer = 0, drift = false, boost = false, place = 0, heave = 0, air = false } = {}) => {
      dt = Math.min(dt, 0.05);
      look += (-steer * (drift ? 0.7 : 0.5) - look) * Math.min(1, dt * 8);
      swayV += ((steer * 0.5 - sway) * 55 - swayV * 6) * dt; sway += swayV * dt;     // springy: lags and overshoots
      nextBlink -= dt; if (nextBlink <= 0) { blinkT = 0; nextBlink = 2.5 + Math.random() * 3.5; }
      let lid = 1; if (blinkT >= 0) { blinkT += dt; lid = blinkT < 0.07 ? 1 - blinkT / 0.07 : blinkT < 0.16 ? (blinkT - 0.07) / 0.09 : 1; lid = Math.max(0.08, lid); if (blinkT >= 0.16) blinkT = -1; }
      for (const o of live.eyes) { o.position.x = o.userData.bp.x + look * 0.45; o.scale.y = o.userData.sy * lid; }
      // spine: bends like a rod fixed at the bottom (offset grows with t²), squashes on bumps/landings
      bobV += ((Math.max(-0.5, Math.min(0.5, heave * 0.25)) - bob) * 90 - bobV * 7) * dt; if (wasAir && !air) bobV -= 4; wasAir = air; bob += bobV * dt;
      whip += ((boost ? 1 : 0) - whip) * Math.min(1, dt * 5);
      const bend = sway * 1.6 + Math.sin(performance.now() / 70) * whip * 0.12;
      live.spine.forEach((o) => {
        const t = o.userData.t;
        o.position.x = o.userData.bp.x + bend * t * t;
        o.position.y = o.userData.bp.y * (1 + Math.min(0, bob) * 0.02) + bob * t * 0.6;
        o.rotation.set(o.userData.br.x, o.userData.br.y, o.userData.br.z - Math.atan(2 * bend * t / 9));
      });
      if (place && lastPlace && place !== lastPlace) { flash = 1; flashC = place < lastPlace ? G : RED; }
      if (place) lastPlace = place;
      pulse += ((boost ? 1 : 0) - pulse) * Math.min(1, dt * 6); flash = Math.max(0, flash - dt * 1.6);
      const t = performance.now() / 1000;
      live.crest.forEach((o, i) => {
        o.scale.y = o.userData.sy * (1 + pulse * (0.3 + 0.2 * Math.sin(t * 14 + i * 1.3)));
        o.rotation.z = o.userData.br.z + sway * 0.08;
        const m = o.material;
        if (flash > 0) { m.emissive.copy(col(flashC)); m.emissiveIntensity = 0.15 + flash * 1.4; }
        else { m.emissive.copy(col(m.userData.base)); m.emissiveIntensity = 0.15 + pulse * 0.9; }
      });
    };
  }
  return { root, head, arms, hands, elbows, legs, feet, tail, tip, eyes, update };
}
