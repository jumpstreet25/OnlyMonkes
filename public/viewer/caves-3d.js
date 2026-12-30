// MonkeCaves in cartoon 3D (2026-12-18, owner: "make 3D cartoon the default", cave 1 slice first).
//
// DRAWING ONLY. The rules (caves-sim.js: the grid, the tick, replays, boards) never see this file:
// caves.js hands it what the sim already knows each frame (player, things, shots, doors, map) and it
// draws the same world as real 3D with toon shading, outlines and hand-painted cartoon textures.
// If WebGL is missing or anything throws, createToon() returns null and the game stays on Classic.
//
// World units are the sim's: x → X, y → Z, height → Y (a floor height `fh` and a roof `roofH` are
// absolute heights, the eye is floor + 0.5). The camera looks along (dx, 0, dy); screen-right is
// (-dy, 0, dx), the same handedness as the raycaster, so nothing is mirrored.
//
// Guns are built from code (no art files): a weapon's `held` {t, body, accent, hand} picks the shape and
// colours, and a SKIN {finish, tracer} restyles it: chrome / gold / holo / neon / camo finishes and a
// tracer (shot) colour. That is the whole cosmetics system the shop will sell; here it is a preview.
import * as THREE from "three";

const DOOR_CHARS = new Set(["d", "7", "8", "9"]);
const TAU = Math.PI * 2;
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbCss = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const shadeC = (c, f) => c.map((v) => Math.max(0, Math.min(255, v * f)));
const INK = "#1c1626";

// ── Cartoon textures: 128×128 painted with bold outlines and two flat tones ─────────────────
function canvasTex(draw, { size = 128, repeat = true } = {}) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
const lcg = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function brickWall(g, S, base, { moss = true, outline = INK, rows = 4, seed = 3 } = {}) {
  const rnd = lcg(seed), rh = S / rows, bw = S / 2;
  g.fillStyle = rgbCss(shadeC(base, 0.55)); g.fillRect(0, 0, S, S);
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0;
    for (let b = -1; b < 3; b++) {
      const x = b * bw + off, y = r * rh, k = 0.92 + rnd() * 0.16;
      const body = shadeC(base, k);
      g.fillStyle = rgbCss(body); g.beginPath(); g.roundRect(x + 3, y + 3, bw - 6, rh - 6, 7); g.fill();
      g.fillStyle = rgbCss(shadeC(body, 1.22)); g.beginPath(); g.roundRect(x + 5, y + 5, bw - 10, rh * 0.28, 5); g.fill();
      g.fillStyle = rgbCss(shadeC(body, 0.78)); g.fillRect(x + 6, y + rh - 11, bw - 12, 5);
      g.lineWidth = 4; g.strokeStyle = outline; g.beginPath(); g.roundRect(x + 3, y + 3, bw - 6, rh - 6, 7); g.stroke();
      if (moss && rnd() < 0.55) {
        g.fillStyle = "#4fae3c"; g.beginPath();
        const mx = x + 10 + rnd() * (bw - 40), mw = 16 + rnd() * 22;
        g.moveTo(mx, y + 5); for (let i = 0; i <= 4; i++) g.quadraticCurveTo(mx + mw * (i + 0.5) / 4, y + 5 + 9 + rnd() * 6, mx + mw * (i + 1) / 4, y + 5);
        g.fill(); g.fillStyle = "#7fd45a"; g.fillRect(mx + 2, y + 5, mw - 4, 2.5);
      }
    }
  }
}
const STONE = [158, 150, 128];
const PAINT = {
  "#": (g, S) => brickWall(g, S, STONE),
  V: (g, S) => {
    brickWall(g, S, STONE, { seed: 7 });
    const rnd = lcg(11);
    for (const vx of [S * 0.18, S * 0.5, S * 0.8]) {
      g.strokeStyle = INK; g.lineWidth = 11; g.beginPath(); g.moveTo(vx, 0);
      for (let y = 0; y <= S; y += 8) g.lineTo(vx + Math.sin(y / 14 + vx) * 6, y); g.stroke();
      g.strokeStyle = "#2f8f3a"; g.lineWidth = 6; g.beginPath(); g.moveTo(vx, 0);
      for (let y = 0; y <= S; y += 8) g.lineTo(vx + Math.sin(y / 14 + vx) * 6, y); g.stroke();
      for (let y = 12; y < S; y += 22) {
        for (const sd of [-1, 1]) {
          const lx = vx + Math.sin(y / 14 + vx) * 6 + sd * 9, ly = y + rnd() * 6;
          g.fillStyle = "#59c24a"; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.ellipse(lx, ly, 9, 5, sd * 0.7, 0, TAU); g.fill(); g.stroke();
        }
      }
    }
  },
  T: (g, S) => {
    g.fillStyle = rgbCss(shadeC(STONE, 0.6)); g.fillRect(0, 0, S, S);
    g.fillStyle = rgbCss(shadeC(STONE, 1.05)); g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 12); g.fill();
    g.fillStyle = rgbCss(shadeC(STONE, 1.25)); g.beginPath(); g.roundRect(8, 8, S - 16, S * 0.2, 8); g.fill();
    g.lineWidth = 5; g.strokeStyle = INK; g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 12); g.stroke();
    const cx = S / 2, cy = S * 0.54;
    g.fillStyle = "#cdbf94"; g.strokeStyle = INK; g.lineWidth = 4.5;
    for (const sd of [-1, 1]) { g.beginPath(); g.arc(cx + sd * 40, cy - 6, 14, 0, TAU); g.fill(); g.stroke(); }
    g.beginPath(); g.ellipse(cx, cy, 38, 42, 0, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = "#a89a70"; g.beginPath(); g.ellipse(cx, cy + 14, 24, 17, 0, 0, TAU); g.fill();
    g.fillStyle = INK; for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(cx + sd * 14, cy - 10, 6, 7.5, 0, 0, TAU); g.fill(); }
    g.fillRect(cx - 9, cy + 18, 18, 5); g.beginPath(); g.arc(cx - 4, cy + 7, 2.4, 0, TAU); g.arc(cx + 4, cy + 7, 2.4, 0, TAU); g.fill();
  },
  Z: (g, S) => {
    g.fillStyle = "#1f3a28"; g.fillRect(0, 0, S, S); const rnd = lcg(61);
    for (let i = 0; i < 5; i++) {
      const x = i * S / 5 + 2, w = S / 5 - 4, hue = i % 2 ? ["#9bd45a", "#c6ec7a"] : ["#7fbf48", "#b0de68"];
      g.fillStyle = INK; g.beginPath(); g.roundRect(x - 2, -4, w + 4, S + 8, 6); g.fill();
      const grd = g.createLinearGradient(x, 0, x + w, 0); grd.addColorStop(0, hue[0]); grd.addColorStop(0.45, hue[1]); grd.addColorStop(1, hue[0]); g.fillStyle = grd; g.beginPath(); g.roundRect(x, -4, w, S + 8, 5); g.fill();
      for (const y of [S * (0.2 + rnd() * 0.1), S * (0.62 + rnd() * 0.12)]) { g.fillStyle = "#5a8f34"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.roundRect(x - 3, y, w + 6, 8, 3); g.fill(); g.stroke(); }
    }
  },
  W: (g, S) => {
    g.fillStyle = "#3a9ad6"; g.fillRect(0, 0, S, S);
    const rnd = lcg(5);
    for (let i = 0; i < 14; i++) { const x = rnd() * S, w = 5 + rnd() * 9; g.fillStyle = i % 3 ? "#7fd0f5" : "#cdeeff"; g.beginPath(); g.roundRect(x, 0, w, S, 4); g.fill(); }
    g.fillStyle = "#e9f8ff"; for (let i = 0; i < 9; i++) { const x = rnd() * S, y = rnd() * S; g.beginPath(); g.ellipse(x, y, 7 + rnd() * 6, 4, 0, 0, TAU); g.fill(); g.strokeStyle = "#2d7fb8"; g.lineWidth = 2; g.stroke(); }
  },
  d: (g, S, door) => {
    const wood = door === "7" ? [112, 124, 168] : door === "8" ? [180, 100, 140] : door === "9" ? [190, 160, 70] : [158, 104, 58];
    g.fillStyle = INK; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) { g.fillStyle = rgbCss(shadeC(wood, 0.92 + (i % 2) * 0.12)); g.beginPath(); g.roundRect(i * S / 4 + 2, 2, S / 4 - 4, S - 4, 5); g.fill(); g.fillStyle = rgbCss(shadeC(wood, 1.28)); g.fillRect(i * S / 4 + 6, 6, 4, S - 12); }
    g.fillStyle = "#4a4458"; g.strokeStyle = INK; g.lineWidth = 3;
    for (const y of [S * 0.2, S * 0.76]) { g.beginPath(); g.roundRect(0, y, S, 14, 3); g.fill(); g.stroke(); g.fillStyle = "#b8b4c8"; for (let x = 12; x < S; x += 26) { g.beginPath(); g.arc(x, y + 7, 3.2, 0, TAU); g.fill(); } g.fillStyle = "#4a4458"; }
    g.fillStyle = "#e3b84a"; g.beginPath(); g.arc(S * 0.82, S * 0.5, 7, 0, TAU); g.fill(); g.stroke();
  },
  E: (g, S, on) => {
    brickWall(g, S, STONE, { seed: 9, moss: false });
    const cx = S / 2, cy = S * 0.52;
    g.fillStyle = INK; g.beginPath(); g.ellipse(cx, cy, 44, 30, 0, 0, TAU); g.fill();
    g.fillStyle = on ? "#fff7d0" : "#6c6676"; g.beginPath(); g.ellipse(cx, cy, 38, 24, 0, 0, TAU); g.fill();
    g.fillStyle = on ? "#42e86a" : "#3a3644"; g.beginPath(); g.arc(cx, cy, 15, 0, TAU); g.fill();
    g.fillStyle = INK; g.beginPath(); g.arc(cx, cy, 7, 0, TAU); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(cx - 5, cy - 5, 3.5, 0, TAU); g.fill();
  },
  X: (g, S) => {
    g.fillStyle = INK; g.fillRect(0, 0, S, S);
    const grd = g.createLinearGradient(0, 0, 0, S); grd.addColorStop(0, "#ffe27a"); grd.addColorStop(1, "#ff9a3c");
    g.fillStyle = grd; g.beginPath(); g.roundRect(6, 6, S - 12, S - 12, 14); g.fill();
    g.font = `bold ${S * 0.34}px system-ui,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.strokeStyle = INK; g.lineWidth = 6; g.strokeText("EXIT", S / 2, S / 2); g.fillStyle = "#fff7d0"; g.fillText("EXIT", S / 2, S / 2);
  },
  B: (g, S) => {
    g.fillStyle = INK; g.fillRect(0, 0, S, S);
    g.fillStyle = "#c98f4a"; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 8); g.fill();
    g.fillStyle = "#e6b06a"; g.fillRect(12, 12, S - 24, 10);
    g.strokeStyle = INK; g.lineWidth = 6; g.beginPath(); g.moveTo(14, 14); g.lineTo(S - 14, S - 14); g.moveTo(S - 14, 14); g.lineTo(14, S - 14); g.stroke();
    g.strokeStyle = "#8a5a2a"; g.lineWidth = 3; g.beginPath(); g.moveTo(14, 14); g.lineTo(S - 14, S - 14); g.moveTo(S - 14, 14); g.lineTo(14, S - 14); g.stroke();
    g.lineWidth = 5; g.strokeStyle = INK; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 8); g.stroke();
  },
  L: (g, S) => brickWall(g, S, [128, 122, 104], { moss: true, rows: 2, seed: 21 }),
};

// ── Data Center (cave 3, theme "tech"): steel panels with cyan LED strips, blinking server racks, cable bundles ──
const STEEL = [96, 106, 126], TECH_LED = ["#3df08a", "#ffb02e", "#37d8ff"];
function steelPanel(g, S, { seed = 3, strip = true } = {}) {
  const rnd = lcg(seed); g.fillStyle = INK; g.fillRect(0, 0, S, S);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const k = 0.94 + rnd() * 0.12, c = shadeC(STEEL, k), px = x * S / 2 + 4, py = y * S / 2 + 4, w = S / 2 - 8;
    g.fillStyle = rgbCss(c); g.beginPath(); g.roundRect(px, py, w, w, 9); g.fill();
    g.fillStyle = rgbCss(shadeC(c, 1.25)); g.beginPath(); g.roundRect(px + 3, py + 3, w - 6, 8, 5); g.fill();
    g.fillStyle = rgbCss(shadeC(c, 0.72)); g.fillRect(px + 5, py + w - 8, w - 10, 4);
    g.fillStyle = "#d6deec"; for (const [dx, dy] of [[9, 9], [w - 9, 9], [9, w - 9], [w - 9, w - 9]]) { g.beginPath(); g.arc(px + dx, py + dy, 2.6, 0, TAU); g.fill(); }
    if (strip && y === 1) { g.fillStyle = "#37d8ff"; g.shadowColor = "#37d8ff"; g.shadowBlur = 8; g.fillRect(px + 8, py + w * 0.52, w - 16, 4); g.shadowBlur = 0; }
  }
}
function rackWall(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#2c3140"; g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 8); g.fill();
  const rnd = lcg(31), units = 7, uh = (S - 16) / units;
  for (let u = 0; u < units; u++) {
    const y = 8 + u * uh;
    g.fillStyle = "#454d62"; g.beginPath(); g.roundRect(10, y + 2, S - 20, uh - 4, 4); g.fill();
    g.fillStyle = "#1d2130"; for (let v = 0; v < 6; v++) g.fillRect(S * 0.5 + v * 9, y + 6, 5, uh - 12);
    for (let l = 0; l < 3; l++) { g.fillStyle = rnd() < 0.8 ? TECH_LED[(u + l) % 3] : "#243028"; g.beginPath(); g.arc(22 + l * 12, y + uh / 2, 3.6, 0, TAU); g.fill(); }
    g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.roundRect(10, y + 2, S - 20, uh - 4, 4); g.stroke();
  }
}
function cableWall(g, S) {
  steelPanel(g, S, { seed: 12, strip: false });
  const cols = ["#2f6df0", "#f2c230", "#e0453a", "#38b865", "#9aa2b0", "#f08a2a", "#a55cf0"], rnd = lcg(9);
  cols.forEach((c, i) => {
    const x0 = S * (0.1 + i * 0.13), ph = rnd() * 6;
    for (const [w, col] of [[12, INK], [7, c]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, 0); for (let y = 0; y <= S; y += 8) g.lineTo(x0 + Math.sin(y / 16 + ph) * 7, y); g.stroke(); }
  });
  g.fillStyle = "#3a4152"; g.strokeStyle = INK; g.lineWidth = 3; for (const y of [S * 0.22, S * 0.74]) { g.beginPath(); g.roundRect(0, y, S, 12, 3); g.fill(); g.stroke(); }
}
function fanWall(g, S) {
  steelPanel(g, S, { seed: 5, strip: false }); const cx = S / 2, cy = S / 2;
  g.fillStyle = INK; g.beginPath(); g.arc(cx, cy, S * 0.4, 0, TAU); g.fill(); g.fillStyle = "#1a1e29"; g.beginPath(); g.arc(cx, cy, S * 0.36, 0, TAU); g.fill();
  g.fillStyle = "#8fa0bd"; for (let b = 0; b < 5; b++) { const a = b / 5 * TAU; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, S * 0.33, a, a + 0.75); g.closePath(); g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke(); }
  g.fillStyle = "#d6deec"; g.beginPath(); g.arc(cx, cy, 8, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 3; g.stroke();
}
function coolantWall(g, S) {
  g.fillStyle = "#1f8fa8"; g.fillRect(0, 0, S, S); const rnd = lcg(17);
  for (let i = 0; i < 14; i++) { const x = rnd() * S, w = 5 + rnd() * 9; g.fillStyle = i % 3 ? "#5fd9ee" : "#c8f6ff"; g.beginPath(); g.roundRect(x, 0, w, S, 4); g.fill(); }
  g.fillStyle = "#e6fbff"; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 7 + rnd() * 6, 4, 0, 0, TAU); g.fill(); }
}
function blastDoor(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#4a5266"; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 8); g.fill();
  g.save(); g.beginPath(); g.roundRect(12, 12, S - 24, S * 0.22, 5); g.clip(); g.fillStyle = "#f2c230"; g.fillRect(0, 0, S, S);
  g.fillStyle = INK; for (let x = -S; x < S * 2; x += 26) { g.beginPath(); g.moveTo(x, S); g.lineTo(x + 14, S); g.lineTo(x + 14 + S, 0); g.lineTo(x + S, 0); g.fill(); } g.restore();
  g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.roundRect(12, 12, S - 24, S * 0.22, 5); g.stroke();
  g.fillStyle = "#37d8ff"; g.beginPath(); g.roundRect(S * 0.3, S * 0.5, S * 0.4, S * 0.1, 4); g.fill(); g.stroke();
  g.fillStyle = "#d6deec"; g.beginPath(); g.arc(S * 0.8, S * 0.74, 7, 0, TAU); g.fill(); g.stroke();
}
const TECH_PAINT = { "#": (g, S) => steelPanel(g, S), S: (g, S) => steelPanel(g, S, { seed: 8 }), T: rackWall, Z: cableWall, V: fanWall, W: coolantWall, d: blastDoor };
const TECH_FLOOR = {
  r: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#6f7a94" : "#7e89a4"; g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 6); g.fill(); g.fillStyle = "rgba(255,255,255,.18)"; g.fillRect(x * S / 2 + 7, y * S / 2 + 6, S / 2 - 14, 5); } },
  x: (g, S) => { g.fillStyle = "#12151d"; g.fillRect(0, 0, S, S); g.strokeStyle = "#566179"; g.lineWidth = 5; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); } g.fillStyle = "rgba(55,216,255,.5)"; g.fillRect(0, S * 0.48, S, 5); },
  k: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#5a86a8" : "#6a98ba"; g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 6); g.fill(); g.fillStyle = "rgba(235,250,255,.3)"; g.fillRect(x * S / 2 + 7, y * S / 2 + 6, S / 2 - 14, 5); } },
  c: (g, S) => { g.fillStyle = "#1f8fa8"; g.fillRect(0, 0, S, S); g.strokeStyle = "#8fe9f8"; g.lineWidth = 4; for (let y = 10; y < S; y += 22) { g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin(x / 10 + y) * 4); g.stroke(); } },
};
const TECH_CEIL = (g, S) => { g.fillStyle = "#2b3040"; g.fillRect(0, 0, S, S); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.fillStyle = "#e9f6ff"; g.beginPath(); g.roundRect(S * 0.22, S * 0.3, S * 0.56, S * 0.4, 6); g.fill(); g.stroke(); };

// ── Walled Garden (cave 4, theme "garden"): glossy white panels, trimmed hedges, app-icon walls, iron fence, lawn and paving ──
const APP_COLS = ["#ff5a5f", "#ffb02e", "#3ddc84", "#37a8ff", "#a55cf0", "#ff7ac6", "#2de2c8", "#f2f2f2", "#ff8a3d"];
function whitePanel(g, S, seed = 4) {
  const rnd = lcg(seed); g.fillStyle = INK; g.fillRect(0, 0, S, S);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const px = x * S / 2 + 4, py = y * S / 2 + 4, w = S / 2 - 8, k = 0.96 + rnd() * 0.04;
    const grd = g.createLinearGradient(px, py, px + w, py + w); grd.addColorStop(0, `rgb(${250 * k | 0},${252 * k | 0},255)`); grd.addColorStop(1, `rgb(${206 * k | 0},${214 * k | 0},228)`);
    g.fillStyle = grd; g.beginPath(); g.roundRect(px, py, w, w, 12); g.fill();
    g.fillStyle = "rgba(255,255,255,.75)"; g.beginPath(); g.roundRect(px + 6, py + 6, w - 12, 9, 5); g.fill();
  }
}
function hedgeWall(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); const rnd = lcg(23);
  g.fillStyle = "#2d8a3e"; g.beginPath(); g.roundRect(3, 3, S - 6, S - 6, 16); g.fill();
  for (let i = 0; i < 46; i++) { const x = 8 + rnd() * (S - 16), y = 8 + rnd() * (S - 16), r = 9 + rnd() * 9; g.fillStyle = ["#3fae4f", "#59c860", "#2a7a38", "#6fdc70"][i % 4]; g.strokeStyle = "#1c5a2a"; g.lineWidth = 2.5; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke(); }
  g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.roundRect(3, 3, S - 6, S - 6, 16); g.stroke();
}
function appWall(g, S) {
  whitePanel(g, S, 9); const rnd = lcg(41);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const x = 16 + c * 80, y = 16 + r * 80; g.fillStyle = INK; g.beginPath(); g.roundRect(x - 3, y - 3, 66, 66, 16); g.fill();
    g.fillStyle = APP_COLS[(r * 3 + c) % 9]; g.beginPath(); g.roundRect(x, y, 60, 60, 14); g.fill();
    g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.ellipse(x + 30, y + 30, 14, 14, 0, 0, TAU); g.fill();
    if (rnd() < 0.5) { g.fillStyle = "#ff3030"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(x + 54, y + 6, 10, 0, TAU); g.fill(); g.stroke(); }
  }
}
function fenceWall(g, S) {
  g.fillStyle = "#cfe9ff"; g.fillRect(0, 0, S, S); g.fillStyle = "#8fd06a"; g.fillRect(0, S * 0.82, S, S * 0.18);
  g.fillStyle = "#e9f6ff"; for (let i = 0; i < 3; i++) { g.beginPath(); g.ellipse(S * (0.2 + i * 0.3), S * (0.22 + (i % 2) * 0.12), 26, 13, 0, 0, TAU); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 12; for (let x = 12; x < S; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
  g.strokeStyle = "#3a3f52"; g.lineWidth = 6; for (let x = 12; x < S; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); g.fillStyle = "#3a3f52"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(x - 7, 6); g.lineTo(x, -6); g.lineTo(x + 7, 6); g.closePath(); g.fill(); g.stroke(); g.strokeStyle = "#3a3f52"; g.lineWidth = 6; }
  g.strokeStyle = INK; g.lineWidth = 13; for (const y of [S * 0.25, S * 0.75]) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  g.strokeStyle = "#3a3f52"; g.lineWidth = 7; for (const y of [S * 0.25, S * 0.75]) { g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
}
function glassDoor(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#cfe8f6"; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 10); g.fill();
  g.fillStyle = "rgba(255,255,255,.7)"; for (const x of [S * 0.2, S * 0.4]) { g.save(); g.translate(x, 0); g.rotate(0.35); g.fillRect(0, -20, 14, S + 40); g.restore(); }
  g.fillStyle = "#e3b84a"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(S * 0.82, S * 0.5, 7, 0, TAU); g.fill(); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 10); g.stroke();
}
const GARDEN_PAINT = { "#": (g, S) => whitePanel(g, S), S: (g, S) => whitePanel(g, S, 14), V: hedgeWall, T: appWall, Z: fenceWall, W: coolantWall, d: glassDoor };
const GARDEN_FLOOR = {
  l: (g, S) => { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? "#4cc24f" : "#5fd35c"; g.fillRect(0, i * S / 4, S, S / 4); } g.strokeStyle = "#2f8f3a"; g.lineWidth = 2.5; const r = lcg(6); for (let i = 0; i < 40; i++) { const x = r() * S, y = r() * S; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 2, y - 8); g.stroke(); } },
  p: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#dfe5ee" : "#eef2f8"; g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 8); g.fill(); } },
  f: (g, S) => { g.fillStyle = "#37a8ff"; g.fillRect(0, 0, S, S); g.strokeStyle = "#bfeaff"; g.lineWidth = 4; for (let y = 10; y < S; y += 22) { g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, y + Math.sin(x / 10 + y) * 4); g.stroke(); } },
  e: (g, S) => { g.fillStyle = "#d9503f"; g.fillRect(0, 0, S, S); g.fillStyle = "#f4f4f4"; g.fillRect(0, S * 0.46, S, 8); g.fillStyle = "rgba(0,0,0,.12)"; const r = lcg(8); for (let i = 0; i < 50; i++) g.fillRect(r() * S, r() * S, 3, 3); },
};
const GARDEN_CEIL = (g, S) => { g.fillStyle = "#f2f6fc"; g.fillRect(0, 0, S, S); g.strokeStyle = "#aab4c6"; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.fillStyle = "#fffbe8"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.roundRect(S * 0.3, S * 0.3, S * 0.4, S * 0.4, 8); g.fill(); g.stroke(); };

// ── The Feed (cave 5, theme "feed"): neon post-card walls that scroll, trending wall, velvet rope, LED floors ──
const AVA = ["#ff78a0", "#5aaaff", "#ffc43c", "#78dc8c", "#b45aff"];
function postCard(g, x, y, w, h, i) {
  g.fillStyle = INK; g.beginPath(); g.roundRect(x, y, w, h, 9); g.fill();
  g.fillStyle = i % 2 ? "#33285a" : "#2a2147"; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 7); g.fill();
  g.fillStyle = AVA[i % 5]; g.strokeStyle = INK; g.lineWidth = 2.5; g.beginPath(); g.arc(x + 17, y + 17, 9, 0, TAU); g.fill(); g.stroke();
  g.fillStyle = "#f4f2ff"; g.beginPath(); g.roundRect(x + 32, y + 10, 34 + (i % 3) * 8, 5, 2.5); g.fill();
  g.fillStyle = "#8d86b8"; g.beginPath(); g.roundRect(x + 32, y + 20, 22 + (i % 2) * 14, 4, 2); g.fill();
  const grd = g.createLinearGradient(x, y + 30, x + w, y + h); grd.addColorStop(0, AVA[(i + 1) % 5]); grd.addColorStop(1, AVA[(i + 3) % 5]);
  g.fillStyle = grd; g.beginPath(); g.roundRect(x + 8, y + 31, w - 16, h - 52, 5); g.fill();
  g.fillStyle = "#ff5078"; const hx = x + 16, hy = y + h - 12; g.beginPath(); g.arc(hx - 3, hy - 1, 3.6, 0, TAU); g.arc(hx + 3, hy - 1, 3.6, 0, TAU); g.moveTo(hx - 7, hy); g.lineTo(hx, hy + 8); g.lineTo(hx + 7, hy); g.fill();
  g.fillStyle = "#c9c4ee"; g.beginPath(); g.roundRect(x + 30, y + h - 14, 18, 4, 2); g.fill();
}
const feedPost = (seed = 0) => (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); const h = S / 2; for (let i = 0; i < 2; i++) postCard(g, 4, 3 + i * h, S - 8, h - 6, i + seed); };
function feedScroll(g, S) { g.fillStyle = INK; g.fillRect(0, 0, S, S); const h = S / 2; for (let i = 0; i < 2; i++) postCard(g, 4, 3 + i * h, S - 8, h - 6, i + 2); g.strokeStyle = "#b45aff"; g.lineWidth = 3; g.strokeRect(1.5, 1.5, S - 3, S - 3); }
function feedSecret(g, S) { feedPost(0)(g, S); g.fillStyle = "#ffd23f"; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(S * 0.84, S * 0.9, 5, 0.2, Math.PI - 0.2); g.stroke(); }
function trendWall(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#1c1236"; g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 10); g.fill();
  const tags = ["#monke", "#viral", "#fyp", "#ratio", "#slay", "#wow"], cols = ["#ff78a0", "#5aaaff", "#ffc43c", "#78dc8c", "#b45aff", "#2de2c8"];
  g.font = `bold ${S * 0.15}px system-ui,sans-serif`; g.textBaseline = "middle"; g.lineJoin = "round";
  tags.forEach((t, i) => { const y = 14 + i * (S - 20) / 6 + 8; g.strokeStyle = INK; g.lineWidth = 5; g.strokeText(t, 12 + (i % 2) * 10, y); g.fillStyle = cols[i]; g.fillText(t, 12 + (i % 2) * 10, y); });
  g.fillStyle = "#ff3050"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(S - 16, 16, 9, 0, TAU); g.fill(); g.stroke();
}
function velvetWall(g, S) {
  g.fillStyle = "#241632"; g.fillRect(0, 0, S, S); g.fillStyle = "#3a2150"; for (let i = 0; i < 4; i++) g.fillRect(0, i * S / 4 + 3, S, 4);
  for (const px of [S * 0.12, S * 0.88]) { g.fillStyle = INK; g.fillRect(px - 8, S * 0.22, 16, S * 0.78); g.fillStyle = "#f0b840"; g.fillRect(px - 5, S * 0.22, 10, S * 0.78); g.fillStyle = INK; g.beginPath(); g.arc(px, S * 0.2, 12, 0, TAU); g.fill(); g.fillStyle = "#ffd868"; g.beginPath(); g.arc(px, S * 0.2, 9, 0, TAU); g.fill(); }
  g.strokeStyle = INK; g.lineWidth = 17; g.beginPath(); g.moveTo(S * 0.12, S * 0.3); g.quadraticCurveTo(S * 0.5, S * 0.62, S * 0.88, S * 0.3); g.stroke();
  g.strokeStyle = "#e0284f"; g.lineWidth = 10; g.stroke(); g.strokeStyle = "rgba(255,170,190,.7)"; g.lineWidth = 3; g.beginPath(); g.moveTo(S * 0.12, S * 0.28); g.quadraticCurveTo(S * 0.5, S * 0.6, S * 0.88, S * 0.28); g.stroke();
}
function likeFallWall(g, S) {
  g.fillStyle = "#2a1650"; g.fillRect(0, 0, S, S); const rnd = lcg(53);
  for (let i = 0; i < 14; i++) {
    const x = 6 + rnd() * (S - 12), y = rnd() * S, r = 7 + rnd() * 6;
    for (const dy of [0, -S, S]) { g.fillStyle = INK; g.beginPath(); g.arc(x - r * 0.45, y + dy, r * 0.62, 0, TAU); g.arc(x + r * 0.45, y + dy, r * 0.62, 0, TAU); g.moveTo(x - r * 1.0, y + dy + r * 0.2); g.lineTo(x, y + dy + r * 1.1); g.lineTo(x + r * 1.0, y + dy + r * 0.2); g.fill();
      g.fillStyle = i % 3 ? "#ff5078" : "#ff9ab8"; g.beginPath(); g.arc(x - r * 0.4, y + dy, r * 0.5, 0, TAU); g.arc(x + r * 0.4, y + dy, r * 0.5, 0, TAU); g.moveTo(x - r * 0.88, y + dy + r * 0.2); g.lineTo(x, y + dy + r * 0.95); g.lineTo(x + r * 0.88, y + dy + r * 0.2); g.fill(); }
  }
}
function swipeDoor(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#7a5acb"; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 10); g.fill();
  g.fillStyle = "#9c80e8"; g.beginPath(); g.roundRect(10, 10, S - 20, S * 0.2, 7); g.fill();
  g.fillStyle = "#fff"; g.strokeStyle = INK; g.lineWidth = 4; g.lineJoin = "round"; g.beginPath(); g.moveTo(S * 0.22, S * 0.52); g.lineTo(S * 0.55, S * 0.52); g.lineTo(S * 0.55, S * 0.4); g.lineTo(S * 0.8, S * 0.62); g.lineTo(S * 0.55, S * 0.84); g.lineTo(S * 0.55, S * 0.72); g.lineTo(S * 0.22, S * 0.72); g.closePath(); g.fill(); g.stroke();
  g.strokeStyle = INK; g.lineWidth = 5; g.beginPath(); g.roundRect(5, 5, S - 10, S - 10, 10); g.stroke();
}
const FEED_PAINT = { "#": feedPost(0), S: feedSecret, V: feedScroll, T: trendWall, Z: velvetWall, W: likeFallWall, d: swipeDoor };
const FEED_FLOOR = {
  v: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#f0eef6" : "#26222e"; g.beginPath(); g.roundRect(x * S / 2 + 2, y * S / 2 + 2, S / 2 - 4, S / 2 - 4, 5); g.fill(); g.fillStyle = (x + y) % 2 ? "rgba(255,255,255,.7)" : "rgba(180,90,255,.25)"; g.fillRect(x * S / 2 + 8, y * S / 2 + 6, S / 2 - 16, 4); } },
  j: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const px = x * S / 2 + 3, py = y * S / 2 + 3, w = S / 2 - 6, grd = g.createRadialGradient(px + w / 2, py + w / 2, 2, px + w / 2, py + w / 2, w * 0.7); grd.addColorStop(0, "#6fc4ff"); grd.addColorStop(1, "#2858d8"); g.fillStyle = grd; g.beginPath(); g.roundRect(px, py, w, w, 6); g.fill(); } },
};
const FEED_CEIL = (g, S) => { g.fillStyle = "#17102a"; g.fillRect(0, 0, S, S); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.fillStyle = "#b45aff"; g.shadowColor = "#b45aff"; g.shadowBlur = 10; g.fillRect(8, S * 0.46, S - 16, 7); g.shadowBlur = 0; g.fillStyle = "#ff78a0"; g.beginPath(); g.arc(S * 0.8, S * 0.22, 5, 0, TAU); g.fill(); };

// ── Ad Factory (caves 6 and 9, theme "factory"): riveted steel, flashing billboards, stamping presses, hazard stripes, conveyor belts ──
const PLATE = [118, 124, 138];
function riveted(g, S, seed = 2) {
  const rnd = lcg(seed); g.fillStyle = INK; g.fillRect(0, 0, S, S);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const px = x * S / 2 + 4, py = y * S / 2 + 4, w = S / 2 - 8, k = 0.93 + rnd() * 0.12, c = shadeC(PLATE, k);
    g.fillStyle = rgbCss(c); g.beginPath(); g.roundRect(px, py, w, w, 7); g.fill();
    g.fillStyle = rgbCss(shadeC(c, 1.22)); g.fillRect(px + 4, py + 4, w - 8, 6);
    g.fillStyle = "rgba(120,70,30,.25)"; g.fillRect(px + 4, py + w - 14, w - 8, 10);
    g.fillStyle = "#e1e6f2"; for (const [dx, dy] of [[8, 14], [w - 8, 14], [8, w - 8], [w - 8, w - 8]]) { g.beginPath(); g.arc(px + dx, py + dy, 3, 0, TAU); g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke(); }
  }
}
function hazardBand(g, x, y, w, h) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = "#f2c230"; g.fillRect(x, y, w, h); g.fillStyle = INK;
  for (let i = -h; i < w + h; i += 22) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + 11, y + h); g.lineTo(x + i + 11 + h, y); g.lineTo(x + i + h, y); g.fill(); } g.restore();
}
function billboardWall(g, S) {
  riveted(g, S, 6); g.fillStyle = INK; g.beginPath(); g.roundRect(6, 14, S - 12, S - 40, 8); g.fill();
  const grd = g.createLinearGradient(0, 18, 0, S - 30); grd.addColorStop(0, "#ff4aa0"); grd.addColorStop(1, "#ffb02e"); g.fillStyle = grd; g.beginPath(); g.roundRect(11, 19, S - 22, S - 50, 5); g.fill();
  g.font = `bold ${S * 0.26}px system-ui,sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.strokeStyle = INK; g.lineWidth = 7; g.strokeText("WOW!", S / 2, S * 0.42); g.fillStyle = "#fff"; g.fillText("WOW!", S / 2, S * 0.42);
  g.fillStyle = "#ffee55"; g.strokeStyle = INK; g.lineWidth = 3; g.font = `bold ${S * 0.13}px system-ui,sans-serif`; g.strokeText("50% OFF!!!", S / 2, S * 0.64); g.fillText("50% OFF!!!", S / 2, S * 0.64);
  hazardBand(g, 6, S - 22, S - 12, 14);
}
function pressWall(g, S) {
  riveted(g, S, 9); g.fillStyle = INK; g.fillRect(S * 0.18, 0, S * 0.64, S * 0.55); g.fillStyle = "#586074"; g.fillRect(S * 0.18 + 4, 0, S * 0.64 - 8, S * 0.55 - 4);
  g.fillStyle = "#8892aa"; g.fillRect(S * 0.18 + 10, 0, 10, S * 0.55 - 4);
  g.fillStyle = INK; g.beginPath(); g.roundRect(S * 0.1, S * 0.5, S * 0.8, S * 0.22, 6); g.fill(); g.fillStyle = "#a0a8bc"; g.beginPath(); g.roundRect(S * 0.1 + 4, S * 0.5 + 4, S * 0.8 - 8, S * 0.22 - 8, 4); g.fill();
  hazardBand(g, 6, S * 0.76, S - 12, 16); g.fillStyle = "#e0453a"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.arc(S * 0.84, S * 0.1, 8, 0, TAU); g.fill(); g.stroke();
}
function hazardWall(g, S) { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (let i = 0; i < 4; i++) hazardBand(g, 3, 3 + i * (S - 6) / 4, S - 6, (S - 6) / 4 - 3); }
function slurryWall(g, S) {
  g.fillStyle = "#7a2fb0"; g.fillRect(0, 0, S, S); const rnd = lcg(33), cols = ["#ff4aa0", "#ffb02e", "#37d8ff", "#9be84a"];
  for (let i = 0; i < 12; i++) { const x = rnd() * S, w = 6 + rnd() * 10; g.fillStyle = cols[i % 4]; g.beginPath(); g.roundRect(x, 0, w, S, 4); g.fill(); g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(x + 1, 0, 2, S); }
  g.fillStyle = "#fff"; for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 6, 3, 0, 0, TAU); g.fill(); }
}
function shutterDoor(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? "#a8b0c4" : "#bcc4d8"; g.beginPath(); g.roundRect(4, 4 + i * (S - 8) / 8, S - 8, (S - 8) / 8 - 2, 3); g.fill(); }
  g.fillStyle = "#e3b84a"; g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.roundRect(S * 0.4, S * 0.82, S * 0.2, 10, 3); g.fill(); g.stroke();
}
const FACTORY_PAINT = { "#": (g, S) => riveted(g, S), S: (g, S) => { riveted(g, S, 4); g.fillStyle = "#ffd23f"; g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.arc(S * 0.8, S * 0.88, 5, 0.2, Math.PI - 0.2); g.stroke(); }, V: billboardWall, T: pressWall, Z: hazardWall, W: slurryWall, d: shutterDoor };
const FACTORY_FLOOR = {
  q: (g, S) => { g.fillStyle = "#14161c"; g.fillRect(0, 0, S, S); g.strokeStyle = "#6b7488"; g.lineWidth = 5; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * S / 4, 0); g.lineTo(i * S / 4, S); g.moveTo(0, i * S / 4); g.lineTo(S, i * S / 4); g.stroke(); } g.fillStyle = "rgba(255,150,60,.35)"; g.fillRect(0, S * 0.48, S, 5); },
  h: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#6f737c" : "#7b8089"; g.beginPath(); g.roundRect(x * S / 2 + 2, y * S / 2 + 2, S / 2 - 4, S / 2 - 4, 4); g.fill(); } g.fillStyle = "#f2c230"; g.fillRect(0, S * 0.46, S, 8); g.fillStyle = "rgba(20,14,10,.18)"; const r = lcg(3); for (let i = 0; i < 7; i++) { g.beginPath(); g.ellipse(r() * S, r() * S, 9, 5, 0, 0, TAU); g.fill(); } },
  a: (g, S) => { g.fillStyle = "#23262e"; g.fillRect(0, 0, S, S); for (let i = 0; i < 4; i++) { g.fillStyle = "#3a3f4c"; g.fillRect(0, i * S / 4 + 3, S, S / 4 - 6); g.fillStyle = "#f2c230"; g.beginPath(); g.moveTo(S * 0.3, i * S / 4 + 6); g.lineTo(S * 0.7, i * S / 4 + S / 8); g.lineTo(S * 0.3, i * S / 4 + S / 4 - 6); g.closePath(); g.fill(); } g.fillStyle = INK; g.fillRect(0, 0, 5, S); g.fillRect(S - 5, 0, 5, S); },
};
const FACTORY_CEIL = (g, S) => { g.fillStyle = "#3a3d48"; g.fillRect(0, 0, S, S); g.fillStyle = "#575c6c"; g.fillRect(0, S * 0.4, S, 14); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.strokeRect(0, S * 0.4, S, 14); g.fillStyle = "#ffe08a"; g.beginPath(); g.roundRect(S * 0.3, S * 0.1, S * 0.4, 12, 4); g.fill(); g.stroke(); };

// ── The Cloud (cave 8, theme "cloud"): the server walls above the weather. Glass floors over a sea of clouds, fluffy cloud decks, a sun ──
function cloudDeck(g, S) {
  g.fillStyle = "#9db9e2"; g.fillRect(0, 0, S, S); const rnd = lcg(71);
  for (let i = 0; i < 16; i++) { const x = rnd() * S, y = rnd() * S, r = 16 + rnd() * 20; for (const dx of [0, -S, S]) for (const dy of [0, -S, S]) { g.fillStyle = "rgba(226,238,255,.95)"; g.beginPath(); g.arc(x + dx, y + dy, r, 0, TAU); g.fill(); g.fillStyle = "rgba(120,150,205,.4)"; g.beginPath(); g.arc(x + dx, y + dy + r * 0.45, r * 0.7, 0, TAU); g.fill(); } }
}
function glassFloor(g, S) {
  g.fillStyle = "#3f78c8"; g.fillRect(0, 0, S, S);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#6aa6ec" : "#5b98e2"; g.fillRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6); g.fillStyle = "rgba(255,255,255,.55)"; g.beginPath(); g.moveTo(x * S / 2 + 8, y * S / 2 + 8); g.lineTo(x * S / 2 + 30, y * S / 2 + 8); g.lineTo(x * S / 2 + 8, y * S / 2 + 30); g.fill(); }
  g.strokeStyle = "#2b3a58"; g.lineWidth = 5; g.strokeRect(1, 1, S - 2, S - 2); g.beginPath(); g.moveTo(S / 2, 0); g.lineTo(S / 2, S); g.moveTo(0, S / 2); g.lineTo(S, S / 2); g.stroke();
}
const seaTex = () => canvasTex((g, S) => { g.fillStyle = "#8fc0ee"; g.fillRect(0, 0, S, S); const r = lcg(77); for (let i = 0; i < 26; i++) { const x = r() * S, y = r() * S, rad = 12 + r() * 20; for (const dx of [0, -S, S]) for (const dy of [0, -S, S]) { g.fillStyle = "rgba(255,255,255,.95)"; g.beginPath(); g.arc(x + dx, y + dy, rad, 0, TAU); g.fill(); g.fillStyle = "rgba(190,215,248,.6)"; g.beginPath(); g.arc(x + dx, y + dy + rad * 0.4, rad * 0.75, 0, TAU); g.fill(); } } });
// ── Big Tech HQ (cave 10, theme "hq"): black glass tower, walnut boardrooms, cubicle farms, ad screens, marble and carpet, a night roof ──
function hqGlass(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); const rnd = lcg(31);
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    g.fillStyle = "#1b2a4a"; g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 4); g.fill();
    g.fillStyle = "rgba(140,190,255,.35)"; g.beginPath(); g.moveTo(x * S / 2 + 8, y * S / 2 + S / 2 - 10); g.lineTo(x * S / 2 + 24, y * S / 2 + 8); g.lineTo(x * S / 2 + 32, y * S / 2 + 8); g.lineTo(x * S / 2 + 14, y * S / 2 + S / 2 - 10); g.fill();
    if (rnd() < 0.5) { g.fillStyle = "#ffd678"; g.fillRect(x * S / 2 + 10 + rnd() * 14, y * S / 2 + 12 + rnd() * 12, 5, 5); }
  }
}
function hqWalnut(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) { g.fillStyle = i ? "#8a5230" : "#9a5e38"; g.beginPath(); g.roundRect(i * S / 2 + 3, 3, S / 2 - 6, S - 6, 5); g.fill(); g.strokeStyle = "rgba(60,30,14,.5)"; g.lineWidth = 3; for (let y = 14; y < S; y += 18) { g.beginPath(); g.moveTo(i * S / 2 + 8, y); g.quadraticCurveTo(i * S / 2 + S / 4, y + 6, i * S / 2 + S / 2 - 8, y); g.stroke(); } }
  g.fillStyle = "#f2c230"; g.fillRect(S / 2 - 3, S * 0.45, 6, 12);
}
function hqCubicle(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#8d96a8"; g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 6); g.fill();
  g.fillStyle = "#c8ced9"; g.fillRect(4, 4, S - 8, 12); g.strokeStyle = "rgba(0,0,0,.18)"; g.lineWidth = 3; for (let x = 12; x < S; x += 16) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, S - 8); g.stroke(); }
  g.fillStyle = "#fff6a8"; g.fillRect(S * 0.55, S * 0.42, 22, 18); g.fillStyle = "#e91671"; g.fillRect(S * 0.2, S * 0.55, 18, 12);
}
function hqScreen(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S); g.fillStyle = "#101428"; g.beginPath(); g.roundRect(4, 4, S - 8, S - 8, 6); g.fill();
  g.fillStyle = "#e91671"; g.fillRect(8, 8, S - 16, 14); g.fillStyle = "#ffd23f"; for (let x = 8; x < S - 16; x += 24) g.fillRect(x, 8, 12, 14);
  const bars = [0.25, 0.4, 0.35, 0.6, 0.8, 0.95]; bars.forEach((h, i) => { g.fillStyle = i % 2 ? "#3ee0a0" : "#3cc8ff"; g.fillRect(12 + i * 18, S - 10 - h * 70, 12, h * 70); });
  g.strokeStyle = "#ffd23f"; g.lineWidth = 5; g.beginPath(); g.moveTo(10, S - 24); g.lineTo(S - 14, 34); g.stroke();
}
function hqElevator(g, S) {
  g.fillStyle = INK; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2; i++) { g.fillStyle = i ? "#a4adbd" : "#b4bccb"; g.beginPath(); g.roundRect(i * S / 2 + 3, 12, S / 2 - 6, S - 15, 4); g.fill(); }
  g.fillStyle = "#ffd23f"; g.beginPath(); g.moveTo(S / 2, 3); g.lineTo(S / 2 + 8, 10); g.lineTo(S / 2 - 8, 10); g.fill();
}
const HQ_PAINT = { "#": hqGlass, S: hqGlass, T: hqScreen, V: hqWalnut, Z: hqCubicle, W: hqElevator, d: blastDoor };
const HQ_FLOOR = {
  u: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { g.fillStyle = (x + y) % 2 ? "#d9dbe3" : "#eceef4"; g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 4); g.fill(); g.fillStyle = "rgba(255,255,255,.7)"; g.fillRect(x * S / 2 + 8, y * S / 2 + 8, 14, 4); } },
  t: (g, S) => { g.fillStyle = "#5d6577"; g.fillRect(0, 0, S, S); g.fillStyle = "#6a7388"; for (let y = 0; y < S; y += 8) for (let x = (y / 8 % 2) * 8; x < S; x += 16) g.fillRect(x, y, 8, 8); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(1, 1, S - 2, S - 2); },
  y: (g, S) => { g.fillStyle = INK; g.fillRect(0, 0, S, S); for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? "#8a5230" : "#a06238"; g.beginPath(); g.roundRect(3, i * S / 4 + 2, S - 6, S / 4 - 4, 3); g.fill(); } },
  z: (g, S) => { g.fillStyle = "#555a66"; g.fillRect(0, 0, S, S); g.fillStyle = "#f2c230"; g.fillRect(0, S - 12, S, 7); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(1, 1, S - 2, S - 2); },
};
const HQ_CEIL = (g, S) => { g.fillStyle = "#d4d8e2"; g.fillRect(0, 0, S, S); g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(2, 2, S - 4, S - 4); g.fillStyle = "#fffbe0"; g.beginPath(); g.roundRect(S * 0.2, S * 0.38, S * 0.6, S * 0.24, 6); g.fill(); g.stroke(); };
const THEMES = {
  tech: { wall: TECH_PAINT, floor: TECH_FLOOR, floorDef: "r", ceil: TECH_CEIL, door: (g, S) => blastDoor(g, S), fog: 0x0e1a28, clear: 0x0b1420, noSky: true },
  feed: { wall: FEED_PAINT, floor: FEED_FLOOR, floorDef: "v", ceil: FEED_CEIL, door: (g, S) => swipeDoor(g, S), fog: 0x150c26, clear: 0x100a1e, noSky: true },
  factory: { wall: FACTORY_PAINT, floor: FACTORY_FLOOR, floorDef: "h", ceil: FACTORY_CEIL, door: (g, S) => shutterDoor(g, S), fog: 0x4a3326, clear: 0x4a3326, noSky: false, sky: 0xd8a070 },
  cloud: { wall: TECH_PAINT, floor: { n: cloudDeck, i: glassFloor, r: TECH_FLOOR.r }, floorDef: "n", ceil: TECH_CEIL, door: (g, S) => blastDoor(g, S), fog: 0xcfe4fa, clear: 0xbcd8f4, noSky: false, glass: "i" },
  hq: { wall: HQ_PAINT, floor: HQ_FLOOR, floorDef: "t", ceil: HQ_CEIL, door: (g, S) => blastDoor(g, S), fog: 0x1a1838, clear: 0x14122e, noSky: false, sky: 0x6a6cc0 },
  garden: { wall: GARDEN_PAINT, floor: GARDEN_FLOOR, floorDef: "p", ceil: GARDEN_CEIL, door: (g, S) => glassDoor(g, S), fog: 0xb9d6ee, clear: 0xb9d6ee, noSky: false },
};
// Caves that share a theme get their own colour grade so they don't read as the same place: the Cloud is bright white steel
// (not the Data Center's dark blue), the Notification Center runs hot red/amber (not the Feed's purple), and the Basement is a
// dim, damp green (not the Ad Factory's orange smog). Colour only: the geometry and the rules are untouched.
const VARIANTS = {
  "THE CLOUD": { tint: [1.32, 1.26, 1.14] },
  "NOTIFICATION CENTER": { tint: [1.28, 0.78, 0.66], clear: 0x2a0c0e },
  "THE BASEMENT": { tint: [0.66, 0.86, 0.72], clear: 0x0d1612, sky: 0x1b2a22, noSky: true },
};
const FLOOR_PAINT = {
  g: (g, S) => {
    const rnd = lcg(31);
    g.fillStyle = "#58b448"; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? "#4aa43c" : "#68c456"; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 16 + rnd() * 14, 9 + rnd() * 8, rnd() * 3, 0, TAU); g.fill(); }
    g.strokeStyle = "#2f7a2c"; g.lineWidth = 3; g.lineCap = "round";
    for (let i = 0; i < 26; i++) { const x = rnd() * S, y = rnd() * S; g.beginPath(); g.moveTo(x - 4, y + 6); g.lineTo(x - 2, y - 6); g.moveTo(x, y + 6); g.lineTo(x + 1, y - 9); g.moveTo(x + 4, y + 6); g.lineTo(x + 6, y - 5); g.stroke(); }
    g.fillStyle = "#ffe36a"; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(rnd() * S, rnd() * S, 3, 0, TAU); g.fill(); }
  },
  m: (g, S) => {
    const rnd = lcg(41);
    g.fillStyle = "#8a6038"; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? "#7a5230" : "#9c7044"; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 14 + rnd() * 16, 8 + rnd() * 8, rnd() * 3, 0, TAU); g.fill(); }
    for (let i = 0; i < 9; i++) { const x = rnd() * S, y = rnd() * S; g.fillStyle = "#b99068"; g.strokeStyle = "#3b2616"; g.lineWidth = 2.5; g.beginPath(); g.ellipse(x, y, 6, 4.5, rnd(), 0, TAU); g.fill(); g.stroke(); }
  },
  w: (g, S) => {
    g.fillStyle = "#3aa6dc"; g.fillRect(0, 0, S, S);
    g.strokeStyle = "#bdecff"; g.lineWidth = 4; g.lineCap = "round";
    for (let r = 0; r < 4; r++) { g.beginPath(); for (let x = 0; x <= S; x += 8) g.lineTo(x, r * S / 4 + 16 + Math.sin((x / S) * TAU * 2 + r) * 6); g.stroke(); }
    g.fillStyle = "rgba(255,255,255,0.45)"; g.beginPath(); g.ellipse(S * 0.3, S * 0.3, 14, 5, 0, 0, TAU); g.ellipse(S * 0.72, S * 0.7, 10, 4, 0, 0, TAU); g.fill();
  },
  s: (g, S) => {
    const rnd = lcg(51);
    g.fillStyle = INK; g.fillRect(0, 0, S, S);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const k = 0.9 + rnd() * 0.2, c = shadeC([176, 168, 146], k);
      g.fillStyle = rgbCss(c); g.beginPath(); g.roundRect(x * S / 2 + 3, y * S / 2 + 3, S / 2 - 6, S / 2 - 6, 8); g.fill();
      g.fillStyle = rgbCss(shadeC(c, 1.18)); g.fillRect(x * S / 2 + 8, y * S / 2 + 7, S / 2 - 16, 6);
      if (rnd() < 0.5) { g.fillStyle = "rgba(60,150,60,0.55)"; g.beginPath(); g.ellipse(x * S / 2 + 14 + rnd() * 20, y * S / 2 + S / 2 - 10, 11, 5, 0, 0, TAU); g.fill(); }
    }
  },
};
const CEIL_PAINT = {
  r: (g, S) => {
    const rnd = lcg(61);
    g.fillStyle = "#4a4258"; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#3e374c" : "#585068"; g.beginPath(); g.ellipse(rnd() * S, rnd() * S, 18 + rnd() * 18, 12 + rnd() * 10, rnd() * 3, 0, TAU); g.fill(); }
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); for (let i = 0; i < 4; i++) { let x = rnd() * S, y = rnd() * S; g.moveTo(x, y); for (let k = 0; k < 3; k++) { x += (rnd() - 0.5) * 36; y += (rnd() - 0.5) * 36; g.lineTo(x, y); } } g.stroke();
  },
};

function skyTexture() {
  return canvasTex((g, S) => {
    const grd = g.createLinearGradient(0, 0, 0, S);
    grd.addColorStop(0, "#2f86d8"); grd.addColorStop(0.5, "#7cc4f0"); grd.addColorStop(0.62, "#c9ecff"); grd.addColorStop(1, "#8fd1a0");
    g.fillStyle = grd; g.fillRect(0, 0, S, S);
    const rnd = lcg(71); g.fillStyle = "#fff";
    for (let i = 0; i < 7; i++) { const x = rnd() * S, y = S * (0.16 + rnd() * 0.3); for (const [dx, dy, r] of [[0, 0, 22], [24, 6, 17], [-24, 8, 16], [8, -12, 18]]) { g.beginPath(); g.arc(x + dx, y + dy, r, 0, TAU); g.fill(); } }
  }, { size: 512, repeat: false });
}

// ── Materials ────────────────────────────────────────────────────────────────────────────
function rampTex(steps = 3) {
  const d = new Uint8Array(steps * 4);
  for (let i = 0; i < steps; i++) { const v = Math.round(255 * (0.55 + 0.45 * (i / (steps - 1)))); d.set([v, v, v, 255], i * 4); }
  const t = new THREE.DataTexture(d, steps, 1); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
}
let RAMP = null;
const col3 = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);
const toonMat = (color, extra = {}) => new THREE.MeshToonMaterial({ color: col3(color), gradientMap: RAMP, ...extra });
const matCache = new Map();
const tm = (c, extra) => { const k = c.join(",") + (extra ? JSON.stringify(extra) : ""); let m = matCache.get(k); if (!m) { m = toonMat(c, extra); matCache.set(k, m); } return m; };
const glow = (c) => new THREE.MeshBasicMaterial({ color: col3(c) });

let OUTLINE = null;
function outlineMat() {
  if (OUTLINE) return OUTLINE;
  OUTLINE = new THREE.MeshBasicMaterial({ color: 0x14101c, side: THREE.BackSide });
  OUTLINE.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "vec3 transformed = position + normal * 0.022;"); };
  return OUTLINE;
}
function part(geo, mat, { out = true, pos, scale, rot } = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (pos) m.position.set(...pos);
  if (scale) m.scale.set(...scale);
  if (rot) m.rotation.set(...rot);
  if (out) m.add(new THREE.Mesh(geo, outlineMat()));
  return m;
}
const G = {
  sph: new THREE.SphereGeometry(1, 20, 14), cyl: new THREE.CylinderGeometry(1, 1, 1, 14), cone: new THREE.ConeGeometry(1, 1, 12),
  box: new THREE.BoxGeometry(1, 1, 1), cap: new THREE.CapsuleGeometry(1, 1, 5, 12), tor: new THREE.TorusGeometry(1, 0.32, 8, 20, Math.PI * 0.9),
  oct: new THREE.OctahedronGeometry(1), ring: new THREE.TorusGeometry(1, 0.13, 10, 36),
};
const sph = (r, c, o = {}) => part(G.sph, tm(c), { ...o, scale: o.scale || [r, r, r] });
const eyeOf = (r = 0.07) => { const e = new THREE.Group(); e.add(sph(r, [255, 255, 255])); e.add(sph(r * 0.5, [18, 14, 26], { out: false, pos: [0, 0, r * 0.78] })); return e; };

// ── The monkes' enemies and things, built from primitives ───────────────────────────────
function mkCookie() {
  const g = new THREE.Group(), body = sph(0.2, [214, 154, 84], { scale: [0.21, 0.19, 0.21], pos: [0, 0.2, 0] }); g.add(body);
  for (const [x, y, z] of [[0.08, 0.31, 0.08], [-0.09, 0.3, 0.06], [0.0, 0.24, 0.18], [0.12, 0.17, 0.14], [-0.12, 0.15, 0.13], [-0.02, 0.33, -0.05], [0.1, 0.22, -0.12]]) g.add(sph(0.034, [84, 50, 30], { out: false, pos: [x, y, z] }));
  for (const sd of [-1, 1]) {
    const e = eyeOf(0.055); e.position.set(sd * 0.075, 0.22, 0.16); g.add(e);
    g.add(part(G.box, tm([40, 26, 22]), { out: false, pos: [sd * 0.08, 0.29, 0.17], scale: [0.09, 0.022, 0.02], rot: [0, 0, -sd * 0.45] }));
  }
  g.add(part(G.box, tm([60, 24, 24]), { out: false, pos: [0, 0.14, 0.2], scale: [0.09, 0.025, 0.02] }));
  const feet = [];
  for (const sd of [-1, 1]) { const f = sph(0.05, [150, 98, 52], { scale: [0.055, 0.035, 0.07], pos: [sd * 0.08, 0.035, 0.03] }); g.add(f); feet.push(f); }
  g.userData.anim = (t, now) => { const w = Math.sin(now / 90 + t.phase); feet[0].position.z = 0.03 + w * 0.05; feet[1].position.z = 0.03 - w * 0.05; body.rotation.z = Math.sin(now / 130 + t.phase) * 0.08; };
  g.userData.keep = [body, ...feet];
  return g;
}
function mkBat() {
  const g = new THREE.Group(); g.add(sph(0.15, [92, 96, 168], { scale: [0.14, 0.15, 0.14], pos: [0, 0.2, 0] }));
  g.add(sph(0.05, [255, 70, 70], { pos: [0.1, 0.31, 0.06], scale: [0.058, 0.058, 0.04] }));
  for (const sd of [-1, 1]) { const e = eyeOf(0.045); e.position.set(sd * 0.055, 0.22, 0.12); g.add(e); g.add(part(G.cone, tm([60, 62, 120]), { pos: [sd * 0.07, 0.35, 0], scale: [0.04, 0.09, 0.04] })); }
  const wings = [];
  for (const sd of [-1, 1]) { const w = new THREE.Group(); w.position.set(sd * 0.1, 0.22, 0); w.add(part(G.sph, tm([70, 72, 140]), { scale: [0.17, 0.02, 0.1], pos: [sd * 0.15, 0, 0] })); g.add(w); wings.push([w, sd]); }
  g.userData.anim = (t, now) => { const f = Math.sin(now / 55 + t.phase); for (const [w, sd] of wings) w.rotation.z = sd * f * 0.8; };
  g.userData.keep = wings.map((w) => w[0]);
  return g;
}
function mkJeet() {
  const g = new THREE.Group(), suit = [38, 52, 120], legs = [];
  for (const sd of [-1, 1]) { const l = part(G.cap, tm(suit), { scale: [0.055, 0.1, 0.055], pos: [sd * 0.07, 0.14, 0] }); g.add(l); legs.push(l); g.add(part(G.sph, tm([30, 26, 40]), { pos: [sd * 0.07, 0.03, 0.04], scale: [0.065, 0.04, 0.09] })); }
  g.add(part(G.cap, tm(suit), { scale: [0.13, 0.12, 0.1], pos: [0, 0.34, 0] }));
  g.add(part(G.box, tm([230, 40, 60]), { out: false, pos: [0, 0.36, 0.1], scale: [0.04, 0.14, 0.015] }));
  g.add(sph(0.12, [236, 190, 150], { pos: [0, 0.56, 0], scale: [0.115, 0.12, 0.11] }));
  g.add(part(G.sph, tm([60, 36, 24]), { pos: [0, 0.63, -0.02], scale: [0.12, 0.075, 0.12] }));
  for (const sd of [-1, 1]) { const e = eyeOf(0.04); e.position.set(sd * 0.05, 0.57, 0.1); g.add(e); g.add(part(G.box, tm([40, 24, 20]), { out: false, pos: [sd * 0.05, 0.62, 0.11], scale: [0.07, 0.016, 0.016], rot: [0, 0, -sd * 0.4] })); }
  const hands = [];
  for (const sd of [-1, 1]) { const h = part(G.box, tm([250, 250, 244]), { scale: [0.02, 0.1, 0.085], pos: [sd * 0.2, 0.36, 0.06] }); g.add(h); hands.push([h, sd]); }
  g.userData.anim = (t, now) => { const w = Math.sin(now / 110 + t.phase); legs[0].rotation.x = w * 0.7; legs[1].rotation.x = -w * 0.7; for (const [h, sd] of hands) { h.rotation.z = sd * (0.3 + Math.sin(now / 70 + t.phase + sd) * 0.25); h.position.z = 0.06 + (sd > 0 ? w : -w) * 0.05; } };
  g.userData.keep = [...legs, ...hands.map((h) => h[0])];
  return g;
}
function mkGoblin() {
  const g = new THREE.Group(), skin = [104, 190, 82], legs = [];
  for (const sd of [-1, 1]) { const l = part(G.cap, tm([86, 62, 40]), { scale: [0.05, 0.08, 0.05], pos: [sd * 0.06, 0.11, 0] }); g.add(l); legs.push(l); }
  g.add(part(G.cap, tm(skin), { scale: [0.12, 0.1, 0.1], pos: [0, 0.3, 0] }));
  g.add(sph(0.12, skin, { pos: [0, 0.5, 0], scale: [0.13, 0.115, 0.11] }));
  g.add(part(G.cone, tm(skin), { pos: [0, 0.5, 0.12], scale: [0.03, 0.07, 0.03], rot: [Math.PI / 2, 0, 0] }));
  for (const sd of [-1, 1]) { g.add(part(G.cone, tm(skin), { pos: [sd * 0.17, 0.55, 0], scale: [0.03, 0.11, 0.03], rot: [0, 0, -sd * 1.25] })); const e = eyeOf(0.04); e.position.set(sd * 0.05, 0.53, 0.095); g.add(e); }
  g.add(part(G.cyl, tm([196, 56, 70]), { pos: [-0.03, 0.46, -0.13], scale: [0.065, 0.2, 0.065], rot: [0, 0, 1.15] }));
  g.add(part(G.cyl, tm([255, 214, 90]), { out: false, pos: [-0.03, 0.46, -0.13], scale: [0.068, 0.04, 0.068], rot: [0, 0, 1.15] }));
  g.userData.anim = (t, now) => { const w = Math.sin(now / 100 + t.phase); legs[0].rotation.x = w * 0.7; legs[1].rotation.x = -w * 0.7; };
  g.userData.keep = legs;
  return g;
}
// Pop-up ad: a floating browser window (blue title bar, red X, a SALE banner, a green button).
function mkAd() {
  const g = new THREE.Group(), w = new THREE.Group(); g.add(w); w.position.y = 0.42;
  const add = (geo, mat, o) => w.add(part(geo, mat, o));
  add(G.box, tm([246, 246, 250]), { scale: [0.36, 0.28, 0.03] });
  add(G.box, tm([52, 96, 214]), { pos: [0, 0.115, 0.018], scale: [0.36, 0.05, 0.03] });
  add(G.box, tm([226, 52, 56]), { out: false, pos: [0.15, 0.115, 0.036], scale: [0.045, 0.036, 0.012] });
  for (const k of [-1, 1]) add(G.box, tm([255, 255, 255]), { out: false, pos: [0.15, 0.115, 0.044], scale: [0.03, 0.006, 0.006], rot: [0, 0, k * 0.78] });
  add(G.box, tm([255, 208, 60]), { out: false, pos: [0, 0.035, 0.02], scale: [0.3, 0.075, 0.014] });
  for (let i = 0; i < 4; i++) add(G.box, tm([226, 60, 52]), { out: false, pos: [-0.105 + i * 0.07, 0.003, 0.03], scale: [0.04, 0.022, 0.008] });
  add(G.box, tm([60, 196, 96]), { out: false, pos: [0, -0.07, 0.02], scale: [0.2, 0.05, 0.014] });
  add(G.box, tm([255, 255, 255]), { out: false, pos: [0, -0.07, 0.03], scale: [0.12, 0.012, 0.006] });
  for (const sd of [-1, 1]) { const e = eyeOf(0.034); e.position.set(sd * 0.07, 0.048, 0.05); w.add(e); }
  g.userData.anim = (t, now) => { w.position.y = 0.42 + Math.sin(now / 320 + (t.phase || 0)) * 0.04; w.rotation.z = Math.sin(now / 460 + (t.phase || 0)) * 0.09; };
  return g;
}
// Bear: big, brown, angry; it walks slowly, then rushes.
function mkBear() {
  const g = new THREE.Group(), fur = [128, 86, 56], dark = [92, 60, 38], legs = [], arms = [];
  for (const sd of [-1, 1]) { const l = part(G.cap, tm(dark), { scale: [0.1, 0.14, 0.1], pos: [sd * 0.13, 0.16, 0] }); g.add(l); legs.push(l); }
  const body = part(G.cap, tm(fur), { scale: [0.24, 0.2, 0.2], pos: [0, 0.5, 0] }); g.add(body);
  g.add(sph(0.14, [236, 206, 162], { scale: [0.15, 0.17, 0.08], pos: [0, 0.48, 0.17] }));
  for (const sd of [-1, 1]) { const a = part(G.cap, tm(fur), { scale: [0.07, 0.13, 0.07], pos: [sd * 0.3, 0.52, 0.02] }); g.add(a); arms.push(a); }
  g.add(sph(0.2, fur, { pos: [0, 0.9, 0.03] }));
  for (const sd of [-1, 1]) {
    g.add(sph(0.075, fur, { pos: [sd * 0.16, 1.08, 0] }));
    g.add(sph(0.04, [236, 170, 150], { out: false, pos: [sd * 0.16, 1.08, 0.04] }));
    const e = eyeOf(0.05); e.position.set(sd * 0.085, 0.95, 0.17); g.add(e);
    g.add(part(G.box, tm([60, 30, 24]), { out: false, pos: [sd * 0.085, 1.03, 0.19], scale: [0.1, 0.022, 0.02], rot: [0, 0, sd * 0.5] }));
  }
  g.add(sph(0.095, [236, 206, 162], { scale: [0.1, 0.075, 0.08], pos: [0, 0.84, 0.2] }));
  g.add(sph(0.03, [30, 22, 26], { out: false, pos: [0, 0.865, 0.27] }));
  g.add(part(G.box, tm([240, 240, 235]), { out: false, pos: [0, 0.78, 0.25], scale: [0.09, 0.02, 0.02] }));
  g.userData.k = 1.9;
  g.userData.anim = (t, now) => { const w = Math.sin(now / 150 + (t.phase || 0)); legs[0].rotation.x = w * 0.5; legs[1].rotation.x = -w * 0.5; arms[0].rotation.x = -w * 0.45; arms[1].rotation.x = w * 0.45; g.position.y += Math.abs(w) * 0.03; };
  g.userData.keep = [...legs, ...arms];
  return g;
}
function mkBananaPhone() {
  const g = new THREE.Group(), yel = [255, 214, 56], dk = [34, 36, 50];
  const segs = [[-0.11, 0.38, 0.38], [0, 0.66, 0], [0.11, 0.94, -0.38]];
  for (const [x, y, r] of segs) g.add(part(G.cap, tm(yel), { scale: [0.19, 0.17, 0.15], pos: [x, y, 0], rot: [0, 0, r] }));
  g.add(part(G.sph, tm([96, 70, 30]), { pos: [0.2, 1.22, 0], scale: [0.06, 0.06, 0.06] }));
  g.add(part(G.cyl, tm(dk), { pos: [0.16, 1.14, 0], scale: [0.09, 0.07, 0.09], rot: [0, 0, -0.38] }));
  g.add(part(G.cyl, tm(dk), { pos: [-0.17, 0.12, 0], scale: [0.08, 0.06, 0.08], rot: [0, 0, 0.38] }));
  const scr = part(G.box, tm([20, 22, 36]), { pos: [0, 0.66, 0.15], scale: [0.19, 0.34, 0.03] }); g.add(scr);
  const eyes = [];
  for (const sd of [-1, 1]) { const e = part(G.box, glow([255, 60, 70]), { out: false, pos: [sd * 0.06, 0.74, 0.18], scale: [0.045, 0.03, 0.01], rot: [0, 0, sd * -0.35] }); g.add(e); eyes.push(e); }
  const mouth = part(G.box, glow([255, 60, 70]), { out: false, pos: [0, 0.56, 0.18], scale: [0.12, 0.02, 0.01] }); g.add(mouth);
  const cord = part(G.ring, tm(dk), { pos: [-0.17, 0.05, 0.02], scale: [0.1, 0.1, 0.1], rot: [Math.PI / 2, 0, 0] }); g.add(cord);
  const arm = new THREE.Group();
  for (const [x, y, z, w, h] of [[0.24, 0.9, 0, 0.05, 0.3], [-0.24, 0.42, 0, 0.05, 0.3], [0, 0.66, -0.17, 0.3, 0.5], [0, 1.1, 0.04, 0.2, 0.05], [0, 0.22, 0.04, 0.2, 0.05]]) arm.add(part(G.box, tm([92, 98, 116]), { pos: [x, y, z], scale: [w, h, 0.17] }));
  for (const [x, y] of [[0.2, 1.08], [-0.2, 0.26], [0.26, 0.66], [-0.26, 0.66]]) arm.add(part(G.sph, tm([242, 194, 48]), { out: false, pos: [x, y, 0.14], scale: [0.03, 0.03, 0.03] }));
  g.add(arm);
  g.userData.k = 1.7;
  g.userData.anim = (t, now) => {
    const rage = t.armour > 0 ? 0 : 1;
    g.position.y += 0.02 + Math.sin(now / 300) * 0.03; g.rotation.z = Math.sin(now / (rage ? 90 : 240)) * (rage ? 0.1 : 0.04); g.rotation.y = Math.sin(now / 500) * 0.15;
    arm.visible = t.armour > 0; for (const e of eyes) e.scale.y = 0.03 * (1 + (rage ? Math.sin(now / 60) * 0.4 : 0));
  };
  return g;
}
function mkBlob(c = [200, 90, 200], r = 0.22) {
  const g = new THREE.Group(); g.add(sph(r, c, { pos: [0, r, 0] }));
  for (const sd of [-1, 1]) { const e = eyeOf(r * 0.28); e.position.set(sd * r * 0.4, r * 1.2, r * 0.85); g.add(e); }
  g.userData.anim = (t, now) => { g.scale.y = 1 + Math.sin(now / 150 + (t.phase || 0)) * 0.06; };
  return g;
}
// A real banana: a ridged tube swept along a crescent, fat in the middle and tapering to a brown stem and a dark tip.
let BANANA_GEO = null;
function bananaGeo() {
  if (BANANA_GEO) return BANANA_GEO;
  const N = 28, M = 10, R = 0.26, SPAN = 1.9, pos = [], idx = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, a = (u - 0.5) * SPAN;
    const cx = R * Math.sin(a), cy = R * (1 - Math.cos(a));   // crescent in the xy plane, bulging down
    const tx = Math.cos(a), ty = Math.sin(a);                 // tangent
    const nx = -ty, ny = tx;                                  // in-plane normal
    const prof = Math.pow(Math.sin(Math.PI * (0.06 + 0.88 * u)), 0.55);   // fat middle, blunt ends
    for (let j = 0; j < M; j++) {
      const th = (j / M) * Math.PI * 2, ridge = 1 + 0.09 * Math.cos(th * 5);
      const r = 0.078 * prof * ridge, ox = Math.cos(th) * r, oz = Math.sin(th) * r * 0.95;
      pos.push(cx + nx * ox, cy + ny * ox, oz);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const k = (j + 1) % M, a0 = i * M + j, a1 = i * M + k, b0 = (i + 1) * M + j, b1 = (i + 1) * M + k; idx.push(a0, a1, b0, a1, b1, b0); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return (BANANA_GEO = g);
}
function mkBanana() {
  // A little bunch of three joined at the stems: reads as "bananas" from across a room, a single crescent did not.
  const g = new THREE.Group(), R = 0.26, SPAN = 1.9, e0 = -SPAN / 2, e1 = SPAN / 2;
  const endAt = (a) => [R * Math.sin(a), R * (1 - Math.cos(a))];
  const [sx, sy] = endAt(e0), [tx, ty] = endAt(e1);
  const one = (rz, ry, off) => {
    const inner = new THREE.Group();
    inner.add(part(bananaGeo(), tm([255, 218, 52]), { pos: [0, 0, 0] }));
    inner.add(part(G.cyl, tm([112, 150, 40]), { pos: [sx - 0.02, sy + 0.02, 0], scale: [0.04, 0.07, 0.04], rot: [0, 0, 0.5] }));   // green-brown stem
    inner.add(part(G.sph, tm([70, 48, 22]), { pos: [tx + 0.004, ty - 0.004, 0], scale: [0.04, 0.04, 0.04] }));                      // dark tip
    inner.position.set(off, 0.16, 0); inner.rotation.set(0.25, ry, rz); inner.scale.setScalar(1.25);
    g.add(inner);
  };
  one(-0.35, 0, 0); one(-0.5, 0.5, -0.04); one(-0.2, -0.5, 0.04);
  g.userData.anim = (t, now) => { g.rotation.y = now / 700; g.position.y += 0.07 + Math.sin(now / 320 + t.x) * 0.03; };
  g.userData.keep = [];
  return g;
}
// HARD mode's elites: a gold crown over the head and a gold ring on the floor, seen from any side.
const CROWN_MAT = new THREE.MeshBasicMaterial({ color: 0xffd23f }), RING_MAT = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
const CROWN_BAND = new THREE.CylinderGeometry(0.085, 0.075, 0.045, 12), CROWN_SPIKE = new THREE.ConeGeometry(0.026, 0.075, 6), ELITE_RING = new THREE.RingGeometry(0.2, 0.25, 28);
function mkCrown(obj) {
  const top = new THREE.Box3().setFromObject(obj).max.y, c = new THREE.Group();
  c.add(new THREE.Mesh(CROWN_BAND, CROWN_MAT));
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, s = new THREE.Mesh(CROWN_SPIKE, CROWN_MAT); s.position.set(Math.cos(a) * 0.07, 0.055, Math.sin(a) * 0.07); c.add(s); }
  c.position.y = top + 0.05;
  const r = new THREE.Mesh(ELITE_RING, RING_MAT); r.rotation.x = -Math.PI / 2; r.position.y = 0.016;
  obj.add(c, r);
}
function mkHealth(big) {
  const g = new THREE.Group(), s = big ? 1.3 : 1;
  g.add(part(G.box, tm([248, 248, 250]), { scale: [0.2 * s, 0.15 * s, 0.14 * s], pos: [0, 0.12 * s, 0] }));
  g.add(part(G.box, tm([230, 40, 60]), { out: false, scale: [0.12 * s, 0.04 * s, 0.145 * s], pos: [0, 0.12 * s, 0] }));
  g.add(part(G.box, tm([230, 40, 60]), { out: false, scale: [0.04 * s, 0.12 * s, 0.145 * s], pos: [0, 0.12 * s, 0] }));
  g.userData.anim = (t, now) => { g.position.y += 0.04 + Math.sin(now / 400 + t.x) * 0.02; };
  g.userData.keep = [];
  return g;
}
function mkAmmo(big) {
  const g = new THREE.Group(), s = big ? 1.35 : 1;
  g.add(part(G.cap, tm(big ? [40, 44, 58] : [60, 220, 170]), { scale: [0.07 * s, 0.1 * s, 0.07 * s], pos: [0, 0.14 * s, 0] }));
  g.add(part(G.box, tm([255, 245, 120]), { out: false, scale: [0.045 * s, 0.1 * s, 0.075 * s], pos: [0, 0.14 * s, 0] }));
  g.userData.anim = (t, now) => { g.rotation.y = now / 700; g.position.y += 0.04 + Math.sin(now / 380 + t.y) * 0.02; };
  g.userData.keep = [];
  return g;
}
function mkIdol() {
  const g = new THREE.Group(), gold = [255, 206, 66];
  g.add(sph(0.12, gold, { pos: [0, 0.3, 0], scale: [0.12, 0.13, 0.11] }));
  for (const sd of [-1, 1]) { g.add(sph(0.05, gold, { pos: [sd * 0.13, 0.3, 0] })); const e = eyeOf(0.035); e.position.set(sd * 0.05, 0.33, 0.1); g.add(e); }
  g.add(part(G.cyl, tm([160, 120, 50]), { pos: [0, 0.08, 0], scale: [0.1, 0.08, 0.1] }));
  g.userData.anim = (t, now) => { g.rotation.y = now / 500; g.position.y += 0.05 + Math.sin(now / 350) * 0.03; };
  g.userData.keep = [];
  return g;
}
function mkGem(c) {
  const g = new THREE.Group(); g.add(part(G.oct, tm(c, { emissive: new THREE.Color(c[0] / 700, c[1] / 700, c[2] / 700) }), { scale: [0.1, 0.14, 0.1], pos: [0, 0.3, 0] }));
  g.userData.anim = (t, now) => { g.rotation.y = now / 350; g.position.y += 0.04 + Math.sin(now / 260) * 0.05; };
  return g;
}
function mkTree() {
  const g = new THREE.Group();
  // G.cyl is 1 tall: scale.y is the whole height, so a trunk from the floor to 1.4 is scale 1.4 centred at 0.7.
  g.add(part(G.cyl, tm([128, 86, 52]), { pos: [0, 0.7, 0], scale: [0.16, 1.4, 0.16] }));
  g.add(part(G.cyl, tm([112, 74, 44]), { pos: [0, 0.07, 0], scale: [0.25, 0.14, 0.25] }));
  for (const [y, r, c] of [[1.45, 0.46, [60, 160, 62]], [1.9, 0.36, [78, 184, 70]], [2.28, 0.26, [100, 204, 84]]]) g.add(sph(r, c, { pos: [0, y, 0] }));
  return g;
}
function mkTorch() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([110, 74, 46]), { pos: [0, 0.4, 0], scale: [0.05, 0.8, 0.05] }));
  g.add(part(G.cyl, tm([70, 66, 84]), { pos: [0, 0.82, 0], scale: [0.09, 0.07, 0.09] }));
  const fl = part(G.cone, glow([255, 170, 40]), { out: false, pos: [0, 0.98, 0], scale: [0.09, 0.2, 0.09] });
  const core = part(G.cone, glow([255, 235, 140]), { out: false, pos: [0, 0.95, 0], scale: [0.05, 0.12, 0.05] });
  g.add(fl, core);
  g.userData.anim = (t, now) => { const f = 1 + Math.sin(now / 70 + t.x * 9) * 0.18; fl.scale.set(0.09, 0.2 * f, 0.09); core.scale.set(0.05, 0.12 * f, 0.05); };
  return g;
}
function mkMushroom() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([240, 230, 205]), { pos: [0, 0.1, 0], scale: [0.06, 0.2, 0.06] }));
  g.add(part(G.sph, tm([228, 62, 70]), { pos: [0, 0.22, 0], scale: [0.16, 0.1, 0.16] }));
  for (const [x, z] of [[0.07, 0.05], [-0.06, 0.08], [0.0, -0.09]]) g.add(sph(0.025, [255, 255, 255], { out: false, pos: [x, 0.3, z] }));
  return g;
}
const SHADOW_GEO = new THREE.CircleGeometry(1, 20), SHADOW_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });

// ── Data Center models ────────────────────────────────────────────────────────────────────
// Server cabinet: a tall steel box with a glowing front panel of blinking lights.
function mkCabinet() {
  const g = new THREE.Group(), leds = [];
  g.add(part(G.box, tm([70, 78, 98]), { pos: [0, 0.5, 0], scale: [0.62, 1.0, 0.5] }));
  g.add(part(G.box, tm([32, 36, 48]), { out: false, pos: [0, 0.52, 0.255], scale: [0.5, 0.88, 0.02] }));
  for (let r = 0; r < 6; r++) {
    g.add(part(G.box, tm([52, 58, 76]), { out: false, pos: [0, 0.16 + r * 0.14, 0.27], scale: [0.46, 0.1, 0.012] }));
    for (let l = 0; l < 3; l++) { const m = part(G.sph, glow([60, 240, 130]), { out: false, pos: [-0.14 + l * 0.07, 0.16 + r * 0.14, 0.285], scale: [0.016, 0.016, 0.016] }); leds.push(m); g.add(m); }
    for (let v = 0; v < 4; v++) g.add(part(G.box, tm([16, 18, 26]), { out: false, pos: [0.06 + v * 0.045, 0.16 + r * 0.14, 0.282], scale: [0.02, 0.07, 0.006] }));
  }
  g.userData.anim = (t, now) => leds.forEach((m, i) => { const on = Math.sin(now / 230 + i * 1.7 + t.x * 3) > -0.25; m.material.color.setRGB(on ? 0.24 : 0.07, on ? 0.94 : 0.12, on ? 0.5 : 0.08); });
  return g;
}
// Pylon: a cyan energy pylon on a steel base, the glow pulses.
function mkPylon() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([70, 78, 98]), { pos: [0, 0.06, 0], scale: [0.2, 0.12, 0.2] }));
  g.add(part(G.cyl, tm([52, 58, 76]), { pos: [0, 0.4, 0], scale: [0.09, 0.6, 0.09] }));
  const core = part(G.oct, glow([60, 220, 255]), { out: false, pos: [0, 0.9, 0], scale: [0.12, 0.2, 0.12] });
  g.add(core, part(G.tor, tm([200, 210, 230]), { out: false, pos: [0, 0.9, 0], scale: [0.16, 0.16, 0.16], rot: [Math.PI / 2, 0, 0] }));
  const halo = glowSprite([60, 220, 255], 0.9, 0.5); halo.position.y = 0.9; g.add(halo);
  g.userData.anim = (t, now) => { const k = 1 + Math.sin(now / 260 + t.x * 4) * 0.12; core.scale.set(0.12 * k, 0.2 * k, 0.12 * k); core.rotation.y = now / 600; };
  return g;
}
// Terminal: a monitor on a stand with scrolling green text.
function mkTerminal() {
  const g = new THREE.Group();
  g.add(part(G.box, tm([60, 66, 84]), { pos: [0, 0.2, 0], scale: [0.4, 0.4, 0.34] }));
  g.add(part(G.box, tm([70, 78, 98]), { pos: [0, 0.56, 0], scale: [0.5, 0.36, 0.1], rot: [-0.12, 0, 0] }));
  const scr = part(G.box, glow([20, 60, 44]), { out: false, pos: [0, 0.56, 0.055], scale: [0.43, 0.29, 0.01], rot: [-0.12, 0, 0] }); g.add(scr);
  const lines = []; for (let i = 0; i < 5; i++) { const l = part(G.box, glow([70, 255, 140]), { out: false, pos: [-0.1 + (i % 2) * 0.02, 0.64 - i * 0.05, 0.065], scale: [0.2 - i * 0.02, 0.014, 0.004], rot: [-0.12, 0, 0] }); lines.push(l); g.add(l); }
  g.add(part(G.box, tm([30, 34, 44]), { pos: [0, 0.43, 0.2], scale: [0.36, 0.03, 0.12] }));
  g.userData.anim = (t, now) => lines.forEach((l, i) => { l.visible = ((now / 300 + i * 1.3 + t.x) % 6) > 0.8; });
  return g;
}
// Gatekeeper: a stout steel guard with a padlock shield held out front (hit it from behind).
function mkKeeper() {
  const g = new THREE.Group(), steel = [128, 138, 160], dark = [74, 82, 104], legs = [];
  for (const sd of [-1, 1]) { const l = part(G.cap, tm(dark), { scale: [0.11, 0.12, 0.11], pos: [sd * 0.13, 0.16, 0] }); g.add(l); legs.push(l); }
  g.add(part(G.cap, tm(steel), { scale: [0.24, 0.2, 0.18], pos: [0, 0.5, 0] }));
  g.add(sph(0.17, steel, { pos: [0, 0.86, 0] }));
  g.add(part(G.box, tm([20, 22, 30]), { out: false, pos: [0, 0.88, 0.15], scale: [0.2, 0.05, 0.03] }));
  for (const sd of [-1, 1]) g.add(part(G.cone, tm([230, 190, 60]), { pos: [sd * 0.17, 1.02, 0], scale: [0.035, 0.12, 0.035], rot: [0, 0, -sd * 0.5] }));
  const sh = new THREE.Group(); sh.position.set(0, 0.52, 0.27); g.add(sh);
  sh.add(part(G.cyl, tm([88, 98, 124]), { scale: [0.3, 0.05, 0.34], rot: [Math.PI / 2, 0, 0] }));
  sh.add(part(G.box, tm([236, 190, 60]), { pos: [0, -0.04, 0.05], scale: [0.18, 0.14, 0.05] }));
  sh.add(part(G.tor, tm([200, 206, 220]), { pos: [0, 0.07, 0.05], scale: [0.065, 0.065, 0.065], rot: [0, 0, 0] }));
  g.userData.k = 1.5;
  g.userData.anim = (t, now) => { const w = Math.sin(now / 240 + (t.phase || 0)); legs[0].rotation.x = w * 0.4; legs[1].rotation.x = -w * 0.4; };
  g.userData.keep = legs;
  return g;
}
// Eye: a floating surveillance eye that fires a beam.
function mkEye() {
  const g = new THREE.Group(), ball = new THREE.Group(); ball.position.y = 0.55; g.add(ball);
  ball.add(sph(0.26, [250, 250, 255]));
  const iris = new THREE.Group(); iris.position.z = 0.2; ball.add(iris);
  iris.add(part(G.sph, tm([220, 50, 70]), { scale: [0.13, 0.13, 0.05] }));
  iris.add(part(G.sph, tm([16, 12, 24]), { out: false, pos: [0, 0, 0.04], scale: [0.065, 0.065, 0.03] }));
  iris.add(part(G.sph, glow([255, 255, 255]), { out: false, pos: [-0.03, 0.03, 0.06], scale: [0.02, 0.02, 0.01] }));
  for (const sd of [-1, 1]) g.add(part(G.cap, tm([200, 60, 80]), { scale: [0.012, 0.18, 0.012], pos: [sd * 0.14, 0.34, -0.04], rot: [0, 0, sd * 0.5] }));
  g.userData.anim = (t, now) => { ball.position.y = 0.55 + Math.sin(now / 340 + (t.phase || 0)) * 0.05; iris.position.x = Math.sin(now / 900 + (t.phase || 0)) * 0.03; };
  return g;
}

// ── Garden decor ──
function mkTopiary() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([190, 120, 80]), { pos: [0, 0.12, 0], scale: [0.2, 0.24, 0.2] }));
  g.add(part(G.cyl, tm([110, 74, 46]), { out: false, pos: [0, 0.3, 0], scale: [0.04, 0.12, 0.04] }));
  g.add(sph(0.26, [58, 170, 70], { pos: [0, 0.58, 0] }));
  g.add(sph(0.17, [70, 190, 80], { pos: [0, 0.9, 0] }));
  g.add(part(G.cone, tm([70, 190, 80]), { pos: [0, 1.06, 0], scale: [0.07, 0.12, 0.07] }));
  return g;
}
function mkLamppost() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([60, 66, 84]), { pos: [0, 0.08, 0], scale: [0.14, 0.16, 0.14] }));
  g.add(part(G.cyl, tm([84, 92, 112]), { pos: [0, 0.6, 0], scale: [0.045, 1.0, 0.045] }));
  g.add(part(G.cyl, tm([60, 66, 84]), { pos: [0, 1.12, 0], scale: [0.13, 0.05, 0.13] }));
  const bulb = part(G.sph, glow([255, 240, 170]), { out: false, pos: [0, 1.25, 0], scale: [0.11, 0.11, 0.11] }); g.add(bulb);
  const halo = glowSprite([255, 240, 170], 0.7, 0.35); halo.position.y = 1.25; g.add(halo);
  g.userData.anim = (t, now) => { const k = 1 + Math.sin(now / 500 + t.x * 3) * 0.05; bulb.scale.set(0.11 * k, 0.11 * k, 0.11 * k); };
  g.userData.keep = [bulb, halo];
  return g;
}
function mkFlowers() {
  const g = new THREE.Group(), cols = [[255, 90, 120], [255, 200, 60], [180, 100, 240], [255, 255, 255], [255, 130, 60]];
  g.add(part(G.cyl, tm([200, 130, 90]), { pos: [0, 0.1, 0], scale: [0.34, 0.2, 0.34] }));
  g.add(part(G.cyl, tm([100, 64, 40]), { out: false, pos: [0, 0.205, 0], scale: [0.3, 0.02, 0.3] }));
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4, r = 0.03 + (i % 3) * 0.07, h = 0.3 + (i % 4) * 0.07, x = Math.cos(a) * r, z = Math.sin(a) * r;
    g.add(part(G.cyl, tm([60, 160, 70]), { out: false, pos: [x, 0.2 + h / 2, z], scale: [0.012, h, 0.012] }));
    g.add(sph(0.06, cols[i % 5], { pos: [x, 0.2 + h, z] }));
  }
  return g;
}

// ── Feed models ──
// A little heart: two lobes and a point. `c` is the colour, s the size.
function heartShape(c, s, o = {}) {
  const h = new THREE.Group(), m = o.own ? toonMat(c) : tm(c);
  if (o.own) h.userData.mat = m;
  for (const sd of [-1, 1]) h.add(part(G.sph, m, { pos: [sd * 0.5 * s, 0.35 * s, 0], scale: [0.55 * s, 0.55 * s, 0.55 * s] }));
  h.add(part(G.cone, m, { pos: [0, -0.12 * s, 0], scale: [1.0 * s, 1.15 * s, 0.55 * s], rot: [0, 0, Math.PI] }));
  if (o.pos) h.position.set(...o.pos);
  return h;
}
// Autoplay Video: a floating player card with a big play button and a progress bar, wiggling to get your attention.
function mkVideo() {
  const g = new THREE.Group(), card = new THREE.Group(); card.position.y = 0.42; g.add(card);
  card.add(part(G.box, tm([40, 44, 62]), { scale: [0.62, 0.42, 0.08] }));
  card.add(part(G.box, tm([14, 14, 22]), { out: false, pos: [0, 0.02, 0.045], scale: [0.56, 0.3, 0.012] }));
  const play = part(G.cone, glow([255, 255, 255]), { out: false, pos: [0.02, 0.03, 0.06], scale: [0.09, 0.16, 0.02], rot: [0, 0, -Math.PI / 2] }); card.add(play);
  card.add(part(G.box, tm([70, 76, 98]), { out: false, pos: [0, -0.17, 0.05], scale: [0.5, 0.025, 0.01] }));
  const bar = part(G.box, glow([255, 140, 40]), { out: false, pos: [-0.2, -0.17, 0.056], scale: [0.1, 0.025, 0.01] }); card.add(bar);
  card.add(part(G.box, tm([225, 50, 60]), { out: false, pos: [-0.24, 0.17, 0.05], scale: [0.07, 0.04, 0.01] }));
  for (const sd of [-1, 1]) card.add(part(G.cap, tm([62, 66, 84]), { scale: [0.035, 0.14, 0.035], pos: [sd * 0.17, -0.3, 0], rot: [0, 0, 0] }));
  g.userData.anim = (t, now) => {
    const w = (t.phase || 0); card.position.y = 0.42 + Math.sin(now / 320 + w) * 0.04; card.rotation.z = Math.sin(now / 260 + w) * 0.07;
    const k = ((now / 1500 + w) % 1); bar.scale.x = 0.04 + k * 0.5; bar.position.x = -0.25 + (0.04 + k * 0.5) / 2;
    const pk = 1 + Math.sin(now / 200 + w) * 0.12; play.scale.set(0.09 * pk, 0.16 * pk, 0.02);
  };
  return g;
}
// Notification Hub: a big golden bell with a red badge that wobbles and ring-pulses before it sends a bat.
function mkHub() {
  const g = new THREE.Group(), bell = new THREE.Group(); bell.position.y = 0.5; bell.scale.setScalar(0.78); g.add(bell);
  bell.add(sph(0.3, [255, 200, 40], { scale: [0.3, 0.34, 0.3], pos: [0, 0, 0] }));
  bell.add(part(G.cone, tm([255, 200, 40]), { pos: [0, -0.2, 0], scale: [0.4, 0.2, 0.4], rot: [Math.PI, 0, 0] }));
  bell.add(part(G.cyl, tm([190, 140, 28]), { pos: [0, -0.31, 0], scale: [0.42, 0.045, 0.42] }));
  const clap = sph(0.07, [150, 98, 28], { pos: [0, -0.38, 0] }); bell.add(clap);
  bell.add(part(G.tor, tm([190, 140, 28]), { pos: [0, 0.36, 0], scale: [0.08, 0.08, 0.08], rot: [0, 0, 0] }));
  bell.add(part(G.sph, glow([255, 245, 200]), { out: false, pos: [-0.1, 0.1, 0.24], scale: [0.05, 0.1, 0.03] }));
  const badge = new THREE.Group(); badge.position.set(0.26, 0.28, 0.14); bell.add(badge);
  badge.add(sph(0.14, [235, 40, 60])); badge.add(part(G.box, glow([255, 255, 255]), { out: false, pos: [0, 0.015, 0.13], scale: [0.04, 0.12, 0.01] })); badge.add(part(G.sph, glow([255, 255, 255]), { out: false, pos: [0, -0.07, 0.13], scale: [0.022, 0.022, 0.01] }));
  const halo = glowSprite([255, 200, 60], 1.2, 0.0); halo.position.y = 0.5; g.add(halo);
  g.add(part(G.cyl, tm([62, 66, 84]), { pos: [0, 0.04, 0], scale: [0.16, 0.08, 0.16] }));
  g.userData.anim = (t, now) => {
    const ph = (now / 5500 + (t.phase || 0)) % 1, ring = ph > 0.8 ? Math.sin(now / 45) * (ph - 0.8) * 2.2 : Math.sin(now / 700 + (t.phase || 0)) * 0.05;
    bell.rotation.z = ring; clap.position.x = -ring * 0.5; badge.scale.setScalar(1 + (ph > 0.8 ? 0.25 : Math.sin(now / 300) * 0.05));
    halo.material.opacity = ph > 0.8 ? (ph - 0.8) * 3 : 0.06; halo.scale.setScalar(1.2 + (ph > 0.8 ? (ph - 0.8) * 2 : 0));
  };
  return g;
}
// Like Bomb: a round red heart on little legs; the fuse sparks and, once lit, it flashes white and swells.
function mkHeart() {
  const g = new THREE.Group(), body = new THREE.Group(); body.position.y = 0.4; g.add(body);
  const shell = heartShape([225, 50, 70], 0.3, { own: true }); body.add(shell);
  body.add(part(G.sph, glow([255, 255, 255]), { out: false, pos: [-0.12, 0.2, 0.15], scale: [0.04, 0.06, 0.02] }));
  for (const sd of [-1, 1]) { body.add(part(G.sph, tm([255, 255, 255]), { pos: [sd * 0.1, 0.07, 0.22], scale: [0.065, 0.08, 0.04] })); body.add(part(G.sph, tm([16, 14, 20]), { out: false, pos: [sd * 0.1, 0.07, 0.255], scale: [0.03, 0.04, 0.02] })); }
  body.add(part(G.box, tm([16, 14, 20]), { out: false, pos: [0, -0.07, 0.24], scale: [0.09, 0.018, 0.02] }));
  body.add(part(G.cyl, tm([60, 50, 40]), { out: false, pos: [0, 0.34, 0], scale: [0.014, 0.12, 0.014] }));
  const spark = part(G.sph, glow([255, 170, 40]), { out: false, pos: [0, 0.42, 0], scale: [0.055, 0.055, 0.055] }); body.add(spark);
  const legs = []; for (const sd of [-1, 1]) { const l = part(G.cap, tm([60, 50, 60]), { scale: [0.05, 0.05, 0.05], pos: [sd * 0.1, 0.07, 0] }); g.add(l); legs.push(l); }
  const mats = [shell.userData.mat];
  g.userData.anim = (t, now) => {
    const w = Math.sin(now / 80 + (t.phase || 0)); legs[0].rotation.x = w * 0.8; legs[1].rotation.x = -w * 0.8; body.position.y = 0.4 + Math.abs(w) * 0.04;
    const lit = !!t.lit, fl = lit && Math.floor(now / 70) % 2 === 0;
    for (const m of mats) m.emissive.setRGB(fl ? 0.9 : 0, fl ? 0.9 : 0, fl ? 0.9 : 0);
    body.scale.setScalar(lit ? 1.08 + Math.sin(now / 40) * 0.06 : 1 + Math.sin(now / 200) * 0.03);
    spark.scale.setScalar(0.05 + (Math.sin(now / 50) + 1) * 0.02 * (lit ? 2 : 1));
  };
  return g;
}
function mkPhonePole() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([62, 66, 84]), { pos: [0, 0.07, 0], scale: [0.2, 0.14, 0.2] }));
  g.add(part(G.cyl, tm([84, 92, 112]), { pos: [0, 0.55, 0], scale: [0.045, 0.95, 0.045] }));
  const phone = new THREE.Group(); phone.position.set(0, 1.12, 0.02); g.add(phone);
  phone.add(part(G.box, tm([30, 32, 44]), { scale: [0.2, 0.34, 0.035] }));
  const scr = part(G.box, glow([90, 170, 255]), { out: false, pos: [0, 0, 0.02], scale: [0.17, 0.29, 0.006] }); phone.add(scr);
  phone.add(part(G.sph, glow([255, 255, 255]), { out: false, pos: [0, 0.03, 0.03], scale: [0.05, 0.05, 0.01] }));
  const lens = part(G.cyl, tm([16, 14, 20]), { out: false, pos: [0, 0.2, -0.03], scale: [0.03, 0.03, 0.03], rot: [Math.PI / 2, 0, 0] }); phone.add(lens);
  for (const sd of [-1, 1]) { g.add(part(G.cyl, tm([84, 92, 112]), { out: false, pos: [sd * 0.18, 0.78, 0], scale: [0.016, 0.34, 0.016], rot: [0, 0, sd * 1.1] })); g.add(part(G.box, tm([62, 66, 84]), { pos: [sd * 0.3, 0.9, 0], scale: [0.12, 0.16, 0.1] })); g.add(part(G.sph, tm([34, 34, 46]), { out: false, pos: [sd * 0.3, 0.9, 0.055], scale: [0.04, 0.04, 0.012] })); }
  g.userData.anim = (t, now) => { const k = 0.6 + Math.sin(now / 400 + t.x * 2) * 0.3; scr.material.color.setRGB(0.25 * k + 0.2, 0.55 * k + 0.2, 1.0 * k); };
  return g;
}
function mkRingLight() {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; g.add(part(G.cyl, tm([62, 66, 84]), { out: false, pos: [Math.cos(a) * 0.14, 0.2, Math.sin(a) * 0.14], scale: [0.018, 0.42, 0.018], rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3] })); }
  g.add(part(G.cyl, tm([84, 92, 112]), { pos: [0, 0.62, 0], scale: [0.03, 0.9, 0.03] }));
  const ring = part(G.ring, glow([255, 236, 170]), { out: false, pos: [0, 1.2, 0], scale: [0.3, 0.3, 0.3] });
  g.add(ring, part(G.ring, tm([30, 28, 40]), { pos: [0, 1.2, -0.01], scale: [0.33, 0.33, 0.33] }));
  g.add(part(G.box, tm([30, 32, 44]), { pos: [0, 1.2, -0.05], scale: [0.14, 0.2, 0.05] }));
  const halo = glowSprite([255, 236, 170], 0.9, 0.3); halo.position.set(0, 1.2, 0.05); g.add(halo);
  g.userData.anim = (t, now) => { const k = 0.9 + Math.sin(now / 900 + t.x * 3) * 0.1; ring.material.color.setRGB(k, 0.9 * k, 0.66 * k); halo.material.opacity = 0.22 + (k - 0.8) * 0.5; };
  return g;
}
function mkLikes() {
  const g = new THREE.Group(), cols = [[255, 80, 120], [255, 154, 184], [225, 50, 70]], hs = [];
  [[0, 0.1, 0, 0.17], [0.2, 0.08, 0.1, 0.14], [-0.2, 0.08, 0.08, 0.14], [0.08, 0.1, -0.2, 0.15], [-0.1, 0.24, 0.0, 0.14], [0.14, 0.26, 0.04, 0.11]].forEach(([x, y, z, sz], i) => {
    const h = heartShape(cols[i % 3], sz); h.position.set(x, y + 0.08, z); h.rotation.y = i * 1.1; h.rotation.z = (i % 2 ? 1 : -1) * 0.2; g.add(h); hs.push(h);
  });
  g.userData.anim = (t, now) => hs.forEach((h, i) => { const k = 1 + Math.sin(now / 340 + i * 1.3 + t.x) * 0.06; h.scale.setScalar(k); });
  return g;
}

// ── Factory decor ──
function mkDrum() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([225, 90, 40]), { pos: [0, 0.3, 0], scale: [0.26, 0.6, 0.26] }));
  for (const y of [0.1, 0.5]) g.add(part(G.cyl, tm([170, 60, 24]), { pos: [0, y, 0], scale: [0.275, 0.05, 0.275] }));
  g.add(part(G.cyl, tm([250, 220, 60]), { out: false, pos: [0, 0.3, 0], scale: [0.268, 0.14, 0.268] }));
  g.add(part(G.cyl, tm([60, 50, 44]), { out: false, pos: [0.08, 0.605, 0.06], scale: [0.05, 0.02, 0.05] }));
  g.add(part(G.cyl, tm([60, 50, 44]), { out: false, pos: [0, 0.601, 0], scale: [0.2, 0.006, 0.2] }));
  return g;
}
function mkWorkLamp() {
  const g = new THREE.Group();
  g.add(part(G.cyl, tm([70, 74, 90]), { pos: [0, 0.05, 0], scale: [0.16, 0.1, 0.16] }));
  g.add(part(G.cyl, tm([240, 190, 50]), { pos: [0, 0.55, 0], scale: [0.04, 0.9, 0.04] }));
  g.add(part(G.cone, tm([240, 190, 50]), { pos: [0, 1.06, 0.03], scale: [0.17, 0.2, 0.17], rot: [0.3, 0, 0] }));
  const bulb = part(G.sph, glow([255, 245, 190]), { out: false, pos: [0, 0.98, 0.1], scale: [0.09, 0.09, 0.09] }); g.add(bulb);
  const halo = glowSprite([255, 230, 150], 0.9, 0.35); halo.position.set(0, 0.98, 0.12); g.add(halo);
  g.userData.anim = (t, now) => { const f = Math.sin(now / 90 + t.x * 5) > 0.93 ? 0.55 : 1; bulb.material.color.setRGB(f, f * 0.96, f * 0.75); halo.material.opacity = 0.35 * f; };
  return g;
}
function mkCones() {
  const g = new THREE.Group();
  [[-0.16, 0.12], [0.16, 0.1], [0, -0.17]].forEach(([x, z]) => {
    g.add(part(G.box, tm([60, 60, 70]), { pos: [x, 0.015, z], scale: [0.22, 0.03, 0.22] }));
    g.add(part(G.cone, tm([255, 110, 30]), { pos: [x, 0.19, z], scale: [0.095, 0.32, 0.095] }));
    g.add(part(G.cyl, tm([245, 245, 250]), { out: false, pos: [x, 0.16, z], scale: [0.058, 0.07, 0.058] }));
  });
  return g;
}

// ── Jungle Royale fighters: the player's own cartoon monke with a rifle and a name tag ──
let toonForMod = null;
const monkeProtos = new Map();
function loadMonke(n) {
  if (!monkeProtos.has(n)) {
    monkeProtos.set(n, (toonForMod ||= import("/viewer/toonFor.js")).then(async (m) => {
      const t = await m.buildToonFor(n, { lod: 0.4 }); if (!t) return null;
      t.tail.visible = false; t.tip.visible = false;
      m.bake(t.head); m.bake(t.root, t.head);
      return t;
    }).catch(() => null));
  }
  return monkeProtos.get(n);
}
function nameTag(text) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64; const g = c.getContext("2d");
  g.font = "bold 30px system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.strokeStyle = "#14101c"; g.lineWidth = 8; g.strokeText(text, 128, 34); g.fillStyle = "#fff7d0"; g.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));
  sp.scale.set(0.8, 0.2, 1); return sp;
}
function mkFighter(t) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const ph = new THREE.Group(); body.add(ph);
  ph.add(part(G.cap, tm([200, 160, 90]), { scale: [0.2, 0.3, 0.2], pos: [0, 0.45, 0] }));
  const gun = new THREE.Group(); gun.position.set(-0.2, 0.46, 0.16); gun.scale.setScalar(1.5); g.userData.gun = gun; body.add(gun);
  const held = t.held || { body: "#8a4a2a", accent: "#ffd23f" }, hc = (h) => { const v = parseInt(String(h).replace("#", ""), 16) || 0; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  gun.add(part(G.box, tm(hc(held.body)), { scale: [0.06, 0.08, 0.36], pos: [0, 0, 0.14] }));
  gun.add(part(G.box, tm(hc(held.accent)), { out: false, scale: [0.04, 0.05, 0.1], pos: [0, 0.02, 0.34] }));
  const tag = nameTag(t.name || ""); tag.position.set(0, 1.22, 0); g.add(tag); g.userData.tag = tag; g.userData.tagName = t.name || "";
  g.userData.body = body;
  loadMonke(t.n).then((m) => {
    if (!m || !g.parent && !g.userData.live) return;
    ph.visible = false;
    const root = m.root.clone ? m.root.clone(true) : m.root, k = 0.92 / 25; root.scale.setScalar(k);
    body.add(root); g.userData.monke = root; g.userData.head = m.head;
  });
  g.userData.live = true;
  g.userData.k = 1;
  g.userData.anim = (th, now) => {
    const spd = th.speed || 0, wob = Math.sin(now / 95 + (th.n || 0)) * Math.min(1, spd / 2.5);
    body.position.y = Math.abs(wob) * 0.045; body.rotation.z = wob * 0.07;
    g.rotation.y = Math.atan2(Math.cos(th.a || 0), Math.sin(th.a || 0));
    const s = th.flash ? 1.1 : 1; body.scale.setScalar(s);
    gun.rotation.x = th.firing ? -0.08 : 0;
    if (g.userData.tagName !== (th.name || "")) { g.remove(g.userData.tag); g.userData.tag = nameTag(th.name || ""); g.userData.tag.position.set(0, 1.22, 0); g.add(g.userData.tag); g.userData.tagName = th.name || ""; }
  };
  return g;
}
const FOE_MODELS = { cookie: mkCookie, bat: mkBat, jeet: mkJeet, goblin: mkGoblin, ad: mkAd, bear: mkBear, keeper: mkKeeper, eye: mkEye, video: mkVideo, hub: mkHub, heart: mkHeart, phone: mkBananaPhone };
// ── Static decor, baked: a prop built from 10–30 little parts (each with its own outline mesh) was 20–60 draw calls
// per prop. Once built, a prop that never animates is merged into one coloured mesh plus one outline mesh. The outline
// geometry is pushed out along its normals in the part's own space, exactly what outlineMat's shader does.
let PUFF_GEO = null, BAKED_OUTLINE = null;
const BAKED = new Map();
function bakeParts(root, kept) {
  root.updateMatrixWorld(true);
  const body = { pos: [], nor: [], col: [], idx: [] }, line = { pos: [], nor: [], col: [], idx: [] }, done = [];
  const nm = new THREE.Matrix3(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const add = (acc, geo, matrix, color, inflate) => {
    const p = geo.attributes.position, nr = geo.attributes.normal, base = acc.pos.length / 3;
    nm.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); n.fromBufferAttribute(nr, i);
      if (inflate) v.addScaledVector(n, 0.022);
      v.applyMatrix4(matrix); n.applyMatrix3(nm).normalize();
      acc.pos.push(v.x, v.y, v.z); acc.nor.push(n.x, n.y, n.z); acc.col.push(color.r, color.g, color.b);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) acc.idx.push(base + geo.index.getX(i)); else for (let i = 0; i < p.count; i++) acc.idx.push(base + i);
  };
  const OUT = outlineMat();
  root.traverse((m) => {
    if (!m.isMesh || m === root || m.material === OUT) return;
    for (let a = m; a && a !== root; a = a.parent) if (kept.has(a)) return;
    const mat = m.material;
    if (!(mat instanceof THREE.MeshToonMaterial) || mat.map || mat.transparent || mat.vertexColors || !m.geometry.attributes.normal) return;
    add(body, m.geometry, m.matrixWorld, mat.color, false);
    for (const c of m.children) if (c.isMesh && c.material === OUT) add(line, c.geometry, m.matrixWorld, mat.color, true);
    done.push(m);
  });
  if (!done.length) return null;
  const make = (acc) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(acc.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(acc.nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(acc.col, 3)); g.setIndex(acc.idx); return g; };
  return { done, body: make(body), line: line.pos.length ? make(line) : null };
}
const BAKED_BODY_MAT = () => (BAKED_BODY ||= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: RAMP }));
let BAKED_BODY = null;
function bakeStatic(root, key) {
  const kept = new Set(root.userData.keep || []);
  if (!root.userData.keep) { let hasAnim = false; root.traverse((o) => { if (o.userData.anim) hasAnim = true; }); if (hasAnim) return; }
  const fresh = bakeParts(root, kept); if (!fresh) return;
  let b = BAKED.get(key);
  if (!b) { b = { body: fresh.body, line: fresh.line }; BAKED.set(key, b); } else { fresh.body.dispose(); fresh.line?.dispose(); }
  for (const m of fresh.done) m.parent?.remove(m);
  root.add(new THREE.Mesh(b.body, BAKED_BODY_MAT()));
  if (b.line) root.add(new THREE.Mesh(b.line, BAKED_OUTLINE ||= new THREE.MeshBasicMaterial({ color: 0x14101c, side: THREE.BackSide })));
}

const DECOR_MODELS = { tree: mkTree, torch: mkTorch, mushroom: mkMushroom, cabinet: mkCabinet, pylon: mkPylon, terminal: mkTerminal, topiary: mkTopiary, lamppost: mkLamppost, flowers: mkFlowers, phonepole: mkPhonePole, drum: mkDrum, worklamp: mkWorkLamp, cones: mkCones, ringlight: mkRingLight, likes: mkLikes };

// ── Guns ──────────────────────────────────────────────────────────────────────────────────
export const FINISHES = ["classic", "chrome", "gold", "holo", "neon", "camo", "crown"];
function matcap(stops) {
  return canvasTex((g, S) => {
    const grd = g.createRadialGradient(S * 0.38, S * 0.32, S * 0.04, S / 2, S / 2, S * 0.52);
    stops.forEach(([o, c]) => grd.addColorStop(o, c)); g.fillStyle = grd; g.fillRect(0, 0, S, S);
  }, { size: 128, repeat: false });
}
let MATCAPS = null;
const matcaps = () => MATCAPS ||= {
  chrome: canvasTex((g, S) => { // a hard horizon: bright sky over a dark ground, a bounce light at the bottom, a soft-box streak
    const k = g.createLinearGradient(0, 0, 0, S);
    [[0, "#ffffff"], [0.25, "#f0f7ff"], [0.45, "#9cc8f8"], [0.555, "#5b8fdc"], [0.565, "#0f131b"], [0.7, "#2a2420"], [0.85, "#8a8070"], [0.95, "#e8e2d2"], [1, "#ffffff"]].forEach(([o, c]) => k.addColorStop(o, c));
    g.fillStyle = k; g.fillRect(0, 0, S, S);
    g.save(); g.globalAlpha = 0.85; g.fillStyle = "#ffffff"; g.beginPath(); g.ellipse(S * 0.34, S * 0.27, S * 0.055, S * 0.2, -0.5, 0, Math.PI * 2); g.fill(); g.restore();
    const v = g.createRadialGradient(S / 2, S / 2, S * 0.27, S / 2, S / 2, S / 2); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,0.5)"); g.fillStyle = v; g.fillRect(0, 0, S, S);
  }),
  gold: matcap([[0, "#fffbe0"], [0.28, "#ffdc6a"], [0.55, "#d79a1e"], [0.8, "#6d430a"], [1, "#e9b64a"]]),
  bronze: matcap([[0, "#ffe9cf"], [0.2, "#e9a566"], [0.5, "#b8692c"], [0.8, "#5c2e10"], [1, "#d98c4a"]]),
  silver: matcap([[0, "#ffffff"], [0.2, "#eef1f6"], [0.5, "#b4bcca"], [0.8, "#58627a"], [1, "#dde3ee"]]),
  // holo: a pastel pink / lilac / ice-blue sheen; neon: a near-black gun lit at the edges in magenta and cyan.
  holo: matcap([[0, "#ffe9fb"], [0.25, "#ffb0e8"], [0.5, "#b9a0ff"], [0.75, "#8fe0ff"], [1, "#ff9fe0"]]),
  // crown (earned on HARD): polished obsidian with a hot red rim, worn with gold fittings and a small gold crown.
  crown: matcap([[0, "#d9cfe6"], [0.1, "#5a4a66"], [0.32, "#1c1622"], [0.72, "#0c090f"], [0.9, "#8c1f30"], [1, "#ff5d6c"]]),
  neon: matcap([[0, "#6a2a8c"], [0.3, "#1a1030"], [0.7, "#0d0a1c"], [0.9, "#ff2bd6"], [1, "#2de2ff"]]),
};
let CAMO = null;
// Camouflage: olive base with tan, brown and dark-green blotches (the same picture the cNFT art shows).
const camoTex = () => {
  const c = document.createElement("canvas"); c.width = c.height = 512; const g = c.getContext("2d"), rnd = lcg(7);
  g.fillStyle = "#6f8f3a"; g.fillRect(0, 0, 512, 512);
  for (const [k, n, sz] of [["#3b2f1a", 14, 1], ["#c9b46a", 12, 0.9], ["#1c2a12", 14, 0.8], ["#4f6a2a", 10, 1.1]]) {
    g.fillStyle = k;
    for (let i = 0; i < n; i++) { const x = rnd() * 512, y = rnd() * 512, w = (40 + rnd() * 70) * sz, h = (22 + rnd() * 40) * sz, a = rnd() * 3; for (const dx of [0, -512, 512]) for (const dy of [0, -512, 512]) { g.beginPath(); g.ellipse(x + dx, y + dy, w, h, a, 0, TAU); g.fill(); } }
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
};
// Box/cylinder/sphere UVs run 0..1 per face, which stretches a pattern over a long thin part. Project by the
// dominant normal axis in real (scaled) units instead, so the blotches are one size on every part of the gun.
function camoGeo(geo, s = [1, 1, 1]) {
  const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * s[0], y = p.getY(i) * s[1], z = p.getZ(i) * s[2], ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [u, v] = ax >= ay && ax >= az ? [z, y] : ay >= az ? [x, z] : [x, y];
    uv[i * 2] = u / 0.3; uv[i * 2 + 1] = v / 0.3;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); return g;
}

function bodyMaterial(color, skin) {
  const f = skin?.finish || "classic";
  if (f === "chrome" || f === "gold" || f === "neon" || f === "crown") return new THREE.MeshMatcapMaterial({ matcap: matcaps()[f] });
  if (f === "holo") { const m = new THREE.MeshMatcapMaterial({ matcap: matcaps().holo }); m.userData.holo = true; return m; }
  if (f === "camo") return new THREE.MeshToonMaterial({ map: CAMO ||= camoTex(), gradientMap: RAMP });
  return toonMat(color);
}
// A softly rounded unit cube for the held gun, so a metal finish picks up a real reflection on its edges
// instead of one flat colour per face (the cNFT art shows the same rounded look).
let RBOX = null;
const RB = () => RBOX ||= (() => {
  const r = 0.25, g = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4), p = g.attributes.position, n = g.attributes.normal, h = 0.5 - r, v = new THREE.Vector3(), c = new THREE.Vector3(), cl = (x) => Math.max(-h, Math.min(h, x));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); c.set(cl(v.x), cl(v.y), cl(v.z)); v.sub(c);
    if (v.lengthSq() > 1e-9) { v.normalize(); n.setXYZ(i, v.x, v.y, v.z); p.setXYZ(i, c.x + v.x * r, c.y + v.y * r, c.z + v.z * r); }
  }
  return g;
})();
// ── The richer pistol / rifle / cannon (also used by the cNFT art, so art = game) ──
function rbox(w, h, d, r = 0.06, bevel = 0.025) {
  const sh = new THREE.Shape(), x = -w / 2, y = -h / 2; r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001);
  sh.moveTo(x + r, y); sh.lineTo(x + w - r, y); sh.quadraticCurveTo(x + w, y, x + w, y + r); sh.lineTo(x + w, y + h - r); sh.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  sh.lineTo(x + r, y + h); sh.quadraticCurveTo(x, y + h, x, y + h - r); sh.lineTo(x, y + r); sh.quadraticCurveTo(x, y, x + r, y);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 6 });
  g.translate(0, 0, -(d - bevel * 2) / 2); return g;
}
const cylX = (r, len) => { const g = new THREE.CylinderGeometry(r, r, len, 24); g.rotateZ(Math.PI / 2); return g; };
function bananaMag(h = 1, metal) {
  const g = new THREE.Group(), dark = tm([40, 34, 58]);
  const pts = [[0, 0.5], [0.02, 0.25], [0.08, 0], [0.18, -0.25], [0.32, -0.5]].map(([x, y]) => new THREE.Vector3(x * h, y * h, 0));
  const curve = new THREE.CatmullRomCurve3(pts);
  const tubeAt = (t0, t1, r, mat, out = true) => { const sub = []; for (let k = 0; k <= 14; k++) sub.push(curve.getPoint(t0 + (t1 - t0) * k / 14)); const m = part(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sub), 16, r, 14, false), mat, { out }); m.scale.z = 0.82; g.add(m); return m; };
  tubeAt(0.04, 0.97, 0.17, metal);
  const top = curve.getPoint(0.02), bot = curve.getPoint(1.0);
  g.add(part(rbox(0.33, 0.06, 0.26, 0.03, 0.015), metal, { pos: [top.x, top.y + 0.01, 0] }));   // feed lip
  for (const dz of [-0.06, 0.06]) g.add(part(G.cyl, tm([232, 178, 60]), { pos: [top.x + 0.02, top.y + 0.1, dz], scale: [0.04, 0.09, 0.04] }));
  const tg = curve.getTangent(1), ang = Math.atan2(tg.y, tg.x) + Math.PI / 2;   // end cap squared to the curve
  g.add(part(rbox(0.38, 0.09, 0.3, 0.035, 0.015), metal, { pos: [bot.x + tg.x * 0.02, bot.y + tg.y * 0.02, 0], rot: [0, 0, ang] }));
  g.add(part(G.sph, tm([110, 72, 20]), { pos: [bot.x + tg.x * 0.1, bot.y + tg.y * 0.1, 0], scale: [0.06, 0.06, 0.05] }));   // banana stem tip
  return g;
}
function heroGun(type, { bodyM, dark, wood, magM }) {
  const g = new THREE.Group();
  const add = (geo, mat, pos, rot, out = true) => { const m = part(geo, mat, { pos, rot, out }); g.add(m); return m; };
  const gem = (x, y, z, c = [90, 220, 255], sz = 1) => { const m = part(G.sph, new THREE.MeshBasicMaterial({ color: col3(c) }), { pos: [x, y, z], scale: [0.075 * sz, 0.075 * sz, 0.075 * sz], out: false }); g.add(m); const l = glowSprite(c, 0.5, 0.7); l.position.set(x, y, z + 0.12); g.add(l); };
  if (type === "pistol") {
    add(rbox(1.25, 0.34, 0.3, 0.12), bodyM, [0.05, 0.2, 0]);                 // slide
    add(rbox(0.9, 0.2, 0.28, 0.08), dark, [-0.12, 0.0, 0]);                  // frame
    add(cylX(0.1, 0.62), bodyM, [0.98, 0.2, 0]);                             // barrel
    for (const x of [0.78, 1.0, 1.2]) add(cylX(0.135, 0.06), dark, [x, 0.2, 0]);
    add(cylX(0.12, 0.14), bodyM, [1.3, 0.2, 0]);
    for (const x of [-0.42, -0.3, -0.18, -0.06]) add(rbox(0.05, 0.22, 0.32, 0.02, 0.01), dark, [x, 0.22, 0], null, false);
    add(rbox(0.1, 0.07, 0.08, 0.02), dark, [0.62, 0.42, 0]);                 // sights
    add(rbox(0.1, 0.09, 0.08, 0.02), dark, [-0.5, 0.42, 0]);
    add(rbox(0.38, 0.72, 0.27, 0.12), wood, [-0.52, -0.26, 0], [0, 0, 0.28]);  // grip
    for (const y of [-0.12, -0.26, -0.4]) add(rbox(0.3, 0.035, 0.29, 0.015, 0.008), dark, [-0.52 + (y + 0.26) * -0.27, y, 0], [0, 0, 0.28], false);
    add(new THREE.TorusGeometry(0.15, 0.035, 8, 20, Math.PI * 1.1), dark, [-0.02, -0.12, 0], [0, 0, Math.PI * 0.95], false);
    add(rbox(0.05, 0.16, 0.06, 0.02, 0.01), dark, [-0.04, -0.07, 0], null, false);
    gem(0.2, 0.22, 0.16);
    const m = bananaMag(0.62, magM); m.position.set(-0.33, -0.9, 0); m.rotation.z = 0.28; g.add(m);
  } else if (type === "rifle") {
    add(rbox(1.9, 0.3, 0.28, 0.1), bodyM, [0.1, 0.18, 0]);
    add(rbox(0.9, 0.22, 0.26, 0.08), dark, [0.55, -0.04, 0]);                // handguard
    add(cylX(0.075, 1.0), bodyM, [1.55, 0.2, 0]);
    for (const x of [1.2, 1.5, 1.8]) add(cylX(0.11, 0.07), dark, [x, 0.2, 0]);
    add(cylX(0.1, 0.16), bodyM, [2.12, 0.2, 0]);
    add(rbox(0.8, 0.34, 0.26, 0.1), wood, [-1.2, 0.04, 0], [0, 0, -0.12]);   // stock
    add(rbox(0.3, 0.12, 0.24, 0.05), dark, [-1.62, -0.06, 0], [0, 0, -0.12]);
    add(cylX(0.1, 0.62), dark, [0.1, 0.5, 0]); add(cylX(0.13, 0.14), bodyM, [0.42, 0.5, 0]); add(cylX(0.13, 0.14), bodyM, [-0.22, 0.5, 0]);
    add(rbox(0.12, 0.2, 0.08, 0.03), dark, [0.1, 0.36, 0]);
    add(rbox(0.3, 0.58, 0.24, 0.1), wood, [-0.45, -0.34, 0], [0, 0, 0.3]);
    gem(0.5, 0.2, 0.15, [255, 120, 140]);
    const m = bananaMag(0.75, magM); m.position.set(0.0, -0.55, 0); m.rotation.z = 0.18; g.add(m);
  } else if (type === "cannon") {
    add(cylX(0.3, 1.6), bodyM, [0.5, 0.1, 0]);
    for (const x of [0.0, 0.5, 1.0]) add(cylX(0.36, 0.12), dark, [x, 0.1, 0]);
    add(cylX(0.42, 0.28), bodyM, [1.4, 0.1, 0]); add(cylX(0.3, 0.1), dark, [1.55, 0.1, 0]);
    add(new THREE.SphereGeometry(0.4, 22, 16), bodyM, [-0.4, 0.1, 0]);
    add(rbox(0.36, 0.7, 0.3, 0.1), wood, [-0.1, -0.5, 0], [0, 0, 0.12]);
    gem(0.5, 0.42, 0.0, [255, 150, 60]);
    const m = bananaMag(0.7, magM); m.position.set(0.5, -0.55, 0.0); m.rotation.z = 0.05; g.add(m);
  } else if (type === "staff") {
    // A tall shaft with a wrapped grip, a spike foot and a gem held in a crown of two arcs and a ring.
    add(cylX(0.085, 2.3), wood, [0.25, 0.0, 0]);
    for (const x of [-0.55, -0.35, -0.15, 0.05]) add(cylX(0.115, 0.1), dark, [x, 0.0, 0]);
    add(cylX(0.13, 0.18), bodyM, [0.62, 0.0, 0]); add(cylX(0.1, 0.12), dark, [1.0, 0.0, 0]);
    add(new THREE.ConeGeometry(0.1, 0.4, 10).rotateZ(Math.PI / 2), bodyM, [-1.1, 0.0, 0]);
    add(new THREE.SphereGeometry(0.2, 14, 10), bodyM, [1.4, 0.0, 0]);
    add(new THREE.TorusGeometry(0.46, 0.08, 8, 24, Math.PI * 1.2), bodyM, [1.75, 0.0, 0], [0, 0, Math.PI * 0.4]);
    add(new THREE.TorusGeometry(0.46, 0.08, 8, 24, Math.PI * 1.2), bodyM, [1.75, 0.0, 0], [Math.PI / 2, 0, Math.PI * 0.4]);
    add(new THREE.TorusGeometry(0.3, 0.055, 8, 24), dark, [1.75, 0.0, 0], [0, Math.PI / 2, 0], false);
    gem(1.75, 0.0, 0.0, [190, 120, 255], 5.0);
  } else if (type === "tube") {
    // A shoulder launcher: fat barrel, flared back, a banana-orange rocket nose, sight rail and side grip.
    add(cylX(0.3, 1.7), bodyM, [0.35, 0.1, 0]);
    for (const x of [-0.2, 0.3, 0.8]) add(cylX(0.345, 0.1), dark, [x, 0.1, 0]);
    add(cylX(0.42, 0.22), dark, [-0.62, 0.1, 0]); add(cylX(0.36, 0.14), bodyM, [-0.5, 0.1, 0]);
    add(cylX(0.38, 0.16), bodyM, [1.22, 0.1, 0]);
    add(new THREE.ConeGeometry(0.27, 0.5, 14).rotateZ(-Math.PI / 2), tm([255, 170, 40]), [1.5, 0.1, 0]);
    add(rbox(0.9, 0.1, 0.12, 0.04), dark, [0.3, 0.46, 0]); add(rbox(0.1, 0.18, 0.1, 0.03), dark, [0.62, 0.52, 0]); add(rbox(0.1, 0.14, 0.1, 0.03), dark, [-0.02, 0.51, 0]);
    add(rbox(0.3, 0.62, 0.28, 0.1), wood, [0.1, -0.42, 0], [0, 0, 0.12]);
    add(rbox(0.22, 0.46, 0.26, 0.09), wood, [0.78, -0.36, 0], [0, 0, -0.1]);
    add(rbox(0.46, 0.26, 0.32, 0.1), wood, [-0.84, 0.0, 0]);
    gem(0.3, 0.42, 0.18, [255, 150, 60]);
  } else if (type === "blade") {
    // A curved banana sabre: tapering segments swept in an arc, a gold guard, a wrapped grip and a gem pommel.
    const N = 9; let a = 0, x = 0.2, y = 0.34;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1), len = 0.27, wd = 0.3 - 0.22 * k;
      add(rbox(len + 0.05, wd, 0.07, 0.03, 0.012), bodyM, [x + Math.cos(a) * len / 2, y + Math.sin(a) * len / 2, 0], [0, 0, a]);
      x += Math.cos(a) * len; y += Math.sin(a) * len; a += 0.075 + k * 0.05;
    }
    add(rbox(0.07, 0.07, 0.05, 0.02, 0.01), tm([255, 217, 61]), [x + 0.02, y + 0.04, 0]);
    add(rbox(0.5, 0.1, 0.13, 0.04), tm([255, 196, 30]), [0.12, 0.34, 0], [0, 0, 1.0]);
    add(rbox(0.12, 0.12, 0.24, 0.04), dark, [0.28, 0.1, 0]);
    add(cylX(0.075, 0.5), wood, [-0.14, 0.19, 0], [0, 0, 0.0]);
    for (const dx of [-0.3, -0.18, -0.06]) add(cylX(0.09, 0.05), dark, [dx, 0.19, 0], null, false);
    add(new THREE.SphereGeometry(0.12, 12, 10), tm([255, 196, 30]), [-0.46, 0.19, 0]);
    gem(-0.46, 0.19, 0.1, [90, 220, 255]);
  }
  return g;
}


function gunModel(weapon, skin, { hands = true } = {}) {
  const h = weapon?.held || { t: "pistol", body: "#ffd23f", accent: "#6b4a1a", hand: "#7a5034" };
  const body = hex(h.body), accent = hex(h.accent), handC = hex(h.hand || "#7a5034");
  const fin = skin?.finish && skin.finish !== "classic";
  const bm = bodyMaterial(body, skin), am = fin ? bodyMaterial(accent, skin) : toonMat(accent);
  const root = new THREE.Group(), gun = new THREE.Group(); root.add(gun);
  const P = (geo, mat, o) => { const m = part(mat.map === CAMO && CAMO ? camoGeo(geo, o?.scale) : geo, mat, o); gun.add(m); return m; };
  const hand = (x, y, z, s = 1) => hands && P(G.sph, tm(handC), { pos: [x, y, z], scale: [0.045 * s, 0.045 * s, 0.05 * s] });
  const t = h.t, muzzle = new THREE.Object3D();
  if (t === "pistol" || t === "rifle" || t === "cannon" || t === "staff" || t === "tube" || t === "blade") {
    const crowned = skin?.finish === "crown", gold = crowned && new THREE.MeshMatcapMaterial({ matcap: matcaps().gold });
    const dark = gold || (fin ? tm([40, 34, 58]) : am), wood = fin ? bm : am;
    const hg = heroGun(t, { bodyM: bm, dark, wood, magM: matcaps().bronze });
    // art units are x-forward and ~2 long; the held gun is z-forward (−z) and ~0.8 long. gx,gy = the grip, kept near the hand.
    const [s, gx, gy, mx, my, f2] = { pistol: [0.27, -0.52, -0.26, 1.4, 0.2, null], rifle: [0.2, -0.45, -0.34, 2.25, 0.2, [0.6, -0.15]], cannon: [0.2, -0.1, -0.5, 1.7, 0.1, [0.7, -0.2]], staff: [0.18, -0.15, 0.0, 1.9, 0.0, [0.7, 0.0]], tube: [0.19, 0.1, -0.2, 1.7, 0.1, [0.8, -0.1]], blade: [0.2, -0.14, 0.0, 1.5, 0.75, null] }[t];
    if (t === "blade") hg.rotation.x = -1.05; // roll the sabre so its flat face shows to the player
    if (crowned) { // a small gold crown on top of the gun
      const [cx, cy, k] = { pistol: [0.15, 0.4, 2.1], rifle: [0.1, 0.66, 1.9], cannon: [0.25, 0.47, 2.6], staff: [0.62, 0.18, 2], tube: [0.2, 0.42, 2.4], blade: [0.1, 0.2, 2] }[t], c = new THREE.Group();
      c.add(new THREE.Mesh(CROWN_BAND, gold));
      for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, s = new THREE.Mesh(CROWN_SPIKE, gold); s.position.set(Math.cos(a) * 0.07, 0.055, Math.sin(a) * 0.07); c.add(s); }
      c.position.set(cx, cy, 0); c.scale.setScalar(k); hg.add(c);
    }
    const wrap = new THREE.Group(); wrap.add(hg); wrap.scale.setScalar(s); wrap.rotation.y = Math.PI / 2; wrap.rotation.x = { staff: 0.3, blade: 0.5 }[t] || 0; wrap.position.set(0, -0.07 - gy * s, gx * s); gun.add(wrap);
    hand(0, -0.07, 0.0, 1.1); if (f2) hand(0.0, f2[1] * s + wrap.position.y, -(f2[0] - gx) * s, 0.95);
    muzzle.position.set(0, my * s + wrap.position.y, -(mx - gx) * s);
  } else if (t === "staff") {
    P(G.cyl, bm, { pos: [0, -0.02, -0.14], scale: [0.026, 0.62, 0.026], rot: [Math.PI / 2 + 0.35, 0, 0] });
    P(G.sph, am, { pos: [0, 0.2, -0.38], scale: [0.065, 0.065, 0.065] }); P(G.tor, am, { out: false, pos: [0, 0.2, -0.38], scale: [0.1, 0.1, 0.1], rot: [Math.PI / 2, 0, 0] });
    hand(0, -0.1, -0.05); hand(0.0, 0.07, -0.24, 0.85); muzzle.position.set(0, 0.2, -0.4);
  } else if (t === "tube") {
    P(G.cyl, bm, { pos: [0.02, 0.05, -0.18], scale: [0.085, 0.58, 0.085], rot: [Math.PI / 2, 0, 0] });
    P(G.cyl, am, { pos: [0.02, 0.05, -0.46], scale: [0.105, 0.06, 0.105], rot: [Math.PI / 2, 0, 0] }); P(G.cyl, am, { pos: [0.02, 0.05, 0.08], scale: [0.1, 0.05, 0.1], rot: [Math.PI / 2, 0, 0] });
    P(RB(), am, { pos: [0.02, -0.05, -0.1], scale: [0.04, 0.1, 0.05] }); hand(0.02, -0.1, -0.08, 1.1); muzzle.position.set(0.02, 0.05, -0.5);
  } else {
    P(RB(), tm([240, 244, 252]), { pos: [0, 0.2, -0.1], scale: [0.025, 0.5, 0.08], rot: [0.25, 0, 0] });
    P(RB(), bm, { pos: [0, -0.04, 0.0], scale: [0.14, 0.03, 0.04], rot: [0.25, 0, 0] }); P(G.cyl, am, { pos: [0, -0.1, 0.03], scale: [0.025, 0.1, 0.025], rot: [0.25, 0, 0] }); hand(0, -0.1, 0.03); muzzle.position.set(0, 0.45, -0.2);
  }
  gun.add(muzzle);
  root.userData = { gun, muzzle, type: t, holo: bm.userData?.holo ? bm : null };
  return root;
}

let GLOWTEX = null;
const glowTex = () => GLOWTEX ||= canvasTex((g, S) => { const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,0.55)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, S, S); }, { size: 64, repeat: false });
const glowSprite = (c, size = 0.4, op = 0.9) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: col3(c), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: op }));
  s.scale.set(size, size, 1); return s;
};

// ── The renderer ──────────────────────────────────────────────────────────────────────────
export function createToon(canvas) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" }); } catch { return null; }
  if (!renderer.capabilities.isWebGL2) return null;
  RAMP ||= rampTex(3);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x120e1c);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(56, 1.6, 0.04, 70);
  scene.add(cam);
  const amb = new THREE.AmbientLight(0xffffff, Math.PI * 0.95); scene.add(amb);
  const sun = new THREE.DirectionalLight(0xfff2d8, Math.PI * 0.3); sun.position.set(-0.4, 1, 0.5); scene.add(sun);
  // The held gun lives on layer 1 and is drawn in a second pass over a cleared depth buffer, so it never
  // pokes through a wall you stand against. The lights serve both layers.
  amb.layers.enable(1); sun.layers.enable(1);
  const flashLight = new THREE.PointLight(0xffffff, 0, 7, 1.4); cam.add(flashLight); flashLight.position.set(0, 0, -0.6);
  scene.fog = new THREE.Fog(0x162426, 4, 26);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(45, 24, 14), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);

  const state = { L: null, world: null, sig: "", ents: new Map(), doorMeshes: new Map(), gun: null, gunKey: "", muzzleGlow: null, W: 0, H: 0 };
  const worldGroup = new THREE.Group(); scene.add(worldGroup);
  const entGroup = new THREE.Group(); scene.add(entGroup);
  const texCache = new Map();
  const wallMat = (key, make) => {
    key = curVariant + "|" + key;
    let m = texCache.get(key); if (m) return m;
    m = new THREE.MeshToonMaterial({ map: canvasTex(make), vertexColors: true, gradientMap: RAMP, side: THREE.DoubleSide });
    const tint = VARIANTS[curVariant]?.tint; if (tint) m.color.setRGB(tint[0], tint[1], tint[2]);
    texCache.set(key, m); return m;
  };
  const mats = {
    wall: (ch, on) => {
      const th = THEMES[curTheme];
      if (th) return wallMat(curTheme + (th.wall[ch] ? ch : "#"), th.wall[ch] || th.wall["#"]);
      return ch === "E" ? wallMat("E" + on, (g, S) => PAINT.E(g, S, on)) : wallMat(ch, PAINT[ch] || PAINT["#"]);
    },
    floor: (ch) => THEMES[curTheme] ? (() => { const m = wallMat(curTheme + "f" + (THEMES[curTheme].floor[ch] ? ch : THEMES[curTheme].floorDef), THEMES[curTheme].floor[ch] || THEMES[curTheme].floor[THEMES[curTheme].floorDef]); if (THEMES[curTheme].glass === ch && !m.transparent) { m.transparent = true; m.opacity = 0.3; m.depthWrite = false; } return m; })() : wallMat("f" + (FLOOR_PAINT[ch] ? ch : "s"), FLOOR_PAINT[ch] || FLOOR_PAINT.s),
    ceil: () => THEMES[curTheme] ? wallMat(curTheme + "cr", THEMES[curTheme].ceil) : wallMat("cr", CEIL_PAINT.r),
  };

  // Build the static world from the sim's grid (rebuilt only when a secret / eye changes it).
  let curTheme = "", curVariant = "";
  function build(L) {
    curTheme = L.theme || ""; curVariant = L.variant || "";
    const { MW, MH, map, fh, roofH, blockH, isBlock } = L;
    const open = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH && (map[y][x] === "." || DOOR_CHARS.has(map[y][x]) || isBlock[y * MW + x] === 1);
    const floorOf = (i) => (isBlock[i] ? blockH[i] : fh[i] || 0);
    const buckets = new Map();
    const quad = (mat, p0, p1, p2, p3, n, uv, lights) => {
      let b = buckets.get(mat.uuid);
      if (!b) buckets.set(mat.uuid, b = { mat, pos: [], nor: [], uv: [], col: [], idx: [] });
      const i = b.pos.length / 3;
      for (const p of [p0, p1, p2, p3]) b.pos.push(p[0], p[1], p[2]);
      for (let q = 0; q < 4; q++) { b.nor.push(n[0], n[1], n[2]); b.col.push(lights[q][0], lights[q][1], lights[q][2]); }
      for (const u of uv) b.uv.push(u[0], u[1]);
      b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    };
    const lt = (x, z) => { const [r, g, b] = L.light(x, z); return [Math.min(1.5, r), Math.min(1.5, g), Math.min(1.5, b)]; };
    const face = (a, b, z0, z1, mat, nx, ny) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]), la = lt(a[0], a[1]), lb = lt(b[0], b[1]);
      quad(mat, [a[0], z0, a[1]], [b[0], z0, b[1]], [b[0], z1, b[1]], [a[0], z1, a[1]], [nx, 0, ny], [[0, z0], [len, z0], [len, z1], [0, z1]], [la, lb, lb, la]);
    };
    const lookOf = (x, y) => L.looks.get(y * MW + x) || "#";
    const wallTexFor = (x, y) => {
      const ch = map[y][x];
      if (ch === "D") return mats.wall("X");
      if (ch === "O") return mats.wall("E", true);
      if (ch === "o") return mats.wall("E", false);
      const look = ch === "S" || ch === "U" ? lookOf(x, y) : ch;
      return mats.wall(PAINT[look] || THEMES[curTheme]?.wall[look] ? look : "#");
    };
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (!open(x, y)) continue;
      const i = y * MW + x, fy = floorOf(i);
      const l = [lt(x, y), lt(x + 1, y), lt(x + 1, y + 1), lt(x, y + 1)];
      quad(mats.floor(L.floorKind(i)), [x, fy, y], [x + 1, fy, y], [x + 1, fy, y + 1], [x, fy, y + 1], [0, 1, 0], [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]], l);
      if (!L.skyCell[i] && !isBlock[i]) { const ry = roofH[i] || 1; quad(mats.ceil(), [x, ry, y + 1], [x + 1, ry, y + 1], [x + 1, ry, y], [x, ry, y], [0, -1, 0], [[x, y + 1], [x + 1, y + 1], [x + 1, y], [x, y]], [l[3], l[2], l[1], l[0]]); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        let p0, p1;
        if (dx === 1) { p0 = [x + 1, y + 1]; p1 = [x + 1, y]; } else if (dx === -1) { p0 = [x, y]; p1 = [x, y + 1]; } else if (dy === 1) { p0 = [x, y + 1]; p1 = [x + 1, y + 1]; } else { p0 = [x + 1, y]; p1 = [x, y]; }
        const roof = roofH[i] || 1;
        if (!open(nx, ny)) {
          if (nx < 0 || ny < 0 || nx >= MW || ny >= MH) continue;
          if (isBlock[i]) continue;
          face(p0, p1, fy, roof, wallTexFor(nx, ny), -dx, -dy);
        } else if (dx > 0 || dy > 0) {
          const ni = ny * MW + nx, fn = floorOf(ni);
          if (fn !== fy) face([dx ? x + 1 : x, dx ? y : y + 1], [dx ? x + 1 : x + 1, dx ? y + 1 : y + 1], Math.min(fn, fy), Math.max(fn, fy), isBlock[i] || isBlock[ni] ? mats.wall("B") : mats.wall("L"), dx ? 1 : 0, dx ? 0 : 1);
          const rn = roofH[ni] || 1;
          if (rn !== roof && !isBlock[i] && !isBlock[ni]) face([dx ? x + 1 : x, dx ? y : y + 1], [x + 1, y + 1], Math.min(rn, roof), Math.max(rn, roof), mats.wall("#"), dx ? 1 : 0, dx ? 0 : 1);
        }
      }
    }
    const g = new THREE.Group();
    for (const b of buckets.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2)); geo.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3)); geo.setIndex(b.idx);
      g.add(new THREE.Mesh(geo, b.mat));
    }
    if (curTheme === "cloud") {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.MeshBasicMaterial({ map: seaTex(), fog: false }));
      sea.rotation.x = -Math.PI / 2; sea.position.set(MW / 2, -5.5, MH / 2); sea.material.map.repeat.set(10, 10); sea.userData.sea = true; g.add(sea);
      const puffs = new THREE.InstancedMesh(PUFF_GEO ||= new THREE.SphereGeometry(1, 10, 6), new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: RAMP }), 320), mtx = new THREE.Matrix4(), r = lcg(5);
      for (let i = 0; i < 320; i++) { const sc = 1.4 + r() * 2.6; mtx.compose(new THREE.Vector3(-20 + r() * (MW + 40), -4.6 + r() * 1.2, -20 + r() * (MH + 40)), new THREE.Quaternion(), new THREE.Vector3(sc * 1.5, sc * 0.75, sc * 1.5)); puffs.setMatrixAt(i, mtx); }
      puffs.userData.puffs = true; g.add(puffs);
    }
    return g;
  }
  const sigOf = (L) => { let s = ""; for (const i of L.special) s += L.map[(i / L.MW) | 0][i % L.MW]; return s; };
  function rebuild() {
    if (state.world) { worldGroup.remove(state.world); state.world.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
    state.world = build(state.L); worldGroup.add(state.world); state.sig = sigOf(state.L);
  }
  function load(L) {
    state.L = L;
    for (const e of state.ents.values()) entGroup.remove(e.obj);
    state.ents.clear();
    for (const d of state.doorMeshes.values()) entGroup.remove(d);
    state.doorMeshes.clear();
    rebuild();
    for (const [i, d] of L.doors) {
      const ch = L.map[d.y][d.x];
      const mat = new THREE.MeshToonMaterial({ map: canvasTex((g, S) => (THEMES[curTheme] ? THEMES[curTheme].door(g, S) : PAINT.d(g, S, ch))), gradientMap: RAMP, color: 0xcccccc });
      const m = new THREE.Mesh(G.box, mat); m.userData = { d, i }; entGroup.add(m); state.doorMeshes.set(i, m);
    }
    scene.fog.color.setHex(L.theme === "jungle" || !L.theme ? 0x162426 : THEMES[L.theme] ? THEMES[L.theme].fog : 0x161226);
  }
  const shotPool = [], spitPool = [];
  function shotMesh(i) {
    if (!shotPool[i]) {
      const g = new THREE.Group(), core = new THREE.Mesh(G.sph, new THREE.MeshBasicMaterial({ color: 0xffffff })), gl = glowSprite([255, 255, 255], 0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.2, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffffff })); ring.visible = false; // holo ammo: a halo ring facing the way it flies
      g.add(core, ring, gl); g.userData = { core, ring, glow: gl }; shotPool[i] = g; entGroup.add(g);
    }
    return shotPool[i];
  }
  function spitMesh(i, spr) {
    const key = spr === "play" || spr === "beam" ? spr : "goo", cur = spitPool[i];
    if (!cur || cur.userData.spr !== key) {
      if (cur) entGroup.remove(cur);
      let g;
      if (key === "play") { g = new THREE.Group(); g.add(part(G.cone, glow([255, 150, 50]), { out: false, scale: [0.13, 0.2, 0.05], rot: [0, 0, -Math.PI / 2] })); g.add(part(G.cone, tm([40, 20, 10]), { scale: [0.17, 0.25, 0.07], rot: [0, 0, -Math.PI / 2] })); }
      else if (key === "beam") { g = new THREE.Group(); g.add(part(G.sph, glow([255, 70, 90]), { out: false, scale: [0.11, 0.11, 0.18] })); g.add(part(G.sph, glow([255, 220, 225]), { out: false, scale: [0.06, 0.06, 0.1] })); }
      else g = sph(0.09, [90, 220, 70]);
      g.userData.spr = key; spitPool[i] = g; entGroup.add(g);
    }
    return spitPool[i];
  }

  function draw(F) {
    const L = state.L; if (!L) return;
    if (sigOf(L) !== state.sig) rebuild();
    const { p, now, simMs } = F;
    if (F.w !== state.W || F.h !== state.H || F.dpr !== state.dpr) { state.W = F.w; state.H = F.h; state.dpr = F.dpr; renderer.setPixelRatio(F.dpr); renderer.setSize(F.w, F.h, false); cam.aspect = F.w / F.h; }
    cam.fov = F.fov || 56; cam.updateProjectionMatrix();
    { // outdoors the far end hazes into a light sky colour; indoors it falls into the dark
      const out = L.skyCell[Math.floor(p.y) * L.MW + Math.floor(p.x)] ? 1 : 0;
      state.haze = (state.haze ?? out) + (out - (state.haze ?? out)) * 0.06;
      scene.fog.color.setRGB(0.09 + state.haze * 0.55, 0.15 + state.haze * 0.62, 0.16 + state.haze * 0.66); scene.fog.near = 4 + state.haze * 6; scene.fog.far = 24 + state.haze * 18;
      scene.background = null;
      const vr = VARIANTS[L.variant]; sky.visible = !(vr?.noSky ?? THEMES[L.theme]?.noSky); sky.material.color.setHex(vr?.sky ?? THEMES[L.theme]?.sky ?? 0xffffff); renderer.setClearColor(vr?.clear ?? THEMES[L.theme]?.clear ?? 0x000000, 1);
    }
    cam.position.set(p.x + (F.shakeX || 0), F.eye + (F.shakeY || 0), p.y);
    cam.rotation.order = "YXZ"; cam.rotation.set(F.pitch || 0, -Math.atan2(p.dy, p.dx) - Math.PI / 2, 0);
    sky.position.copy(cam.position);
    if (L.theme === "cloud") {
      state.world.traverse?.((o) => { if (o.userData.sea) o.material.map.offset.set((now / 90000) % 1, (now / 140000) % 1); });
      if (!state.sun) { state.sun = glowSprite([255, 240, 190], 22, 0.95); state.sun2 = glowSprite([255, 200, 120], 60, 0.28); scene.add(state.sun, state.sun2); state.sun.material.fog = false; state.sun2.material.fog = false; state.sun.renderOrder = -5; state.sun2.renderOrder = -6; }
      for (const sn of [state.sun, state.sun2]) { sn.visible = true; sn.position.set(cam.position.x + 26, cam.position.y + 17, cam.position.z - 30); }
    } else if (state.sun) { state.sun.visible = false; state.sun2.visible = false; }
    for (const m of state.doorMeshes.values()) {
      const { d, i } = m.userData, open = Math.max(0, Math.min(1, d.open)), len = 1 - open, h = Math.max(0.2, (L.roofH[i] || 1) - (L.fh[i] || 0));
      m.visible = len > 0.02;
      if (d.alongX) { m.scale.set(len, h, 0.14); m.position.set(d.x + open + len / 2, (L.fh[i] || 0) + h / 2, d.y + 0.5); }
      else { m.scale.set(0.14, h, len); m.position.set(d.x + 0.5, (L.fh[i] || 0) + h / 2, d.y + open + len / 2); }
    }
    const wf = texCache.get("W"); if (wf) wf.map.offset.y = (now / 1100) % 1;
    const fv = texCache.get("feedV"), fl = texCache.get("feedW"); const cv = texCache.get("factoryfa"), sw = texCache.get("factoryW"), bb = texCache.get("factoryV");
    if (cv) cv.map.offset.y = -((now / 1400) % 1); if (sw) sw.map.offset.y = (now / 1300) % 1; if (bb) bb.color.setScalar(0.82 + 0.18 * (Math.sin(now / 230) > 0 ? 1 : 0.15 + 0.85 * Math.abs(Math.sin(now / 230))));
    if (fv) fv.map.offset.y = -((now / 2600) % 1) * 0.5; if (fl) fl.map.offset.y = (now / 1500) % 1;
    const wt = texCache.get("fw"); if (wt) wt.map.offset.x = (now / 4000) % 1;
    const alive = new Set();
    for (const t of F.things) {
      let make = null, key = t.kind;
      if (F.isFoe(t)) make = FOE_MODELS[t.kind] || (() => mkBlob(t.kind === "keeper" ? [150, 150, 170] : [200, 90, 200], t.kind === "bear" ? 0.5 : 0.24));
      else if (t.kind === "fighter") { make = () => mkFighter(t); key = "fighter"; }
      else if (t.kind === "banana") make = mkBanana;
      else if (t.kind === "health") make = () => mkHealth(t.big);
      else if (t.kind === "ammo") make = () => mkAmmo(t.big);
      else if (t.kind === "idol") make = mkIdol;
      else if (t.kind === "badge") make = () => mkGem(F.badgeColor(t.b));
      else if (t.kind === "power") make = () => mkGem(F.powerColor(t.pu));
      else if (t.kind === "decor") { make = DECOR_MODELS[t.d] || null; key = "d" + t.d; }
      if (!make) continue;
      let e = state.ents.get(t);
      if (!e) {
        const obj = make();
        bakeStatic(obj, key + (t.big ? ":big" : ""));
        if (F.isFoe(t) && !obj.userData.k) obj.userData.k = 1.25;
        if (t.elite || t.crown) { mkCrown(obj); obj.userData.k *= 1.15; }
        const sh = new THREE.Mesh(SHADOW_GEO, SHADOW_MAT); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012; sh.scale.setScalar(t.kind === "tree" || t.d === "tree" ? 0.34 : 0.2); obj.add(sh);
        entGroup.add(obj); e = { obj, key }; state.ents.set(t, e);
      }
      alive.add(t);
      const z = F.floorH(t.x, t.y), lift = t.kind === "bat" ? 0.3 + Math.sin((t.phase || 0) * 0.4) * 0.05 : 0;
      e.obj.position.set(t.x, z + lift, t.y);
      e.obj.visible = (t.x - p.x) ** 2 + (t.y - p.y) ** 2 < 17 * 17;
      if (!e.obj.visible) continue;
      if (F.isFoe(t)) e.obj.rotation.y = Math.atan2(p.x - t.x, p.y - t.y);
      const dying = t.dieAt ? Math.min(1, (simMs - t.dieAt) / 380) : 0;
      e.obj.scale.setScalar((e.obj.userData.k || 1) * (dying ? Math.max(0.01, 1 - dying) * (1 + dying * 0.4) : 1));
      e.obj.userData.anim?.(t, now);
    }
    for (const [t, e] of state.ents) if (!alive.has(t)) { entGroup.remove(e.obj); state.ents.delete(t); }
    let si = 0;
    for (const s of F.shots) {
      const m = shotMesh(si++), c = s.c || [255, 220, 90], fin = s.w ? null : F.skin?.finish, halo = fin === "holo";
      m.visible = true; m.position.set(s.x, (s.z ?? F.floorH(s.x, s.y)) + 0.32, s.y);
      m.userData.core.material.color.setRGB(Math.min(1, c[0] / 255 * 1.2 + 0.2), Math.min(1, c[1] / 255 * 1.2 + 0.2), Math.min(1, c[2] / 255 * 1.2 + 0.2));
      const sc = s.w ? 0.075 : 0.065, dir = s.vx != null ? Math.atan2(s.vx, s.vy) : 0;
      m.userData.core.visible = !halo; m.userData.ring.visible = halo;
      m.userData.core.scale.set(sc, sc, sc * 1.2); m.userData.core.rotation.y = dir;
      if (halo) { const rr = 0.13 + 0.02 * Math.sin(now / 70 + si); m.userData.ring.scale.set(rr, rr, rr); m.userData.ring.rotation.y = dir; m.userData.ring.material.color.setRGB(Math.min(1, c[0] / 255 + 0.15), Math.min(1, c[1] / 255 + 0.15), Math.min(1, c[2] / 255 + 0.15)); }
      m.userData.glow.material.color.setRGB(c[0] / 255, c[1] / 255, c[2] / 255);
      m.userData.glow.scale.setScalar((fin === "neon" ? 0.55 : fin === "gold" ? 0.42 : fin === "camo" ? 0.4 : 0.34) + Math.sin(now / 40 + si) * 0.04);
    }
    for (; si < shotPool.length; si++) shotPool[si].visible = false;
    let pi = 0;
    for (const s of F.spits) { const m = spitMesh(pi++, s.spr); m.visible = true; m.position.set(s.x, F.floorH(s.x, s.y) + 0.3, s.y); if (s.spr === "play") m.rotation.y = Math.atan2(s.vx || 0, s.vy || 1) - Math.PI / 2; else if (s.spr === "play" || s.spr === "beam") m.rotation.y = Math.atan2(s.vx || 0, s.vy || 1); }
    for (; pi < spitPool.length; pi++) spitPool[pi].visible = false;
    flashLight.intensity = F.flash > 0 ? Math.PI * 3 * Math.min(1, F.flash / 0.06) : 0;
    const fcol = F.flashColour || F.shotColour;
    if (F.flash > 0 && fcol) flashLight.color.setRGB(fcol[0] / 255, fcol[1] / 255, fcol[2] / 255);
    const gk = F.weaponKey + "|" + (F.skin?.finish || "");
    if (state.gunKey !== gk) {
      if (state.gun) cam.remove(state.gun);
      state.gun = gunModel(F.weapon, F.skin); cam.add(state.gun); state.gunKey = gk;
      state.muzzleGlow = glowSprite([255, 240, 160], 0.5, 1); state.gun.userData.muzzle.add(state.muzzleGlow);
      state.gun.traverse((o) => o.layers.set(1));
    }
    const gu = state.gun, bob = F.bob || 0, kick = F.kick || 0, ak = Math.min(1.5, cam.aspect / 1.6);
    // Held low and close at the bottom right, turned a touch inward so the muzzle points at the crosshair.
    gu.scale.setScalar(0.5);
    gu.position.set(0.15 * ak, -0.17 + bob * 0.6 - kick * 0.01, -0.4 + kick * 0.04);
    gu.rotation.set(kick * 0.1 + 0.03, 0.04, 0);
    if (F.fx?.swing) gu.rotation.set(0.1 - kick * 0.7, -0.06 - kick * 0.5, -kick * 0.4);
    if (gu.userData.holo) { const k = 0.5 + 0.5 * Math.sin(now / 700); gu.userData.holo.color.setRGB(1, 0.86 + 0.14 * k, 1 - 0.1 * k); }
    state.muzzleGlow.visible = F.flash > 0;
    if (F.flash > 0 && (F.flashColour || F.shotColour)) { const fc = F.flashColour || F.shotColour; state.muzzleGlow.material.color.setRGB(fc[0] / 255, fc[1] / 255, fc[2] / 255); state.muzzleGlow.scale.setScalar(0.35 + F.flash * 3); }
    renderer.info.autoReset = false; renderer.info.reset(); // draw-call stats cover both passes
    cam.layers.set(0); renderer.render(scene, cam);
    renderer.autoClear = false; renderer.clearDepth(); cam.layers.set(1); renderer.render(scene, cam); renderer.autoClear = true;
    cam.layers.set(0);
  }
  return { ok: true, canvas, load, draw, rebuild, scene, info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, tex: renderer.info.memory.textures }), dispose() { renderer.dispose(); } };
}

// For the cNFT art tool (scripts/web/cnft-art): the same toon parts and guns the game draws.
export const ART = { THREE, mkBanana, part, G, tm, sph, toonMat, hex, col3, gunModel, heroGun, bananaMag, matcaps, ramp: () => (RAMP ||= rampTex(3)), outline: outlineMat };
