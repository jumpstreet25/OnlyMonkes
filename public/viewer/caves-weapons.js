// MonkeCaves weapon looks: the held weapon (first person, 32×24, drawn at 2×)
// and its shot. Every weapon plays the same (caves.js); this file only draws
// them. Looks come from caves-loadout.js, built from each monke's traits.
import { WEAPONS, DEFAULT_WEAPON, LOADOUT } from "/viewer/caves-loadout.js";

const rgb = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mul = ([r, g, b], f) => [Math.min(255, r * f), Math.min(255, g * f), Math.min(255, b * f)].map(Math.round);
const OUTLINE = rgb(16, 14, 20);

export function weaponFor(n) {
  const i = n >= 1 ? n - 1 : -1;
  const code = i >= 0 ? LOADOUT.slice(i * 2, i * 2 + 2) : "--";
  return WEAPONS[code === "--" || code.length < 2 ? DEFAULT_WEAPON : parseInt(code, 36)] || WEAPONS[DEFAULT_WEAPON];
}

// ── Held weapon (2026-11-25 redo) ──
// 56×44, drawn at 2× low on the screen. Each type has its own silhouette drawn in depth (the
// barrel narrows toward the middle of the screen), its own kick and muzzle flash (GUN_FX) —
// the old 32×24 sprites were all a short upright bar on a hand and read as one gun.
export const GUN_W = 56, GUN_H = 44;
export function heldSprite(w) {
  const W = GUN_W, H = GUN_H, px = new Array(W * H).fill(null);
  const body = hex(w.held.body), accent = hex(w.held.accent), hand = hex(w.held.hand || "#7a5034");
  const dark = [18, 16, 24], steel = [206, 214, 226];
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) px[y * W + x] = c; };
  // A tapered slab, yt→yb, left/right edges at the top and bottom. Lit from the upper left:
  // bright left rim, a soft highlight a third of the way across, a dark right side.
  const trap = (yt, yb, xlt, xrt, xlb, xrb, c, flat) => {
    const edge = (y) => { const t = yb === yt ? 0 : (y - yt) / (yb - yt); return [Math.round(xlt + (xlb - xlt) * t), Math.round(xrt + (xrb - xrt) * t)]; };
    for (let y = yt; y <= yb; y++) {
      const [l, r] = edge(y), hi = l + Math.round((r - l) * 0.3);
      for (let x = l; x <= r; x++) set(x, y, flat ? c : x === l ? mul(c, 1.35) : x === hi ? mul(c, 1.18) : x >= r - 1 ? mul(c, 0.62) : x > hi + (r - hi) * 0.55 ? mul(c, 0.82) : c);
    }
    return edge;
  };
  const band = (edge, y0, y1, c, grow = 0) => { for (let y = y0; y <= y1; y++) { const [l, r] = edge(y); for (let x = l - grow; x <= r + grow; x++) set(x, y, x === l - grow ? mul(c, 1.3) : x >= r + grow - 1 ? mul(c, 0.65) : c); } };
  const ell = (cx, cy, rx, ry, c, ring) => { for (let y = -ry - 1; y <= ry + 1; y++) for (let x = -rx - 1; x <= rx + 1; x++) { const d = (x / (rx + 0.5)) ** 2 + (y / (ry + 0.5)) ** 2; if (ring ? d <= 1 && d > 0.55 : d <= 1) set(cx + x, cy + y, c); } };
  const disc = (cx, cy, r, c) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = x * x + y * y; if (d <= r * r + r) set(cx + x, cy + y, d > (r - 1) * (r - 1) && (x > 0 || y > 0) ? mul(c, 0.6) : x < 0 && y < 0 && d < r * r * 0.4 ? mul(c, 1.35) : c); } };
  const line = (x0, y0, x1, y1, c, th = 1) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2 || 1; for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; for (let k = 0; k < th; k++) set(x + k, y, k === 0 ? mul(c, 1.25) : c); } };
  const fist = (x0, x1, y0) => {
    for (let y = y0; y < H; y++) for (let x = x0; x <= x1; x++) {
      if (y === y0 && (x < x0 + 2 || x > x1 - 2)) continue;
      const knuckle = y < y0 + 5 && (x - x0) % 5 === 4;
      set(x, y, knuckle ? mul(hand, 0.68) : y === y0 ? mul(hand, 1.22) : x === x0 ? mul(hand, 1.12) : x >= x1 - 1 ? mul(hand, 0.72) : hand);
    }
  };
  const t = w.held.t; let muzzle = [28, 8]; const glows = [];
  if (t === "pistol") {
    trap(28, 43, 21, 34, 19, 36, mul(body, 0.72));
    const e = trap(8, 30, 22, 34, 14, 42, body);
    band(e, 18, 19, accent); band(e, 9, 9, accent);
    for (const y of [23, 25, 27]) { const [l, r] = e(y); for (let x = r - 6; x < r - 1; x++) set(x, y, mul(body, 0.55)); }
    ell(28, 9, 3, 1, dark); set(28, 6, accent); set(28, 7, accent);
    muzzle = [28, 8];
  } else if (t === "rifle") {
    trap(30, 43, 22, 34, 17, 39, mul(body, 0.68));
    trap(17, 31, 24, 32, 21, 35, body);
    const b = trap(0, 17, 27, 30, 26, 31, mul(body, 0.82));
    for (let y = 4; y < 16; y += 3) set(28, y, dark);
    band(b, 15, 16, accent, 1);
    trap(7, 19, 18, 23, 17, 24, [34, 34, 42]); disc(20, 7, 2, accent); set(19, 6, [255, 255, 255]);
    trap(29, 40, 33, 37, 34, 39, mul(accent, 0.8));
    ell(28, 0, 1, 1, dark); muzzle = [28, 0]; glows.push([20, 7, 4]);
  } else if (t === "cannon") {
    const e = trap(6, 40, 17, 39, 7, 49, body);
    for (const [y0, y1] of [[12, 13], [24, 26], [36, 37]]) { band(e, y0, y1, accent, 1); const [l, r] = e(y0); for (let x = l + 2; x < r - 1; x += 4) set(x, y0, mul(accent, 1.6)); }
    ell(28, 6, 11, 4, mul(accent, 0.9)); ell(28, 6, 9, 3, [22, 18, 26]); ell(28, 6, 6, 2, [6, 6, 8]);
    muzzle = [28, 6];
  } else if (t === "staff") {
    const e = trap(15, 43, 27, 29, 25, 31, body);
    band(e, 29, 30, accent, 1); band(e, 35, 36, accent, 1);
    line(21, 16, 20, 7, mul(body, 0.9), 2); line(35, 16, 35, 7, mul(body, 0.7), 2); line(21, 16, 35, 16, body, 1);
    set(20, 5, mul(body, 1.2)); set(36, 5, mul(body, 0.7));
    disc(28, 9, 7, accent); disc(25, 6, 1, mix(accent, [255, 255, 255], 0.7));
    muzzle = [28, 9]; glows.push([28, 9, 11]);
  } else if (t === "tube") {
    const e = trap(11, 40, 15, 39, 8, 47, body);
    trap(2, 11, 19, 33, 16, 36, mul(body, 0.78));
    ell(26, 3, 7, 2, accent, true); ell(26, 3, 4, 1, mix(accent, [255, 255, 255], 0.6));
    for (let y = 17; y <= 31; y++) for (let x = 13; x <= 21; x++) { const [l] = e(y); if (x > l + 1) set(x, y, (y - 17) % 4 === 0 ? mix(accent, [255, 255, 255], 0.65) : accent); }
    for (const y of [16, 20, 24, 28]) { const [, r] = e(y); for (let x = r - 9; x < r - 2; x++) set(x, y, dark); }
    trap(5, 12, 33, 38, 33, 39, [34, 34, 42]);
    muzzle = [26, 2]; glows.push([17, 24, 9], [26, 3, 7]);
  } else if (t === "blade") {
    for (let y = 0; y <= 35; y++) {
      const k = y / 35, cx = 44 - (44 - 27) * k, hw = 0.6 + 2.6 * k;
      for (let x = Math.round(cx - hw); x <= Math.round(cx + hw); x++) set(x, y, x === Math.round(cx - hw) ? [255, 255, 255] : x === Math.round(cx) ? mix(steel, accent, 0.35) : x >= Math.round(cx + hw) ? mul(steel, 0.62) : steel);
    }
    line(13, 37, 40, 34, accent, 3);
    trap(38, 43, 24, 30, 23, 31, mul(accent, 0.55));
    muzzle = [44, 1];
  }
  if (t === "blade" || t === "staff") fist(19, 37, 34); else if (t === "cannon") fist(12, 44, 38); else fist(13, 41, 33);
  return { ...toSprite(px, W, H), muzzle, glows, t };
}
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

// How each type fires (drawing and sound only — every weapon plays the same):
// kick = [dx, dy] screen px at the moment of the shot, horizon = view kick, flash shape + size,
// sound = [Hz, seconds, wave, slide].
export const GUN_FX = {
  pistol: { kick: [3, 7], horizon: 5, flash: "star", flashR: 10, sound: [620, 0.1, "square", -320] },
  rifle: { kick: [0, 4], jitter: 2, horizon: 3, flash: "spike", flashR: 14, sound: [820, 0.07, "square", -500] },
  cannon: { kick: [0, 17], horizon: 9, flash: "burst", flashR: 20, sound: [190, 0.22, "sawtooth", -120] },
  staff: { kick: [0, -9], horizon: 2, flash: "ring", flashR: 15, sound: [700, 0.16, "sine", 500] },
  tube: { kick: [-4, 12], horizon: 7, flash: "ring", flashR: 12, back: true, sound: [300, 0.16, "sawtooth", 260] },
  blade: { swing: true, horizon: 0, flash: "slash", flashR: 34, sound: [1300, 0.09, "triangle", -900] },
};
export const gunFx = (w) => GUN_FX[w?.held?.t] || GUN_FX.pistol;

// Shots in flight: size, trail and impact by family.
const SHOT_FAMILY = { rail: "streak", bolt: "streak", shard: "streak", glitch: "streak", ball: "heavy", goo: "heavy", pie: "heavy", orb: "magic", petal: "magic", star: "magic", fire: "fire", peel: "spin", bone: "spin", shuriken: "spin", blade: "spin", doodle: "spin" };
const SHOT_STYLE = {
  streak: { scale: 0.12, len: 0.16, n: 10, sparks: [7, 2.9], white: 0.5 },
  heavy: { scale: 0.2, len: 0.24, n: 5, smoke: true, sparks: [15, 2.3], white: 0.25, boom: 1.6 },
  magic: { scale: 0.16, len: 0.2, n: 8, wiggle: 0.09, sparks: [12, 1.2], white: 0.15, slow: true },
  fire: { scale: 0.17, len: 0.17, n: 7, embers: true, sparks: [12, 1.9], white: 0.1, hot: true },
  spin: { scale: 0.15, len: 0.1, n: 4, spin: true, sparks: [8, 2.1], white: 0.3 },
};
const RAIL = { ...SHOT_STYLE.streak, scale: 0.1, len: 0.22, n: 14 };
export const shotStyle = (shape) => shape === "rail" ? RAIL : SHOT_STYLE[SHOT_FAMILY[shape]] || SHOT_STYLE.streak;
const OUTLINE_RGB = [16, 14, 20];
function toSprite(px, W, H) {
  const data = new Uint32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = px[y * W + x];
    if (c) { data[y * W + x] = rgb(...c); continue; }
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < W && Y < H && px[Y * W + X]; });
    if (near) data[y * W + x] = OUTLINE;
  }
  return { w: W, h: H, data };
}

// ── Shots: 8×8 masks, 1 = shot colour, 2 = white core, 3 = dark ──
const SHOT_MASKS = {
  bolt: ["........", "........", "..1111..", ".122221.", ".122221.", "..1111..", "........", "........"],
  ball: ["........", "..1111..", ".112211.", ".122211.", ".111111.", ".111111.", "..1111..", "........"],
  peel: ["........", ".1....1.", "..1..1..", "...22...", "...22...", "..1111..", "........", "........"],
  petal: ["...11...", "..1221..", ".112211.", "11222211", ".112211.", "..1221..", "...11...", "........"],
  goo: ["........", "...11...", "..1111..", ".112111.", ".111111.", "..1111..", "...1.1..", "....1..."],
  orb: ["..1111..", ".122221.", "12222221", "12222221", "12222221", ".122221.", "..1111..", "........"],
  rail: ["........", "........", "........", "11111111", "22222222", "11111111", "........", "........"],
  fire: ["...1....", "..121...", ".12221..", ".122221.", "1222221.", ".12221..", "..111...", "........"],
  blade: ["........", ".111111.", ".122221.", ".111111.", "......3.", "......3.", "........", "........"],
  bone: ["........", ".11..11.", "..1221..", "...22...", "..1221..", ".11..11.", "........", "........"],
  pie: ["........", "..1111..", ".122221.", "12222221", "33333333", ".333333.", "........", "........"],
  star: ["...1....", "...1....", "11121111", "..121...", "..1.1...", ".1...1..", "........", "........"],
  shard: ["....1...", "...121..", "...121..", "..1221..", "..1221..", ".12221..", ".1111...", "........"],
  glitch: ["1.1..1..", ".11.1.1.", "1.2211..", ".12221.1", "1.1221..", "..1.11.1", ".1..1...", "........"],
  doodle: ["........", ".1...1..", "..1.1.1.", "...1...1", "..1.1...", ".1...1..", "........", "........"],
  shuriken: ["...1....", "...11...", "1..21...", "11222211", "...12..1", "...11...", "....1...", "........"],
};
export function shotMask(shape) { return SHOT_MASKS[shape] || SHOT_MASKS.bolt; }

// Rainbow shots cycle hue over time.
// Ammo that goes with a gun finish (cosmetic only: flight, damage and fire rate never change). Returns an
// [r,g,b] for the i-th shot at time t, or null for no finish. A chosen tracer colour replaces the colour
// but a finish keeps its own shot shape (holo fires halo rings).
const NEON = [[255, 43, 214], [45, 226, 255]], CAMO_AMMO = [[150, 196, 64], [232, 206, 126], [110, 168, 70]], CROWN_AMMO = [[255, 93, 108], [255, 214, 90]], HOLO = [[255, 150, 225], [180, 150, 255], [150, 235, 255]];
export function finishAmmoColour(finish, i, t) {
  if (finish === "chrome") return [214, 230, 255];
  if (finish === "gold") return [255, 205, 70];
  if (finish === "neon") return NEON[i & 1];
  if (finish === "holo") return HOLO[(i + Math.floor(t / 400)) % 3];
  if (finish === "camo") return CAMO_AMMO[i % 3];
  if (finish === "crown") return CROWN_AMMO[i & 1]; // earned on HARD (all ten caves), never sold
  return null;
}
export function shotColour(colour, t) {
  if (colour !== "rainbow") return hex(colour);
  const h = (t / 6) % 360, f = (n) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
