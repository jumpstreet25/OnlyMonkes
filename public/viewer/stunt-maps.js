// StuntMonke maps (2026-12-16, Ashman): Banana Boulevard, Highway, Sunset Cliffs and Cyber City, plus
// a holiday map around Christmas, New Year's, Halloween, Thanksgiving, the 4th of July and Easter
// (holidayOn). Each map builds its own sky, light, street, backdrop, props and effects (snow,
// leaves, petals, fireworks). The ramp layout of each map is in stunt-sim.js MAP_RAMPS.
// buildWorld(scene, id) → { update(camX, dt), dispose() }.
import * as THREE from "three";
import { INFERNO_RIDES } from "/viewer/stunt-sim.js";
import { V, lam, tube, box, rand, gradientTex, canvasTex, basic, slab } from "/viewer/stunt-parts.js";

export const MAPS = {
  boulevard: { name: "Banana Boulevard", emoji: "🏙️", ramps: "boulevard", blurb: "The city street" },
  highway: { name: "Highway", emoji: "🛣️", ramps: "ramps", blurb: "Long and fast" },
  cliffs: { name: "Sunset Cliffs", emoji: "🌅", ramps: "cliffs", blurb: "Hills by the sea" },
  cyber: { name: "Cyber City", emoji: "🌃", ramps: "cyber", blurb: "Neon night, ramps everywhere" },
  christmas: { name: "Christmas Town", emoji: "🎄", ramps: "boulevard", holiday: "Christmas" },
  newyear: { name: "New Year's Eve", emoji: "🎆", ramps: "cyber", holiday: "New Year's" },
  halloween: { name: "Spooky Street", emoji: "🎃", ramps: "boulevard", holiday: "Halloween" },
  thanksgiving: { name: "Harvest Lane", emoji: "🦃", ramps: "cliffs", holiday: "Thanksgiving" },
  july4: { name: "Fourth of July", emoji: "🎇", ramps: "ramps", holiday: "the 4th of July" },
  easter: { name: "Easter Meadow", emoji: "🐣", ramps: "boulevard", holiday: "Easter" },
  // Inferno (2026-12-17, Ashman): endless flaming ramps over toxic waste, only for Storm Kong and Ultra Ape.
  inferno: { name: "Inferno", emoji: "🔥", ramps: "inferno", blurb: "Flaming ramps over toxic waste", locked: INFERNO_RIDES },
  // Inferno levels (2026-12-17, Ashman): Cloud Breaker (steep ramps up into the clouds) and Red Sky Pipe (a huge half pipe)
  clouds: { name: "Cloud Breaker", emoji: "☁️", ramps: "clouds", blurb: "Steep ramps · fly into the clouds", locked: INFERNO_RIDES },
  redpipe: { name: "Red Sky Pipe", emoji: "🛹", ramps: "redpipe", blurb: "A huge half pipe · back and forth", locked: INFERNO_RIDES },
};
export const MAIN_MAPS = ["boulevard", "highway", "cliffs", "cyber"];
export const INFERNO_MAPS = ["inferno", "clouds", "redpipe"];
/** The kind of ride, picked separately from the map (Ashman, 2026-12-17: "Police Chase on Cyber City"). gen = a MAP_RAMPS key;
 *  Classic keeps the map's own ramps. Inferno ignores it. */
export const KINDS = {
  classic: { name: "Classic", emoji: "🏁", blurb: "The map's own ramps" },
  clear: { name: "Clear road", emoji: "🛣️", gen: "highway", blurb: "No ramps" },
  ramps: { name: "Ramps", emoji: "🛫", gen: "ramps", blurb: "Small, medium, large" },
  police: { name: "Police Chase", emoji: "🚓", gen: "police", blurb: "Little ramps · get away!" },
};

function easterSunday(y) { // Anonymous Gregorian computus
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
/** The holiday map that's open on this (local) date, or null. */
export function holidayOn(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate(), md = m * 100 + day, DAY = 86400000;
  if (md >= 1228 || md <= 106) return "newyear";
  if (md >= 1201) return "christmas";
  if (md >= 1015 && md <= 1102) return "halloween";
  const nov1 = new Date(y, 10, 1).getDay(), tg = 1 + ((4 - nov1 + 7) % 7) + 21;
  if (m === 11 && day >= tg - 10 && day <= tg + 3) return "thanksgiving";
  if (md >= 627 && md <= 707) return "july4";
  const e = easterSunday(y).getTime(), t = new Date(y, m - 1, day).getTime();
  if (t >= e - 10 * DAY && t <= e + 3 * DAY) return "easter";
  return null;
}

// ── Themes ──
const T = {
  boulevard: { sky: [[0, "#4f8fe8"], [0.55, "#9cc9f5"], [1, "#ffd9b0"]], fog: 0xf3d7c0, hemi: [0xdcecff, 0x6b5a4a, 1.6], sun: [0xffffff, 2.2],
    road: 0x3a3a44, walk: 0xc9c2b8, curb: 0x9a948c, back: "city", palette: [0xe07a5f, 0xf2cc8f, 0x81b29a, 0x6d8fd6, 0xc77dff, 0xef476f, 0xffd166, 0x9aa5b1, 0xd4a373],
    lamp: "street", far: ["tree", "none"], near: ["hydrant", "none"], skyline: ["blocks", "#8aa3c8"] },
  highway: { sky: [[0, "#3c7fe0"], [0.6, "#a8d3ff"], [1, "#e9f4ff"]], fog: 0xdcebf7, hemi: [0xeaf4ff, 0x5a6b4a, 1.7], sun: [0xffffff, 2.3],
    road: 0x2f3036, walk: 0x6fa857, curb: 0xb9b9b4, back: "highway", lamp: "tall", far: ["none"], near: ["none"], skyline: ["hills", "#7fb069", "#5b8fb9"] },
  cliffs: { sky: [[0, "#2b1650"], [0.45, "#b0306b"], [0.75, "#f2784b"], [1, "#ffd27a"]], fog: 0xd8746a, fogNear: 600, fogFar: 1700, hemi: [0xffc6a0, 0x5a3a5a, 1.4], sun: [0xffb070, 2.4], sunDir: [-0.9, 0.35, 0.3],
    road: 0x43394a, walk: 0xd9b48a, curb: 0x8b6b5a, back: "cliffs", lamp: "none", far: ["palm", "none"], near: ["rock", "none"], skyline: ["headlands", "#5a2a5e"], disc: [0xffe08a, 140, 70], ocean: true },
  cyber: { sky: [[0, "#05010f"], [0.5, "#1a0b3d"], [1, "#3d1a78"]], fog: 0x1a0b3d, fogNear: 500, fogFar: 1600, hemi: [0x6d5dfc, 0x1a1030, 0.9], sun: [0xc0a0ff, 0.8],
    road: 0x15151f, walk: 0x22223a, curb: 0x2e2e50, glowLines: [0x29f3ff, 0xff2bd6], back: "cyber", lamp: "neon", far: ["sign", "none"], near: ["none"], night: true, lit: 0x6ff3ff,
    palette: [0x151a2e, 0x1b1433, 0x101828, 0x231a3a], skyline: ["cyber", "#2a1a5a"] },
  inferno: { sky: [[0, "#1a0508"], [0.45, "#7a1a10"], [0.8, "#e0561a"], [1, "#ffb347"]], fog: 0x6a1a10, fogNear: 500, fogFar: 1500, hemi: [0xff9a60, 0x2a0a0a, 1.0], sun: [0xff7a3a, 1.5], sunDir: [-0.8, 0.4, 0.5],
    road: 0x1d1a20, walk: 0x3a2a2a, curb: 0x5a3a2a, glowLines: [0xff7a1a, 0xffc93c], back: "city", night: true, lit: 0xff7a1a,
    palette: [0x2a1a1a, 0x32201c, 0x241a20, 0x3a2418], bh: [60, 70], lamp: "spooky", far: ["stack", "barrel", "stack", "none"], near: ["barrel", "none"],
    skyline: ["blocks", "#3a0f10"], disc: [0xff5a1a, 130, 95], fx: "embers" },
  clouds: { sky: [[0, "#123a9c"], [0.3, "#3d86f0"], [0.62, "#9fd0ff"], [0.85, "#ffe0bd"], [1, "#fff1dc"]], fog: 0xcfe2fb, fogNear: 700, fogFar: 2000, hemi: [0xeaf4ff, 0x6a7a96, 1.5], sun: [0xffffff, 2.2],
    road: 0x2a2f45, walk: 0x8a93b0, curb: 0x5a6280, glowLines: [0x6ff3ff, 0xffffff], back: "city", palette: [0xb8c4de, 0xc9d3ea, 0xa7b4d3, 0xd4dcf0], bh: [40, 70],
    lamp: "street", far: ["none"], near: ["none"], skyline: ["blocks", "#9fb3d9"], disc: [0xfff3c4, 150, 60], fx: "clouds" },
  redpipe: { sky: [[0, "#3d0505"], [0.4, "#a8130f"], [0.75, "#ff4a2a"], [1, "#ff9a5a"]], fog: 0xe0705a, fogNear: 800, fogFar: 2000, hemi: [0xffc8b0, 0x5a3a3a, 1.5], sun: [0xffd8b0, 1.9], sunDir: [-0.7, 0.6, 0.6],
    road: 0x3a3a44, walk: 0xc9c2b8, curb: 0x9a948c, back: "city", palette: [0xe07a5f, 0xf2cc8f, 0x81b29a, 0x6d8fd6, 0xc77dff, 0xef476f, 0xffd166, 0x9aa5b1, 0xd4a373],
    lamp: "street", far: ["tree", "none"], near: ["hydrant", "none"], skyline: ["blocks", "#8a3a44"], disc: [0xff3a22, 140, 85] },
  christmas: { sky: [[0, "#1d2b53"], [0.6, "#5d4c8e"], [1, "#f0b8b8"]], fog: 0xd9cde3, hemi: [0xdfe8ff, 0x8a8aa0, 1.5], sun: [0xffe6d0, 1.6],
    road: 0x4a4a58, walk: 0xf4f7fb, curb: 0xdde3ea, back: "city", palette: [0xb23a48, 0x2f6b4f, 0xf2e8cf, 0x8c5e3c, 0x386fa4, 0xd9a441], night: true, lit: 0xffd98a,
    lamp: "candy", far: ["xmastree", "gifts", "snowman"], near: ["gifts", "none"], skyline: ["blocks", "#5a5f8c"], decor: "xmas", fx: "snow" },
  newyear: { sky: [[0, "#03040c"], [0.6, "#11163a"], [1, "#2b2f6b"]], fog: 0x11163a, fogNear: 600, fogFar: 1700, hemi: [0x8090ff, 0x202030, 1], sun: [0xffe9b0, 0.8],
    road: 0x24242e, walk: 0x6a6a78, curb: 0x50505e, back: "city", palette: [0x2b2d42, 0x3d405b, 0x22223b, 0x4a4e69], night: true, lit: 0xffe3a3,
    lamp: "street", far: ["none"], near: ["none"], skyline: ["blocks", "#262a5a", true], decor: "newyear", fx: "fireworks", fireworks: [0xffd700, 0xe8e8ff, 0xff6ec7, 0x7fd4ff] },
  halloween: { sky: [[0, "#0b0618"], [0.6, "#2a0f3d"], [1, "#e0662a"]], fog: 0x3a1c4a, fogNear: 550, fogFar: 1600, hemi: [0x9a7acc, 0x201028, 1.1], sun: [0xffa060, 1.1],
    road: 0x2a2630, walk: 0x5a5260, curb: 0x46404c, back: "city", palette: [0x3b2f4a, 0x2e2a36, 0x4a3b2e, 0x26222e, 0x5a4a6a], night: true, lit: 0xff9a2a,
    lamp: "spooky", far: ["pumpkin", "deadtree", "grave"], near: ["pumpkin", "grave", "none"], skyline: ["spooky", "#1a0f26"], disc: [0xffb347, 105, 45], fx: "bats", bh: [40, 40] },
  thanksgiving: { sky: [[0, "#e98a3b"], [0.55, "#f6c177"], [1, "#fde8c4"]], fog: 0xf2c98f, hemi: [0xffe2b8, 0x6b4a2a, 1.6], sun: [0xffd8a0, 2.2], sunDir: [-0.7, 0.6, 0.6],
    road: 0x4a4038, walk: 0xb9a37a, curb: 0x8a7a5a, back: "city", palette: [0xa63d2a, 0x8c5a2b, 0xe8d8b0, 0xc9852b, 0x6b3a2a], lamp: "street",
    far: ["autumn", "hay", "corn", "pumpkin"], near: ["hay", "pumpkin", "none"], skyline: ["hills", "#c47a3a", "#9a5a3a"], fx: "leaves" },
  july4: { sky: [[0, "#14214f"], [0.55, "#5a4a8e"], [1, "#f28b82"]], fog: 0xb07a9a, fogNear: 650, fogFar: 1700, hemi: [0xdcd8ff, 0x4a3a4a, 1.3], sun: [0xffc8a0, 1.6],
    road: 0x34343e, walk: 0xc4bdb4, curb: 0x9a948c, back: "city", palette: [0xb22234, 0xf2f2f2, 0x3c3b6e, 0xd9cfc1, 0x6d8fd6], night: true, lit: 0xffe6b0,
    lamp: "flag", far: ["tree", "none"], near: ["none"], skyline: ["blocks", "#4a4a7e"], decor: "july4", fx: "fireworks", fireworks: [0xff3b3b, 0xffffff, 0x4a7dff] },
  easter: { sky: [[0, "#8fd3ff"], [0.6, "#c9ecff"], [1, "#fff0f6"]], fog: 0xf6eef8, hemi: [0xffffff, 0x8ac28a, 1.7], sun: [0xffffff, 2.1],
    road: 0x6a6470, walk: 0x8fd18a, curb: 0xf2d0e0, back: "city", palette: [0xffc8dd, 0xbde0fe, 0xcdeac0, 0xfff1a8, 0xe0c3fc, 0xffd6a5], lamp: "street",
    far: ["blossom", "egg", "flowers"], near: ["egg", "flowers", "none"], skyline: ["hills", "#a8e0a0", "#b8c8f0"], fx: "petals" },
};

// ── Parts ──
const CHUNK = 320, NCHUNK = 7;
function windowTex() {
  return canvasTex(64, 64, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#26324a"; g.fillRect(14, 12, 36, 38); g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(16, 14, 10, 34); }, true);
}
function litTex(seed) { // 4×4 windows, about half lit
  const r = rand(seed);
  return canvasTex(256, 256, (g) => { g.fillStyle = "#000"; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if (r() < 0.5) { g.fillStyle = `rgba(255,255,255,${0.45 + r() * 0.4})`; g.fillRect(i * 64 + 20, j * 64 + 18, 24, 28); } }, true);
}
function signTex(text, fg, bg, w = 256, h = 96) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = fg; g.font = `900 ${Math.floor(h * 0.5)}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, w / 2, h / 2 + 2, w - 16);
  });
}

function buildWorldParts(th, M) {
  const WIN = windowTex(), LIT = th.night ? [litTex(3), litTex(9), litTex(17)] : null;
  const m = (key, make) => M[key] || (M[key] = make());
  function building(w, h, d, color, rnd) {
    const geo = new THREE.BoxGeometry(w, h, d), uv = geo.attributes.uv;
    const night = !!LIT;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / (night ? 72 : 18), uv.getY(i) * h / (night ? 88 : 22));
    const mat = night
      ? new THREE.MeshLambertMaterial({ color, emissive: th.lit, emissiveMap: LIT[Math.floor(rnd() * LIT.length)], emissiveIntensity: 1 })
      : m("b" + color, () => lam(color, { map: WIN }));
    const b = new THREE.Mesh(geo, mat); b.position.y = h / 2; return b;
  }
  const P = {
    none: () => null,
    tree: (colors = [0x4f9d4a]) => { const g = new THREE.Group(); g.add(tube(V(0, 0), V(0, 20), 1.1, m("trunk", () => lam(0x6b4a2b)))); for (const [x, y, s] of [[0, 26, 9], [-5, 22, 6], [5, 23, 6.5]]) { const c = colors[Math.floor(Math.random() * colors.length)]; const b = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), m("lf" + c, () => lam(c))); b.position.set(x, y, 0); g.add(b); } return g; },
    autumn: () => P.tree([0xd9622b, 0xe8a33d, 0xb23a1e]),
    blossom: () => P.tree([0xffb7d5]),
    hydrant: () => { const g = new THREE.Group(), red = m("red", () => lam(0xd62828)); const b = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.9, 6, 12), red); b.position.y = 3; g.add(b); const t = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), red); t.position.y = 6; g.add(t); g.add(tube(V(-2.4, 4), V(2.4, 4), 0.6, red)); return g; },
    palm: () => { const g = new THREE.Group(), tr = m("palmT", () => lam(0x8a6a4a)), lf = m("palmL", () => lam(0x2f8a4a)); const pts = [V(0, 0), V(2, 14), V(5, 28), V(9, 40)]; for (let i = 0; i < 3; i++) g.add(tube(pts[i], pts[i + 1], 1.3 - i * 0.2, tr)); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, leaf = box(16, 0.6, 3.2, lf); leaf.position.set(9 + Math.cos(a) * 6, 39, Math.sin(a) * 6); leaf.rotation.y = -a; leaf.rotation.z = -0.5; g.add(leaf); } return g; },
    rock: () => { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(5 + Math.random() * 5, 0), m("rock", () => lam(0x7a5a4a))); r.position.y = 3; r.scale.y = 0.6; return r; },
    xmastree: () => { const g = new THREE.Group(), gr = m("xg", () => lam(0x1f6b3a)); for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(12 - i * 3, 14, 10), gr); c.position.y = 10 + i * 9; g.add(c); } const cols = [0xff3344, 0xffd23f, 0x3fa9ff, 0xff7bd5]; for (let i = 0; i < 14; i++) { const a = i * 2.3, y = 6 + (i % 7) * 4, rr = 11 - (y - 6) * 0.32; const o = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), m("orn" + (i % 4), () => basic(cols[i % 4]))); o.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr); g.add(o); } const star = new THREE.Mesh(new THREE.OctahedronGeometry(2.6), m("star", () => basic(0xffe066))); star.position.y = 38; g.add(star); return g; },
    snowman: () => { const g = new THREE.Group(), w = m("snow", () => lam(0xffffff)); for (const [y, r] of [[5, 5.5], [13, 4], [19.5, 3]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), w); s.position.y = y; g.add(s); } const nose = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3, 8), m("carrot", () => lam(0xff8a2a))); nose.rotation.x = Math.PI / 2; nose.position.set(0, 19.5, 3.6); g.add(nose); const hat = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 3.4, 12), m("hat", () => lam(0x1a1a1a))); hat.position.y = 23.6; g.add(hat); return g; },
    gifts: () => { const g = new THREE.Group(), cols = [0xd62828, 0x2a9d8f, 0xf4a261, 0x7b2cbf]; for (let i = 0; i < 3; i++) { const s = 4 + i; const b = box(s, s, s, m("gift" + i, () => lam(cols[i]))); b.position.set(i * 6 - 6, s / 2, (i % 2) * 3); b.rotation.y = i; g.add(b); const rib = box(s + 0.2, 0.8, s * 0.3, m("rib", () => lam(0xffd23f))); rib.position.copy(b.position); rib.position.y = s + 0.1; rib.rotation.y = i; g.add(rib); } return g; },
    pumpkin: () => { const g = new THREE.Group(), p = new THREE.Mesh(new THREE.SphereGeometry(4, 14, 10), m("pump", () => lam(0xff7a1a, { emissive: 0x401000 }))); p.scale.y = 0.8; p.position.y = 3.2; g.add(p); const face = box(3.4, 1.2, 0.4, m("pface", () => basic(0xffe066))); face.position.set(0, 3, 3.9); g.add(face); for (const s of [-1, 1]) { const e = box(1, 1, 0.4, m("pface", () => basic(0xffe066))); e.position.set(s * 1.3, 4.6, 3.7); g.add(e); } g.add(tube(V(0, 6), V(0.4, 7.6), 0.5, m("stem", () => lam(0x3a5a2a)))); return g; },
    deadtree: () => { const g = new THREE.Group(), b = m("dead", () => lam(0x2a2026)); g.add(tube(V(0, 0), V(0, 30), 1.4, b)); for (const [a, y, l] of [[0.8, 18, 12], [-0.9, 22, 10], [0.5, 27, 8], [-0.4, 12, 9]]) g.add(tube(V(0, y), V(Math.sin(a) * l, y + Math.cos(a) * l * 0.7, 0), 0.6, b)); return g; },
    grave: () => { const g = new THREE.Group(), st = m("grave", () => lam(0x8a8a96)); const s = slab([[-3, 0], [3, 0], [3, 7], [2, 9], [-2, 9], [-3, 7]], 1.4, st); g.add(s); const cross = box(0.6, 3, 0.3, m("gx", () => lam(0x5a5a66))); cross.position.set(0, 5.5, 1); g.add(cross); return g; },
    hay: () => { const g = new THREE.Group(), h = m("hay", () => lam(0xe0b84a)); for (let i = 0; i < 2; i++) { const b = box(9, 5, 6, h); b.position.set(i * 3, 2.5 + i * 5, 0); g.add(b); } return g; },
    corn: () => { const g = new THREE.Group(), c = m("corn", () => lam(0xc9a85a)); for (let i = 0; i < 4; i++) g.add(tube(V(i * 1.5 - 2, 0, (i % 2) * 1.2), V(i * 1.5 - 1.6 + Math.sin(i) * 2, 18, 0), 0.5, c)); return g; },
    egg: () => { const cols = [0xff9ec7, 0x9ed8ff, 0xc8ff9e, 0xfff09e, 0xd8b4ff]; const c = cols[Math.floor(Math.random() * cols.length)]; const tex = m("eggT" + c, () => canvasTex(64, 64, (g) => { g.fillStyle = "#" + c.toString(16).padStart(6, "0"); g.fillRect(0, 0, 64, 64); g.fillStyle = "#ffffff"; g.fillRect(0, 18, 64, 6); g.fillRect(0, 40, 64, 6); g.fillStyle = "#ff6fa8"; for (let x = 4; x < 64; x += 12) { g.beginPath(); g.arc(x, 31, 3, 0, 7); g.fill(); } })); const e = new THREE.Mesh(new THREE.SphereGeometry(5, 18, 14), m("egg" + c, () => new THREE.MeshLambertMaterial({ map: tex }))); e.scale.y = 1.35; e.position.y = 6.6; return e; },
    flowers: () => { const g = new THREE.Group(), cols = [0xff6fa8, 0xffd23f, 0xb46bff, 0xffffff]; for (let i = 0; i < 9; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), m("fl" + (i % 4), () => lam(cols[i % 4]))); f.position.set((i % 3) * 3 - 3, 2 + (i % 2), Math.floor(i / 3) * 3 - 3); g.add(f); } return g; },
    barrel: () => { const g = new THREE.Group(), b = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 7, 12), m("barrel", () => lam(0x3a4a2a, { emissive: 0x103008 }))); b.position.y = 3.5; g.add(b); const band = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 1.2, 12), m("barrelB", () => basic(0x9aff3a))); band.position.y = 4.2; g.add(band); const sk = new THREE.Mesh(new THREE.CylinderGeometry(3.12, 3.12, 1.2, 12), m("barrelY", () => basic(0xffd23f))); sk.position.y = 1.8; g.add(sk); return g; },
    stack: () => { const g = new THREE.Group(), body = new THREE.Mesh(new THREE.CylinderGeometry(7, 10, 80, 14), m("stack", () => lam(0x4a3a36))); body.position.y = 40; g.add(body); const band = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 8.2, 8, 14), m("stackB", () => lam(0xe0561a, { emissive: 0x401400 }))); band.position.y = 62; g.add(band); const top = new THREE.Mesh(new THREE.ConeGeometry(5, 18, 10), m("flame", () => basic(0xffa030))); top.position.y = 89; g.add(top); const core = new THREE.Mesh(new THREE.ConeGeometry(2.6, 11, 8), m("flameC", () => basic(0xfff0a0))); core.position.y = 86; g.add(core); return g; },
    sign: () => { const words = ["MONKE", "BANANA", "NEON", "24/7", "ROBO"], w = words[Math.floor(Math.random() * words.length)], col = Math.random() < 0.5 ? "#29f3ff" : "#ff2bd6"; const s = new THREE.Mesh(new THREE.PlaneGeometry(40, 15), new THREE.MeshBasicMaterial({ map: signTex(w, col, "#0a0618"), toneMapped: false })); s.position.y = 34; return s; },
  };
  function lamp(style) {
    if (style === "none") return null;
    const g = new THREE.Group();
    if (style === "neon") { g.add(tube(V(0, 0), V(0, 56), 0.8, m("np", () => lam(0x22223a)))); g.add(tube(V(0, 40), V(0, 58), 0.9, m("nglow", () => basic(0x29f3ff)))); return g; }
    if (style === "tall") { const pole = m("tp", () => lam(0x9aa0a8)); g.add(tube(V(0, 0), V(0, 90), 1, pole)); g.add(tube(V(0, 90), V(0, 92, 16), 0.7, pole)); const hd = box(5, 1.6, 9, pole); hd.position.set(0, 91.4, 19); g.add(hd); return g; }
    const pole = style === "candy" ? m("candy", () => new THREE.MeshLambertMaterial({ map: canvasTex(16, 64, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#ffffff" : "#e0283c"; x.fillRect(0, i * 8, 16, 8); } }) })) : style === "spooky" ? m("sp", () => lam(0x1e1824)) : m("pole", () => lam(0x2e3440));
    g.add(tube(V(0, 0), V(0, 62), 0.9, pole)); g.add(tube(V(0, 62), V(0, 64, 10), 0.6, pole));
    const head = box(4, 1.6, 7, pole); head.position.set(0, 63.6, 12); g.add(head);
    const glow = box(3, 0.4, 5.5, m("lg" + style, () => basic(style === "spooky" ? 0x9aff7a : 0xfff1b5))); glow.position.set(0, 62.7, 12); g.add(glow);
    if (style === "flag") { const f = new THREE.Mesh(new THREE.PlaneGeometry(14, 8), m("usflag", () => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, map: canvasTex(76, 40, (x) => { for (let i = 0; i < 13; i++) { x.fillStyle = i % 2 ? "#ffffff" : "#b22234"; x.fillRect(0, i * 40 / 13, 76, 40 / 13 + 0.5); } x.fillStyle = "#3c3b6e"; x.fillRect(0, 0, 30, 21.5); x.fillStyle = "#fff"; for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) x.fillRect(3 + i * 5.6, 3 + j * 4.8, 1.6, 1.6); }) }))); f.position.set(0, 50, 7.4); f.rotation.y = Math.PI / 2; g.add(f); }
    return g;
  }
  // a string of little lights / flags hanging along a building front
  function stringOf(g, x0, x1, y, z, kind) {
    const n = Math.max(3, Math.floor((x1 - x0) / 5)), cols = kind === "xmas" ? [0xff3344, 0x3fdc6a, 0xffd23f, 0x3fa9ff] : kind === "july4" ? [0xb22234, 0xffffff, 0x3c3b6e] : [0xffd700, 0xe8e8ff];
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n, sag = Math.sin((i / n) * Math.PI) * 4, c = cols[i % cols.length];
      if (kind === "xmas") { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9, 6, 5), m("sl" + c, () => basic(c))); b.position.set(x, y - sag, z); g.add(b); }
      else { const f = new THREE.Mesh(new THREE.ConeGeometry(1.8, 3.6, 3), m("bt" + c, () => lam(c, { emissive: kind === "newyear" ? c : 0x000000, emissiveIntensity: 0.4 }))); f.rotation.x = Math.PI; f.position.set(x, y - sag - 1.8, z); g.add(f); }
    }
  }
  return { P, lamp, building, stringOf, m };
}

function street(g, th, M) {
  const mm = (k, c) => M[k] || (M[k] = lam(c));
  const road = box(CHUNK, 1, 70, mm("road" + th.road, th.road)); road.position.set(CHUNK / 2, -0.5, -5); g.add(road);
  const lines = th.glowLines ? th.glowLines.map((c) => M["gl" + c] || (M["gl" + c] = basic(c))) : [mm("line", 0xf5f0dc), mm("yel", 0xffc93c)];
  for (let x = 0; x < CHUNK; x += 80) { const dash = box(40, 0.1, 1.4, lines[0]); dash.position.set(x + 20, 0.05, -18); g.add(dash); }
  const edge = box(CHUNK, 0.1, 0.8, lines[1]); edge.position.set(CHUNK / 2, 0.05, -37); g.add(edge);
  const farCurb = box(CHUNK, 1.6, 2, mm("curb" + th.curb, th.curb)); farCurb.position.set(CHUNK / 2, 0.8, -41); g.add(farCurb);
  const farWalk = box(CHUNK, 1.6, 28, mm("walk" + th.walk, th.walk)); farWalk.position.set(CHUNK / 2, 0.8, -56); g.add(farWalk);
  const nearCurb = box(CHUNK, 1.4, 2, mm("curb" + th.curb, th.curb)); nearCurb.position.set(CHUNK / 2, 0.7, 31); g.add(nearCurb);
  const nearWalk = box(CHUNK, 1.4, 240, mm("walk" + th.walk, th.walk)); nearWalk.position.set(CHUNK / 2, 0.7, 152); g.add(nearWalk);
}

const BILLBOARDS = [["MONKE SHOP", "#1a1200", "#ffd23f"], ["GOT BANANAS?", "#ffffff", "#e91671"], ["STUNT ZONE", "#ffffff", "#2f8cff"], ["BANANA CASH", "#0b3d1a", "#7dff9a"], ["WHEELIE TIME", "#1a1426", "#ff9f1c"]];
const HWY_SIGNS = ["Banana Blvd  2 mi", "Cyber City  9 mi", "Sunset Cliffs  14 mi", "EXIT 99  Jungle", "Monke Shop  NEXT RIGHT"];

function buildChunk(th, parts, M, seed) {
  const g = new THREE.Group(), rnd = rand(seed), { P, lamp, building, stringOf, m } = parts;
  street(g, th, M);
  if (th.back === "city" || th.back === "cyber") {
    let x = 0;
    while (x < CHUNK - 10) {
      const cy = th.back === "cyber";
      const w = 48 + Math.floor(rnd() * 50), h = cy ? 130 + Math.floor(rnd() * 170) : th.bh ? th.bh[0] + Math.floor(rnd() * th.bh[1]) : 50 + Math.floor(rnd() * 110), col = th.palette[Math.floor(rnd() * th.palette.length)], bw = Math.min(w, CHUNK - x);
      const b = building(bw, h, 60, col, rnd); b.position.x = x + bw / 2; b.position.z = -102; g.add(b);
      const fx = b.position.x, front = -71.6;
      if (cy) {
        const neon = [0x29f3ff, 0xff2bd6, 0xb6ff3b][Math.floor(rnd() * 3)], nm = m("neon" + neon, () => basic(neon));
        for (const s of [-1, 1]) { const e = box(1, h, 1, nm); e.position.set(fx + s * (bw / 2 - 0.5), h / 2, front + 0.2); g.add(e); }
        const top = box(bw, 1.2, 1, nm); top.position.set(fx, h - 0.6, front + 0.2); g.add(top);
        if (rnd() < 0.55) { const words = ["MONKE", "BANANA", "NEON", "24/7", "STUNT"]; const s = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(bw - 8, 44), 16), new THREE.MeshBasicMaterial({ map: signTex(words[Math.floor(rnd() * words.length)], "#" + neon.toString(16).padStart(6, "0"), "#07040f") })); s.position.set(fx, 40 + rnd() * 40, front + 0.5); g.add(s); }
      } else {
        const aw = box(bw - 8, 2, 8, m("aw" + Math.floor(rnd() * 3), () => lam(rnd() < 0.5 ? 0xffffff : th.palette[Math.floor(rnd() * th.palette.length)])));
        aw.position.set(fx, 22, -69); aw.rotation.x = 0.35; g.add(aw);
        const door = box(10, 18, 1, m("door", () => lam(0x2b2d42))); door.position.set(fx - w * 0.2, 9, front); g.add(door);
        if (th.decor === "xmas") { const cap = box(bw + 1, 3, 62, m("snowcap", () => lam(0xffffff))); cap.position.set(fx, h + 1.5, -102); g.add(cap); stringOf(g, fx - bw / 2 + 3, fx + bw / 2 - 3, h - 4, front - 0.6, "xmas"); const wr = new THREE.Mesh(new THREE.TorusGeometry(3, 1.1, 8, 16), m("wreath", () => lam(0x1f6b3a))); wr.position.set(fx - w * 0.2, 21, front - 0.2); g.add(wr); }
        else if (th.decor === "july4" || th.decor === "newyear") stringOf(g, fx - bw / 2 + 3, fx + bw / 2 - 3, h * 0.55 + 10, front - 0.6, th.decor);
        else if (rnd() < 0.5) { const top = box(10, 8, 10, m("roof", () => lam(0x8d99ae))); top.position.set(fx + (rnd() - 0.5) * w * 0.5, h + 4, -100); g.add(top); }
      }
      x += w + 2;
    }
    if (th.decor === "newyear" && rnd() < 0.7) { const yr = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear(); const s = new THREE.Mesh(new THREE.PlaneGeometry(90, 22), new THREE.MeshBasicMaterial({ map: signTex(`HAPPY NEW YEAR ${yr}!`, "#ffd700", "#1a1030", 512, 120) })); s.position.set(CHUNK * 0.5, 44, -70.8); g.add(s); }
    if (th.decor === "july4" && rnd() < 0.5) { const s = new THREE.Mesh(new THREE.PlaneGeometry(80, 20), new THREE.MeshBasicMaterial({ map: signTex("HAPPY 4TH!", "#ffffff", "#3c3b6e", 512, 120) })); s.position.set(CHUNK * 0.5, 46, -70.8); g.add(s); }
  } else if (th.back === "highway") {
    const barrier = slab([[0, 0], [0, 3], [1, 8], [3, 8], [4, 3], [4, 0]], CHUNK, m("jersey", () => lam(0xc9c6bd))); barrier.rotation.y = -Math.PI / 2; barrier.position.set(0, 1.6, -44); g.add(barrier);
    const grass = box(CHUNK, 1, 120, m("grass", () => lam(0x5f9a4a))); grass.position.set(CHUNK / 2, 0.5, -110); g.add(grass);
    const wall = box(CHUNK, 34, 3, m("wall", () => lam(0xb8b2a6))); wall.position.set(CHUNK / 2, 17, -168); g.add(wall);
    for (let i = 0; i < CHUNK; i += 40) { const post = box(2, 36, 4, m("wallp", () => lam(0x8f897e))); post.position.set(i, 18, -166); g.add(post); }
    const [txt, fg, bg] = BILLBOARDS[Math.floor(rnd() * BILLBOARDS.length)];
    const bb = new THREE.Group(); bb.position.set(CHUNK * (0.25 + rnd() * 0.4), 0, -120); g.add(bb);
    for (const s of [-1, 1]) bb.add(tube(V(s * 22, 0), V(s * 22, 52), 1.4, m("bbp", () => lam(0x6a6a72))));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(70, 26), new THREE.MeshBasicMaterial({ map: signTex(txt, fg, bg, 512, 190) })); face.position.y = 64; bb.add(face);
    if (rnd() < 0.6) { const sg = new THREE.Group(); sg.position.set(CHUNK * 0.85, 0, -52); g.add(sg); for (const s of [-1, 1]) sg.add(tube(V(s * 16, 0), V(s * 16, 40), 0.9, m("sgp", () => lam(0x9aa0a8)))); const f = new THREE.Mesh(new THREE.PlaneGeometry(46, 16), new THREE.MeshBasicMaterial({ map: signTex(HWY_SIGNS[Math.floor(rnd() * HWY_SIGNS.length)], "#ffffff", "#1f7a3f", 512, 180) })); f.position.y = 44; sg.add(f); }
    for (let i = 0; i < CHUNK; i += 20) { const post = box(1.2, 6, 1.2, m("rail", () => lam(0xb0b4ba))); post.position.set(i, 3, 34); g.add(post); }
    const rail = box(CHUNK, 2.2, 0.6, m("rail", () => lam(0xb0b4ba))); rail.position.set(CHUNK / 2, 5.4, 34.4); g.add(rail);
  } else if (th.back === "cliffs") {
    for (let i = 0; i < CHUNK; i += 14) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(7 + rnd() * 8, 0), m("cliffR", () => lam(0x9a5a42))); r.position.set(i + rnd() * 6, 2 + rnd() * 4, -58 - rnd() * 16); r.scale.y = 0.7 + rnd() * 0.6; g.add(r); }
    for (let i = 0; i < CHUNK; i += 16) { const p = box(1.2, 8, 1.2, m("fence", () => lam(0x6a4a3a))); p.position.set(i, 4, -44); g.add(p); }
    const rail = box(CHUNK, 0.8, 0.6, m("fence", () => lam(0x6a4a3a))); rail.position.set(CHUNK / 2, 6.6, -44); g.add(rail);
    const drop = box(CHUNK, 300, 60, m("cliffF", () => lam(0x7a4a3a))); drop.position.set(CHUNK / 2, -150, -100); g.add(drop);
  }
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  const lp = lamp(th.lamp); if (lp) { lp.position.set(CHUNK * 0.3, 1.6, -46); g.add(lp); }
  const lpn = lamp(th.lamp === "tall" ? "none" : th.lamp); if (lpn) { lpn.rotation.y = Math.PI; lpn.position.set(CHUNK * 0.8, 1.4, 40); g.add(lpn); }
  for (const fx of [0.55, 0.9]) { const pr = P[pick(th.far)]?.(); if (pr) { pr.position.set(CHUNK * fx, 1.6, -52); g.add(pr); } }
  for (const fx of [0.15, 0.6]) { const pr = P[pick(th.near)]?.(); if (pr) { pr.position.set(CHUNK * (fx + rnd() * 0.15), 1.4, 40 + rnd() * 8); g.add(pr); } }
  return g;
}

function paintSkyline(th) {
  const [kind, col, col2] = th.skyline;
  return canvasTex(1024, 256, (g) => {
    const r2 = rand(7);
    if (kind === "hills") {
      g.fillStyle = col2; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 120 + Math.sin(x / 90) * 40 + Math.sin(x / 37) * 14); g.lineTo(1024, 256); g.fill();
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 16) g.lineTo(x, 190 + Math.sin(x / 60 + 1) * 22); g.lineTo(1024, 256); g.fill();
    } else if (kind === "headlands") {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 256); for (let x = 0; x <= 1024; x += 8) g.lineTo(x, 170 - Math.max(0, Math.sin(x / 140)) * 90 - Math.sin(x / 23) * 6); g.lineTo(1024, 256); g.fill();
    } else if (kind === "spooky") {
      g.fillStyle = col;
      for (let x = 0; x < 1024;) { const w = 50 + r2() * 60, h = 60 + r2() * 90; g.fillRect(x, 256 - h, w, h); g.beginPath(); g.moveTo(x - 6, 256 - h); g.lineTo(x + w / 2, 256 - h - 40); g.lineTo(x + w + 6, 256 - h); g.fill(); x += w + 30 + r2() * 40; }
    } else {
      for (let x = 0; x < 1024;) {
        const w = 30 + r2() * 70, h = (kind === "cyber" ? 110 : 60) + r2() * (kind === "cyber" ? 140 : 170);
        g.fillStyle = col; g.fillRect(x, 256 - h, w, h);
        if (kind === "cyber" || col2 === true) for (let y = 256 - h + 6; y < 250; y += 9) for (let xx = x + 4; xx < x + w - 4; xx += 8) if (r2() < 0.35) { g.fillStyle = kind === "cyber" ? (r2() < 0.5 ? "#29f3ff" : "#ff2bd6") : "#ffd98a"; g.fillRect(xx, y, 3, 4); }
        x += w + 4;
      }
    }
  }, true);
}

// ── Effects ──
function snowLike(root, color, count, size, fall, sway) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { pos[i * 3] = (Math.random() - 0.5) * 1400; pos[i * 3 + 1] = Math.random() * 500; pos[i * 3 + 2] = -300 + Math.random() * 420; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const colors = Array.isArray(color);
  if (colors) { const c = new Float32Array(count * 3), tmp = new THREE.Color(); for (let i = 0; i < count; i++) { tmp.setHex(color[i % color.length]); c.set([tmp.r, tmp.g, tmp.b], i * 3); } geo.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: colors ? 0xffffff : color, vertexColors: colors, size, transparent: true, opacity: 0.9, depthWrite: false }));
  root.add(pts);
  let t = 0;
  return (camX, dt) => {
    t += dt; pts.position.x = camX;
    for (let i = 0; i < count; i++) {
      let y = pos[i * 3 + 1] - fall * dt * (0.6 + (i % 5) * 0.12);
      if (y < -10) y += 510; else if (y > 500) y -= 510;
      pos[i * 3 + 1] = y; pos[i * 3] += Math.sin(t * 1.3 + i) * sway * dt;
    }
    geo.attributes.position.needsUpdate = true;
  };
}
function fireworks(root, colors) {
  const bursts = [], N = 70;
  for (let k = 0; k < 5; k++) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 7, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    pts.visible = false; root.add(pts); bursts.push({ pts, geo, vel: new Float32Array(N * 3), life: 0 });
  }
  let wait = 0.5;
  return (camX, dt) => {
    if ((wait -= dt) <= 0) {
      wait = 0.6 + Math.random() * 1.1;
      const b = bursts.find((x) => x.life <= 0);
      if (b) {
        b.life = 1.6; b.pts.visible = true; b.pts.material.color.setHex(colors[Math.floor(Math.random() * colors.length)]); b.pts.material.opacity = 1;
        b.pts.position.set(camX + (Math.random() - 0.3) * 520, 80 + Math.random() * 50, -62 - Math.random() * 6);
        const p = b.geo.attributes.position.array;
        for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, e = Math.acos(2 * Math.random() - 1), s = 34 + Math.random() * 18; b.vel[i * 3] = Math.sin(e) * Math.cos(a) * s; b.vel[i * 3 + 1] = Math.cos(e) * s; b.vel[i * 3 + 2] = Math.sin(e) * Math.sin(a) * s * 0.4; p[i * 3] = p[i * 3 + 1] = p[i * 3 + 2] = 0; }
      }
    }
    for (const b of bursts) {
      if (b.life <= 0) continue;
      b.life -= dt; const p = b.geo.attributes.position.array;
      for (let i = 0; i < N; i++) { b.vel[i * 3 + 1] -= 26 * dt; p[i * 3] += b.vel[i * 3] * dt; p[i * 3 + 1] += b.vel[i * 3 + 1] * dt; p[i * 3 + 2] += b.vel[i * 3 + 2] * dt; }
      b.geo.attributes.position.needsUpdate = true; b.pts.material.opacity = Math.max(0, b.life / 1.6);
      if (b.life <= 0) b.pts.visible = false;
    }
  };
}
/** Cloud Breaker: soft cloud puffs at every height from 15 to 40 m, some behind the rider and some in front of him, plus a fog that
 *  thickens as he climbs into the cloud band and clears again above it (the bike and monke vanish into the white, then come out on top). */
function cloudSky(root, scene) {
  const puff = canvasTex(128, 128, (g) => {
    for (let i = 0; i < 9; i++) { const x = 30 + Math.random() * 68, y = 50 + Math.random() * 30, r = 22 + Math.random() * 20, gr = g.createRadialGradient(x, y, 2, x, y, r); gr.addColorStop(0, "rgba(255,255,255,0.95)"); gr.addColorStop(0.6, "rgba(255,255,255,0.45)"); gr.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  });
  const list = [];
  const make = (n, y0, y1, zs, w0, w1, op, tint) => {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, fog: false, opacity: op * (0.65 + Math.random() * 0.35), color: tint }));
      const w = w0 + Math.random() * (w1 - w0); sp.scale.set(w, w * 0.5, 1);
      sp.position.set((Math.random() - 0.5) * 2600, y0 + Math.random() * (y1 - y0), zs[Math.floor(Math.random() * zs.length)] + (Math.random() - 0.5) * 30);
      root.add(sp); list.push({ sp, sp0: 3 + Math.random() * 7 });
    }
  };
  make(46, 220, 640, [-260, -150, -70], 260, 560, 0.85, 0xffffff);      // behind the rider
  make(22, 200, 620, [34, 60, 90], 200, 420, 0.6, 0xf2f7ff);            // in front of him: he rides through these
  make(34, 60, 170, [-400, -300], 500, 900, 0.95, 0xe6eefb);            // the cloud floor far below
  const base = new THREE.Color(scene.fog.color), white = new THREE.Color(0xf4f8ff), ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (camX, dt, alt = 0) => {
    for (const c of list) { c.sp.position.x += c.sp0 * dt; if (c.sp.position.x > camX + 1500) c.sp.position.x -= 3000; else if (c.sp.position.x < camX - 1500) c.sp.position.x += 3000; }
    const band = ease(190, 300, alt) * (1 - ease(560, 680, alt));
    scene.fog.near = 700 - 640 * band; scene.fog.far = 2000 - 1250 * band; scene.fog.color.copy(base).lerp(white, band);
  };
}
function bats(root) {
  const list = [], mat = basic(0x120a18, { side: THREE.DoubleSide });
  for (let i = 0; i < 10; i++) {
    const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.SphereGeometry(1.4, 6, 5), mat); g.add(body);
    const wings = [-1, 1].map((s) => { const w = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.2), mat); w.position.x = s * 2.8; const p = new THREE.Group(); p.add(w); g.add(p); return p; });
    g.position.set((Math.random() - 0.5) * 1200, 70 + Math.random() * 70, -60 - Math.random() * 8); root.add(g); list.push({ g, wings, ph: Math.random() * 6, sp: 30 + Math.random() * 30 });
  }
  let t = 0;
  return (camX, dt) => { t += dt; for (const b of list) { b.g.position.x += b.sp * dt; if (b.g.position.x > camX + 700) b.g.position.x = camX - 700; if (b.g.position.x < camX - 700) b.g.position.x = camX + 600; b.g.position.y += Math.sin(t * 2 + b.ph) * 10 * dt; const f = Math.sin(t * 14 + b.ph) * 0.8; b.wings[0].rotation.y = f; b.wings[1].rotation.y = -f; } };
}

/** Builds a map's world into the scene. */
export function buildWorld(scene, id) {
  const th = T[id] || T.boulevard, root = new THREE.Group(), M = {};
  scene.add(root);
  scene.background = gradientTex(th.sky);
  scene.fog = new THREE.Fog(th.fog, th.fogNear ?? 700, th.fogFar ?? 1800);
  const hemi = new THREE.HemisphereLight(...th.hemi), sun = new THREE.DirectionalLight(...th.sun);
  sun.position.set(...(th.sunDir ?? [-0.4, 1, 0.7])); root.add(hemi, sun);
  const parts = buildWorldParts(th, M), chunks = [];
  for (let i = 0; i < NCHUNK; i++) { const c = buildChunk(th, parts, M, 1000 + i * 77); c.position.x = (i - 1) * CHUNK; root.add(c); chunks.push(c); }
  const skyT = paintSkyline(th); skyT.repeat.x = 3;
  const skyline = new THREE.Mesh(new THREE.PlaneGeometry(4800, 380), new THREE.MeshBasicMaterial({ map: skyT, transparent: true, fog: false }));
  skyline.position.set(0, 160, -900); root.add(skyline);
  let disc = null;
  if (th.disc) {
    const [c, y, rad] = th.disc;
    disc = new THREE.Group(); disc.position.set(0, y, -980); root.add(disc);
    disc.add(new THREE.Mesh(new THREE.CircleGeometry(rad, 40), basic(c, { fog: false })));
    const glow = new THREE.Mesh(new THREE.CircleGeometry(rad * 2.2, 40), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.18, fog: false, depthWrite: false })); glow.position.z = -1; disc.add(glow);
  }
  let ocean = null;
  if (th.ocean) {
    ocean = new THREE.Group(); root.add(ocean);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(5000, 1700), lam(0x3b2a6e, { emissive: 0x1a0a3a })); sea.rotation.x = -Math.PI / 2; sea.position.set(0, -60, -980); ocean.add(sea);
    const glint = new THREE.Mesh(new THREE.PlaneGeometry(120, 1500), new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.35, depthWrite: false })); glint.rotation.x = -Math.PI / 2; glint.position.set(0, -59, -1000); ocean.add(glint);
  }
  const fx = th.fx === "snow" ? snowLike(root, 0xffffff, 700, 2.6, 40, 12)
    : th.fx === "leaves" ? snowLike(root, [0xd9622b, 0xe8a33d, 0xb23a1e, 0x8a5a2b], 260, 4, 26, 40)
    : th.fx === "petals" ? snowLike(root, [0xffb7d5, 0xffffff, 0xffd6e8], 260, 3.2, 18, 30)
    : th.fx === "fireworks" ? fireworks(root, th.fireworks)
    : th.fx === "embers" ? snowLike(root, [0xff7a1a, 0xffc93c, 0xff3b1a], 320, 3, -22, 14)
    : th.fx === "bats" ? bats(root)
    : th.fx === "clouds" ? cloudSky(root, scene) : null;
  return {
    update(camX, dt, alt) {
      for (const c of chunks) if (c.position.x + CHUNK < camX - 500) c.position.x += CHUNK * NCHUNK;
      for (const c of chunks) if (c.position.x > camX + CHUNK * (NCHUNK - 2)) c.position.x -= CHUNK * NCHUNK;
      skyline.position.x = camX * 0.92;
      if (disc) disc.position.x = camX * 0.97 - 200;
      if (ocean) ocean.position.x = camX * 0.95;
      if (fx) fx(camX, dt, alt);
    },
    dispose() {
      scene.remove(root);
      root.traverse((o) => { o.geometry?.dispose(); const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : []; for (const x of ms) { x.map?.dispose(); x.emissiveMap?.dispose(); x.dispose(); } });
      scene.background?.dispose?.();
    },
  };
}
