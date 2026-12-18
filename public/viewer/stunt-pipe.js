// StuntMonke half pipe (Ashman, 2026-12-17): the 3D pipe for the "Red Sky Pipe" level. Two curved walls (the quarter-pipe
// wedges, whose big side faces are the pipe's cheeks), the flat bottom, a deck and coping at each lip, and a mural wall behind
// the rider. The cheeks and the mural are covered in graffiti (tags, bubble throw-ups, stars, drips, a spray-can monke).
// Everything is in view coordinates (the page folds the ride's unfolded line back into the pipe, see stunt-sim.js pipeView).
import * as THREE from "three";
import { S, lam, box, canvasTex, rand, basic, tube, V } from "/viewer/stunt-parts.js";
import { PIPE, pipeProfile } from "/viewer/stunt-sim.js";

const DEPTH = 56;
const COLORS = ["#ff2d95", "#22e0ff", "#ffe135", "#7dff3a", "#ff7a1a", "#b44dff", "#ffffff", "#ff3b3b"];
const WORDS = ["MONKE", "SAGA", "BANANA", "OOK!", "SEND IT", "RAD", "HELL YEAH", "STUNT", "NO FEAR", "AIR", "MONKES", "RIDE", "BIG AIR", "OG", "WILD", "KONG"];

/** Graffiti on a concrete wall: bubble throw-ups with outlines, tags, stars, arrows, a crown, a monke face, drips and splatter. */
export function graffitiTex(w, h, seed, base = "#8f8a90") {
  return canvasTex(w, h, (g) => {
    const r = rand(seed), pick = (a) => a[Math.floor(r() * a.length)];
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, base); gr.addColorStop(1, "#6e6a72");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(0,0,0,0.10)"; g.lineWidth = 2;                              // concrete panel seams
    for (let x = 0; x < w; x += w / 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = h / 3; y < h; y += h / 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 5); }
    const drips = (x, y, ww, col, n) => { g.fillStyle = col; for (let i = 0; i < n; i++) { const dx = x + r() * ww, len = 14 + r() * h * 0.12; g.fillRect(dx, y, 3, len); g.beginPath(); g.arc(dx + 1.5, y + len, 3.2, 0, 7); g.fill(); } };
    const word = (txt, x, y, size, fill, rot) => {
      g.save(); g.translate(x, y); g.rotate(rot); g.font = `900 italic ${size}px "Arial Black", Impact, system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
      g.lineJoin = "round"; g.lineWidth = size * 0.28; g.strokeStyle = "#0b0b10"; g.strokeText(txt, 5, 6);                    // shadow
      g.lineWidth = size * 0.2; g.strokeStyle = "#101018"; g.strokeText(txt, 0, 0);                                           // outline
      g.fillStyle = fill; g.fillText(txt, 0, 0);
      g.lineWidth = size * 0.05; g.strokeStyle = "rgba(255,255,255,0.85)"; g.strokeText(txt, -size * 0.03, -size * 0.04);     // shine
      g.restore();
    };
    const star = (x, y, s, col) => { g.fillStyle = col; g.strokeStyle = "#101018"; g.lineWidth = 4; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? s * 0.42 : s; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.stroke(); g.fill(); };
    const crown = (x, y, s) => { g.fillStyle = "#ffe135"; g.strokeStyle = "#101018"; g.lineWidth = 4; g.beginPath(); g.moveTo(x - s, y + s * 0.6); g.lineTo(x - s, y - s * 0.4); g.lineTo(x - s * 0.5, y + s * 0.1); g.lineTo(x, y - s * 0.6); g.lineTo(x + s * 0.5, y + s * 0.1); g.lineTo(x + s, y - s * 0.4); g.lineTo(x + s, y + s * 0.6); g.closePath(); g.stroke(); g.fill(); };
    const arrow = (x, y, s, col, rot) => { g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = col; g.strokeStyle = "#101018"; g.lineWidth = 4; g.beginPath(); g.moveTo(-s, -s * 0.2); g.lineTo(s * 0.3, -s * 0.2); g.lineTo(s * 0.3, -s * 0.55); g.lineTo(s, 0); g.lineTo(s * 0.3, s * 0.55); g.lineTo(s * 0.3, s * 0.2); g.lineTo(-s, s * 0.2); g.closePath(); g.stroke(); g.fill(); g.restore(); };
    const monke = (x, y, s) => {
      g.save(); g.translate(x, y); g.lineWidth = 5; g.strokeStyle = "#101018"; g.fillStyle = "#8a5a2b";
      for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * s * 0.95, -s * 0.1, s * 0.38, 0, 7); g.fill(); g.stroke(); }
      g.beginPath(); g.arc(0, 0, s, 0, 7); g.fill(); g.stroke();
      g.fillStyle = "#f0c9a0"; g.beginPath(); g.ellipse(0, s * 0.25, s * 0.65, s * 0.55, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = "#101018"; for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * s * 0.3, -s * 0.05, s * 0.1, 0, 7); g.fill(); }
      g.lineWidth = 4; g.beginPath(); g.arc(0, s * 0.35, s * 0.3, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      g.fillStyle = "#ff3b3b"; g.fillRect(-s * 1.05, -s * 0.62, s * 2.1, s * 0.2);                                          // headband
      g.restore();
    };
    const nBig = Math.max(3, Math.round(w / 420));
    for (let i = 0; i < nBig; i++) {                                                                                       // big throw-ups
      const x = ((i + 0.5) / nBig) * w + (r() - 0.5) * w * 0.05, y = h * (0.3 + r() * 0.4), col = pick(COLORS);
      word(pick(WORDS), x, y, h * (0.2 + r() * 0.1), col, (r() - 0.5) * 0.22);
      drips(x - w / nBig * 0.35, y + h * 0.08, w / nBig * 0.7, col, 4);
    }
    for (let i = 0; i < nBig * 2; i++) word(pick(WORDS), r() * w, h * (0.1 + r() * 0.8), h * (0.07 + r() * 0.05), pick(COLORS), (r() - 0.5) * 0.5);   // tags
    for (let i = 0; i < nBig * 2; i++) star(r() * w, h * (0.1 + r() * 0.8), h * (0.04 + r() * 0.04), pick(COLORS));
    for (let i = 0; i < nBig; i++) arrow(r() * w, h * (0.15 + r() * 0.7), h * 0.07, pick(COLORS), (r() - 0.5) * 1.6);
    for (let i = 0; i < Math.max(1, nBig - 1); i++) crown(r() * w, h * (0.12 + r() * 0.2), h * 0.05);
    monke(w * (0.15 + r() * 0.7), h * 0.62, h * 0.11);
    for (let i = 0; i < 120; i++) { g.fillStyle = pick(COLORS); g.globalAlpha = 0.55; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3, 0, 7); g.fill(); }  // overspray
    g.globalAlpha = 1;
  });
}

let CACHE = null;
function textures() {
  if (CACHE) return CACHE;
  const t = { mural: graffitiTex(2048, 560, 11, "#7d7880"), left: graffitiTex(1024, 512, 23), right: graffitiTex(1024, 512, 37), deckL: graffitiTex(1024, 256, 41, "#8a858c"), deckR: graffitiTex(1024, 256, 53, "#8a858c") };
  for (const k in t) { t[k].anisotropy = 4; t[k].needsUpdate = true; }
  CACHE = t; return t;
}
const CONCRETE = lam(0xa9a5ad), COPING = new THREE.MeshStandardMaterial({ color: 0xd8dde4, metalness: 0.9, roughness: 0.25 }), RAIL = lam(0x6a7078);

/** A wall wedge: the filled shape under the pipe curve for one side (mirror = the right wall). Its front face (the cheek) gets the graffiti. */
function wedge(mirror, tex) {
  const { E, H, W } = PIPE, sh = new THREE.Shape(), N = 28;
  const X = (v) => (mirror ? W - v : v) * S;
  sh.moveTo(X(0), 0); sh.lineTo(X(0), H * S);
  for (let i = 1; i <= N; i++) { const v = (E * i) / N; sh.lineTo(X(v), pipeProfile(v) * S); }
  sh.lineTo(X(E), 0); sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: DEPTH, bevelEnabled: false, curveSegments: 4 });
  const uv = geo.attributes.uv, pos = geo.attributes.position, g0 = geo.groups[0];
  const x0 = Math.min(X(0), X(E)), ww = E * S;
  for (let i = g0.start; i < g0.start + g0.count; i++) { const k = geo.index ? geo.index.getX(i) : i; uv.setXY(k, (pos.getX(k) - x0) / ww, pos.getY(k) / (H * S)); }   // cheek: one graffiti picture
  uv.needsUpdate = true;
  const m = new THREE.Mesh(geo, [new THREE.MeshLambertMaterial({ map: tex }), CONCRETE]);
  m.position.z = -DEPTH / 2; return m;
}

/** The whole pipe, in view units. Added to the ramp group by the page. */
export function buildPipe() {
  const { E, H, W } = PIPE, T = textures(), g = new THREE.Group();
  g.add(wedge(false, T.left), wedge(true, T.right));
  const floor = box((W - 2 * E) * S, 1.2, DEPTH, lam(0x77737c)); floor.position.set((W * S) / 2, -0.5, 0); g.add(floor);             // flat bottom (top just under the wheels)
  for (const x of [E + 1.4, W - E - 1.4]) { const line = box(1.4, 0.15, DEPTH * 0.9, basic(0xffe135)); line.position.set(x * S, 0.15, 0); g.add(line); }
  const mural = new THREE.Mesh(new THREE.PlaneGeometry(W * S, H * S * 1.02), new THREE.MeshBasicMaterial({ map: T.mural, color: 0xe6e0e6 }));   // the wall behind the rider
  mural.position.set((W * S) / 2, (H * S * 1.02) / 2, -DEPTH / 2 - 0.4); g.add(mural);
  const DECK = 22 * S;
  for (const [left, tex] of [[true, T.deckL], [false, T.deckR]]) {                                                                // decks above the lips
    const d = new THREE.Mesh(new THREE.BoxGeometry(DECK, H * S, DEPTH), [CONCRETE, CONCRETE, CONCRETE, CONCRETE, new THREE.MeshLambertMaterial({ map: tex }), CONCRETE]);
    d.position.set(left ? -DECK / 2 : W * S + DECK / 2, (H * S) / 2, 0); g.add(d);
    const cop = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, DEPTH + 2, 14), COPING); cop.rotation.x = Math.PI / 2;
    cop.position.set(left ? 0 : W * S, H * S + 0.3, 0); g.add(cop);                                                              // steel coping on the lip
    for (let i = 0; i < 6; i++) { const px = (left ? -14 : W * S + 14) + (left ? -1 : 1) * i * 40; g.add(tube(V(px, H * S, DEPTH / 2 - 3), V(px, H * S + 17, DEPTH / 2 - 3), 0.7, RAIL)); }   // railing posts
    const bar = box(DECK - 28, 1.2, 1.2, RAIL); bar.position.set(left ? -DECK / 2 - 14 : W * S + DECK / 2 + 14, H * S + 16, DEPTH / 2 - 3); g.add(bar);
  }
  return g;
}
