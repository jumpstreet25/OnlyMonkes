// MonkeCaves — our own raycaster (prototype). One 320×200 frame per tick into an
// ImageData, walls by DDA, textured floor/ceiling rows, billboard sprites
// against a per-column depth buffer. Textures and enemies are drawn here as
// pixel maps; the player's face is their Saga Monke PFP (monkeImage.js).
import { imageFor, loadImage, readGrid } from "/viewer/monkeImage.js";
import { weaponFor, heldSprite, shotMask, shotColour, gunFx, shotStyle, finishAmmoColour } from "/viewer/caves-weapons.js";
import { LEVELS } from "/viewer/caves-levels.js";
import {
  POWERUPS, CAVES_VERSION, TICK, TICK_MS, AMMO_START, BADGES, DOOR_BADGE, DOOR_CHARS, BLOCKING_DECOR, REPLAY_FORMAT, SUM_EVERY, KEEPER_LOCK, fx,
  cave, MW, MH, secrets, secretsFound, boss, door, simMs, t0, setT0, runTime, blockers, doors, totals, map, things, shots, spits, player,
  grnd, dsin, dcos, dhypot, datan2, fh, floorH, simLoad, simPre, simPlay, movePlayer, turn, hurtPlayer, wallAt, solidAt, doorAt, isFoe, dmg,
  lineOfSight, hearing, assistTarget, flowAt, chase, stateSum, replayReader, cleanCarry,
} from "/viewer/caves-sim.js";
import { createFace3D } from "/viewer/caves-face3d.js";
import { S as FACE_S, faceShape, createFaceLife, faceHit, stepFace, paintFace2 } from "/viewer/caves-face.js";
import { makeAutopilot } from "/viewer/caves-auto.js";
import { perfMeter } from "/viewer/perf.js";
import { funnelMeter } from "/viewer/funnel.js";
import { dailyCave, dailyDay, dailyNumber, DAILY_VERSION } from "/viewer/caves-daily.js";
import { WALL_PAINT, FLOOR_PAINT, SKY_PAINT, DECOR_PAL, DECOR_ROWS, DECOR_LETTERS, DECOR_BLOCKS } from "/viewer/caves-world.js";
import { GARDEN_WALL_PAINT, GARDEN_WALL_FRAMES, GARDEN_FLOOR_PAINT, GARDEN_SKY_PAINT, GARDEN_CEIL_PAINT, GARDEN_LIGHT, GARDEN_DECOR_PAL, GARDEN_DECOR_ROWS, GARDEN_DECOR_LETTERS } from "/viewer/caves-garden.js";
import { HQ_WALL_PAINT, HQ_WALL_FRAMES, HQ_FLOOR_PAINT, HQ_SKY_PAINT, HQ_CEIL_PAINT, HQ_LIGHT, HQ_DECOR_PAL, HQ_DECOR_ROWS, HQ_DECOR_LETTERS } from "/viewer/caves-hq.js";
import { TECH_WALL_PAINT, TECH_WALL_FRAMES, TECH_FLOOR_PAINT, TECH_LIGHT_PANEL, TECH_CEIL_PAINT, TECH_LIGHT, TECH_DECOR_PAL, TECH_DECOR_ROWS, TECH_DECOR_LETTERS, CLOUD_FLOOR_PAINT, CLOUD_SKY_PAINT, CLOUD_LIGHT } from "/viewer/caves-tech.js";
import { FEED_WALL_PAINT, FEED_WALL_FRAMES, FEED_FLOOR_PAINT, FEED_SKY_PAINT, FEED_CEIL_PAINT, FEED_LIGHT, FEED_DECOR_PAL, FEED_DECOR_ROWS, FEED_DECOR_LETTERS } from "/viewer/caves-feed.js";
import { FACTORY_WALL_PAINT, FACTORY_WALL_FRAMES, FACTORY_FLOOR_PAINT, FACTORY_SKY_PAINT, FACTORY_CEIL_PAINT, FACTORY_LIGHT, FACTORY_DECOR_PAL, FACTORY_DECOR_ROWS, FACTORY_DECOR_LETTERS } from "/viewer/caves-factory.js";
import { FOE_ROWS, FOE_PAL, AD_PAL2, XSHOT, BEAM, PLAY_SHOT, HEART_LIT, FOE_INTRO, FOES, FOE_LETTERS } from "/viewer/caves-foes.js";
import { ARENAS } from "/viewer/caves-arenas.js";
import { createMatch, VS, ROYALE_VERSION } from "/viewer/caves-royale.js";
import { landscapeButton } from "/viewer/landscape.js";
import { testerSeat, testerPost, testerLine } from "/viewer/tester.js";
import { appPlayer, appPost } from "/viewer/cavesApp.js";
import { createMusic } from "/viewer/caves-music.js";
import { createGL, SPAN_FLOATS, T_FLOOR, T_CEIL, T_SKY, T_WALL } from "/viewer/caves-gl.js";

// ?mode=royale: Jungle Royale (versus, caves-royale.js). Saga Monke holders only:
// it plays only inside the OnlyMonkes app, which proves holder status to the match
// server. There's no public or offline version (the public demo is cave 1 only).
// Inside the OnlyMonkes app: the dApp WebView, or the web app framing this page from our own origin.
// Our app's WebView sets window.__ONLYMONKES_APP before the page loads. A bare
// window.ReactNativeWebView isn't enough: wallet in-app browsers are React Native WebViews too.
const inApp = (() => { if (new URLSearchParams(location.search).get("app") === "caves" && !window.__ONLYMONKES_APP) return false; if (window.ReactNativeWebView && window.__ONLYMONKES_APP === 1) return true; try { return parent !== window && parent.location.origin === location.origin; } catch { return false; } })();
// The MonkeCaves dApp (?app=caves, signed in on /viewer/caves-app/): cavesApp.js plays the host. Caves 1-5 are free,
// 6+ and Jungle Royale need the full game / Royale unlock (a Saga Monke holder has both), see appAccess.
const APPMODE = !inApp && new URLSearchParams(location.search).get("app") === "caves";
const APP = APPMODE ? appPlayer() : null;
if (APPMODE && !APP) location.replace("/viewer/caves-app/");
const ROYALE = (inApp || !!APP) && new URLSearchParams(location.search).get("mode") === "royale";
// The demo: cave 1 only, any monke look. Every link opened outside the app is the demo
// (old Jungle Royale links too); all caves and Jungle Royale are for holders in the app.
// ?mode=demo forces it.
// A tester key (tester.js, 2026-12-03) opens the full game in a plain browser; its times go to the
// TESTERS board only. The page plays the host itself (testerPost), never bananas.
const TESTER = !inApp && !APPMODE && new URLSearchParams(location.search).get("mode") !== "demo" ? testerSeat() : null;
const DEMO = (new URLSearchParams(location.search).get("mode") === "demo" || (!inApp && !APP)) && !TESTER;
const BOARD_Q = TESTER ? "board=testers" : "";
const GET_APP = `<a href="https://onlymonkes.app/get" target="_blank" rel="noopener">Get OnlyMonkes</a>`;
let royale = null, me = null;
const hosted = inApp || !!APP;
// What this dApp player may play (the worker's answer to a progress request; a holder's token starts with everything).
let appAccess = { full: !APP || APP.tier === "monke", royale: !APP || APP.tier === "monke", clip: 0 };
const FREE_CAVES = 5;
const SHOP_URL = "/viewer/caves-app/shop";
const HOLDERS_ONLY = "Jungle Royale is for Saga Monke holders, inside the OnlyMonkes app";

const TEX = 32;
const view = document.getElementById("view");
const ctx = view.getContext("2d");
// Landscape draws 320×200 (wider on wide screens, see camView); portrait a narrower, taller picture so the view
// fills the phone instead of a thin strip (fit()). SC multiplies both (2026-12-03): 2 draws
// four times the pixels for smoother edges, and drops to 1.5 then 1 on its own when a phone
// can't keep up (hdWatch). Every fixed pixel size in the drawing code is × SC.
let W = 0, H = 0, SC = 1, frame, buf, zbuf, INV = new Float64Array(2); // INV[i] = 1 / i (rows from the horizon)
// Wide screens (2026-12-13, owner: "make the fullscreen (Landscape) a little wider"): landscape draws at
// the screen's own shape up to WIDE_MAX:1 instead of a fixed 16:10, showing more to the sides (same
// height, wider horizontal view, ~67° → up to ~84°). Drawing only: the rules' camera plane stays 0.66
// (it's game state, replays depend on it), so drawing reads a widened copy. Never narrower than 16:10.
const WIDE_MAX = 2.2;
function camView() {
  const k = Math.max(1, W / H / 1.6);
  if (k === 1) return player;
  const v = Object.create(player); v.px = player.px * k; v.py = player.py * k;
  return v;
}
function setRes(w, h) {
  if (w === W && h === H) return;
  W = w; H = h; view.width = w; view.height = h;
  frame = ctx.createImageData(W, H);
  buf = new Uint32Array(frame.data.buffer);
  zbuf = new Float32Array(W);
  INV = new Float64Array(2 * h + 2); for (let i = 1; i < INV.length; i++) INV[i] = 1 / i;
  clipD = new Float32Array(W * CLIPS); clipY = new Int16Array(W * CLIPS); clipN = new Uint8Array(W);
}

const rgb = (r, g, b) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
const shade = (c, f) => {
  if (f >= 1) return c;
  return ((255 << 24) | (((c >>> 16) & 255) * f) << 16 | (((c >>> 8) & 255) * f) << 8 | ((c & 255) * f)) >>> 0;
};
const fog = (d) => Math.max(0.12, Math.min(1, 1.25 - d * 0.085));

// ── Seeded noise so textures are the same every load ──
let seed = 1337;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
// ── Replays (2026-11-23): the game runs in fixed 60 Hz ticks on its own clock (simMs) with its
// own seeded randomness (grnd, reset per cave), and every tick's input goes through one quantised
// record, so a run replays exactly from its inputs (DOOM's demo files work the same way).
// The rules themselves are caves-sim.js (no drawing), which the board server can run too.
// Anything that changes gameplay must bump CAVES_VERSION there, or old replays drift.
let pendTurn = 0;

function makeTex(paint) {
  const t = new Uint32Array(TEX * TEX);
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) t[y * TEX + x] = paint(x, y);
  return t;
}
// Badges: 1 blue, 2 pink, 3 gold (pickups) open doors 7, 8, 9.
const badgeDoorTex = ([r, g, b]) => makeTex((x, y) => {
  const edge = x < 2 || x > TEX - 3 || y < 2 || y > TEX - 3, seam = x === 15 || x === 16;
  const card = x > 10 && x < 21 && y > 9 && y < 24, clip = x > 13 && x < 18 && y > 7 && y < 11;
  if (clip) return rgb(30, 26, 40);
  if (card) return (y > 12 && y < 15) ? rgb(255, 255, 255) : rgb(r, g, b);
  const n = 0.85 + rnd() * 0.15;
  return edge || seam ? rgb(r * 0.35, g * 0.35, b * 0.35) : rgb(70 * n, 74 * n, 90 * n);
});
const TEXTURES = {
  // cave rock: purple-grey blocks with dark mortar and speckle
  "#": makeTex((x, y) => {
    const row = Math.floor(y / 8), off = row % 2 ? 8 : 0;
    const mortar = y % 8 === 0 || (x + off) % 16 === 0;
    const n = 0.75 + rnd() * 0.25;
    return mortar ? rgb(24, 20, 32) : rgb(86 * n, 76 * n, 104 * n);
  }),
  // chart wall: candles on a dark screen, red on the way down
  C: makeTex((x, y) => {
    if (x === 0 || y === 0 || x === TEX - 1 || y === TEX - 1) return rgb(40, 40, 56);
    const col = Math.floor(x / 4), up = col % 3 !== 1;
    const mid = 16 + Math.round(Math.sin(col * 1.7) * 6) + (col > 4 ? (col - 4) * 1 : 0);
    const half = 3 + (col % 2) * 2;
    const inBody = x % 4 !== 0 && Math.abs(y - mid) <= half;
    const wick = x % 4 === 2 && Math.abs(y - mid) <= half + 3;
    if (inBody || wick) return up ? rgb(60, 220, 120) : rgb(235, 60, 80);
    return (y % 8 === 0) ? rgb(22, 26, 38) : rgb(12, 14, 22);
  }),
  // banana crate: planks with a banana stamp
  B: makeTex((x, y) => {
    const plank = y % 8 === 0 || x === 0 || x === TEX - 1;
    const bx = x - 16, by = y - 17;
    const banana = Math.abs(Math.hypot(bx, by + 10) - 11) < 2.2 && by > -4 && Math.abs(bx) < 10;
    if (banana) return rgb(255, 210, 63);
    const n = 0.8 + rnd() * 0.2;
    return plank ? rgb(70, 42, 20) : rgb(150 * n, 98 * n, 50 * n);
  }),
  7: badgeDoorTex(BADGES[1].c), 8: badgeDoorTex(BADGES[2].c), 9: badgeDoorTex(BADGES[3].c),
  // exit: pink door with an up arrow
  D: makeTex((x, y) => {
    const edge = x < 2 || x > TEX - 3 || y < 2;
    const arrow = (y > 8 && y < 26 && Math.abs(x - 16) < 2) || (y > 6 && y < 16 && Math.abs(x - 16) < (y - 6));
    if (arrow) return rgb(255, 255, 255);
    return edge ? rgb(120, 10, 60) : rgb(233, 22, 113);
  }),
};
const FLOOR = makeTex((x, y) => { const n = 0.7 + rnd() * 0.3; return ((x >> 3) + (y >> 3)) % 2 ? rgb(46 * n, 40 * n, 52 * n) : rgb(38 * n, 33 * n, 44 * n); });
const CEIL = makeTex(() => { const n = 0.6 + rnd() * 0.4; return rgb(20 * n, 16 * n, 28 * n); });
// Jungle temple (caves-world.js): walls, floors, sky. A level with theme "jungle" swaps
// its rock for temple stone; floor/ceil rows pick a texture per cell.
const fromPaint = (paint) => makeTex((x, y) => { const [r, g, b] = paint(x, y, rnd); return rgb(Math.round(r), Math.round(g), Math.round(b)); });
const JUNGLE = Object.fromEntries(Object.entries(WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const ROCK = { "#": TEXTURES["#"], S: TEXTURES["#"] };
const FLOORS = Object.fromEntries(Object.entries(FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const SKY = fromPaint(SKY_PAINT);
const ROOTS = makeTex((x, y) => { const n = 0.6 + rnd() * 0.4, root = Math.abs((((x + Math.round(Math.sin(y * Math.PI / 8) * 3)) % 16) + 16) % 16 - 8) < 1; return root ? rgb(52 * n, 36 * n, 22 * n) : rgb(22 * n, 26 * n, 18 * n); });
for (const k of ["V", "T", "Z", "W", "d"]) TEXTURES[k] = JUNGLE[k];
// Data Center (caves-tech.js), made after the jungle set so the seeded noise above is unchanged.
const TECH = Object.fromEntries(Object.entries(TECH_WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const TECH_FRAMES = Object.fromEntries(Object.entries(TECH_WALL_FRAMES).map(([k, fs]) => [k, fs.map(fromPaint)]));
Object.assign(FLOORS, Object.fromEntries(Object.entries(TECH_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const PANELS = fromPaint(TECH_LIGHT_PANEL), TECH_CEIL = fromPaint(TECH_CEIL_PAINT);
// Walled Garden (caves-garden.js), after the tech set for the same reason.
const GARDEN = Object.fromEntries(Object.entries(GARDEN_WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const GARDEN_FRAMES = Object.fromEntries(Object.entries(GARDEN_WALL_FRAMES).map(([k, fs]) => [k, fs.map(fromPaint)]));
Object.assign(FLOORS, Object.fromEntries(Object.entries(GARDEN_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const FAKE_SKY = fromPaint(GARDEN_SKY_PAINT), GARDEN_CEIL = fromPaint(GARDEN_CEIL_PAINT);
// Big Tech HQ (caves-hq.js), after the garden set for the same reason.
const HQ = Object.fromEntries(Object.entries(HQ_WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const HQ_FRAMES = Object.fromEntries(Object.entries(HQ_WALL_FRAMES).map(([k, fs]) => [k, fs.map(fromPaint)]));
Object.assign(FLOORS, Object.fromEntries(Object.entries(HQ_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const NIGHT_SKY = fromPaint(HQ_SKY_PAINT), HQ_CEIL = fromPaint(HQ_CEIL_PAINT);
// Caves 5–9 (2026-12-02): the Feed, the Ad Factory and the Cloud, after HQ for the same reason.
const FEED = Object.fromEntries(Object.entries(FEED_WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const FEED_FRAMES = Object.fromEntries(Object.entries(FEED_WALL_FRAMES).map(([k, fs]) => [k, fs.map(fromPaint)]));
Object.assign(FLOORS, Object.fromEntries(Object.entries(FEED_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const FEED_SKY = fromPaint(FEED_SKY_PAINT), FEED_CEIL = fromPaint(FEED_CEIL_PAINT);
const FACTORY = Object.fromEntries(Object.entries(FACTORY_WALL_PAINT).map(([k, f]) => [k, fromPaint(f)]));
const FACTORY_FRAMES = Object.fromEntries(Object.entries(FACTORY_WALL_FRAMES).map(([k, fs]) => [k, fs.map(fromPaint)]));
Object.assign(FLOORS, Object.fromEntries(Object.entries(FACTORY_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const SMOG = fromPaint(FACTORY_SKY_PAINT), GIRDERS = fromPaint(FACTORY_CEIL_PAINT);
Object.assign(FLOORS, Object.fromEntries(Object.entries(CLOUD_FLOOR_PAINT).map(([k, f]) => [k, fromPaint(f)])));
const DAY_SKY = fromPaint(CLOUD_SKY_PAINT);
const FLOWING = new Set([FLOORS.w, FLOORS.c, FLOORS.f, FLOORS.a, FLOORS.n]);
const JUNGLE_WALLS = { "#": JUNGLE["#"], S: JUNGLE.S, V: JUNGLE.V, T: JUNGLE.T, Z: JUNGLE.Z, W: JUNGLE.W, d: JUNGLE.d };
// Per theme: walls, default floor/ceiling, the lit-room ceiling, light levels, decorations.
const THEMES = {
  jungle: { walls: JUNGLE_WALLS, floor: FLOORS.m, ceil: ROOTS, lit: SKY, light: { sky: 1.15, rock: 0.78 }, decor: DECOR_LETTERS, frames: {} },
  garden: { walls: GARDEN, floor: FLOORS.p, ceil: GARDEN_CEIL, lit: FAKE_SKY, light: GARDEN_LIGHT, decor: GARDEN_DECOR_LETTERS, frames: GARDEN_FRAMES },
  hq: { walls: HQ, floor: FLOORS.t, ceil: HQ_CEIL, lit: NIGHT_SKY, light: HQ_LIGHT, decor: HQ_DECOR_LETTERS, frames: HQ_FRAMES },
  tech: { walls: TECH, floor: FLOORS.r, ceil: TECH_CEIL, lit: PANELS, light: TECH_LIGHT, decor: TECH_DECOR_LETTERS, frames: TECH_FRAMES },
  feed: { walls: FEED, floor: FLOORS.v, ceil: FEED_CEIL, lit: FEED_SKY, light: FEED_LIGHT, decor: FEED_DECOR_LETTERS, frames: FEED_FRAMES },
  factory: { walls: FACTORY, floor: FLOORS.h, ceil: GIRDERS, lit: SMOG, light: FACTORY_LIGHT, decor: FACTORY_DECOR_LETTERS, frames: FACTORY_FRAMES },
  cloud: { walls: TECH, floor: FLOORS.i, ceil: TECH_CEIL, lit: DAY_SKY, light: CLOUD_LIGHT, decor: TECH_DECOR_LETTERS, frames: TECH_FRAMES },
};
const DECOR_SCALE = { tree: 1.05, cabinet: 1.0, torch: 0.7, pylon: 0.72, topiary: 0.8, lamppost: 0.95, plant: 0.62, pylon_hq: 0.8, cooler: 0.55, phonepole: 1.0, ringlight: 0.85, likes: 0.4, drum: 0.6, worklamp: 0.9, cones: 0.45 };
let wallFrames = {};
let floorAt = new Array(1), ceilAt = new Array(1);
// Ceilings (2026-12-04): each cell has its own ceiling height (level `roof` rows: "." = 1 wall,
// "2"–"6" walls), so halls and temples tower over the tunnels between them. A sunlit cell (ceil "o",
// owner 2026-12-05: only where you're really outside) shows the sky; a lit cell (ceil "l") inside a
// cave is as bright but keeps its ceiling. A sunlit cell
// on a theme with a panorama shows a real sky above its walls instead of a textured plane. Drawing
// only: the rules (caves-sim.js) never read it.
let roofH = new Float32Array(1), skyCell = new Uint8Array(1), pano = null;
// Props under a tall ceiling are drawn as blocks this tall (a crate is waist-high, not a tower): the
// ray sees over them like a raised floor. They still block walking and shots (rules unchanged).
const BLOCK_H = { B: 0.75, C: 1.1 };
let blockH = new Float32Array(1), isBlock = new Uint8Array(1), looks = new Map(), eyes = {};
// Monke eye (v12): the level's own wall with a big carved eye that glows (2 frames), dark once shot.
// Built from the wall texture without the seeded noise (the textures above stay the same).
function eyeTex(base, glow, k) {
  const t = new Uint32Array(TEX * TEX);
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const i = y * TEX + x, dx = (x - 15.5) / 11, dy = (y - 16) / 6.5, e = dx * dx + dy * dy, pupil = (x - 15.5) ** 2 + (y - 16) ** 2 < 14;
    let c = base[i];
    if (e < 1.25 && e > 0.95) c = 0xff1a1614;
    else if (e <= 0.95) {
      const [r, g, b] = pupil ? [20, 14, 10] : glow.map((v) => v * k * (0.75 + 0.25 * (1 - e)));
      c = (255 << 24 | Math.min(255, b) << 16 | Math.min(255, g) << 8 | Math.min(255, r)) >>> 0;
    }
    t[i] = c;
  }
  return t;
}
const PANO_W = 1024, PANO_H = 256;
// A 360° sky: gradient, clouds or stars, and a skyline along the horizon. Own random stream (the
// seeded texture noise above stays the same).
function makePano(o) {
  let sd = o.seed >>> 0; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
  const px = new Uint32Array(PANO_W * PANO_H), mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const sil = new Float32Array(PANO_W), sil2 = new Float32Array(PANO_W);
  for (let pass = 0; pass < 2; pass++) {
    const out = pass ? sil : sil2, scale = pass ? 1 : 0.6;
    let x = 0;
    while (x < PANO_W) {
      const w = o.sky === "city" ? 10 + r() * 34 : o.sky === "chimneys" ? 18 + r() * 40 : 6 + r() * 22, h = (o.sky === "city" ? 14 + r() * 46 : o.sky === "chimneys" ? 10 + r() * 22 : 16 + r() * 34) * scale;
      for (let i = 0; i < w && x < PANO_W; i++, x++) {
        const t = i / w;
        out[x] = o.sky === "city" ? h : o.sky === "chimneys" ? (Math.abs(t - 0.5) < 0.08 ? h + 34 * scale : h * 0.55) : o.sky === "hills" ? h * (0.6 + 0.4 * Math.sin(t * Math.PI)) : h * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) + (r() < 0.2 ? 3 : 0);
      }
    }
  }
  for (let x = 0; x < PANO_W; x++) for (let y = 0; y < PANO_H; y++) {
    const e = 1 - y / PANO_H; // 1 = straight up, 0 = horizon
    let c = e > 0.45 ? mix(o.mid, o.top, (e - 0.45) / 0.55) : mix(o.hor, o.mid, e / 0.45);
    const fromBot = PANO_H - y;
    if (o.sky !== "none" && fromBot < sil[x]) c = o.sil;
    else if (o.sky !== "none" && fromBot < sil2[x] + 22) c = mix(c, o.sil2 || o.sil, 0.55);
    px[y * PANO_W + x] = (255 << 24 | Math.round(c[2]) << 16 | Math.round(c[1]) << 8 | Math.round(c[0])) >>> 0;
  }
  // clouds (soft blobs high up) or stars
  for (let k = 0; k < (o.stars ? 520 : o.clouds || 0); k++) {
    const cx = r() * PANO_W, cy = 18 + r() * (PANO_H * 0.55);
    if (o.stars) { const i = Math.floor(cy) * PANO_W + Math.floor(cx); if ((px[i] & 0xffffff) !== ((o.sil[2] << 16) | (o.sil[1] << 8) | o.sil[0])) px[i] = r() < 0.15 ? 0xffd8f0ff : 0xffe8e0d8; continue; }
    const rw = 14 + r() * 40, rh = 4 + r() * 9;
    for (let dy = -rh; dy <= rh; dy++) for (let dx = -rw; dx <= rw; dx++) {
      const q = (dx / rw) ** 2 + (dy / rh) ** 2; if (q > 1) continue;
      const x = ((Math.floor(cx + dx) % PANO_W) + PANO_W) % PANO_W, y = Math.floor(cy + dy); if (y < 0 || y >= PANO_H) continue;
      const i = y * PANO_W + x, a = (1 - q) * 0.75, b = px[i];
      const cr = (b & 255) + (o.cloud[0] - (b & 255)) * a, cg = ((b >> 8) & 255) + (o.cloud[1] - ((b >> 8) & 255)) * a, cb = ((b >> 16) & 255) + (o.cloud[2] - ((b >> 16) & 255)) * a;
      px[i] = (255 << 24 | Math.round(cb) << 16 | Math.round(cg) << 8 | Math.round(cr)) >>> 0;
    }
  }
  return px;
}
const PANOS = {
  jungle: () => makePano({ seed: 11, top: [70, 140, 220], mid: [130, 190, 235], hor: [210, 230, 200], cloud: [250, 252, 255], clouds: 70, sky: "trees", sil: [24, 70, 38], sil2: [70, 120, 90] }),
  cloud: () => makePano({ seed: 13, top: [60, 130, 230], mid: [140, 195, 245], hor: [235, 242, 250], cloud: [255, 255, 255], clouds: 140, sky: "hills", sil: [225, 232, 245], sil2: [200, 215, 238] }),
  hq: () => makePano({ seed: 17, top: [6, 8, 26], mid: [22, 20, 60], hor: [80, 40, 90], stars: 1, sky: "city", sil: [10, 10, 22], sil2: [36, 26, 60] }),
  factory: () => makePano({ seed: 19, top: [60, 40, 36], mid: [130, 80, 50], hor: [210, 130, 70], cloud: [90, 70, 60], clouds: 90, sky: "chimneys", sil: [30, 24, 26], sil2: [80, 56, 46] }),
  garden: () => makePano({ seed: 23, top: [150, 190, 250], mid: [190, 215, 255], hor: [250, 225, 240], cloud: [255, 255, 255], clouds: 60, sky: "hills", sil: [90, 170, 110], sil2: [150, 205, 160] }),
  feed: () => makePano({ seed: 29, top: [40, 16, 70], mid: [110, 40, 140], hor: [240, 110, 170], cloud: [255, 170, 220], clouds: 50, sky: "city", sil: [30, 10, 50], sil2: [80, 30, 110] }),
};
const panoCache = {};
// ── Light (2026-11-23) ── coloured, per cell, blended smoothly between cell centres. Ambient
// (sky or rock, tinted per theme) + lamps (each lights only the cells it can see; torches
// flicker, some tech/HQ lights are broken and blink) + moving lights each frame (shots, the
// muzzle flash, enemies dying, badges and idols glowing). Light can go over 1 (brighter than
// the texture), capped per channel. Drawing only: the rules (caves-sim.js) never read it.
let LR = new Float32Array(1), LG = new Float32Array(1), LB = new Float32Array(1);
let AR = new Float32Array(1), AG = new Float32Array(1), AB = new Float32Array(1), openCell = new Uint8Array(1), wallEdge = new Int32Array(0);
let lamps = [];
const LAMP_KIND = {
  torch: { c: [1.0, 0.62, 0.3], r: 6, k: 0.95, flicker: 1 },
  pylon: { c: [0.45, 0.85, 1.0], r: 6, k: 0.9, pulse: 1 },
  lamppost: { c: [1.0, 0.9, 0.68], r: 6, k: 0.85 },
  pylon_hq: { c: [0.85, 0.6, 1.0], r: 6, k: 0.9, pulse: 1 },
  mushroom: { c: [0.35, 1.0, 0.65], r: 2.6, k: 0.45, pulse: 1 },
  ringlight: { c: [1.0, 0.95, 0.85], r: 6, k: 0.95 },
  phonepole: { c: [0.55, 0.75, 1.0], r: 3, k: 0.5, pulse: 1 },
  worklamp: { c: [1.0, 0.82, 0.5], r: 6, k: 0.95, flicker: 1 },
};
const AMBIENT_TINT = { jungle: { sky: [1.04, 1.0, 0.86], rock: [0.94, 1.0, 1.1] }, tech: { sky: [0.9, 1.0, 1.08], rock: [0.9, 1.0, 1.12] }, garden: { sky: [1.04, 0.98, 1.0], rock: [0.95, 0.92, 0.95] }, hq: { sky: [0.72, 0.82, 1.1], rock: [0.92, 0.9, 1.0] }, feed: { sky: [1.0, 0.88, 1.1], rock: [0.92, 0.86, 1.08] }, factory: { sky: [1.1, 0.92, 0.78], rock: [1.04, 0.96, 0.88] }, cloud: { sky: [0.96, 1.0, 1.08], rock: [0.92, 0.98, 1.08] } };
function buildLight(lv, theme) {
  const n = MW * MH;
  AR = new Float32Array(n); AG = new Float32Array(n); AB = new Float32Array(n); LR = new Float32Array(n); LG = new Float32Array(n); LB = new Float32Array(n);
  openCell = new Uint8Array(n);
  const tint = AMBIENT_TINT[lv.theme] || { sky: [1, 1, 1], rock: [1, 1, 1] };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x, c = map[y][x], sky = lv.ceil?.[y]?.[x] === "o" || lv.ceil?.[y]?.[x] === "l"; // "l": lit like daylight, under a roof
    openCell[i] = c === "." || DOOR_CHARS.has(c) ? 1 : 0;
    const a = !theme ? 1 : sky ? theme.light.sky : theme.light.rock, t = sky ? tint.sky : tint.rock;
    AR[i] = Math.min(1, a * t[0]); AG[i] = Math.min(1, a * t[1]); AB[i] = Math.min(1, a * t[2]); // only lamps and moving lights go past 1
    if (lv.floor?.[y]?.[x] === "c") { AR[i] += 0.05; AG[i] += 0.22; AB[i] += 0.3; } // coolant glows
  }
  const edge = [];
  for (let i = MW; i < MW * MH - MW; i++) if (!openCell[i] && (openCell[i - 1] || openCell[i + 1] || openCell[i - MW] || openCell[i + MW])) edge.push(i);
  wallEdge = Int32Array.from(edge);
  lamps = [];
  for (const t of things) {
    const L = t.kind === "decor" && LAMP_KIND[t.d]; if (!L) continue;
    const cells = [], w = [], R = L.r, x0 = Math.floor(t.x), y0 = Math.floor(t.y);
    for (let y = Math.max(0, y0 - 6); y <= Math.min(MH - 1, y0 + 6); y++) for (let x = Math.max(0, x0 - 6); x <= Math.min(MW - 1, x0 + 6); x++) {
      const d = Math.hypot(t.x - x - 0.5, t.y - y - 0.5);
      if (d >= R || !openCell[y * MW + x]) continue;
      if (d > 1 && !lineOfSight(t.x, t.y, x + 0.5, y + 0.5)) continue;
      cells.push(y * MW + x); w.push(L.k * (1 - d / R) ** 1.25);
    }
    const h = (x0 * 73 + y0 * 151) % 97;
    lamps.push({ cells: Int32Array.from(cells), w: Float32Array.from(w), c: L.c, flicker: L.flicker, pulse: L.pulse, broken: (t.d === "pylon" || t.d === "pylon_hq") && h % 6 === 0, phase: h });
  }
  // Doors (v14, owner: "why are there no doors in cave 1?"): a warm light spills on the floor each
  // side of every door so a doorway reads from across a room.
  for (let y0 = 0; y0 < MH; y0++) for (let x0 = 0; x0 < MW; x0++) {
    if (map[y0][x0] !== "d") continue;
    const cells = [], w = [];
    for (let y = Math.max(0, y0 - 3); y <= Math.min(MH - 1, y0 + 3); y++) for (let x = Math.max(0, x0 - 3); x <= Math.min(MW - 1, x0 + 3); x++) {
      const d = Math.hypot(x - x0, y - y0); if (d >= 3 || !openCell[y * MW + x]) continue;
      cells.push(y * MW + x); w.push(0.55 * (1 - d / 3) ** 1.2);
    }
    lamps.push({ cells: Int32Array.from(cells), w: Float32Array.from(w), c: [1.0, 0.78, 0.4], phase: x0 * 5 + y0 });
  }
  // Monke eyes glow onto the floor in front of them until they're shot.
  const eyeC = lv.theme === "jungle" || !lv.theme ? [0.45, 1.0, 0.45] : [1.0, 0.82, 0.3];
  for (let y0 = 0; y0 < MH; y0++) for (let x0 = 0; x0 < MW; x0++) {
    if (map[y0][x0] !== "O") continue;
    const cells = [], w = [];
    for (let y = Math.max(0, y0 - 4); y <= Math.min(MH - 1, y0 + 4); y++) for (let x = Math.max(0, x0 - 4); x <= Math.min(MW - 1, x0 + 4); x++) {
      const d = Math.hypot(x - x0, y - y0); if (d >= 4 || !openCell[y * MW + x]) continue;
      cells.push(y * MW + x); w.push(0.7 * (1 - d / 4) ** 1.25);
    }
    lamps.push({ cells: Int32Array.from(cells), w: Float32Array.from(w), c: eyeC, pulse: 1, phase: x0 * 7 + y0, eye: y0 * MW + x0 });
  }
}
function addLamp(cx, cy, R, r, g, b, k, los = true) {
  const x0 = Math.floor(cx), y0 = Math.floor(cy), ri = Math.ceil(R);
  for (let y = Math.max(0, y0 - ri); y <= Math.min(MH - 1, y0 + ri); y++) for (let x = Math.max(0, x0 - ri); x <= Math.min(MW - 1, x0 + ri); x++) {
    const i = y * MW + x; if (!openCell[i]) continue;
    const d = Math.hypot(cx - x - 0.5, cy - y - 0.5); if (d >= R) continue;
    if (los && d > 1.2 && !lineOfSight(cx, cy, x + 0.5, y + 0.5)) continue;
    const f = k * (1 - d / R) ** 1.4; LR[i] += r * f; LG[i] += g * f; LB[i] += b * f;
  }
}
function updateLight(now) {
  LR.set(AR); LG.set(AG); LB.set(AB);
  for (const L of lamps) {
    if (L.eye !== undefined && map[(L.eye / MW) | 0][L.eye % MW] !== "O") continue;
    let f = 1;
    if (L.flicker) f = 0.86 + 0.08 * Math.sin(now * 0.011 + L.phase) + 0.06 * Math.sin(now * 0.029 + L.phase * 3) + (Math.sin(now * 0.13 + L.phase * 7) > 0.97 ? -0.18 : 0);
    else if (L.pulse) f = 0.9 + 0.1 * Math.sin(now * 0.002 + L.phase);
    if (L.broken) { const t = (now / 90 + L.phase * 5) % 64; f *= t < 3 || (t > 8 && t < 10) ? 0.15 : 1; }
    const [r, g, b] = L.c;
    for (let k = 0; k < L.cells.length; k++) { const i = L.cells[k], v = L.w[k] * f; LR[i] += r * v; LG[i] += g * v; LB[i] += b * v; }
  }
  // A shot lights the cave around it; its light ramps up over its first 2 tiles so it doesn't flood the floor at your feet.
  for (const s of shots) if (s.c) addLamp(s.x, s.y, 2.6, s.c[0] / 255, s.c[1] / 255, s.c[2] / 255, 0.9 * Math.min(1, Math.hypot(s.x - player.x, s.y - player.y) / 2));
  // Impact flashes light the walls for a moment (bigger for the heavy shots).
  for (let i = bursts.length - 1; i >= 0; i--) { const b = bursts[i], a = (now - b.t) / 140; if (a >= 1 || a < 0) { bursts.splice(i, 1); continue; } addLamp(b.x, b.y, 2.2 * b.r, b.c[0] / 255, b.c[1] / 255, b.c[2] / 255, 1.3 * (1 - a)); }
  for (const s of spits) addLamp(s.x, s.y, 1.8, 0.3, 0.9, 0.35, 0.5, false);
  if (player.flash > 0 && WEAPON) { const c = ownFlash(now); addLamp(player.x + player.dx * 0.6, player.y + player.dy * 0.6, 3.6, c[0] / 255, c[1] / 255, c[2] / 255, 1.2 * player.flash / 0.06); }
  for (const t of things) {
    if (t.dieAt && simMs - t.dieAt < 260) addLamp(t.x, t.y, 2.4, 1, 0.55, 0.25, 0.9 * (1 - (simMs - t.dieAt) / 260));
    else if (t.kind === "badge") { const c = BADGES[t.b].c, k = 0.45 + 0.15 * Math.sin(now / 300); addLamp(t.x, t.y, 2.2, c[0] / 255, c[1] / 255, c[2] / 255, k); }
    else if (t.kind === "idol") addLamp(t.x, t.y, 1.8, 1, 0.82, 0.3, 0.35 + 0.1 * Math.sin(now / 350));
    else if (t.kind === "power") { const c = POWERUPS[t.pu].c; addLamp(t.x, t.y, 2.4, c[0] / 255, c[1] / 255, c[2] / 255, 0.55 + 0.25 * Math.sin(now / 200)); }
  }
  // walls take the light of the open cells next to them, so blending at a wall face doesn't go dark
  // (only the walls that touch an open cell, listed once per cave: no per-frame arrays)
  for (let e = 0; e < wallEdge.length; e++) {
    const i = wallEdge[e];
    let r = 0, g = 0, b = 0, c = 0;
    if (openCell[i - 1]) { r += LR[i - 1]; g += LG[i - 1]; b += LB[i - 1]; c++; }
    if (openCell[i + 1]) { r += LR[i + 1]; g += LG[i + 1]; b += LB[i + 1]; c++; }
    if (openCell[i - MW]) { r += LR[i - MW]; g += LG[i - MW]; b += LB[i - MW]; c++; }
    if (openCell[i + MW]) { r += LR[i + MW]; g += LG[i + MW]; b += LB[i + MW]; c++; }
    LR[i] = r / c; LG[i] = g / c; LB[i] = b / c;
  }
}
// Light at a world point, blended between the four nearest cell centres; times f (fog / side).
let lr = 1, lg = 1, lb = 1;
function lightAt(wx, wy, f) {
  const gx = wx - 0.5, gy = wy - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
  if (ix < 0 || iy < 0 || ix >= MW - 1 || iy >= MH - 1) { lr = lg = lb = f; return; }
  const i = iy * MW + ix, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
  lr = (LR[i] * a + LR[i + 1] * b + LR[i + MW] * c + LR[i + MW + 1] * d) * f;
  lg = (LG[i] * a + LG[i + 1] * b + LG[i + MW] * c + LG[i + MW + 1] * d) * f;
  lb = (LB[i] * a + LB[i + 1] * b + LB[i + MW] * c + LB[i + MW + 1] * d) * f;
}
// A far floor/ceiling sliver (1–2 rows) just takes its cell's own light: same look, a quarter of the reads.
function cellLight(wx, wy, f) {
  const ix = wx | 0, iy = wy | 0;
  if (ix < 0 || iy < 0 || ix >= MW || iy >= MH) { lr = lg = lb = f; return; }
  const i = iy * MW + ix; lr = LR[i] * f; lg = LG[i] * f; lb = LB[i] * f;
}
const LMAX = 1.6, LSPAN = 8;
const shade3 = (c, r, g, b) => ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * Math.min(LMAX, b)) << 16 | Math.min(255, ((c >>> 8) & 255) * Math.min(LMAX, g)) << 8 | Math.min(255, (c & 255) * Math.min(LMAX, r))) >>> 0;
let baseFloor = FLOOR, baseCeil = CEIL;

// ── Sprites from character maps ──
// Sprite smoothing (2026-12-03): every sprite is scaled up 4× once at load with a pixel-art
// filter (Scale2x, twice), which rounds the stair-steps on diagonals and curves but keeps the
// palette and the outlines. Drawing samples by w/h, so nothing else needs to know.
// keepDots: a pixel with no same-colour neighbour (a pupil, a rivet) stays whole instead of being eaten.
function scale2x({ w, h, data }, keepDots = false) {
  const W2 = w * 2, out = new Uint32Array(W2 * h * 2), at = (x, y) => data[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const P = data[y * w + x], A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
    let p1 = P, p2 = P, p3 = P, p4 = P;
    if (A !== D && C !== B && !(keepDots && P !== A && P !== B && P !== C && P !== D)) { if (C === A) p1 = A; if (A === B) p2 = B; if (C === D) p3 = C; if (D === B) p4 = D; }
    const o = y * 2 * W2 + x * 2;
    out[o] = p1; out[o + 1] = p2; out[o + W2] = p3; out[o + W2 + 1] = p4;
  }
  return { w: W2, h: h * 2, data: out };
}
const smoothSprite = (spr) => ({ ...spr, ...scale2x(scale2x(spr, true)) });
function makeSprite(rows, pal) {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const data = new Uint32Array(w * h);
  rows.forEach((r, y) => { for (let x = 0; x < w; x++) { const c = pal[r[x]]; data[y * w + x] = c ? rgb(...c) : 0; } });
  return smoothSprite({ w, h, data });
}
const PAL = {
  k: [16, 14, 20], g: [46, 160, 80], G: [28, 104, 52], s: [240, 200, 160], r: [255, 40, 60], y: [255, 210, 63], Y: [196, 150, 30],
  w: [245, 245, 250], p: [120, 60, 170], P: [80, 36, 120], o: [240, 120, 40], R: [200, 40, 50], b: [110, 70, 40],
};
// Jeet: hoodie, red eyes, clutching the bag it's about to dump.
const JEET = [
  [
    "................", ".....kkkkkk.....", "....kggggggk....", "...kggGGGGggk...", "...kgGssssGgk...", "...kgsrsssrsk...",
    "...kgsssssssk...", "....kgsskssgk...", "...kkggggggkk...", "..kgggggggggyyk.", "..kgkgggggkgyYyk", "..kgkgggggkkyyk.",
    "....kggkggk.kk..", "....kggkggk.....", "....kkk.kkk.....", "................",
  ],
  [
    "................", ".....kkkkkk.....", "....kggggggk....", "...kggGGGGggk...", "...kgGssssGgk...", "...kgsrsssrsk...",
    "...kgsssssssk...", "....kgsskssgk...", "...kkggggggkk...", "..kgggggggggyyk.", "..kgkgggggkgyYyk", "..kgkgggggkkyyk.",
    "....kggkkggk.kk.", "...kggk..kggk...", "...kkk....kkk...", "................",
  ],
];
// Rug goblin: carries off the floor. Touching it costs you bananas.
const GOBLIN = [
  [
    "................", "..oRoRoRoRoRoR..", "..RoRoRoRoRoRo..", "..kkkkkkkkkkkk..", ".....kpppppk....", "....kpPpppPpk...",
    "....kpwkppwkp...", "....kppppppppk..", ".....kpprrppk...", "......kppppk....", "....kkpppppkk...", "...kp.kppppk.pk.",
    "......kpppk.....", ".....kpk.kpk....", ".....kk...kk....", "................",
  ],
  [
    "................", "..RoRoRoRoRoRo..", "..oRoRoRoRoRoR..", "..kkkkkkkkkkkk..", ".....kpppppk....", "....kpPpppPpk...",
    "....kpwkppwkp...", "....kppppppppk..", ".....kpprrppk...", "......kppppk....", "....kkpppppkk...", "....kp.kpk.pk...",
    "......kpppk.....", "......kpkpk.....", "......kk.kk.....", "................",
  ],
];
// The bear: big, slow, then it rushes you.
const BEAR = [
  "..kk........kk..", ".kbbk......kbbk.", ".kbbbkkkkkkbbbk.", "..kbbbbbbbbbbk..", ".kbbbbbbbbbbbbk.", ".kbbrrbbbbrrbbk.",
  ".kbbbbbbbbbbbbk.", ".kbbbbkkkkbbbbk.", "..kbbbkwwkbbbk..", "..kbbbbkkbbbbk..", ".kbbbbbbbbbbbbk.", "kbbbbbRRRRbbbbbk",
  "kbbkbbbRRbbbkbbk", "kbbkbbbbbbbbkbbk", ".kk.kbbkkbbk.kk.", "....kkk..kkk....",
];
// The Banana Phone: the back of a sleek phone with a banana where the logo
// goes, a two-lens camera bump, cable arms and little legs. First it wears a
// case; shoot the case off and it fights faster.
const PHONE = (legs) => [
  "................", "....kkkkkkkk....", "...kwwwwwwwwk...", "...kwkkkwwwwk...", "...kwkLkwwwwk...", "...kwkLkwwwwk...",
  ".c.kwkkkwwwwk.c.", ".ckkwwwwyywwkkc.", "..ckwwwwyyywkc..", "...kwwwyyyywk...", "...kwwyyyywwk...", "...kwwwyywwwk...",
  "...kwwwwwwwwk...", "....kkkkkkkk....", legs ? "....kg....kg...." : ".....kg..kg.....", legs ? "....kk....kk...." : ".....kk..kk.....",
];
const PHONE_PAL = { ...PAL, w: [214, 220, 230], L: [60, 70, 90], c: [235, 235, 240], g: [140, 146, 158], y: [255, 210, 63] };
const CASE_PAL = { ...PHONE_PAL, w: [46, 60, 92], y: [255, 210, 63] };
const SLIME = makeSprite(["................", "................", ".....kkkk.......", "....kGGGGk......", "...kGgggGGk.....", "...kGgwgggk.....",
  "...kGggggGk.....", "....kGGGGk......", ".....kkkk.......", "................", "................", "................",
  "................", "................", "................", "................"], { ...PAL, G: [80, 200, 60], g: [125, 255, 80] });
// Power-ups (v16): a bolt (Banana Rush), a diamond (Diamond Hands), a fist (Ape Strength), a moon (Moon Vision).
const PU_PAL = { k: [20, 16, 24], y: [255, 214, 70], Y: [214, 150, 20], c: [140, 225, 255], C: [60, 140, 210], w: [245, 250, 255], b: [150, 96, 60], B: [100, 60, 36], r: [230, 60, 50], p: [205, 160, 255], P: [130, 80, 200] };
const PU_ROWS = {
  rush: ["................", "........kkkkk...", ".......kyyyyk...", "......kyyyyk....", ".....kyyyyk.....", "....kyyyYkkkk...", "...kyyyyyyyyk...", "...kkkkyyyYk....",
    "......kyyYk.....", ".....kyyYk......", "....kyYk........", "....kyk.........", "...kyk..........", "...kk...........", "................", "................"],
  shield: ["................", "................", "....kkkkkkkk....", "...kwcccccCCk...", "..kwwcccccCCCk..", ".kkkkkkkkkkkkkk.", ".kwcccccccccCCk.", "..kwccccccccCk..",
    "...kwcccccccCk..", "....kwccccCk....", ".....kwccCk.....", "......kcCk......", ".......kk.......", "................", "................", "................"],
  strength: ["................", "................", "....kkkkkkkk....", "...kbbkbbkbbk...", "...kbbkbbkbbkk..", "...kbbkbbkbbkbk.", "...kkkkkkkkkbbk.", "...kbbbbbbbbbbk.",
    "...kbbbbbbbbbBk.", "...kBbbbbbbbBBk.", "....kBBBBBBBBk..", ".....kkkkkkkk...", ".....krrrrrrk...", ".....kkkkkkkk...", "................", "................"],
  vision: ["................", ".....kkkk.......", "...kkppppk......", "..kpppPkk.......", "..kppPk.........", ".kppPk..........", ".kppPk..........", ".kppPk..........",
    ".kppPk......kk..", "..kppPk...kkpk..", "..kpppPkkkpppk..", "...kkppppppkk...", ".....kkkkkk.....", "................", "................", "................"],
};
const SPR = {
  ...Object.fromEntries(Object.entries(PU_ROWS).map(([k, rows]) => ["pu_" + k, makeSprite(rows, PU_PAL)])),
  phone: [makeSprite(PHONE(0), PHONE_PAL), makeSprite(PHONE(1), PHONE_PAL)],
  phoneCase: [makeSprite(PHONE(0), CASE_PAL), makeSprite(PHONE(1), CASE_PAL)],
  bear: [makeSprite(BEAR, PAL), makeSprite(BEAR, PAL)],
  jeet: JEET.map((r) => makeSprite(r, PAL)),
  cookie: FOE_ROWS.cookie.map((r) => makeSprite(r, FOE_PAL)),
  bat: FOE_ROWS.bat.map((r) => makeSprite(r, FOE_PAL)),
  ad: [makeSprite(FOE_ROWS.ad[0], FOE_PAL), makeSprite(FOE_ROWS.ad[1], AD_PAL2)],
  keeper: FOE_ROWS.keeper.map((r) => makeSprite(r, FOE_PAL)),
  keeperBack: FOE_ROWS.keeperBack.map((r) => makeSprite(r, FOE_PAL)),
  eye: FOE_ROWS.eye.map((r) => makeSprite(r, FOE_PAL)),
  video: FOE_ROWS.video.map((r) => makeSprite(r, FOE_PAL)),
  hub: FOE_ROWS.hub.map((r) => makeSprite(r, FOE_PAL)),
  heart: FOE_ROWS.heart.map((r) => makeSprite(r, FOE_PAL)),
  heartLit: FOE_ROWS.heart.map((r) => makeSprite(r, HEART_LIT)),
  play: makeSprite(PLAY_SHOT, FOE_PAL),
  xshot: makeSprite(XSHOT, FOE_PAL),
  ...Object.fromEntries(Object.entries(DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, DECOR_PAL)])),
  ...Object.fromEntries(Object.entries(TECH_DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, TECH_DECOR_PAL)])),
  ...Object.fromEntries(Object.entries(GARDEN_DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, GARDEN_DECOR_PAL)])),
  ...Object.fromEntries(Object.entries(HQ_DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, HQ_DECOR_PAL)])),
  ...Object.fromEntries(Object.entries(FEED_DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, FEED_DECOR_PAL)])),
  ...Object.fromEntries(Object.entries(FACTORY_DECOR_ROWS).map(([k, rows]) => [k, makeSprite(rows, FACTORY_DECOR_PAL)])),
  // Ammo: a Seeker battery (small) and a Seeker phone (big pack). Health: small kit, big kit.
  crown: makeSprite(["........", "k..kk..k", "yk.yy.ky", "yykyykyy", "yyyyyyyy", "yyyyyyyy", "kkkkkkkk", "........"], PAL),
  ammo: makeSprite([
    "................", "................", "................", "................", "................", "......kkkk......",
    ".....kggggk.....", ".....kgwwgk.....", ".....kggggk.....", ".....kgGGgk.....", ".....kgGGgk.....", ".....kgGGgk.....",
    ".....kkkkkk.....", "................", "................", "................",
  ], { ...PAL, g: [60, 220, 170], G: [30, 140, 110] }),
  ammoBig: makeSprite([
    "................", "................", "................", ".....kkkkkk.....", "....kSSSSSSk....", "....kSccccSk....",
    "....kScwwcSk....", "....kSccccSk....", "....kScwwcSk....", "....kSccccSk....", "....kSccccSk....", "....kSccccSk....",
    "....kSSkkSSk....", ".....kkkkkk.....", "................", "................",
  ], { ...PAL, S: [40, 44, 56], c: [60, 220, 170] }),
  healthBig: makeSprite([
    "................", "................", "................", "....kkkkkkkk....", "...kwwwwwwwwk...", "...kwwwrrwwwk...",
    "...kwwwrrwwwk...", "...kwrrrrrrwk...", "...kwrrrrrrwk...", "...kwwwrrwwwk...", "...kwwwrrwwwk...", "...kwwwwwwwwk...",
    "....kkkkkkkk....", "................", "................", "................",
  ], PAL),
  // A lanyard ID badge in its colour.
  badge: Object.fromEntries(Object.entries(BADGES).map(([k, v]) => [k, makeSprite([
    "................", "......kkkk......", ".....k....k.....", "....k......k....", "....k......k....", "...kkkkkkkkkk...",
    "...kxxxxxxxxk...", "...kxwwwwwwxk...", "...kxwkkkkwxk...", "...kxwwwwwwxk...", "...kxxxxxxxxk...", "...kxwwxxwwxk...",
    "...kxxxxxxxxk...", "...kkkkkkkkkk...", "................", "................",
  ], { ...PAL, x: v.c })])),
  beam: makeSprite(BEAM, FOE_PAL),
  goblin: GOBLIN.map((r) => makeSprite(r, PAL)),
  banana: makeSprite([
    "................", "............k...", "...........kbk..", "..........kbbk..", ".........kyyyYk.", ".........kyyYYk.", "........kyyyYk..", ".......kyyyYYk..", "......kyyyyYYk..", "....kkyyyyYYk...", "...kyyyyyYYk....", "..kbyyyYYYk.....", "..kbYYYYkk......", "...kkkkk........", "................", "................",
  ], PAL),
  health: makeSprite([
    "................", "................", "................", "................", "................", "......kkkk......",
    ".....kwwwwk.....", "....kwwrrwwk....", "....kwrrrrwk....", "....kwwrrwwk....", "....kwwwwwwk....", ".....kkkkkk.....",
    "................", "................", "................", "................",
  ], PAL),
};

// The held weapon comes from the player's monke (caves-weapons.js), set at start.
// GUN keeps the weapon's own pixel grid (muzzle and glow spots are in it); GUN_HD is the smoothed copy that gets drawn.
let WEAPON = null, GUN = null, GUN_HD = null, SHOT = null, GFX = gunFx(null), SST = shotStyle("bolt");
let equipN = 0;
const GUN_LOOK_TYPES = ["pistol", "rifle", "cannon", "staff", "tube", "blade"];
/** A bought gun shape replaces how the monke's own gun looks; damage, fire rate and the shot stay the monke's (cosmetic only). */
const lookWeapon = (w) => (T3skin.gun && w.held?.t !== T3skin.gun ? { ...w, held: { ...w.held, t: T3skin.gun } } : w);
function equip(n) {
  equipN = n;
  WEAPON = lookWeapon(weaponFor(n)); GUN = heldSprite(WEAPON); GUN_HD = smoothSprite(GUN); GFX = gunFx(WEAPON); SST = shotStyle(WEAPON.shot.shape);
  SHOT = shotMask(WEAPON.shot.shape);
}

// ── Levels ── map letters are listed in scripts/caves/build-levels.py.
// Speed-run board (worker caves.ts) only takes runs from this level set. Change a level →
// bump CAVES_VERSION (caves-sim.js) and CAVES_VERSION/MIN_MS in worker-actions/src/caves.ts together.
// Levels: caves-levels.js (built by scripts/caves/build-levels.py).
let levelIx = 0;
// Ammo: one shared type for every weapon (Seeker batteries +10, Seeker phones +40).
let seen = new Uint8Array(1); // map cells the player has seen (automap)

// Daily Cave (2026-12-05): the day's arena while playing it, else null (caves-daily.js).
// The Daily Cave is off (owner 2026-12-19: focus on the game, not daily caves). Flip to bring the button back.
const DAILY_ON = false;
let daily = null, dailyShare = "", dailyTop = null;
// HARD mode (v17): a switch on the cave menu for caves you've beaten. Off for the daily, the demo and Royale.
// A HARD clear is posted as cave 100 + N (worker caves.ts): its own board, double bananas, and all ten earn the Crown finish.
let hardOn = /[?&]debug\b/.test(location.search) && /[?&]hard\b/.test(location.search); // ?debug=1&hard: play-tests
const hardRun = () => hardOn && !daily && !DEMO && !ROYALE;
const currentLevel = () => (ROYALE ? ARENAS[0] : daily ?? LEVELS[levelIx]);
function loadLevel(keepStats = false) {
  splats.length = 0;
  pendTurn = 0;
  const lv = currentLevel(), theme = THEMES[lv.theme] || null;
  Object.assign(TEXTURES, JUNGLE_WALLS, theme ? theme.walls : ROCK);
  baseFloor = theme ? theme.floor : FLOOR; baseCeil = theme ? theme.ceil : CEIL;
  wallFrames = { ...(theme ? theme.frames : {}) };
  const eyeGlow = lv.theme === "jungle" || !lv.theme ? [120, 255, 120] : [255, 210, 63];
  TEXTURES.U = TEXTURES["#"];
  eyes = {};
  for (const base of new Set(["#", ...(lv.looks || []).map((l) => l[2])])) if (TEXTURES[base]) eyes[base] = [eyeTex(TEXTURES[base], eyeGlow, 1), eyeTex(TEXTURES[base], eyeGlow, 0.62), eyeTex(TEXTURES[base], [60, 60, 60], 1)];
  looks = new Map((lv.looks || []).map(([x, y, ch]) => [y * (lv.rows[0]?.length || 0) + x, ch]));
  simLoad(lv, daily ? 3 : levelIx, { keepStats, royale: ROYALE, hard: hardRun() }); // the daily hits like cave 4
  seen = new Uint8Array(MW * MH);
  // Per-cell floor/ceiling textures; light is buildLight (sky clearings bright, tunnels dim, lamps).
  floorAt = new Array(MW * MH); ceilAt = new Array(MW * MH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x, fc = lv.floor?.[y]?.[x], cc = lv.ceil?.[y]?.[x];
    floorAt[i] = FLOORS[fc] || baseFloor; ceilAt[i] = cc === "o" ? (theme ? theme.lit : SKY) : baseCeil; // "l" keeps the ceiling
  }
  pano = PANOS[lv.theme] ? (panoCache[lv.theme] ??= PANOS[lv.theme]()) : null;
  roofH = new Float32Array(MW * MH); skyCell = new Uint8Array(MW * MH); blockH = new Float32Array(MW * MH); isBlock = new Uint8Array(MW * MH);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const i = y * MW + x, rc = lv.roof?.[y]?.[x];
    roofH[i] = rc >= "2" && rc <= "9" ? rc.charCodeAt(0) - 48 : 1;
    const bh = BLOCK_H[lv.rows[y][x]];
    if (bh && roofH[i] > 1) { blockH[i] = (fh[i] || 0) + bh; isBlock[i] = 1; floorAt[i] = TEXTURES[lv.rows[y][x]]; }
    skyCell[i] = pano && lv.ceil?.[y]?.[x] === "o" ? 1 : 0;
  }
  buildLight(lv, theme);
  toonStale = true;
}
// What the secrets you missed look like (v14): a hint for next time, never where they are.
function missedSecrets() {
  const jungle = currentLevel().theme === "jungle", kinds = new Map();
  const add = (k) => kinds.set(k, (kinds.get(k) || 0) + 1);
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const c = map[y][x];
    if (c === "O") add("a monke eye to shoot");
    else if (c === "S") {
      const l = looks.get(y * MW + x);
      add(jungle && l === "W" ? "something behind falling water" : jungle && l === "V" ? "a vine curtain to walk through" : "a wall glowing at its foot");
    }
  }
  if (!kinds.size) return secrets ? `<div class="tag">ALL SECRETS FOUND</div>` : "";
  return `<div class="dim">Missed: ${[...kinds].map(([k, n]) => (n > 1 ? `${n}× ` : "") + k).join(" · ")}</div>`;
}
// ── Input ──
const keys = new Set();
const touch = { mx: 0, my: 0, turn: 0, fire: false };
const isTouch = matchMedia("(pointer: coarse)").matches;
if (!isTouch) document.body.classList.add("desktop");
// Controller mode (2026-12-28, PlaySolana PSG1: a touch screen with built-in controls). Once a
// controller is used the touch stick/FIRE hide and prompts say "Press A"; a touch brings them back.
// Presentation only: isTouch still decides auto-fire, aim assist and render scale, so runs and
// replays are unchanged.
let padMode = false;
const tapWord = (lower) => padMode ? (lower ? "press A" : "Press A") : isTouch ? (lower ? "tap FIRE" : "Tap FIRE") : "Space";
function syncHelp() {
  document.getElementById("help").textContent = padMode ? "Left stick: move · right stick: turn · A or R: fire · Start: pause · Select: map"
    : isTouch ? "Left thumb anywhere: move · drag right side or FIRE: turn · hold FIRE to shoot · MAP" : "WASD move · mouse / ← → turn · click or space: fire · M map · F full screen · click to lock the mouse · or use a controller";
}
syncHelp();
function setPadMode(on) {
  if (on === padMode) return;
  padMode = on;
  document.body.classList.toggle("pad", on);
  syncHelp();
  // The "Portrait or Landscape?" card only takes taps; a controller player (the PSG1's screen
  // doesn't rotate) gets it out of the way without a choice being saved.
  if (on) document.querySelector(".landpick")?.remove();
  // A card already on screen keeps its words: swap the prompt in place.
  const from = on ? /\b([Tt])ap FIRE\b/g : /\b([Pp])ress A\b/g;
  const walk = document.createTreeWalker(msg, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) n.nodeValue = n.nodeValue.replace(from, (_, c) => on ? (c === "T" ? "Press A" : "press A") : (c === "P" ? "Tap FIRE" : "tap FIRE"));
  fit();
}
// Back to touch / keyboard prompts on a touch, a key or a mouse click (the PSG1's controls send no
// key events, so they can't flip it back by accident).
addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.pointerType === "mouse") setPadMode(false); }, { capture: true });
addEventListener("keydown", () => setPadMode(false), { capture: true });
addEventListener("keydown", (e) => { keys.add(e.code); if (e.code === "Space") e.preventDefault(); unlockAudio(); });
addEventListener("keyup", (e) => keys.delete(e.code));
view.addEventListener("click", () => { unlockAudio(); if (!isTouch && document.pointerLockElement !== view) view.requestPointerLock?.(); });
addEventListener("mousemove", (e) => { if (document.pointerLockElement === view) pendTurn += e.movementX * 0.0035; });
addEventListener("mousedown", (e) => { if (document.pointerLockElement === view && e.button === 0) touch.fire = true; });

// Gamepads (any controller the browser maps to the standard layout: Xbox, PlayStation,
// Switch Pro, 8BitDo, Apple TV-style MFi pads on a Mac/iPhone). Left stick or D-pad up/
// down moves, left stick sideways strafes, right stick or D-pad left/right turns,
// A / RT / RB fires, Start pauses (A or Start starts a cave), Back/Select shows the map.
const gpad = { mx: 0, my: 0, turn: 0, fire: false, tap: false, gp: null };
const padHeld = new Set();
const PAD_DEAD = 0.18;
const padAxis = (v = 0) => (Math.abs(v) < PAD_DEAD ? 0 : (v - Math.sign(v) * PAD_DEAD) / (1 - PAD_DEAD));
function pollPad() {
  const gp = Array.from(navigator.getGamepads?.() ?? []).find((g) => g && g.connected) ?? null;
  gpad.gp = gp;
  if (!gp) { gpad.mx = gpad.my = gpad.turn = 0; gpad.fire = false; padHeld.clear(); return; }
  const b = (i) => !!gp.buttons[i]?.pressed;
  const pressed = (i) => b(i) && !padHeld.has(i);
  if (gp.buttons.some((x) => x.pressed) || gp.axes.some((v) => Math.abs(v) > 0.5)) setPadMode(true);
  gpad.mx = padAxis(gp.axes[0]);
  gpad.my = padAxis(gp.axes[1]) + (b(13) ? 1 : 0) - (b(12) ? 1 : 0);
  gpad.turn = padAxis(gp.axes[2]) + (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
  gpad.fire = b(0) || b(7) || b(5);
  if (pressed(9)) { if (state === "play") setPaused(!paused); else gpad.tap = true; }
  if (pressed(0)) { if (paused) setPaused(false); else if (state !== "play") gpad.tap = true; }
  if (pressed(8) && state === "play") showMap = !showMap;
  if (gpad.fire || gpad.tap) unlockAudio();
  padHeld.clear();
  gp.buttons.forEach((x, i) => { if (x.pressed) padHeld.add(i); });
}
function rumble(ms, strength) {
  try { gpad.gp?.vibrationActuator?.playEffect("dual-rumble", { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }); } catch { /* no rumble */ }
}
addEventListener("gamepadconnected", () => { if (state === "play") { say("Controller connected"); setTimeout(() => { if (state === "play") say(""); }, 1400); } });
addEventListener("mouseup", () => { if (!isTouch) touch.fire = false; });

// ── Phone controls (2026-11-24 rework, owner: "touch aiming and turning is tough") ──
// Input-side only: the game still gets the same [forward, strafe, turn] per tick, so
// replays and the rules are untouched.
// Move: a floating stick. Put the left thumb down anywhere on the left half and the
// stick centres under it (no hunting for a fixed circle); a small dead zone stops a
// resting thumb creeping, and it springs home when the thumb lifts.
// 2026-12-13 (owner, Seeker: "not responding very well unless your thumb stays in the joystick
// circle"): past the rim the base now follows the thumb (the mobile-shooter "floating" stick), so
// the stick stays at full tilt toward the thumb and reversing never has to travel back across a
// stretched gap. Dead zone 14% → 8%. Still input-side only: replays and rules are untouched.
const pad = document.getElementById("pad"), knob = document.getElementById("knob"), moveZone = document.getElementById("movezone");
const STICK_DEAD = 0.08;
let padId = null, padCx = 0, padCy = 0;
function startPad(e, float) {
  padId = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); unlockAudio();
  const r = pad.getBoundingClientRect();
  if (float) {
    const R = r.width / 2;
    const x = Math.max(R + 6, Math.min(innerWidth / 2 - R, e.clientX)), y = Math.max(R + 60, Math.min(innerHeight - R - 6, e.clientY));
    pad.style.left = `${x - R}px`; pad.style.top = `${y - R}px`; pad.style.bottom = "auto"; pad.classList.add("live");
    padCx = x; padCy = y;
  } else { padCx = r.left + r.width / 2; padCy = r.top + r.height / 2; }
  movePad(e);
}
for (const [el, float] of [[pad, false], [moveZone, true]]) {
  el.addEventListener("pointerdown", (e) => { if (padId === null) startPad(e, float); });
  el.addEventListener("pointermove", (e) => { if (e.pointerId === padId) movePad(e); });
  el.addEventListener("pointerup", (e) => { if (e.pointerId === padId) endPad(); });
  el.addEventListener("pointercancel", (e) => { if (e.pointerId === padId) endPad(); });
}
function endPad() { padId = null; touch.mx = touch.my = 0; knob.style.transform = ""; pad.style.left = pad.style.top = pad.style.bottom = ""; pad.classList.remove("live"); }
function movePad(e) {
  const R = pad.offsetWidth / 2;
  let x = e.clientX - padCx, y = e.clientY - padCy;
  const m = Math.hypot(x, y);
  if (m > R) {
    x *= R / m; y *= R / m;
    // Drag the base along behind the thumb (kept on screen), so the thumb sits on the rim.
    padCx = Math.max(R, Math.min(innerWidth - R, e.clientX - x)); padCy = Math.max(R, Math.min(innerHeight - R, e.clientY - y));
    pad.style.left = `${padCx - R}px`; pad.style.top = `${padCy - R}px`; pad.style.bottom = "auto"; pad.classList.add("live");
  }
  knob.style.transform = `translate(${x}px, ${y}px)`;
  const n = Math.min(1, m / R), k = n < STICK_DEAD ? 0 : (n - STICK_DEAD) / (1 - STICK_DEAD) / (n || 1);
  touch.mx = (x / R) * k; touch.my = (y / R) * k;
}
// Turn: drag on the right half OR on FIRE itself (so the right thumb can shoot and aim
// at once). Slow drags are fine aim; fast flicks turn further (an acceleration curve,
// like mobile shooters), so a small careful drag no longer overshoots and a quick
// swipe can still spin round. Slower while the crosshair is on an enemy (aim assist).
const TURN_BASE = 0.0052, TURN_ACCEL = 1.4, TURN_MAXK = 2.4; // rad/px, extra per px/ms, cap
const drags = new Map(); // pointerId → { x, t }
function startDrag(e) { drags.set(e.pointerId, { x: e.clientX, t: e.timeStamp }); }
function dragTurn(e) {
  const d = drags.get(e.pointerId); if (!d) return;
  const dx = e.clientX - d.x, ms = Math.max(4, e.timeStamp - d.t);
  d.x = e.clientX; d.t = e.timeStamp;
  if (!dx) return;
  const speed = Math.abs(dx) / ms, k = Math.min(TURN_MAXK, 1 + Math.max(0, speed - 0.25) * TURN_ACCEL);
  const sticky = settings.assist && assistTarget(0.07, 14) ? 0.55 : 1;
  pendTurn += dx * TURN_BASE * k * settings.sens * sticky;
}
const turnEl = document.getElementById("turn");
let turnId = null;
turnEl.addEventListener("pointerdown", (e) => { turnId = e.pointerId; turnEl.setPointerCapture(e.pointerId); startDrag(e); });
turnEl.addEventListener("pointermove", (e) => { if (e.pointerId === turnId) dragTurn(e); });
const endTurn = (e) => { drags.delete(e.pointerId); if (e.pointerId === turnId) turnId = null; };
turnEl.addEventListener("pointerup", endTurn); turnEl.addEventListener("pointercancel", endTurn);
const fireEl = document.getElementById("fire");
let fireId = null;
fireEl.addEventListener("pointerdown", (e) => { e.stopPropagation(); fireId = e.pointerId; fireEl.setPointerCapture(e.pointerId); startDrag(e); touch.fire = true; fireEl.classList.add("down"); unlockAudio(); });
fireEl.addEventListener("pointermove", (e) => { if (e.pointerId === fireId) dragTurn(e); });
const endFire = (e) => { drags.delete(e.pointerId); if (e.pointerId === fireId) { fireId = null; touch.fire = false; fireEl.classList.remove("down"); } };
fireEl.addEventListener("pointerup", endFire); fireEl.addEventListener("pointercancel", endFire);


// ── Sound: tiny synth, no files ──
let audio = null;
// Per-device conveniences (sound, best times). Storage can be blocked; the game works without it.
const store = { get(k) { try { return localStorage.getItem(`caves:${k}`); } catch { return null; } }, set(k, v) { try { localStorage.setItem(`caves:${k}`, v); } catch { /* blocked */ } } };
let muted = store.get("muted") === "1";
// Phone aiming settings (pause menu), kept on this device.
const settings = {
  sens: Math.max(0.4, Math.min(2.2, parseFloat(store.get("sens") || "1") || 1)),
  assist: store.get("assist") !== "0",
  // Auto-fire (2026-12-05, phones only, on by default): shoots while a foe sits in the crosshair,
  // so one thumb moves and the other turns. Decided here in the input, so replays carry it as fire.
  // Only once the clock runs (your first move), so it never starts the clock for you.
  autofire: store.get("autofire") !== "0",
  // New key: tilt starts off for everyone (the first version was on and too much).
  // Jungle Royale starts with tilt on (owner 2026-11-14: thumbs alone can't keep up there);
  // turning it off in the pause menu stores "0", which wins everywhere.
  tilt: ROYALE ? store.get("tilt2") !== "0" : store.get("tilt2") === "1",
  // Head bob, recoil kick, landing dip and hit shake (off for anyone who gets motion sick).
  motion: store.get("motion") !== "0",
  // Sharp graphics (2026-12-03): draw at up to 2× and step down on a slow phone (hdWatch). Off = the classic picture.
  sharp: store.get("sharp") !== "0",
  // Music (2026-12-11, on by default): a loop per cave theme (caves-music.js). "Sound: off" mutes it too.
  music: store.get("music") !== "0",
  // Graphics chip (2026-12-11, beta, off by default): floors, ceilings, walls and sky drawn by the GPU
  // (caves-gl.js). ?gl=1 / ?gl=0 overrides it for one visit.
  // Cartoon 3D (2026-12-18, owner: default on). Cave 1 first; the other caves stay Classic until they are built (toonOn).
  toon: new URLSearchParams(location.search).get("toon") === "1" || (new URLSearchParams(location.search).get("toon") !== "0" && store.get("toon") !== "0"),
  gpu: new URLSearchParams(location.search).get("gl") === "1" || (new URLSearchParams(location.search).get("gl") !== "0" && store.get("gpu") === "1"),
};
// A computer gets a 3× step (960×600) for a big window or full screen (fit() caps a small one at 2×).
const HD_STEPS = isTouch ? [2, 1.5, 1] : [3, 2, 1.5, 1], HD_KEY = isTouch ? "hd" : "hdD";
let hdIx = Math.min(HD_STEPS.length - 1, Math.max(0, parseInt(store.get(HD_KEY) || "0", 10) || 0));
SC = settings.sharp ? HD_STEPS[hdIx] : 1;
function unlockAudio() { if (!audio) try { audio = new AudioContext(); } catch { /* no audio */ } }
function blip(freq, dur, type = "square", vol = 0.08, slide = 0) {
  if (!audio || muted) return;
  const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
// Grunts (2026-12-11): a short voiced "uh / oof / ngh" made from a buzzing tone through two vowel
// filters plus a breath of noise. Pitch is set per monke (facePitch, in setFace), so every monke sounds
// a bit different. One at a time: a small hit never cuts off a big one.
let noiseBuf = null, gruntUntil = 0, facePitch = 1;
const VOWELS = [[640, 1150], [480, 900], [720, 1240], [560, 1000]];
function grunt(kind) {
  if (!audio || muted) return;
  const t = audio.currentTime, big = kind === "big", die = kind === "die";
  if (!die && !big && t < gruntUntil) return;
  const dur = die ? 0.75 : big ? 0.34 : 0.2;
  gruntUntil = t + dur * 0.8;
  const f0 = (die ? 92 : big ? 112 : 128) * facePitch * (0.94 + Math.random() * 0.12);
  const vox = audio.createOscillator(); vox.type = "sawtooth";
  vox.frequency.setValueAtTime(f0 * (die ? 1.25 : 1.18), t); vox.frequency.exponentialRampToValueAtTime(f0 * (die ? 0.62 : 0.82), t + dur);
  const [a, b] = VOWELS[(Math.random() * VOWELS.length) | 0];
  const f1 = audio.createBiquadFilter(), f2 = audio.createBiquadFilter();
  f1.type = f2.type = "bandpass"; f1.frequency.value = a; f2.frequency.value = b; f1.Q.value = 7; f2.Q.value = 9;
  const g = audio.createGain(), vol = die ? 0.5 : big ? 0.45 : 0.32;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.018); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  vox.connect(f1).connect(g); vox.connect(f2).connect(g); g.connect(audio.destination);
  vox.start(t); vox.stop(t + dur + 0.02);
  if (!noiseBuf) { noiseBuf = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.4), audio.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const ns = audio.createBufferSource(), hp = audio.createBiquadFilter(), ng = audio.createGain();
  ns.buffer = noiseBuf; hp.type = "highpass"; hp.frequency.value = 1400;
  ng.gain.setValueAtTime(big || die ? 0.05 : 0.03, t); ng.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.7);
  ns.connect(hp).connect(ng).connect(audio.destination); ns.start(t); ns.stop(t + dur);
  blip(big ? 62 : 74, 0.09, "sine", big ? 0.16 : 0.1, -20);
}
const sfx = {
  throw: () => { const [f, d, w, sl] = GFX.sound; blip(f, d, w, w === "sawtooth" ? 0.05 : 0.06, sl); if (GFX.back) blip(120, 0.18, "sawtooth", 0.03, -60); },
  hit: () => blip(180, 0.1, "sawtooth", 0.08, -80),
  die: () => { blip(300, 0.25, "sawtooth", 0.08, -250); blip(90, 0.3, "square", 0.05, -40); },
  power: () => [392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.14, "square", 0.06, 40), i * 55)),
  powerOff: () => [784, 523, 330].forEach((f, i) => setTimeout(() => blip(f, 0.12, "triangle", 0.06), i * 70)),
  pick: () => { blip(660, 0.08, "triangle", 0.08); setTimeout(() => blip(990, 0.1, "triangle", 0.08), 70); },
  hurt: () => blip(120, 0.18, "square", 0.1, -60),
  steal: () => blip(900, 0.25, "triangle", 0.07, -700),
  secret: () => [392, 523, 784].forEach((f, i) => setTimeout(() => blip(f, 0.12, "triangle", 0.08), i * 80)),
  roar: () => blip(70, 0.5, "sawtooth", 0.12, -30),
  spit: () => blip(240, 0.15, "triangle", 0.07, 200),
  crack: () => { blip(1400, 0.08, "square", 0.07, -900); setTimeout(() => blip(700, 0.2, "sawtooth", 0.07, -500), 60); },
  tax: () => [880, 660, 440].forEach((f, i) => setTimeout(() => blip(f, 0.1, "square", 0.06), i * 70)),
  empty: () => blip(90, 0.05, "square", 0.05),
  clear: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.18, "triangle", 0.09), i * 120)),
  ping: () => { blip(1320, 0.07, "sine", 0.08); setTimeout(() => blip(1760, 0.1, "sine", 0.08), 90); },
  pop: () => blip(700, 0.06, "square", 0.06, 500),
  clink: () => blip(2200, 0.05, "square", 0.05, -1200),
  beam: () => blip(330, 0.35, "sine", 0.07, -200),
  munch: () => blip(260, 0.05, "square", 0.05, -100),
  play: () => { blip(520, 0.06, "triangle", 0.06); setTimeout(() => blip(780, 0.08, "triangle", 0.06), 60); },
  fuse: () => blip(1800, 0.3, "square", 0.04, 900),
  boom: () => { blip(80, 0.4, "sawtooth", 0.12, -50); blip(1200, 0.12, "triangle", 0.06, -900); },
  door: () => { blip(110, 0.35, "sawtooth", 0.07, 60); setTimeout(() => blip(660, 0.12, "triangle", 0.07), 250); },
  badge: () => [659, 880, 1175].forEach((f, i) => setTimeout(() => blip(f, 0.12, "triangle", 0.09), i * 90)),
  step: () => blip(62 + Math.random() * 14, 0.05, "triangle", 0.035, -20),
  land: (k) => { blip(55, 0.16 + 0.1 * k, "triangle", 0.06 + 0.06 * k, -25); blip(140, 0.06, "square", 0.025 * k, -90); },
  splash: () => blip(500 + Math.random() * 200, 0.09, "sine", 0.03, -380),
  heart: () => { blip(52, 0.09, "sine", 0.12, -10); setTimeout(() => blip(46, 0.11, "sine", 0.09, -10), 150); },
};

// ── HUD ──
const $ = (id) => document.querySelector(`#${id} b`);
const faceEl = document.getElementById("face"), face = faceEl.getContext("2d");
let facePx = null, crop = { x: 0, y: 0, n: 16 }, faceImg = null, shape = null, life = createFaceLife(), faceT = 0;
// Crop the PFP to the monke itself (its pixels, not the background) so it fills the frame.
let faceSolid = null;
function setFace(g) {
  facePx = g.px; faceSolid = g.solid;
  let x0 = 16, y0 = 16, x1 = -1, y1 = -1;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g.solid[y][x]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 < 0) return;
  const n = Math.max(8, Math.min(16, Math.max(x1 - x0 + 1, Math.min(y1 - y0 + 1, 13))));
  crop = { x: Math.max(0, Math.min(16 - n, Math.round((x0 + x1 + 1) / 2 - n / 2))), y: Math.max(0, Math.min(16 - n, y0 - 1)), n };
  shape = faceShape(g.px, g.solid);
  const who = Number.isInteger(monkeOf()) ? monkeOf() : 1;
  life = createFaceLife(who);
  facePitch = 0.86 + ((Math.imul(who, 2654435761) >>> 0) % 30) / 100;
  faceEl.width = faceEl.height = n * FACE_S;
  faceImg = face.createImageData(n * FACE_S, n * FACE_S);
}
// The corner face in Monke 3D (caves-face3d.js); the pixel face above is the fallback when this monke has no cartoon.
let face3d = null, face3dFor = 0, face3dT = 0;
function startFace3D(num) {
  face3dFor = num;
  createFace3D(document.getElementById("face3d"), num).then((f) => {
    if (!f || face3dFor !== num) { f?.dispose(); return; }
    face3d?.dispose(); face3d = f; document.body.classList.add("face3d");
  }).catch(() => { /* the pixel face stays */ });
}
function drawFace() {
  if (face3d) {
    const now = performance.now(), p = player, dt = Math.min(0.1, face3dT ? (now - face3dT) / 1000 : 0.034);
    if (face3dT && dt < 0.03) return;
    face3dT = now;
    face3d.step(dt, { hp: p.hp, firing: p.kick > 0.05, grin: p.grin, look: now < p.lookUntil ? p.look : 0 });
    face3d.render();
    return;
  }
  if (!facePx || !faceImg) return;
  const now = performance.now(), p = player, dt = Math.min(0.1, faceT ? (now - faceT) / 1000 : 0);
  faceT = now;
  stepFace(life, shape, dt, now, { hp: p.hp, firing: p.kick > 0.05, grin: p.grin });
  face.putImageData(paintFace2(faceImg, facePx, faceSolid, crop, shape, life, { hp: p.hp, look: now < p.lookUntil ? p.look : 0, hurt: p.hurt }), 0, 0);
}
// The rules play "hurt" for a hit (hurtPlayer, followed at once by fx.hurt) and for bumping a locked door
// (no fx.hurt). A real hit grunts instead of beeping; the door keeps its beep.
let hurtBeep = false;
// Every hit on the player goes through here: the face glances toward the attacker
const msg = document.getElementById("msg");
// The rules (caves-sim.js) make sounds and show lines through these.
/** Bought kill sounds replace the sound of a foe going down (the player's own hurt grunt is not touched). */
const KILL_SFX = {
  coin: () => { blip(988, 0.08, "square", 0.07, 0); setTimeout(() => blip(1319, 0.24, "square", 0.07, 0), 70); },
  boing: () => blip(170, 0.3, "sine", 0.13, 420),
  chime: () => { blip(784, 0.32, "triangle", 0.1, 0); setTimeout(() => blip(1175, 0.42, "triangle", 0.07, 0), 90); },
  zap: () => blip(1600, 0.2, "sawtooth", 0.06, -1400),
};
Object.assign(fx, {
  sfx: (name) => {
    if (name === "hurt") { hurtBeep = true; queueMicrotask(() => { if (hurtBeep) sfx.hurt(); hurtBeep = false; }); return; }
    if (name === "die" && T3skin.kill && KILL_SFX[T3skin.kill]) KILL_SFX[T3skin.kill](); else sfx[name]?.();
    if (name === "hit" || name === "crack" || name === "clink") feel.mark = { t: performance.now(), kill: false }; else if (name === "die") feel.mark = { t: performance.now(), kill: true }; },
  hurt: (amount, from) => {
    hurtBeep = false; runHurt += Math.max(0, amount | 0);
    const hit = amount > 0 ? amount : 12;
    let side = 0;
    if (from) { const a = Math.atan2(from.y - player.y, from.x - player.x) - Math.atan2(player.dy, player.dx), d = Math.atan2(Math.sin(a), Math.cos(a)); side = Math.abs(d) < 0.35 ? 0 : d > 0 ? 1 : -1; }
    if (shape) faceHit(life, shape, hit, side);
    face3d?.hit(hit, side, player.hp);
    grunt(player.hp <= 0 ? "die" : hit >= 20 ? "big" : "hit");
    feel.shake = Math.max(feel.shake, Math.min(0.35, amount / 60)); feel.shakeMag = amount >= 20 ? 3 : 1.5;
    if (from) { const a = Math.atan2(from.y - player.y, from.x - player.x) - Math.atan2(player.dy, player.dx); feel.hurtDir = { ang: Math.atan2(Math.sin(a), Math.cos(a)), t: performance.now(), big: amount >= 20 }; }
  },
  impact: (s, onFoe) => {
    const c = (!s.w && T3skin.spark) || s.c || [255, 255, 255], st = s.w ? shotStyle(s.w.shot.shape) : SST, [n, v] = st.sparks, z = (s.z ?? floorH(s.x, s.y)) + 0.3, x = s.x - (s.vx || 0) * 0.012, y = s.y - (s.vy || 0) * 0.012;
    for (let i = 0; i < n + (onFoe ? 3 : 0); i++) {
      const hot = st.hot && i % 2 ? (i % 4 === 1 ? rgb(255, 200, 60) : rgb(255, 110, 30)) : null;
      spark(x, y, z, hot || (Math.random() < st.white ? rgb(255, 255, 255) : rgb(c[0], c[1], c[2])), v, (st.slow ? 0.45 : 0.25) + Math.random() * 0.2);
    }
    bursts.push({ x, y, c, t: performance.now(), r: st.boom || 1 });
    if (!onFoe) { let bx = x, by = y; const vl = Math.hypot(s.vx || 0, s.vy || 0) || 1; for (let i = 0; i < 6 && solidAt(bx, by); i++) { bx -= (s.vx || 0) / vl * 0.05; by -= (s.vy || 0) / vl * 0.05; } addSplat(bx, by, z, [Math.round(18 + c[0] * 0.12), Math.round(14 + c[1] * 0.12), Math.round(12 + c[2] * 0.12)], 0.09 * (st.boom || 1), false); }
  },
  death: (e) => {
    const set = e.kind === "phone" ? SPR.phone : SPR[e.kind], spr = set?.[0] || set; const cols = [];
    if (spr?.data) for (let i = 0; i < spr.data.length && cols.length < 48; i += 3) if (spr.data[i]) cols.push(spr.data[i]);
    const n = e.kind === "phone" || e.kind === "bear" ? 30 : 14;
    for (let i = 0; i < n; i++) spark(e.x, e.y, floorH(e.x, e.y) + 0.15 + Math.random() * 0.35, cols.length ? cols[(Math.random() * cols.length) | 0] : rgb(200, 120, 60), 2.4, 0.6 + Math.random() * 0.5);
    // Goo on the wall behind it (away from you), if there's one within ~1.6 tiles.
    const dx = e.x - player.x, dy = e.y - player.y, dl = Math.hypot(dx, dy) || 1;
    for (let k = 0.2; k <= 1.6; k += 0.1) {
      const wx = e.x + dx / dl * k, wy = e.y + dy / dl * k;
      if (solidAt(wx, wy)) {
        const c0 = cols.length ? cols[(cols.length / 2) | 0] : rgb(200, 120, 60);
        addSplat(e.x + dx / dl * (k - 0.1), e.y + dy / dl * (k - 0.1), floorH(e.x, e.y) + 0.35 + Math.random() * 0.2, [Math.round((c0 & 255) * 0.6), Math.round(((c0 >>> 8) & 255) * 0.6), Math.round(((c0 >>> 16) & 255) * 0.6)], e.kind === "bear" || e.kind === "phone" ? 0.3 : 0.2, true);
        break;
      }
    }
  },
  say: (title, line, ms) => { say(title, line); if (ms) setTimeout(() => { if (state === "play") say(""); }, ms); },
  // A Like Bomb popping: a pink flash and hearts flying.
  blast: (e, r) => {
    bursts.push({ x: e.x, y: e.y, c: [255, 110, 160], t: performance.now(), r: r * 1.4 });
    for (let i = 0; i < 22; i++) spark(e.x, e.y, floorH(e.x, e.y) + 0.2 + Math.random() * 0.3, i % 3 ? rgb(255, 90, 140) : rgb(255, 255, 255), 3.4, 0.5 + Math.random() * 0.4);
    feel.shake = Math.max(feel.shake, 0.25);
  },
  // The first time each kind of enemy comes into view, a line says what it does (once per
  // device per kind; replays and the autopilot stay quiet).
  meet: (kind) => {
    if (met.has(kind) || replay || AUTO || !FOE_INTRO[kind]) return;
    met.add(kind); store.set("met", [...met].join(","));
    const [name, line] = FOE_INTRO[kind];
    say(`NEW · ${name}`, line); setTimeout(() => { if (state === "play" && msg.textContent.includes(name)) say(""); }, 2600);
  },
  rumble: (ms, strength) => rumble(ms, strength),
  now: () => performance.now(),
});
const say = (title, line = "") => { msg.className = ""; delete msg.dataset.toon; msg.innerHTML = title ? `<h1>${title}</h1><p>${line}</p>` : ""; };
// A framed card for the title and cave-clear screens (our own strings only, never user text).
const card = (title, lines) => { msg.className = "card"; delete msg.dataset.toon; msg.innerHTML = `<h1>${title}</h1>${lines.join("")}`; fitCard(); };
// A card sits between the corner buttons and the status bar, centred there when it fits and
// scrolling inside itself when it doesn't (a short website pane used to cut its top off, cave 1 and all).
function fitCard() {
  if (msg.className !== "card") { msg.style.top = msg.style.maxHeight = msg.style.transform = msg.style.pointerEvents = ""; return; }
  // Short screens (landscape phones): the whole height, over the HUD; the corner buttons sit beside the card.
  const short = innerHeight < 520;
  const top = short ? 6 : 56, bottom = short ? innerHeight - 6 : Math.max(top + 120, document.getElementById("hud").getBoundingClientRect().top - 8);
  msg.style.maxHeight = `${bottom - top}px`; msg.style.transform = "translateX(-50%)";
  const h = msg.offsetHeight, mid = top + (bottom - top) * 0.45;
  msg.style.top = `${Math.round(Math.max(top, Math.min(bottom - h, mid - h / 2)))}px`;
  // Only a card that scrolls takes the pointer (wheel / drag); its buttons always do.
  msg.style.pointerEvents = msg.scrollHeight > msg.clientHeight + 1 ? "auto" : "";
}
addEventListener("resize", () => fitCard());

// Speed-run board: after a clear the app sends the time (holders, worker caves.ts) and hands
// back { type: "cavesRun", best, improved, rank, top } — shown on the clear card it belongs to.
function showBoard(d) {
  if ((state !== "clear" && state !== "won") || msg.className !== "card" || !Array.isArray(d.top)) return;
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const board = el("div", "stats");
  board.append(el("span", null, d.daily ? `TODAY · DAILY #${dailyNumber(d.daily)}` : `${hardRun() ? "👑 HARD" : "ALL-TIME"} · CAVE ${levelIx + 1}`), el("b"));
  d.top.slice(0, 5).forEach((r, i) => {
    const name = el("span", null, `${i + 1}. ${r.name}`);
    if (r.rp) { const w = el("button", "watch", "▶"); Object.assign(w.dataset, { watchWeek: d.week, watchCave: String(levelIx + 1), watchRank: String(i + 1), watchName: r.name, watchFrom: "clear", watchHard: hardRun() ? "1" : "" }); name.append(" ", w); }
    board.append(name, el("b", null, fmtRun(r.t)));
  });
  const you = el("div", d.improved && d.rank ? "tag" : "dim",
    cpRun ? (d.best ? `Checkpoint run · your board best ${fmtRun(d.best)}` : "Checkpoint run · clear it without dying to post a time") : d.rank ? `${d.improved ? "NEW BEST · " : ""}#${d.rank} ${d.daily ? "today" : "all-time"} · best ${fmtRun(d.best)}` : `Your best ${fmtRun(d.best)} · top 10 shown on the board`);
  const cta = msg.querySelector(".cta");
  msg.insertBefore(board, cta); msg.insertBefore(you, cta);
  if (d.streak && d.daily) {
    // Daily streak (worker cavesWeekly.ts): remembered here for the start card.
    store.set("streak", JSON.stringify({ n: d.streak.n, d: d.daily, best: d.streak.best }));
    const next = [3, 7, 14, 30].find((k) => k > d.streak.n) ?? Math.ceil((d.streak.n + 1) / 30) * 30;
    msg.insertBefore(el("div", "tag", `${d.streak.n}-DAY STREAK${d.streak.bonus ? ` · +${d.streak.bonus} BONUS BANANAS` : ""}`), cta);
    msg.insertBefore(el("div", "dim", `Best ${d.streak.best} · next bonus on day ${next} · come back tomorrow`), cta);
  }
  if (d.weekly && !d.daily) {
    if (d.weekly.done) store.set(`weekly:${d.weekly.week}`, "1");
    msg.insertBefore(d.weekly.done
      ? el("div", "tag", d.weekly.first ? `WEEKLY CHALLENGE DONE · +${d.weekly.bananas} BANANAS` : "WEEKLY CHALLENGE · already done this week")
      : el("div", "dim", `Weekly challenge not met: ${weekly?.text || "try again"}`), cta);
  }
  if (d.bonus > 0) msg.insertBefore(el("div", "tag", `+${d.bonus} BANANAS · first HARD clear of this cave`), cta);
  if (typeof d.bananas === "number") {
    const cap = d.cap || 100, paid = d.bananas - (d.bonus || 0);
    msg.insertBefore(paid > 0
      ? el("div", "tag", `+${paid} BANANAS · today ${d.today}/${cap}`)
      : el("div", "dim", d.today >= cap ? `Daily cave bananas reached (${cap})` : "This cave already paid bananas today"), cta);
  }
}
if (inApp || TESTER || APP) {
  const onHost = (e) => {
    if (!window.ReactNativeWebView && e.origin !== location.origin) return;
    let d = e.data;
    if (typeof d === "string") { try { d = JSON.parse(d); } catch { return; } }
    if ((d?.type === "cavesRun" && d.ok) || d?.type === "cavesProgress") noteHard(d.hard);
    if (d?.type === "cavesRun" && d.ok) { showBoard(d); if (Number.isInteger(d.max)) noteBeaten(d.max); }
    if (d?.type === "cavesProgress" && d.access) { appAccess = { ...d.access, clip: d.clip | 0 }; if (d.looks) { const l = d.looks, arr = (a) => (Array.isArray(a) ? a : []); appLooks = { finishes: arr(l.finishes), tracers: !!l.tracers, guns: arr(l.guns), flash: !!l.flash, sparks: !!l.sparks, kills: !!l.kills, cross: !!l.cross, hud: !!l.hud }; applyLooks(); } if (state === "title") titleCard(); }
    if (d?.type === "cavesProgress" && Number.isInteger(d.max)) noteBeaten(d.max);
    if (d?.type === "cavesLocked") say("LOCKED", d.locked === "clip" ? "Your Banana Clip isn't on this wallet" : `<a href="${SHOP_URL}" style="color:#ffc41e">Unlock the full game</a>`);
    if (d?.type === "cavesSignedOut") location.replace("/viewer/caves-app/");
  };
  addEventListener("message", onHost); document.addEventListener("message", onHost);
}

// ── Game state ──
// title → play → clear | dead | won. t0 = 0 until the first move, turn or shot, so a
// speed run starts on the player's first input, not when the cave loads.
let state = "title", clearTime = 0, paused = 0;
// Highest cave beaten (campaign, below) and whether the player chose a cave on the title card.
// Saved as "beaten" until Big Tech HQ moved from cave 5 to cave 10 (2026-12-02): a 5 then meant
// HQ, so it comes over as 4 (caves 5–9 are new to everyone).
if (store.get("beaten10") === null && store.get("beaten") !== null) store.set("beaten10", String(Math.min(4, parseInt(store.get("beaten"), 10) || 0)));
// A tester's progress is kept apart from a holder's on the same browser (the web app shares this storage).
const BEATEN_KEY = TESTER ? "beaten10t" : "beaten10";
let beaten = DEMO ? 0 : parseInt(store.get(BEATEN_KEY) || "0", 10) || 0, picked = false;
// The start card's all-time board, kept and drawn by titleCard() so it grows when the progress arrives after it.
let boardData = null, hardData = null, hardAsked = 0;
const met = new Set((store.get("met") || "").split(",").filter(Boolean));
// Clear grade: time vs par 40 pts, kills 30, secrets 20, items 10 → S 90+ · A 75+ · B 55+ · C 35+ · D.
function grade(ms, par, kills, secs, items) {
  const t = !par ? 25 : ms <= par ? 40 : ms <= par * 1.5 ? 25 : ms <= par * 2 ? 10 : 0;
  const pts = t + 30 * Math.min(1, kills) + 20 * Math.min(1, secs) + 10 * Math.min(1, items);
  return pts >= 90 ? "S" : pts >= 75 ? "A" : pts >= 55 ? "B" : pts >= 35 ? "C" : "D";
}
// The last clear the player can share (in the app, as their own monke): { cave, grade, tenths }.
let lastClear = null;
function post(m) {
  if (TESTER) { testerPost("caves", m); return; }
  if (APP) { appPost(m, { n: OWN_MONKE ? n : 0, clip: player.clip | 0 }); return; }
  const s = JSON.stringify({ type: "caves", ...m });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
  else if (parent !== window) parent.postMessage(s, location.origin);
}

// The live input for one tick, quantised the way a replay stores it:
// [forward ×256, strafe ×256, turn (radians) ×16384, flags: 1 fire, 2 aim assist].
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const q16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));
// Play-test autopilot (debug pages with ?auto, caves-auto.js): same input shape as a player.
let AUTO = null, AUTO_CAVE = 0;
function autoInput(dt) {
  const a = AUTO(dt);
  return [q16(a.fwd * 256), q16(a.side * 256), q16(a.turn * 16384), (a.fire ? 1 : 0) | 2]; // 2 = aim assist on, as on phones
}
function liveInput(dt) {
  const fwd = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) - touch.my - gpad.my;
  const side = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + touch.mx + gpad.mx;
  const rot = (keys.has("ArrowRight") || keys.has("KeyE") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("KeyQ") ? 1 : 0) + Math.max(-1.3, Math.min(1.3, gpad.turn * 1.3));
  const firing = keys.has("Space") || touch.fire || gpad.fire || (isTouch && settings.autofire && !ROYALE && !!t0 && !!assistTarget(0.06, 12));
  const t = rot * 2.6 * dt + pendTurn; pendTurn = 0;
  // Aim assist: phones, and a controller since v13 (owner 2026-12-04: "too hard … on desktop with a controller").
  return [q16(fwd * 256), q16(side * 256), q16(t * 16384), (firing ? 1 : 0) | ((isTouch || gpad.gp) && settings.assist ? 2 : 0)];
}

// ── Recording: one run of one cave, from startCave to the clear. A death or restart drops it. ──
let rec = null, replay = null, lastRun = null;
// Damage taken this run (the weekly "untouched" challenge): rides along in the replay as wk.h.
let runHurt = 0;
let weekly = null; // this week's challenge (GET /api/caves/weekly), see weeklyButton
function startRecording(carry) {
  player.clip = APP ? appAccess.clip | 0 : 0; // fixed for the whole run; replays carry it
  rec = ROYALE ? null : { v: CAVES_VERSION, cave: levelIx + 1, n: OWN_MONKE ? n : 0, clip: player.clip, carry, hard: hardRun(), inputs: [], sums: [] };
}
function recordTick(inp) {
  rec.inputs.push(inp);
  if (rec.inputs.length % SUM_EVERY === 0) rec.sums.push(stateSum());
}
const b64 = (i16) => { let bin = ""; const u8 = new Uint8Array(i16.buffer); for (let i = 0; i < u8.length; i += 8192) bin += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(bin); };
// Runs of identical ticks: [count, fwd, side, turn, flags] … (a straight run or a held button is one row).
function encodeReplay(r, ms = 0) {
  if (!r) return null;
  const out = [];
  for (let i = 0; i < r.inputs.length;) {
    const a = r.inputs[i]; let k = 1;
    while (i + k < r.inputs.length && k < 32767) { const b = r.inputs[i + k]; if (b[0] !== a[0] || b[1] !== a[1] || b[2] !== a[2] || b[3] !== a[3]) break; k++; }
    out.push(k, a[0], a[1], a[2], a[3]); i += k;
  }
  return JSON.stringify({ f: REPLAY_FORMAT, v: r.v, cave: r.cave, n: r.n, ...(r.clip ? { clip: r.clip } : {}), ...(r.hard ? { hard: 1 } : {}), carry: r.carry, ms, wk: { h: runHurt }, ticks: r.inputs.length, data: b64(Int16Array.from(out)), sums: b64(Int16Array.from(r.sums.flat().map((x) => Math.max(-32768, Math.min(32767, x))))) });
}
// Clear-time best check before the clear card overwrites the stored best.
// v17 only eased caves 2, 3, 9 and 10, and the boards carried on: so do this device's best times (replays where they still play).
if (CAVES_VERSION === 17) for (let c = 1; c <= LEVELS.length; c++) for (const k of c === 1 || (c >= 4 && c <= 8) ? ["best", "replay"] : ["best"]) {
  const old = store.get(`${k}:16:${c}`);
  if (old && !store.get(`${k}:17:${c}`)) store.set(`${k}:17:${c}`, old);
}
const isBestRun = (ms) => { const best = parseInt(store.get(`best:${CAVES_VERSION}:${levelIx + 1}`) || "0", 10); return !best || ms < best; };

// ── Playback: the same cave from the same start, fed the recorded inputs instead of the controls. ──
// from: "clear" (back to that clear card) or "title" (back to the cave select).
// v16 runs of the caves v17 left alone play tick for tick the same, so their replays still do too.
const sameRules = (v, c) => v === CAVES_VERSION || (v === 16 && CAVES_VERSION === 17 && (c === 1 || (c >= 4 && c <= 8)));
function startReplay(json, from = "clear", label = "YOUR RUN") {
  let r; try { r = typeof json === "string" ? JSON.parse(json) : json; } catch { return false; }
  if (!r || r.f !== REPLAY_FORMAT || !sameRules(r.v, r.cave) || !LEVELS[r.cave - 1]) { say("REPLAY", "This replay is from another version of the game"); return false; }
  if (DEMO && r.cave !== 1) return false; // the demo is cave 1 only, replays too
  // What the real clear left you with, put back when the replay ends (a stopped replay
  // mustn't hand its half-way health and ammo to the next cave).
  const back = { hard: hardOn, clip: player.clip | 0, level: levelIx, hp: player.hp, bananas: player.bananas, ammo: player.ammo, kills: player.kills };
  levelIx = r.cave - 1; hardOn = !!r.hard;
  player.clip = Math.max(0, Math.min(3, r.clip | 0)); // the run's own clip, so its ammo plays out the same
  const carry = cleanCarry(r.carry);
  if (carry) Object.assign(player, carry);
  loadLevel(!!carry);
  state = "play"; setT0(0); rec = null; paused = 0;
  const rd = replayReader(r);
  replay = {
    r, ms: r.ms, back, from, label, src: json,
    next: () => rd.next(), check: () => rd.check(), get drift() { return rd.drift; },
  };
  say(`REPLAY · ${esc(label)}`, `${LEVELS[levelIx].name} · ${fmtRun(r.ms)} · ${tapWord(true)} to stop`);
  setTimeout(() => { if (replay && state === "play") say(""); }, 2200);
  return true;
}
// Ends a replay (cleared = it reached the exit) and puts the clear card back: the cave was
// already beaten, so the next tap goes on exactly as it would have from the real clear.
function endReplay(cleared = false) {
  const r = replay; replay = null;
  if (!r) return;
  const { level, hard: wasHard, ...stats } = r.back; levelIx = level; hardOn = wasHard; Object.assign(player, stats);
  if (r.from === "title") { state = "title"; loadLevel(); titleCard(); return; }
  const tap = tapWord(), last = DEMO || levelIx === LEVELS.length - 1;
  state = last ? "won" : "clear"; clearTime = r.ms;
  card(`REPLAY · ${esc(r.label)}`, [
    `<div class="big">${fmtRun(r.ms)}</div>`,
    r.drift ? `<div class="dim">Out of sync after ${fmt(r.drift * TICK_MS)} · the game changed since this run</div>` : cleared ? `<div class="tag">SAME RUN, TICK FOR TICK</div>` : `<div class="dim">Stopped</div>`,
    `<button class="share" id="replaybtn">WATCH AGAIN</button>`,
    `<div class="cta">${tap} ${last ? "to play again" : `for cave ${levelIx + 2}`}</div>`,
  ]);
  document.getElementById("replaybtn")?.addEventListener("pointerdown", (e) => { e.stopPropagation(); startReplay(r.src, r.from, r.label); });
}

function update(dt) {
  const p = player;
  if (paused) return;
  if (state !== "play") {
    pendTurn = 0;
    if (ROYALE && state === "wait") return;
    if (keys.has("Space") || keys.has("Enter") || touch.fire || gpad.tap || (AUTO && state === "title")) {
      touch.fire = false; gpad.tap = false; keys.clear();
      // A clear goes on to the next cave; dying restarts the same cave; beating the last cave
      // goes back to the cave select (the demo replays its one cave).
      if (state === "won" && daily) { daily = null; state = "title"; picked = false; levelIx = DEMO ? 0 : unlocked() - 1; loadLevel(); if (DEMO) demoCard(); else titleCard(); return; }
      if (state === "won" && !DEMO && !ROYALE) { state = "title"; picked = false; levelIx = unlocked() - 1; loadLevel(); titleCard(); return; }
      if (state === "dead" && checkpoint && !AUTO) { respawnAtCheckpoint(); return; }
      const next = state === "clear";
      levelIx = next ? levelIx + 1 : state === "won" ? 0 : levelIx;
      if (hardOn && levelIx >= beaten && !AUTO) hardOn = false; // HARD is for caves you've beaten: the next new one is on normal
      // Play-tests: ?debug=1&auto&cave=N starts the autopilot in cave N (fresh loadout).
      if (AUTO && AUTO_CAVE && state === "title") levelIx = AUTO_CAVE - 1;
      startCave(next);
    }
    return;
  }
  let inp;
  if (replay) {
    // Any button during a replay ends it.
    if (keys.has("Space") || keys.has("Enter") || touch.fire || gpad.fire) { touch.fire = false; keys.clear(); endReplay(); return; }
    inp = replay.next();
    if (!inp) { endReplay(); return; }
    replay.check(); // same point in the tick as recordTick's checkpoint
  } else inp = AUTO ? autoInput(dt) : liveInput(dt);
  if (rec) recordTick(inp);
  if (ROYALE) {
    simPre(dt);
    if (me?.dead) { royaleTick(dt); return; }
    const fwd = inp[0] / 256, side = inp[1] / 256, turned = inp[2] / 16384, firing = !!(inp[3] & 1);
    if (!t0 && (fwd || side || turned || firing)) setT0(simMs);
    if (turned) turn(turned);
    movePlayer(fwd, side, dt);
    royaleTick(dt); return;
  }
  const out = (simPre(dt), simPlay(inp, dt));
  // Checkpoints (v14.1, owner 2026-12-05): each badge you pick up is a checkpoint.
  if (!replay && !ROYALE && player.badges && player.badges.size > cpBadges) { cpBadges = player.badges.size; checkpoint = { x: player.x, y: player.y, dx: player.dx, dy: player.dy, px: player.px, py: player.py }; say("CHECKPOINT", "Die after this and you carry on from here", 1600); }
  if (out === "dead") {
    rec = null; if (replay) { endReplay(); return; } state = "dead"; if (!daily) funnel.cave(levelIx + 1, "d"); funnel.step("death");
    const tap = tapWord();
    if (APPMODE && !DEMO && !ROYALE && !AUTO) { menuCard("dead"); return; }
    say("REKT", checkpoint ? `${tap}: carry on from your last badge (no board time) · pause → restart for a clean run` : `${tap} to try ${currentLevel().name} again`);
  }
  else if (out === "clear") {
      if (replay) { endReplay(true); return; }
      if (daily) { dailyClear(); return; }
      if (hardRun()) { hardClear(); return; }
      clearTime = runTime(); sfx.clear(); noteBeaten(levelIx + 1); funnel.cave(levelIx + 1, "c"); funnel.step("clear");
      lastRun = rec && t0 && !cpRun ? encodeReplay(rec, Math.round(clearTime)) : null; rec = null;
      if (lastRun && isBestRun(Math.round(clearTime))) store.set(`replay:${CAVES_VERSION}:${levelIx + 1}`, lastRun);
      const last = DEMO || levelIx === LEVELS.length - 1, tap = tapWord();
      state = last ? "won" : "clear";
      const best = parseInt(store.get(`best:${CAVES_VERSION}:${levelIx + 1}`) || "0", 10);
      const isBest = !cpRun && (!best || clearTime < best);
      if (isBest) store.set(`best:${CAVES_VERSION}:${levelIx + 1}`, String(Math.round(clearTime)));
      const pct = (a, b) => `${b ? Math.round((100 * a) / b) : 100}%`, par = (LEVELS[levelIx].par || 0) * 1000;
      const g = grade(clearTime, par, p.kills / (totals.foes || 1), secretsFound / (secrets || 1), p.items / (totals.items || 1));
      const share = inApp && !DEMO && OWN_MONKE && t0 && !cpRun;
      lastClear = share ? { cave: levelIx + 1, grade: g, tenths: Math.max(100, Math.round(clearTime / 100)) } : null;
      card(DEMO ? "DEMO CLEAR" : last ? "YOU ESCAPED" : "CAVE CLEAR", [
        `<div class="grade g${g}"><b>${g}</b><span>GRADE</span></div>`,
        `<div class="big">${fmtRun(clearTime)}</div>`,
        par ? `<div class="${clearTime <= par ? "tag" : "dim"}">PAR ${fmt(par)}${clearTime <= par ? " · BEAT IT" : ""}</div>` : "",
        cpRun ? `<div class="dim">Checkpoint run: cleared, no board time${best ? ` · best ${fmtRun(best)}` : ""}</div>` : isBest ? `<div class="tag">${best ? "NEW BEST" : "FIRST CLEAR"}</div>` : `<div class="dim">best ${fmtRun(best)}</div>`,
        `<div class="stats"><span>KILLS</span><b>${pct(p.kills, totals.foes)}</b><span>ITEMS</span><b>${pct(p.items, totals.items)}</b><span>SECRETS</span><b>${secretsFound}/${secrets}</b></div>`,
        DEMO ? demoPitch() : missedSecrets(),
        share ? `<button class="share" id="sharebtn">SHARE CLEAR</button>` : "",
        lastRun ? `<button class="share" id="replaybtn">WATCH REPLAY</button>` : "",
        `<div class="cta">${tap} ${last ? "to play again" : `for cave ${levelIx + 2}`}</div>`,
      ]);
      if (DEMO) fillDemoEnd(Math.round(clearTime));
      document.getElementById("sharebtn")?.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (lastClear) post({ event: "share", n, ...lastClear }); });
      document.getElementById("replaybtn")?.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (lastRun) startReplay(lastRun, "clear", "YOUR RUN"); });
      if (t0) post({ event: "clear", v: CAVES_VERSION, level: levelIx + 1, timeMs: Math.round(clearTime), kills: p.kills, secrets: secretsFound, bananas: p.bananas, replay: cpRun ? "checkpoint" : lastRun || undefined });
  }
}

// Tilt to aim (phones, off by default): fine aim on top of the thumb drag, the way
// mobile shooters do gyro. It only works while the right thumb is down (turn area or
// FIRE): lift it to bring the phone back to a comfy angle without turning, so nobody
// has to spin in their chair. A small wrist twist turns 1.8× as far, with a dead
// zone and smoothing so hand shake doesn't jitter the view. Uses the gyro's rotation
// rate (never drifts): yaw is the phone's long axis in portrait, short in landscape.
const TILT_GAIN = 1.8, TILT_DEADZONE = 3; // deg/s
let tiltRate = 0;
addEventListener("devicemotion", (e) => {
  if (!isTouch || !settings.tilt || state !== "play" || paused) return;
  if (turnId === null && !touch.fire) { tiltRate = 0; return; }
  const r = e.rotationRate; if (!r) return;
  const ang = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
  const raw = ang === 90 ? -(r.beta || 0) : ang === 270 || ang === -90 ? (r.beta || 0) : -(r.gamma || 0);
  tiltRate = tiltRate * 0.55 + raw * 0.45;
  const mag = Math.abs(tiltRate) - TILT_DEADZONE;
  if (mag <= 0) return;
  const dt = Math.min(0.05, (e.interval || 16) / ((e.interval || 16) > 1 ? 1000 : 1));
  const sticky = settings.assist && assistTarget(0.07, 14) ? 0.55 : 1;
  pendTurn += Math.sign(tiltRate) * mag * Math.PI / 180 * dt * TILT_GAIN * settings.sens * sticky;
});

const fmt = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
const fmtRun = (ms) => `${fmt(ms)}.${Math.floor((ms % 1000) / 100)}`;

// ── Automap: the walls you've seen, badge doors in colour, you as a yellow arrow ──
let showMap = false;
function drawMap(now) {
  const cs = Math.max(2, Math.floor(Math.min(W * 0.94 / MW, H * 0.86 / MH))), ox = (W - MW * cs) >> 1, oy = (H - MH * cs) >> 1;
  for (let i = 0; i < buf.length; i++) { const c = buf[i]; buf[i] = ((255 << 24) | (((c >>> 16) & 255) >> 2) << 16 | (((c >>> 8) & 255) >> 2) << 8 | ((c & 255) >> 2)) >>> 0; }
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    if (!seen[y * MW + x]) continue;
    const c = map[y][x]; if (c === ".") continue;
    const b = DOOR_BADGE[c] ? BADGES[DOOR_BADGE[c]].c : c === "D" ? [233, 22, 113] : c === "C" ? [120, 70, 90] : [110, 100, 130];
    const col = rgb(...b);
    for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) buf[(oy + y * cs + j) * W + ox + x * cs + i] = col;
  }
  if (player.vision) {
    // Moon Vision: every sealed secret wall glows purple and every living foe is a red dot, seen or not.
    const sec = rgb(200, 140, 255), foe = rgb(255, 70, 70), pw = rgb(255, 255, 255);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) { const c = map[y][x]; if (c === "S" || c === "U" || c === "O") for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) buf[(oy + y * cs + j) * W + ox + x * cs + i] = sec; }
    const r = Math.max(1, cs >> 1);
    for (const t of things) {
      const col = isFoe(t) && t.hp > 0 && !t.dieAt ? foe : t.kind === "power" ? pw : 0; if (!col) continue;
      const tx = Math.round(ox + t.x * cs), ty = Math.round(oy + t.y * cs);
      for (let j = -r; j < r; j++) for (let i = -r; i < r; i++) { const x = tx + i, y = ty + j; if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = col; }
    }
  }
  const px = ox + player.x * cs, py = oy + player.y * cs, blink = Math.floor(now / 250) % 2 ? rgb(255, 210, 63) : rgb(255, 255, 255);
  for (let k = 0; k < cs * 2.5; k += 0.5) { const x = Math.round(px + player.dx * k), y = Math.round(py + player.dy * k); if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = blink; }
  const d = Math.max(1, Math.round(SC));
  for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) buf[(Math.round(py) + j) * W + Math.round(px) + i] = blink;
}

// ── Render ──
function addLight(c, r, g, b) {
  // Keeps the pixel's alpha: on the CPU picture it's always 255; on the GPU layer alpha 0 means
  // "add this light to the world under it" (caves-gl.js).
  return ((c & 0xff000000) | Math.min(255, ((c >>> 16) & 255) + (b | 0)) << 16 | Math.min(255, ((c >>> 8) & 255) + (g | 0)) << 8 | Math.min(255, (c & 255) + (r | 0))) >>> 0;
}
// A shot: a soft glow in its colour, then the 8×8 shape over it.
function drawShot(s, x0, y0, size, tY) {
  const [r, g, b] = s.c, cx = x0 + size / 2, cy = y0 + size / 2, R = size * 1.7;
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(H, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(W, cx + R); x++) {
    if (tY >= zbuf[x]) continue;
    const k = 0.55 * (1 - Math.hypot(x - cx, y - cy) / R); if (k > 0) buf[y * W + x] = addLight(buf[y * W + x], r * k, g * k, b * k);
  }
  const main = rgb(r, g, b), core = rgb(255, 255, 255), dark = rgb(r * 0.4, g * 0.4, b * 0.4), rot = s.spin ? Math.floor(performance.now() / 60) % 4 : 0;
  for (let x = Math.max(0, x0); x < Math.min(W, x0 + size); x++) {
    if (tY >= zbuf[x]) continue;
    const mx = Math.floor((x - x0) * 8 / size);
    for (let y = Math.max(0, y0); y < Math.min(H, y0 + size); y++) {
      const my = Math.floor((y - y0) * 8 / size), m = rot === 0 ? s.mask[my][mx] : rot === 1 ? s.mask[7 - mx][my] : rot === 2 ? s.mask[7 - my][7 - mx] : s.mask[mx][7 - my];
      if (m === "1") buf[y * W + x] = main; else if (m === "2") buf[y * W + x] = core; else if (m === "3") buf[y * W + x] = dark;
    }
  }
}
// A trail glow: soft additive light, with a bright pixel at the centre near the shot.
function glowAt(cx, cy, R, c, k0) {
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(H, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(W, cx + R); x++) {
    const k = k0 * (1 - Math.hypot(x - cx, y - cy) / R); if (k > 0) buf[y * W + x] = addLight(buf[y * W + x], c[0] * k, c[1] * k, c[2] * k);
  }
}
// The held weapon's lit parts (staff orb, power cell, scope) pulse; then the muzzle flash.
function gunGlow(gx, gy, G, now) {
  const c = ownShot(0, now), kk = player.kick;
  for (const [x, y, r] of GUN.glows) glowAt(gx + x * G, gy + y * G, r * G * 0.8, c, 0.22 + 0.1 * Math.sin(now / 180) + 0.5 * kk);
  if (kk < 0.5) return;
  const a = (kk - 0.5) / 0.5, mx = gx + GUN.muzzle[0] * G, my = gy + GUN.muzzle[1] * G, R = GFX.flashR * SC * (0.7 + 0.5 * a), hot = T3skin.flash ? T3skin.flash.map((v) => Math.min(255, v + 70)) : [255, 240, 200], fcol = T3skin.flash || c;
  const plot = (x, y, k, col = hot) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && x < W && y >= 0 && y < H) buf[y * W + x] = addLight(buf[y * W + x], col[0] * k, col[1] * k, col[2] * k); };
  if (GFX.flash === "slash") {
    // A white arc across the swing.
    for (let i = 0; i <= 60 * SC; i++) { const t = i / (60 * SC), ang = Math.PI * (1.05 + 0.6 * t), rr = R * 2.2; for (let w = -2 * SC; w <= 2 * SC; w++) plot(W / 2 + 30 * SC + Math.cos(ang) * (rr + w), H - 20 * SC + Math.sin(ang) * (rr + w) * 0.7, a * (1 - Math.abs(w) / (3 * SC)) * (0.4 + 0.6 * Math.sin(t * Math.PI)), w ? fcol : hot); }
    return;
  }
  glowAt(mx, my, R, fcol, 0.9 * a); glowAt(mx, my, R * 0.45, hot, a);
  if (GFX.flash === "star") for (let i = -R; i <= R; i++) { const k = a * (1 - Math.abs(i) / R); plot(mx + i, my, k); plot(mx, my + i * 0.8, k); }
  else if (GFX.flash === "spike") for (let i = 0; i < R * 1.6; i++) { const k = a * (1 - i / (R * 1.6)); plot(mx, my - i, k); plot(mx - 1, my - i * 0.9, k * 0.6, fcol); plot(mx + 1, my - i * 0.9, k * 0.6, fcol); }
  else if (GFX.flash === "burst") { for (let j = 0; j < 10; j++) { const ang = j / 10 * Math.PI * 2 + kk, l = R * (0.8 + 0.5 * ((j * 7) % 3) / 2); for (let i = R * 0.3; i < l; i++) plot(mx + Math.cos(ang) * i, my + Math.sin(ang) * i * 0.6, a * (1 - i / l), j % 2 ? fcol : hot); } }
  else if (GFX.flash === "ring") { const rr = R * (1.4 - a * 0.6); for (let j = 0; j < 72 * SC; j++) { const ang = j / (72 * SC) * Math.PI * 2; for (let w = 0; w < 2 * SC; w++) plot(mx + Math.cos(ang) * (rr + w), my + Math.sin(ang) * (rr + w) * 0.7, a, fcol); } }
  if (GFX.back) { glowAt(gx + 6 * SC, H - 4 * SC, 22 * SC, [200, 200, 200], 0.35 * a); glowAt(gx + GUN.w * G - 6 * SC, H - 4 * SC, 22 * SC, [200, 200, 200], 0.35 * a); }
}
const SHOT_NEAR = 0.9;
function drawGlow(s, cx, cy, size, tY, fade = 1) {
  // Halo capped at 12% of the screen height: close up it used to wash out half the view.
  const [r, g, b] = s.c, R = Math.max(1.6 * SC, Math.min(size * 0.9, H * 0.12));
  for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(H, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(W, cx + R); x++) {
    if (tY >= zbuf[x]) continue;
    const k = s.k * fade * (1 - Math.hypot(x - cx, y - cy) / R); if (k > 0) buf[y * W + x] = addLight(buf[y * W + x], r * k, g * k, b * k);
  }
  if (s.core && fade > 0.5) { const x = Math.round(cx), y = Math.round(cy); if (x >= 0 && x < W && y >= 0 && y < H && tY < zbuf[x]) buf[y * W + x] = addLight(buf[y * W + x], 160, 160, 160); }
}
const clockLabel = document.querySelector("#clock span");
// ── Feel (2026-11-23): drawing and sound only — none of this touches the game rules. ──
const feel = { last: 0, bob: 0, bobZ: 0, dip: 0, falling: 0, shake: 0, shakeMag: 0, sx: 0, sy: 0, stepAcc: 0, px: 0, py: 0, heartAt: 0, hp: -1, ammo: 0, bananas: 0, flash: null, mark: null, hurtDir: null };
const parts = [], bursts = [];
function spark(x, y, z, c, speed, life) {
  if (parts.length > 220) parts.shift();
  const a = Math.random() * Math.PI * 2, v = speed * (0.4 + Math.random() * 0.6);
  parts.push({ x, y, z, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: 0.6 + Math.random() * 1.6, c, life, max: life });
}
function feelTick(dt, now) {
  const p = player, moved = Math.hypot(p.x - feel.px, p.y - feel.py);
  feel.px = p.x; feel.py = p.y;
  if (state === "play" && moved < 0.5) {
    feel.bob += moved * 5.2; feel.bobZ = Math.sin(feel.bob) * 0.014 * Math.min(1, moved / dt / 2.5 || 0);
    feel.stepAcc += moved;
    if (feel.stepAcc > 1.15) { feel.stepAcc = 0; FLOWING.has(floorAt[Math.floor(p.y) * MW + Math.floor(p.x)]) ? sfx.splash() : sfx.step(); }
  } else feel.bobZ *= 0.8;
  feel.dip *= Math.pow(0.02, dt);
  if (feel.shake > 0) { feel.shake -= dt; feel.sx = Math.round((Math.random() * 2 - 1) * feel.shakeMag); feel.sy = Math.round((Math.random() * 2 - 1) * feel.shakeMag); } else feel.sx = feel.sy = 0;
  if (state === "play" && p.hp > 0 && p.hp < 30 && now > feel.heartAt) { sfx.heart(); feel.heartAt = now + 600 + p.hp * 14; }
  // Pickup flash: health green, ammo cyan, bananas gold.
  if (state === "play" && feel.hp >= 0) {
    if ((p.pu && p.pu !== feel.pu) || (p.vision && !feel.vision)) feel.flash = { c: POWERUPS[p.pu && p.pu !== feel.pu ? p.pu : "vision"].c, t: now };
    else if (p.hp > feel.hp) feel.flash = { c: [60, 255, 120], t: now };
    else if (p.ammo > feel.ammo) feel.flash = { c: [80, 210, 255], t: now };
    else if (p.bananas > feel.bananas) feel.flash = { c: [255, 210, 63], t: now };
  }
  feel.hp = state === "play" ? p.hp : -1; feel.ammo = p.ammo; feel.bananas = p.bananas; feel.pu = p.pu; feel.vision = p.vision;
  for (let i = parts.length - 1; i >= 0; i--) {
    const q = parts[i]; q.life -= dt; if (q.life <= 0) { parts.splice(i, 1); continue; }
    const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt;
    if (wallAt(nx, q.y)) q.vx *= -0.4; else q.x = nx;
    if (wallAt(q.x, ny)) q.vy *= -0.4; else q.y = ny;
    q.z += q.vz * dt; q.vz -= 4.5 * dt;
    const fz = floorH(q.x, q.y); if (q.z < fz) { q.z = fz; q.vz *= -0.35; q.vx *= 0.6; q.vy *= 0.6; }
  }
}
// Screen-edge glow on one side (dir: 0 top, 1 right, 2 bottom, 3 left).
function puRing(kind, f, now) {
  const R = Math.round(11 * SC), T = Math.max(2, Math.round(2 * SC)), cx = Math.round(6 * SC) + R, cy = H - Math.round(6 * SC) - R, [r, g, b] = POWERUPS[kind].c;
  const on = rgb(r, g, b), off = rgb(r * 0.25, g * 0.25, b * 0.25), back = rgb(14, 12, 20);
  for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const d = Math.hypot(x - cx, y - cy); if (d > R) continue;
    const o = y * W + x;
    if (d > R - T) { const a = (Math.atan2(x - cx, cy - y) / (2 * Math.PI) + 1) % 1; buf[o] = a <= f ? on : off; } // clockwise from the top
    else buf[o] = mixPx(buf[o], 14, 12, 20, 0.7);
  }
  const spr = SPR["pu_" + kind], S = (R - T) * 2 - 2, x0 = cx - (S >> 1), y0 = cy - (S >> 1);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = spr.data[Math.floor(y * spr.h / S) * spr.w + Math.floor(x * spr.w / S)]; if (c >>> 24) buf[(y0 + y) * W + x0 + x] = c | 0xff000000; }
}
function edgeGlow(dir, r, g, b, k, depth = Math.round(18 * SC)) {
  for (let i = 0; i < depth; i++) {
    const kk = k * (1 - i / depth) ** 1.5;
    if (dir === 0 || dir === 2) { const y = dir === 0 ? i : H - 1 - i; for (let x = 0; x < W; x++) buf[y * W + x] = addLight(buf[y * W + x], r * kk, g * kk, b * kk); }
    else { const x = dir === 3 ? i : W - 1 - i; for (let y = 0; y < H; y++) buf[y * W + x] = addLight(buf[y * W + x], r * kk, g * kk, b * kk); }
  }
}
// Ledges (floor height changes) per column, near to far, so sprites behind a ledge are cut off.
const CLIPS = 12;
let clipD = new Float32Array(1), clipY = new Int16Array(1), clipN = new Uint8Array(1), camZ = null;
const FALL_G = 26; // walls/s²: a two-wall drop takes about 0.4 s
const LEDGE = makeTex((x, y) => { const n = 0.55 + rnd() * 0.35, lip = y < 3 ? 1.25 : 1; return rgb(110 * n * lip, 96 * n * lip, 84 * n * lip); });
const panoAt = (u, y, half) => pano[Math.max(0, Math.min(PANO_H - 1, PANO_H - 1 - Math.floor((half - y) / (H * 0.62) * PANO_H))) * PANO_W + u];
// One column of a ceiling plane at height eye + k/H: rows yTop..yBot, light blended every LSPAN rows.
// One column of floor at height eye − k/H: rows yTop..yBot (a stretch shorter than LSPAN takes one
// light look-up from its middle).
// Mix a pixel toward a colour by k. Works on the CPU picture (alpha 255) and on the GPU layer, where
// alpha says how much of the world under the pixel is hidden (caves-gl.js).
function mixPx(c, r, g, b, k) {
  const a = 255 - Math.round((255 - (c >>> 24)) * (1 - k));
  return ((a << 24) | Math.round(((c >>> 16) & 255) * (1 - k) + b * k) << 16 | Math.round(((c >>> 8) & 255) * (1 - k) + g * k) << 8 | Math.round((c & 255) * (1 - k) + r * k)) >>> 0;
}
// ── Wall splats (2026-12-11, owner: classic features): a scorch where a shot hits a wall, goo where a
// foe dies against one. Each sticks to the wall face for 40 s (fading the last 8), at most 60.
// Drawing only: kept here, never in the rules, so replays are unchanged.
const splats = [], MAX_SPLATS = 60, SPLAT_LIFE = 40000, SPLAT_FADE = 8000;
function addSplat(x, y, z, c, r, goo) {
  if (solidAt(x, y)) return;
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  let best = null, bd = 0.42;
  const face = (d, nx, ny, px, py) => { if (d < bd && solidAt(ix + nx + 0.5, iy + ny + 0.5)) { bd = d; best = [nx, ny, px, py]; } };
  face(fx, -1, 0, ix, y); face(1 - fx, 1, 0, ix + 1, y); face(fy, 0, -1, x, iy); face(1 - fy, 0, 1, x, iy + 1);
  if (!best) return;
  const [nx, ny, px, py] = best;
  // Never below the floor in front of the wall (a raised floor) or into the ceiling.
  const f0 = floorH(x, y), top = f0 + (roofH[iy * MW + ix] || 1);
  z = Math.max(f0 + r * 0.8, Math.min(top - r * 0.8, z));
  splats.push({ x: px - nx * 0.015, y: py - ny * 0.015, z, nx, ny, c, r, goo, t: performance.now(), seed: (Math.random() * 1e6) | 0 });
  if (splats.length > MAX_SPLATS) splats.shift();
}
const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function drawSplats(now, half, eye, inv) {
  const p = camView();
  for (let i = splats.length - 1; i >= 0; i--) {
    const s = splats[i], age = now - s.t;
    if (age > SPLAT_LIFE) { splats.splice(i, 1); continue; }
    const sx = s.x - p.x, sy = s.y - p.y;
    if (sx * s.nx + sy * s.ny <= 0) continue; // we're on the wall's far side
    const tX = inv * (p.dy * sx - p.dx * sy), tY = inv * (-p.py * sx + p.px * sy);
    if (tY <= 0.25 || tY > 14) continue;
    const cosA = (sx * s.nx + sy * s.ny) / Math.hypot(sx, sy);
    const cx = (W / 2) * (1 + tX / tY), cy = half + (eye - s.z) * H / tY, ry = s.r * H / tY, rx = ry * Math.max(0.2, cosA);
    if (ry < 0.7) continue;
    const fade = age > SPLAT_LIFE - SPLAT_FADE ? (SPLAT_LIFE - age) / SPLAT_FADE : 1;
    lightAt(s.x - s.nx * 0.05, s.y - s.ny * 0.05, fog(tY));
    const l = Math.min(1.2, (lr + lg + lb) / 3), cr = s.c[0] * l, cg = s.c[1] * l, cb = s.c[2] * l;
    const drip = s.goo ? ry * 1.6 : 0;
    for (let x = Math.max(0, Math.floor(cx - rx)); x < Math.min(W, Math.ceil(cx + rx)); x++) {
      if (Math.abs(zbuf[x] - tY) > 0.15) continue; // only on the wall face seen in this column
      let yEnd = H;
      for (let k = clipN[x] - 1; k >= 0; k--) if (clipD[x * CLIPS + k] < tY) { yEnd = Math.min(yEnd, clipY[x * CLIPS + k]); break; }
      const u = (x - cx) / rx, col = Math.floor((u + 1) * 6);
      const run = s.goo && hash(s.seed, col) > 0.55 ? drip * hash(col, s.seed) : 0;
      for (let y = Math.max(0, Math.floor(cy - ry)); y < Math.min(yEnd, Math.ceil(cy + ry + run)); y++) {
        const v = (y - cy) / ry, a = Math.atan2(v, u), edge = 0.72 + 0.28 * hash(s.seed, ((a + 3.2) * 2.2) | 0);
        const d = u * u + v * v;
        let k;
        // Three flat bands (pixel-art look, no soft blur): dense middle, then lighter rings.
        const e2 = edge * edge;
        if (d < e2) k = s.goo ? (d < e2 * 0.3 ? 0.9 : d < e2 * 0.65 ? 0.72 : 0.5) : (d < e2 * 0.3 ? 0.78 : d < e2 * 0.65 ? 0.55 : 0.32);
        else if (run && v > 0 && Math.abs(u - (col / 6 - 1 + 1 / 12)) < 0.08 && y < cy + ry * 0.6 + run) k = 0.7;
        else continue;
        k *= fade; if (k <= 0.02) continue;
        const o = y * W + x; buf[o] = mixPx(buf[o], cr, cg, cb, k);
      }
    }
  }
}
// ── GPU spans (caves-gl.js): with GLF on, the column walk records stretches instead of filling them ──
let GL = null, GLF = false, colF = -1, colC = -1, colS = -1, layer8 = null;
function span(x, yTop, yBot, type, tile, tx, v0, step, r, g, b, k, A, B, minF, maxF, glowRow, glow, eyeTile, eyeRow) {
  GL.grow(1);
  const s = GL.spans, o = GL.n * SPAN_FLOATS;
  s[o] = x; s[o + 1] = yTop; s[o + 2] = yBot; s[o + 3] = type; s[o + 4] = tile; s[o + 5] = tx; s[o + 6] = v0; s[o + 7] = step;
  s[o + 8] = r; s[o + 9] = g; s[o + 10] = b; s[o + 11] = k; s[o + 12] = A; s[o + 13] = B; s[o + 14] = minF; s[o + 15] = maxF;
  s[o + 16] = glowRow; s[o + 17] = glow; s[o + 18] = eyeTile; s[o + 19] = eyeRow;
  return GL.n++;
}
// Floor (near to far = up the screen) and ceiling (down the screen) stretches of one height and
// texture join into one span; the GPU picks each pixel's spot on the plane itself.
function glFloor(x, yTop, yBot, k, ft, flow) {
  if (yBot <= yTop) return;
  const tile = GL.tile(ft), kf = Math.fround(k), s = GL.spans;
  if (colF >= 0) { const o = colF * SPAN_FLOATS; if (s[o + 1] === yBot && s[o + 4] === tile && s[o + 5] === flow && s[o + 11] === kf) { s[o + 1] = yTop; return; } }
  colF = span(x, yTop, yBot, T_FLOOR, tile, flow, 0, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 0, -1, 0);
}
function glCeil(x, yTop, yBot, k, ct) {
  if (yBot <= yTop) return;
  const tile = GL.tile(ct), kf = Math.fround(k), s = GL.spans;
  if (colC >= 0) { const o = colC * SPAN_FLOATS; if (s[o + 2] === yTop && s[o + 4] === tile && s[o + 11] === kf) { s[o + 2] = yBot; return; } }
  colC = span(x, yTop, yBot, T_CEIL, tile, 0, 0, 0, 0, 0, 0, k, 0, 0, 0, 0, 0, 0, -1, 0);
}
function glSky(x, yTop, yBot, pu) {
  if (yBot <= yTop) return;
  const s = GL.spans;
  if (colS >= 0) { const o = colS * SPAN_FLOATS; if (s[o + 2] === yTop && s[o + 5] === pu) { s[o + 2] = yBot; return; } }
  colS = span(x, yTop, yBot, T_SKY, 0, pu, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0);
}
function floorSpan(x, yTop, yBot, k, ft, flow, rx, ry, half) {
  if (GLF) { glFloor(x, yTop, yBot, k, ft, flow); return; }
  const p = player; let r = 0, g = 0, b = 0, dr = 0, dg = 0, db = 0;
  if (yBot - yTop < LSPAN && yBot > yTop) { const dm = k / ((yTop + yBot) / 2 - half); (yBot - yTop < 3 ? cellLight : lightAt)(p.x + dm * rx, p.y + dm * ry, fog(dm)); r = Math.min(LMAX, lr); g = Math.min(LMAX, lg); b = Math.min(LMAX, lb); }
  // Perf (2026-12-11): 1/(row − horizon) from a table, and texture coordinates with bit ops
  // (open floor is never at a negative world coordinate), same pixels as before.
  const px = p.x, py = p.y, kx = k * rx * TEX, ky = k * ry * TEX, X = px * TEX, Y = py * TEX, long = yBot - yTop >= LSPAN;
  for (let y = yTop, o = yTop * W + x; y < yBot; y++, o += W) {
    if (long && (y - yTop) % LSPAN === 0) {
      const n = Math.min(LSPAN, yBot - y), d2 = k / (y + n - half);
      if (y === yTop) { const d = k / (y - half); lightAt(px + d * rx, py + d * ry, fog(d)); r = Math.min(LMAX, lr); g = Math.min(LMAX, lg); b = Math.min(LMAX, lb); }
      lightAt(px + d2 * rx, py + d2 * ry, fog(d2)); dr = (Math.min(LMAX, lr) - r) / n; dg = (Math.min(LMAX, lg) - g) / n; db = (Math.min(LMAX, lb) - b) / n;
    }
    const iv = INV[y - half], c = ft[((((Y + ky * iv) | 0) + flow) & (TEX - 1)) * TEX + (((X + kx * iv) | 0) & (TEX - 1))];
    buf[o] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * b) << 16 | Math.min(255, ((c >>> 8) & 255) * g) << 8 | Math.min(255, (c & 255) * r)) >>> 0;
    r += dr; g += dg; b += db;
  }
}
function ceilSpan(x, yTop, yBot, k, ct, rx, ry, half) {
  if (GLF) { glCeil(x, yTop, yBot, k, ct); return; }
  const p = player; let r = 0, g = 0, b = 0, dr = 0, dg = 0, db = 0;
  if (yBot - yTop < LSPAN) { const dm = k / (half - (yTop + yBot) / 2); (yBot - yTop < 3 ? cellLight : lightAt)(p.x + dm * rx, p.y + dm * ry, fog(dm)); r = Math.min(LMAX, lr); g = Math.min(LMAX, lg); b = Math.min(LMAX, lb); }
  const px = p.x, py = p.y, kx = k * rx * TEX, ky = k * ry * TEX, X = px * TEX, Y = py * TEX, long = yBot - yTop >= LSPAN;
  for (let y = yTop, o = yTop * W + x; y < yBot; y++, o += W) {
    if (long && (y - yTop) % LSPAN === 0) {
      const n = Math.min(LSPAN, yBot - y), d2 = k / Math.max(0.5, half - (y + n));
      if (y === yTop) { const d = k / (half - y); lightAt(px + d * rx, py + d * ry, fog(d)); r = Math.min(LMAX, lr); g = Math.min(LMAX, lg); b = Math.min(LMAX, lb); }
      lightAt(px + d2 * rx, py + d2 * ry, fog(d2)); dr = (Math.min(LMAX, lr) - r) / n; dg = (Math.min(LMAX, lg) - g) / n; db = (Math.min(LMAX, lb) - b) / n;
    }
    const iv = INV[half - y], c = ct[(((Y + ky * iv) | 0) & (TEX - 1)) * TEX + (((X + kx * iv) | 0) & (TEX - 1))];
    buf[o] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * b) << 16 | Math.min(255, ((c >>> 8) & 255) * g) << 8 | Math.min(255, (c & 255) * r)) >>> 0;
    r += dr; g += dg; b += db;
  }
}
// The wall face above a lower opening (rows yT..yB at distance d), in the level's main wall.
function wallSpan(x, yT, yB, d, side, rx, ry, low, sky) {
  const p = player, half0 = rowOf0(low, d), step = TEX * d / H;
  let wx = side === 0 ? p.y + d * ry : p.x + d * rx; wx -= Math.floor(wx);
  const tx = Math.floor(wx * TEX) & (TEX - 1), tex = TEXTURES["#"];
  lightAt(p.x + (d - 0.02) * rx, p.y + (d - 0.02) * ry, fog(d) * (side ? 0.7 : 0.88));
  const fk = sky ? 0 : d / H * 0.32;
  if (GLF) { span(x, yT, yB, T_WALL, GL.tile(tex), tx, (yT - half0) * step, step, lr, lg, lb, 0, half0, fk * 0.6, 0.3, 1e9, H + 1, 0, -1, 0); return; }
  let v = (yT - half0) * step;
  for (let y = yT; y < yB; y++) {
    const c = tex[((((v | 0) % TEX) + TEX) % TEX) * TEX + tx], f = Math.max(0.3, 1 - (half0 - y) * fk * 0.6); v += step;
    buf[y * W + x] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * lb * f) << 16 | Math.min(255, ((c >>> 8) & 255) * lg * f) << 8 | Math.min(255, (c & 255) * lr * f)) >>> 0;
  }
}
let rowOf0 = () => 0;
const COL_T = new Uint32Array(TEX), COL_E = new Uint32Array(TEX);
function shadeColumn(tex, tx, r, g, b, out) {
  for (let i = 0; i < TEX; i++) { const c = tex[i * TEX + tx]; out[i] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * b) << 16 | Math.min(255, ((c >>> 8) & 255) * g) << 8 | Math.min(255, (c & 255) * r)) >>> 0; }
}
function render() {
  // Whole pixels: on an odd-height canvas H / 2 lands between rows, and the floor rows
  // were then written half a row (= half the screen) to the side.
  const p = camView(), now = performance.now(), flowY = Math.floor(now / 90) & (TEX - 1);
  feelTick(Math.min(0.1, (now - (feel.last || now)) / 1000), now); feel.last = now;
  const mo = settings.motion && state === "play";
  // The horizon moves for the recoil kick and a hit's shake (a look up/down by shearing).
  const half = (H >> 1) + (mo ? Math.round((-p.kick * GFX.horizon + feel.sy) * SC) : 0);
  // Eye height follows the floor (smoothly, so a step reads as a step, not a jump cut).
  const fz = floorH(p.x, p.y);
  // Falling (v14, owner 2026-12-05: "no falling motion"): off a ledge the eye drops with gravity and
  // lands with a dip, a thud and a shake; a step up still eases. Drawing only (the rules put you on
  // the lower floor at once, so replays are unchanged).
  const fdt = Math.min(0.05, (now - (feel.fallAt || now)) / 1000); feel.fallAt = now;
  if (camZ === null || fz - camZ > 1.2 || camZ - fz > 6) { camZ = fz; feel.vz = 0; }
  else if (camZ > fz + 0.01 && (feel.vz > 0 || camZ - fz > 0.3)) {
    feel.vz = (feel.vz || 0) + FALL_G * fdt; camZ -= feel.vz * fdt;
    if (camZ <= fz) {
      const k = Math.min(1, feel.vz / 9); camZ = fz; feel.vz = 0;
      if (mo) { feel.dip = Math.min(0.2, 0.05 + 0.15 * k); feel.shake = 0.12 + 0.12 * k; feel.shakeMag = 1 + 2 * k; }
      sfx.land(k); rumble(120 + 120 * k, 0.3 + 0.5 * k);
    }
  } else { feel.vz = 0; camZ += (fz - camZ) * 0.22; }
  const eye = camZ + 0.5 + (mo ? feel.bobZ - feel.dip : 0);
  updateLight(now);
  if (toonDraw(p, now, half, eye, mo)) return;
  GLF = !!GL && settings.gpu && GL.ok && !showMap && !window.__forceCPU;
  if (GLF) {
    buf.fill(0); GL.resize(W, H); GL.setLight(LR, LG, LB, MW, MH);
    if (pano) GL.setPano(pano, PANO_W, PANO_H);
  }
  const r0x = p.dx - p.px, r0y = p.dy - p.py, r1x = p.dx + p.px, r1y = p.dy + p.py;
  { let oi = 0; for (const s of shots) s.c = s.w ? shotColour(s.w.shot.color, now) : ownShot(oi++, now); }
  const rowOf = (h, d) => half + (eye - h) * H / d; // screen row of height h at distance d
  rowOf0 = rowOf;
  // walls + floors, column by column, near to far
  for (let x = 0; x < W; x++) {
    const cam = 2 * x / W - 1, rx = p.dx + p.px * cam, ry = p.dy + p.py * cam;
    colF = colC = colS = -1;
    let mx = Math.floor(p.x), my = Math.floor(p.y);
    const ddx = Math.abs(1 / rx), ddy = Math.abs(1 / ry);
    const stx = rx < 0 ? -1 : 1, sty = ry < 0 ? -1 : 1;
    let sdx = (rx < 0 ? p.x - mx : mx + 1 - p.x) * ddx, sdy = (ry < 0 ? p.y - my : my + 1 - p.y) * ddy;
    let side = 0, cell = null, doorHit = null, d0 = 1e-4, hc = fh[my * MW + mx] || 0, yb = H, nClip = 0;
    let ci0 = my * MW + mx, cc = roofH[ci0] || 1, cs = skyCell[ci0], yt = 0;
    const pu = pano ? ((Math.floor((Math.atan2(ry, rx) / (2 * Math.PI) + 1) * PANO_W) % PANO_W)) : 0;
    for (let i = 0; i < 160; i++) {
      const d1 = Math.min(sdx, sdy);
      // this cell's ceiling (or sky) from d0 to d1 (only seen from below)
      if (cc > eye && yt < half) {
        const k = (cc - eye) * H, yTop = Math.max(yt, Math.floor(half - k / d0)), yBot = Math.min(half, yb, Math.floor(half - k / d1));
        if (cs) { if (GLF) glSky(x, yTop, yBot, pu); else for (let y = yTop; y < yBot; y++) buf[y * W + x] = panoAt(pu, y, half); }
        else if (yBot > yTop) ceilSpan(x, yTop, yBot, k, ceilAt[my * MW + mx] || baseCeil, rx, ry, half);
        if (yBot > yt) yt = yBot;
      }
      // this cell's floor from d0 to d1 (only seen from above)
      if (hc < eye) {
        const k = (eye - hc) * H, yTop = Math.max(half + 1, Math.ceil(half + k / d1)), yBot = Math.min(yb, Math.ceil(half + k / d0));
        // This stretch of floor is all this cell's: one texture, light blended every LSPAN rows.
        const ft = floorAt[my * MW + mx] || baseFloor;
        floorSpan(x, yTop, yBot, k, ft, FLOWING.has(ft) ? flowY : 0, rx, ry, half);
        if (yTop < yb) yb = yTop;
      }
      if (sdx < sdy) { sdx += ddx; mx += stx; side = 0; } else { sdy += ddy; my += sty; side = 1; }
      cell = map[my]?.[mx];
      const bi = my * MW + mx, blk = mx >= 0 && my >= 0 && mx < MW && my < MH && isBlock[bi] === 1;
      let open = cell === "." || blk;
      // A lower ceiling ahead: the wall face hanging above the opening (the lintel).
      if ((open || DOOR_CHARS.has(cell)) && my >= 0 && my < MH && mx >= 0 && mx < MW) {
        const ni = my * MW + mx, cn = roofH[ni] || 1;
        if (cn < cc && yt < yb) {
          const yT = Math.max(yt, Math.floor(rowOf(cc, d1))), yB = Math.min(yb, Math.ceil(rowOf(cn, d1)));
          if (yB > yT) { wallSpan(x, yT, yB, d1, side, rx, ry, cn, cs); yt = yB; }
        }
        cc = cn; cs = skyCell[ni];
      }
      if (!open && DOOR_CHARS.has(cell)) {
        // Hit the door slab in the middle of the cell, unless the ray passes the open part.
        const dr = doors.get(my * MW + mx);
        if (dr) {
          const t = dr.alongX ? (my + 0.5 - p.y) / ry : (mx + 0.5 - p.x) / rx;
          const hx = p.x + t * rx, hy = p.y + t * ry;
          if (t > 0 && Math.floor(hx) === mx && Math.floor(hy) === my) {
            const u = (dr.alongX ? hx : hy) - (dr.alongX ? mx : my);
            if (u >= dr.open) { doorHit = { t, u: u - dr.open }; break; }
          }
          open = true;
        }
      }
      if (!open) break;
      // a step up: draw its face; a drop: the edge hides what's below it
      const hn = blk ? blockH[bi] : fh[my * MW + mx] || 0;
      if (hn !== hc) {
        if (hn > hc) {
          const yT = Math.max(yt, Math.floor(rowOf(hn, d1))), yB = Math.min(yb, Math.ceil(rowOf(hc, d1)));
          if (yT < yB) {
            let wx = side === 0 ? p.y + d1 * ry : p.x + d1 * rx; wx -= Math.floor(wx);
            const tx = Math.floor(wx * TEX) & (TEX - 1), st = TEX * d1 / H;
            lightAt(p.x + (d1 - 0.02) * rx, p.y + (d1 - 0.02) * ry, fog(d1) * (side ? 0.62 : 0.8));
            let v = (yT - rowOf(hn, d1)) * st;
            const face = blk ? TEXTURES[cell] : LEDGE;
            if (GLF) span(x, yT, yB, T_WALL, GL.tile(face), tx, v, st, Math.min(LMAX, lr), Math.min(LMAX, lg), Math.min(LMAX, lb), 0, 0, 0, 1, 1, H + 1, 0, -1, 0);
            else for (let y = yT; y < yB; y++) { buf[y * W + x] = shade3(face[((v | 0) & (TEX - 1)) * TEX + tx], lr, lg, lb); v += st; }
            yb = yT;
          }
        }
        if (nClip < CLIPS) { clipD[x * CLIPS + nClip] = d1; clipY[x * CLIPS + nClip] = yb; nClip++; }
        hc = hn;
      }
      d0 = d1;
    }
    clipN[x] = nClip;
    if (mx >= 0 && my >= 0 && mx < MW && my < MH) seen[my * MW + mx] = 1;
    const perp = doorHit ? doorHit.t : side === 0 ? sdx - ddx : sdy - ddy;
    zbuf[x] = perp;
    // the wall from the ceiling down to the floor in front of it
    const yWall = rowOf(cc, perp), top = Math.max(yt, Math.floor(yWall)), bot = Math.min(yb, Math.ceil(rowOf(hc, perp))) - 1;
    if (doorHit && hc < eye) { // a door slab sits mid-cell: the doorway's floor in front of it
      const k = (eye - hc) * H, fy = Math.max(half + 1, Math.ceil(half + k / perp));
      if (fy < yb) { const ft = floorAt[my * MW + mx] || baseFloor; floorSpan(x, fy, yb, k, ft, 0, rx, ry, half); yb = fy; }
    }
    if (top > yt && cc > eye) { // ... and the ceiling between the doorway and it
      if (cs) { if (GLF) glSky(x, yt, top, pu); else for (let y = yt; y < top; y++) buf[y * W + x] = panoAt(pu, y, half); }
      else ceilSpan(x, yt, Math.min(top, half), (cc - eye) * H, ceilAt[my * MW + mx] || baseCeil, rx, ry, half);
    }
    let wx = side === 0 ? p.y + perp * ry : p.x + perp * rx; wx -= Math.floor(wx);
    let tx = Math.floor(wx * TEX); if ((side === 0 && rx > 0) || (side === 1 && ry < 0)) tx = TEX - tx - 1;
    if (doorHit) tx = Math.min(TEX - 1, Math.floor(doorHit.u * TEX));
    // An eye or the exit is one wall tall; above it, the plain wall it's set in (looks: that wall).
    const isEye = cell === "O" || cell === "o", lowOnly = isEye || cell === "D";
    const look = cell === "S" || cell === "U" || lowOnly ? looks.get(my * MW + mx) || (lowOnly ? "#" : cell) : cell;
    const fr = wallFrames[look];
    let tex = fr ? fr[(Math.floor(now / 380) + mx * 7 + my * 13) % fr.length] : TEXTURES[look] || TEXTURES["#"];
    // An eye is one carving at eye level; the wall above it is the plain wall it's cut into.
    const eyeTexNow = isEye ? (eyes[look] || eyes["#"])[cell === "o" ? 2 : Math.floor(now / 380) % 2] : cell === "D" ? TEXTURES.D : null, eyeRow = lowOnly ? rowOf(hc + 1, perp) : 0;
    const hx = p.x + perp * rx, hy = p.y + perp * ry;
    const step = TEX * perp / H;
    // Light just in front of the wall face (shots and lamps included: see updateLight).
    lightAt(hx - rx * 0.02, hy - ry * 0.02, fog(perp) * (side ? 0.78 : 1));
    let tpos = (top - yWall) * step;
    if (look === "W") tpos -= (now / 30) % TEX;
    const wr = Math.min(LMAX, lr), wg = Math.min(LMAX, lg), wb = Math.min(LMAX, lb);
    // Above head height an indoor wall fades into the dark (a tall hall reads as tall); a wall under
    // the open sky stays lit to the top.
    const fadeTo = !cs && cc > 1.5 ? rowOf(1.25, perp) : -1, fadeK = perp / H * 0.32;
    // A secret wall that looks like the wall around it gives itself away only by a faint warm glow
    // along its foot that slowly breathes.
    const glowRow = cell === "S" && looks.has(my * MW + mx) ? rowOf(hc + 0.14, perp) : H + 1, glow = 0.5 + 0.5 * Math.sin(now / 600);
    // Perf (2026-12-11): a tall (near) column repeats its 32 texels many times, so shade them once
    // and copy; only the fading top and the secret glow still shade per pixel. Same pixels.
    if (GLF) { if (bot >= top) span(x, top, bot + 1, T_WALL, GL.tile(tex), tx, tpos, step, wr, wg, wb, 0, fadeTo, fadeK, 0.28, 1, glowRow, glow, eyeTexNow ? GL.tile(eyeTexNow) : -1, eyeRow); continue; }
    const fast = bot - top > 40;
    if (fast) { shadeColumn(tex, tx, wr, wg, wb, COL_T); if (eyeTexNow) shadeColumn(eyeTexNow, tx, wr, wg, wb, COL_E); }
    for (let y = top; y <= bot; y++) {
      if (fast && y >= fadeTo && y < glowRow) { buf[y * W + x] = (eyeTexNow && y >= eyeRow ? COL_E : COL_T)[(tpos | 0) & (TEX - 1)]; tpos += step; continue; }
      const c = (eyeTexNow && y >= eyeRow ? eyeTexNow : tex)[(((tpos | 0) & (TEX - 1)) * TEX) + tx]; tpos += step;
      const f = y < fadeTo ? Math.max(0.28, 1 - (fadeTo - y) * fadeK) : 1;
      if (y >= glowRow) { const g = 1 + 0.55 * glow; buf[y * W + x] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * wb * 0.7 + 10) << 16 | Math.min(255, ((c >>> 8) & 255) * wg * g + 18 * glow) << 8 | Math.min(255, (c & 255) * wr * g + 30 * glow)) >>> 0; continue; }
      buf[y * W + x] = ((255 << 24) | Math.min(255, ((c >>> 16) & 255) * wb * f) << 16 | Math.min(255, ((c >>> 8) & 255) * wg * f) << 8 | Math.min(255, (c & 255) * wr * f)) >>> 0;
    }
  }
  if (splats.length) drawSplats(now, half, eye, 1 / (p.px * p.dy - p.dx * p.py));
  // sprites, far to near
  const sprites = [];
  for (const t of things) {
    let spr, scale = 0.62, lift = 0;
    if (isFoe(t)) {
      // The Gatekeeper shows its back (no shield) once you're behind it.
      const behind = t.kind === "keeper" && (t.broken || Math.cos(t.face) * (p.x - t.x) + Math.sin(t.face) * (p.y - t.y) < 0);
      // A lit Like Bomb blinks white faster and faster.
      const lit = t.kind === "heart" && t.lit && Math.floor((simMs - t.lit) / Math.max(40, 120 - (simMs - t.lit) / 5)) % 2 === 0;
      const set = t.kind === "phone" && t.armour > 0 ? SPR.phoneCase : behind ? SPR.keeperBack : lit ? SPR.heartLit : SPR[t.kind];
      const fr = t.kind === "ad" ? Math.floor(now / 250) : t.kind === "video" ? Math.floor(now / 400) : t.kind === "hub" ? (Math.sin(now / 160) > 0 ? 1 : 0) : t.kind === "eye" ? (Math.sin(t.phase * 0.2) > 0.9 ? 1 : 0) : Math.floor(t.phase || 0);
      spr = set[fr % 2]; if (t.kind === "bear") scale = 1.1; if (t.kind === "phone") scale = 0.7;
      if (FOES[t.kind]) { scale = FOES[t.kind].scale; lift = FOES[t.kind].lift || 0; if (t.kind === "bat") lift += Math.sin(t.phase * 0.4) * 0.05; }
    }
    else if (t.kind === "badge") { spr = SPR.badge[t.b]; scale = 0.42; lift = 0.12 + Math.sin(now / 300) * 0.04; }
    else if (t.kind === "ammo") { spr = t.big ? SPR.ammoBig : SPR.ammo; scale = 0.4; }
    else if (t.kind === "decor") { spr = SPR[t.d]; scale = DECOR_SCALE[t.d] ?? 0.38; }
    else if (t.kind === "idol") { spr = SPR.idol; scale = 0.42; lift = 0.06 + Math.sin(now / 350) * 0.03; }
    else if (t.kind === "power") { spr = SPR["pu_" + t.pu]; scale = 0.4; lift = 0.14 + Math.sin(now / 260) * 0.05; }
    else if (t.kind === "health" && t.big) { spr = SPR.healthBig; scale = 0.42; }
    else { spr = SPR[t.kind]; scale = 0.4; }
    sprites.push({ age: t.dieAt ? simMs - t.dieAt : 0, x: t.x, y: t.y, z: t.kind === "bat" ? Math.max(floorH(t.x, t.y), camZ - 0.1) : floorH(t.x, t.y), spr, scale: t.elite || t.crown ? scale * 1.15 : scale, lift, flash: t.flash > 0, dying: !!t.dieAt });
    if ((t.elite || t.crown) && !t.dieAt) sprites.push({ x: t.x + p.dx * -0.01, y: t.y + p.dy * -0.01, z: sprites.at(-1).z, spr: SPR.crown, scale: 0.2, lift: lift + scale * 1.15 - 0.03, bright: true });
  }
  for (const s of shots) {
    const st = s.w ? shotStyle(s.w.shot.shape) : SST, z = s.z ?? floorH(s.x, s.y), mid = 0.31;
    sprites.push({ x: s.x, y: s.y, z, mask: s.mask || SHOT, c: s.c, scale: st.scale, lift: mid - st.scale / 2, spin: st.spin, mine: !s.w });
    // Trail (2026-11-25): glows drawn back along the flight path — a tracer for bolts/rails,
    // smoke behind the heavy shots, a wobbling sparkle for magic, embers for fire.
    if (s.vx == null || !s.c) continue;
    const age = 1.4 - (s.life ?? 1.4), sp = Math.hypot(s.vx, s.vy) || 1, nx = -s.vy / sp, ny = s.vx / sp;
    for (let i = 1; i <= st.n; i++) {
      const tt = i * st.len / st.n; if (tt > age) break;
      const f = i / (st.n + 1); let x = s.x - s.vx * tt, y = s.y - s.vy * tt, c = s.c, k = 0.95 * (1 - f), sc = st.scale * (1.15 - 0.6 * f);
      if (st.wiggle) { const o = Math.sin(now / 40 + i * 1.3) * st.wiggle * f; x += nx * o; y += ny * o; k *= 0.5 + 0.5 * Math.abs(Math.sin(now / 60 + i)); }
      if (st.smoke) { const g = 70 + 40 * f; c = [c[0] * (1 - f) + g * f, c[1] * (1 - f) + g * f, c[2] * (1 - f) + g * f]; sc = st.scale * (0.7 + 0.5 * f); k *= 0.6; }
      if (st.embers) { x += (Math.random() - 0.5) * 0.06; y += (Math.random() - 0.5) * 0.06; c = f < 0.4 ? [255, 210, 80] : [255, 110 - 60 * f, 30]; }
      sprites.push({ glow: true, x, y, z, c, k, scale: sc, lift: mid - sc / 2, core: !st.smoke && i < 3, mine: !s.w });
    }
  }
  if (ROYALE && royale) royaleSprites(sprites, now);
  for (const s of spits) sprites.push({ x: s.x, y: s.y, z: floorH(s.x, s.y), spr: s.spr ? SPR[s.spr] : SLIME, scale: s.spr ? 0.32 : 0.4, lift: s.spr ? 0.22 : 0.1 });
  for (const s of sprites) s.d = (p.x - s.x) ** 2 + (p.y - s.y) ** 2;
  sprites.sort((a, b) => b.d - a.d);
  const inv = 1 / (p.px * p.dy - p.dx * p.py);
  for (const s of sprites) {
    const sx = s.x - p.x, sy = s.y - p.y;
    const tX = inv * (p.dy * sx - p.dx * sy), tY = inv * (-p.py * sx + p.px * sy);
    if (tY <= 0.1) continue;
    // 2026-11-26: your own shot starts 0.3 tiles from the camera, where H / tY made it a screen-sized
    // block over the gun. Hidden until 0.9 tiles out (the muzzle flash covers it), then fades in.
    if (s.mine && tY < SHOT_NEAR) continue;
    const scrX = Math.floor((W / 2) * (1 + tX / tY));
    // A dying enemy squashes flat over a third of a second.
    const sq = s.dying ? Math.min(1, s.age / 350) : 0, base = (H / tY) * s.scale;
    const size = Math.floor(base * (1 + 0.3 * sq)), sizeY = Math.max(1, Math.floor(base * (1 - 0.72 * sq)));
    const floorY = Math.floor(half + (eye - (s.z || 0)) * H / tY - (s.lift || 0) * (1 - sq) * (H / tY));
    const y0 = floorY - (s.mask ? size : sizeY), x0 = scrX - (size >> 1), f = fog(tY);
    lightAt(s.x, s.y, s.dying ? f * 0.5 : f); const sr = lr, sg = lg, sb = lb;
    if (s.glow) { drawGlow(s, scrX, floorY - size / 2, size, tY, s.mine ? Math.min(1, (tY - SHOT_NEAR) / 0.4) : 1); continue; }
    if (s.mask) { drawShot(s, x0, y0, size, tY); continue; }
    for (let x = Math.max(0, x0); x < Math.min(W, x0 + size); x++) {
      if (tY >= zbuf[x]) continue;
      const tx = Math.floor((x - x0) * s.spr.w / size);
      let yEnd = Math.min(H, floorY);
      for (let k = clipN[x] - 1; k >= 0; k--) if (clipD[x * CLIPS + k] < tY) { yEnd = Math.min(yEnd, clipY[x * CLIPS + k]); break; }
      for (let y = Math.max(0, y0); y < yEnd; y++) {
        const c = s.spr.data[Math.floor((y - y0) * s.spr.h / sizeY) * s.spr.w + tx];
        if (c) buf[y * W + x] = s.flash ? rgb(255, 255, 255) : s.bright ? c : shade3(c, sr, sg, sb);
      }
    }
  }
  // sparks and bits
  for (const q of parts) {
    const sx = q.x - p.x, sy = q.y - p.y, tX = inv * (p.dy * sx - p.dx * sy), tY = inv * (-p.py * sx + p.px * sy);
    if (tY <= 0.15) continue;
    const x = Math.floor((W / 2) * (1 + tX / tY)), y = Math.floor(half + (eye - q.z) * H / tY), r = Math.max(1, Math.round(H / tY * 0.035));
    const k = Math.min(1, q.life / q.max * 2), c = shade(q.c, Math.max(0.3, fog(tY)) * k + (1 - k) * 0.3);
    for (let yy = y - r; yy < y; yy++) for (let xx = x - (r >> 1); xx < x - (r >> 1) + r; xx++) if (xx >= 0 && xx < W && yy >= 0 && yy < H && tY < zbuf[xx]) buf[yy * W + xx] = c;
  }
  // launcher
  const bob = Math.sin(performance.now() / 160) * (Math.abs(touch.mx) + Math.abs(touch.my) + Math.abs(gpad.mx) + Math.abs(gpad.my) + (keys.size ? 1 : 0) > 0 ? 2 * SC : 0);
  if (player.flash > 0) { const c = ownFlash(now); for (let y = Math.round(H - 70 * SC); y < H; y++) for (let x = Math.round(W / 2 - 40 * SC); x < W / 2 + 50 * SC; x++) { const k = 0.5 * (1 - Math.hypot(x - W / 2 - 6 * SC, y - H + 40 * SC) / (60 * SC)); if (k > 0) buf[y * W + x] = addLight(buf[y * W + x], c[0] * k, c[1] * k, c[2] * k); } }
  lightAt(p.x, p.y, 1); const gr = Math.max(0.55, lr), gg = Math.max(0.55, lg), gb = Math.max(0.55, lb);
  // Each type kicks its own way (GUN_FX): the cannon slams down, the staff thrusts, the blade swings.
  const kk = player.kick, G = 2 * SC;
  let kx = (GFX.kick?.[0] || 0) * kk, ky = (GFX.kick?.[1] || 0) * kk;
  if (GFX.jitter && kk > 0) { kx += (Math.random() * 2 - 1) * GFX.jitter * kk; ky += (Math.random() * 2 - 1) * GFX.jitter * kk; }
  if (GFX.swing) { const sw = Math.sin(kk * Math.PI); kx = -38 * sw; ky = -8 * sw; }
  const gw = Math.round(GUN.w * G), gh = Math.round(GUN.h * G);
  const gx = Math.round(W / 2 - gw / 2 + (12 + kx) * SC), gy = H - gh + Math.round((12 + ky) * SC + bob);
  for (let y = Math.max(0, -gy); y < gh && gy + y < H; y++) {
    const row = Math.floor(y * GUN_HD.h / gh) * GUN_HD.w, o = (gy + y) * W;
    for (let x = Math.max(0, -gx); x < gw && gx + x < W; x++) {
      const c0 = GUN_HD.data[row + Math.floor(x * GUN_HD.w / gw)]; if (c0) buf[o + gx + x] = shade3(c0, gr, gg, gb);
    }
  }
  gunGlow(gx, gy, G, now);
  if (player.slime > 0) {
    const k = Math.min(1, player.slime) * 0.55;
    for (let i = 0; i < buf.length; i++) { const c = buf[i], x = ((i % W) / SC) | 0, y = ((i / W | 0) / SC) | 0; const drip = ((x * 7 + (y >> 2) * 13) % 23 === 0) || ((x >> 3) % 5 === 2 && y < (40 + ((x * 37) % 50)) * Math.min(1, player.slime)); const kk = drip ? Math.min(0.9, k * 1.8) : k;
      buf[i] = (((255 - Math.round((255 - (c >>> 24)) * (1 - kk))) << 24) | Math.round(((c >>> 16) & 255) * (1 - kk) + 40 * kk) << 16 | Math.round(((c >>> 8) & 255) * (1 - kk) + 220 * kk) << 8 | Math.round((c & 255) * (1 - kk) + 50 * kk)) >>> 0; }
  }
  if (player.hurt > 0 && !GLF) for (let i = 0; i < buf.length; i += 1) { const c = buf[i]; buf[i] = ((255 << 24) | ((c >>> 16) & 255) * 0.6 << 16 | ((c >>> 8) & 255) * 0.6 << 8 | Math.min(255, (c & 255) + 70)) >>> 0; }
  if (boss && boss.hp > 0 && boss.seen) {
    const bw = Math.floor(W * 0.6), bx = (W - bw) >> 1, fill = Math.floor(bw * boss.hp / boss.max);
    const y0 = Math.round(6 * SC), y1 = Math.round(11 * SC), e = Math.max(1, Math.round(SC));
    for (let y = y0; y < y1; y++) for (let x = bx - e; x < bx + bw + e; x++) buf[y * W + x] = x - bx < fill && x >= bx && y >= y0 + e && y < y1 - e ? rgb(235, 60, 80) : rgb(20, 16, 28);
  }
  // A Pop-up Ad up close covers part of the screen for a moment.
  if (player.popup > 0) {
    const bw = Math.floor(W * 0.55), bh = Math.floor(H * 0.42), bx = Math.floor((W - bw) * player.popupX), by = Math.floor(H * 0.18);
    for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
      const edge = x < bx + SC || x >= bx + bw - SC || y < by + SC || y >= by + bh - SC, bar = y < by + 10 * SC, close = bar && x > bx + bw - 11 * SC;
      const stripe = y > by + bh * 0.35 && y < by + bh * 0.6 && (((x - bx) / (8 * SC)) | 0) % 2;
      buf[y * W + x] = edge ? rgb(16, 14, 20) : close ? rgb(225, 50, 60) : bar ? rgb(44, 96, 210) : stripe ? rgb(255, 210, 63) : rgb(245, 245, 250);
    }
  }
  if (showMap) drawMap(now);
  // Crosshair in the shot colour, dimmed.
  if (state === "play") { const c = shotColour(WEAPON.shot.color, now), cx = W >> 1, cy = H >> 1; const d = Math.max(1, Math.round(SC)); for (const [x, y] of CROSS_PTS[T3skin.cross] || CROSS_PTS[""]) for (let j = 0; j < d; j++) for (let i = 0; i < d; i++) { const q = (cy + y * d + j) * W + cx + x * d + i; buf[q] = addLight(buf[q], c[0] * 0.7, c[1] * 0.7, c[2] * 0.7); } }
  // Hit marker: the crosshair ticks white on a hit, red on a kill.
  if (state === "play" && feel.mark && now - feel.mark.t < (feel.mark.kill ? 220 : 120)) {
    const cx = W >> 1, cy = H >> 1, c = feel.mark.kill ? rgb(255, 70, 70) : rgb(255, 255, 255);
    const d = Math.max(1, Math.round(SC));
    for (const [ax, ay] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let i = 4 * d; i <= (feel.mark.kill ? 7 : 6) * d + d - 1; i++) for (let w = 0; w < d; w++) { const x = cx + ax * i + w, y = cy + ay * i; if (x >= 0 && x < W && y >= 0 && y < H) buf[y * W + x] = c; }
  }
  // Where the hit came from: a red glow on that side (front = top, behind = bottom).
  if (state === "play" && feel.hurtDir && now - feel.hurtDir.t < 700) {
    const a = feel.hurtDir.ang, k = (1 - (now - feel.hurtDir.t) / 700) * (feel.hurtDir.big ? 0.9 : 0.6);
    edgeGlow(Math.abs(a) < 0.7 ? 0 : Math.abs(a) > 2.4 ? 2 : a > 0 ? 1 : 3, 255, 30, 20, k);
  }
  if (state === "play" && feel.flash && now - feel.flash.t < 220) {
    const k = 0.35 * (1 - (now - feel.flash.t) / 220), [r, g, b] = feel.flash.c; for (let d = 0; d < 4; d++) edgeGlow(d, r, g, b, k, Math.round(10 * SC));
    // A quick wash over the whole picture for the first 120 ms (the classic pickup flash).
    if (now - feel.flash.t < 120) { const w = 0.16 * (1 - (now - feel.flash.t) / 120), wr = r * w, wg = g * w, wb = b * w; for (let i = 0; i < buf.length; i++) buf[i] = addLight(buf[i], wr, wg, wb); }
  }
  // An active power-up: a soft glow in its colour at the edges (blinking its last 2 s) and a ring in
  // the bottom-left corner, just above the face, that empties as it runs out.
  if (state === "play" && player.pu) {
    const P = POWERUPS[player.pu], left = Math.max(0, player.puUntil - simMs), f = left / P.ms, [r, g, b] = P.c;
    if (left > 2000 || Math.floor(now / 150) % 2) { const k = 0.16 + 0.06 * Math.sin(now / 160); for (let d = 0; d < 4; d++) edgeGlow(d, r, g, b, k, Math.round(12 * SC)); }
    puRing(player.pu, f, now);
  }
  // Low health: a red pulse at the edges.
  if (state === "play" && player.hp > 0 && player.hp < 30) {
    const k = 0.35 + 0.25 * Math.sin(now / 180);
    const E = 14 * SC;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const e = Math.min(x, W - 1 - x, y, H - 1 - y); if (e < E) { const kk = k * (1 - e / E); buf[y * W + x] = addLight(buf[y * W + x], 255 * kk, 0, 0); } }
  }
  if (GLF) {
    if (!layer8 || layer8.buffer !== frame.data.buffer) layer8 = new Uint8Array(frame.data.buffer);
    GL.draw({ W, H, half, pos: [p.x, p.y], dir: [p.dx, p.dy], plane: [p.px, p.py], lmax: LMAX, shift: mo ? Math.round(feel.sx * SC) : 0, layer: layer8, hurt: player.hurt > 0 });
    ctx.drawImage(GL.canvas, 0, 0);
  } else ctx.putImageData(frame, mo ? Math.round(feel.sx * SC) : 0, 0);

  hudSync();
}
function hudSync() {
  $("hp").textContent = Math.max(0, Math.round(player.hp));
  $("ammo").textContent = player.ammo;
  if (ROYALE && royale) {
    $("bananas").textContent = me.kills;
    $("clock").textContent = fmt(Math.max(0, VS.TIME - royale.time) * 1000);
  } else {
    $("bananas").textContent = player.bananas;
    $("clock").textContent = fmtRun(state === "play" ? runTime() : clearTime);
    const label = replay ? "replay" : "time";
    if (clockLabel.textContent !== label) clockLabel.textContent = label;
  }
  drawFace();
}


// ── Cartoon 3D (caves-3d.js): drawing only, behind the pause-menu "Look" switch ──
// The rules, replays and boards never see it. It takes over the picture for cave 1 (the slice);
// everything else, and any phone without WebGL 2, stays on the classic renderer above.
let T3 = null, T3loading = false, T3failed = false, T3level = -1, T3canvas = null, T3rect = "";
// Gun look. In the dApp it is only what this wallet owns (the shop page saves the pick, the worker says what is owned);
// elsewhere the ?skin= / ?tracer= preview still works.
const T3skin = { finish: "classic", tracer: null, gun: "", flash: null, spark: null, kill: "", cross: "", hud: "" };
/** The colour of this player's i-th shot: a chosen tracer, else the finish's ammo, else the gun's own. */
const ownFlash = (now) => T3skin.flash || ownShot(0, now);
const ownShot = (i, now) => T3skin.tracer || finishAmmoColour(T3skin.finish, i, now) || shotColour(WEAPON.shot.color, now);
let appLooks = { finishes: [], tracers: false, guns: [], flash: false, sparks: false, kills: false, cross: false, hud: false };
const HEX6 = /^#[0-9a-f]{6}$/i, rgbOf = (t) => (HEX6.test(t) ? [1, 3, 5].map((i) => parseInt(t.slice(i, i + 2), 16)) : null);
/** Crosshair shapes (dots around the centre, in pixels): the plain cross every player has, and the bought styles. */
const CROSS_PTS = {
  "": [[-3, 0], [-2, 0], [2, 0], [3, 0], [0, -3], [0, -2], [0, 2], [0, 3]],
  dot: [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]],
  ring: [[-3, -1], [-3, 0], [-3, 1], [3, -1], [3, 0], [3, 1], [-1, -3], [0, -3], [1, -3], [-1, 3], [0, 3], [1, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]],
  diamond: [[-3, 0], [-2, -1], [-1, -2], [0, -3], [1, -2], [2, -1], [3, 0], [2, 1], [1, 2], [0, 3], [-1, 2], [-2, 1]],
  chevron: [[-3, -3], [-2, -2], [-1, -1], [3, -3], [2, -2], [1, -1], [0, 0], [-3, 3], [-2, 2], [3, 3], [2, 2]],
};
const KILL_PACK = ["coin", "boing", "chime", "zap"], CROSS_STYLES = ["dot", "ring", "diamond", "chevron"], HUD_FRAMES = ["jungle", "gold", "neon", "chrome"];
function applyLooks() {
  const q = APP ? new URLSearchParams() : new URLSearchParams(location.search), pick = (k) => q.get(k) || store.get(k) || "";
  // The Founders Pack carries all five finishes: until they pick another, a founder's gun is the gold one.
  const founder = APP && ["chrome", "gold", "holo", "neon", "camo"].every((x) => appLooks.finishes.includes(x));
  let f = pick("skin") || (founder ? "gold" : "classic"), t = pick("tracer"), gun = pick("gun"), fl = pick("flash"), sp = pick("spark"), kill = pick("kill"), cross = pick("cross"), hud = pick("hud");
  if (APP) {
    if (f !== "classic" && !appLooks.finishes.includes(f)) f = "classic";
    if (!appLooks.tracers) t = "";
    if (!appLooks.guns.includes(gun)) gun = "";
    if (!appLooks.flash) fl = ""; if (!appLooks.sparks) sp = ""; if (!appLooks.kills) kill = ""; if (!appLooks.cross) cross = ""; if (!appLooks.hud) hud = "";
  }
  if (f === "crown" && !crownEarned()) f = "classic"; // earned, never previewed or bought
  T3skin.finish = f; T3skin.tracer = rgbOf(t);
  T3skin.flash = rgbOf(fl); T3skin.spark = rgbOf(sp);
  T3skin.kill = KILL_PACK.includes(kill) ? kill : ""; T3skin.cross = CROSS_STYLES.includes(cross) ? cross : ""; T3skin.hud = HUD_FRAMES.includes(hud) ? hud : "";
  document.body.dataset.hud = T3skin.hud;
  const g = GUN_LOOK_TYPES.includes(gun) ? gun : "";
  if (g !== T3skin.gun) { T3skin.gun = g; if (WEAPON) equip(equipN); }
}
applyLooks();
addEventListener("pageshow", applyLooks);
function toonWanted() {
  return settings.toon && !T3failed && !AUTO && !showMap && !window.__forceCPU && (ROYALE ? !!royale : levelIx <= 9 && !daily) && state !== "title-x";
}
function toonStart() {
  if (T3 || T3loading || T3failed) return;
  T3loading = true;
  import("/viewer/caves-3d.js").then((m) => {
    T3canvas = document.getElementById("view3d");
    T3 = m.createToon(T3canvas);
    if (!T3) { T3failed = true; document.body.classList.remove("toon"); }
  }).catch(() => { T3failed = true; document.body.classList.remove("toon"); }).finally(() => { T3loading = false; });
}
function toonLevel() {
  const lv = currentLevel(), special = [];
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) if ("SUOo".includes(map[y][x])) special.push(y * MW + x);
  const out = [0, 0, 0];
  T3.load({
    MW, MH, map, fh, roofH, skyCell, blockH, isBlock, looks, doors, theme: lv.theme, variant: lv.name, special,
    floorKind: (i) => lv.floor?.[(i / MW) | 0]?.[i % MW] || "s",
    light: (x, y) => { lightAt(x, y, 1.0); out[0] = lr; out[1] = lg; out[2] = lb; return out; },
  });
  T3level = levelIx;
}
function toonSync() {
  if (!T3canvas) return;
  const r = view.getBoundingClientRect(), k = `${r.left | 0},${r.top | 0},${r.width | 0},${r.height | 0}`;
  if (k === T3rect) return;
  T3rect = k; Object.assign(T3canvas.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}
function toonDraw(p, now, half, eye, mo) {
  const want = toonWanted();
  document.body.classList.toggle("toon", want && !!T3);
  if (!want) return false;
  if (!T3) { toonStart(); return false; }
  if (T3level !== levelIx || toonStale) { try { toonLevel(); } catch (e) { console.warn("3D load failed", e); T3failed = true; document.body.classList.remove("toon"); return false; } toonStale = false; }
  toonSync();
  { // a phone that can't hold ~30 fps in 3D drops to Classic by itself (and remembers)
    const g = T3last ? now - T3last : 0; T3last = now;
    if (state === "play" && !paused && g > 0 && g < 500) { T3slow = g > 36 ? T3slow + 1 : Math.max(0, T3slow - 2); if (T3slow > 150) { settings.toon = false; store.set("toon", "0"); const el = document.getElementById("m-toon"); if (el) el.textContent = "Look: Classic (3D was slow here)"; return false; } }
  }
  const r = view.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, isTouch ? 1.5 : 2);
  const fov = 56, focal = (H / 2) / Math.tan(fov * Math.PI / 360), pitch = Math.atan(((half - (H >> 1))) / focal);
  { let oi = 0; for (const s of shots) s.c = s.w ? shotColour(s.w.shot.color, now) : ownShot(oi++, now); }
  const sc = ownShot(0, now);
  try {
  T3.draw({
    p, now, simMs, eye, pitch, fov, dpr, w: Math.max(2, Math.round(r.width)), h: Math.max(2, Math.round(r.height)),
    things: ROYALE ? royaleThings(now) : things, shots, spits, isFoe, floorH, weapon: WEAPON, weaponKey: (WEAPON?.name || "") + "|" + (T3skin.gun || ""), skin: T3skin, tracer: T3skin.tracer, shotColour: sc, flashColour: T3skin.flash,
    flash: player.flash, kick: player.kick, bob: mo ? feel.bobZ : 0, fx: GFX,
    badgeColor: (b) => BADGES[b]?.c || [255, 210, 63], powerColor: (k) => POWERUPS[k]?.c || [255, 210, 63],
  });
  } catch (e) { console.warn("3D failed, back to Classic", e); T3failed = true; document.body.classList.remove("toon"); return false; }
  // the automap: what was near you counts as seen
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = Math.floor(p.x) + dx, y = Math.floor(p.y) + dy; if (x >= 0 && y >= 0 && x < MW && y < MH) seen[y * MW + x] = 1; }
  toonOverlay(now);
  hudSync();
  return true;
}
let toonStale = false, T3last = 0, T3slow = 0;
// Screen effects on the see-through 2D canvas over the 3D picture (vector, not per pixel).
function toonOverlay(now) {
  ctx.clearRect(0, 0, W, H);
  const edge = (r, g, b, k, depth) => {
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    for (const [x0, y0, x1, y1, rx, ry, rw, rh] of [[0, 0, 0, depth, 0, 0, W, depth], [0, H, 0, H - depth, 0, H - depth, W, depth], [0, 0, depth, 0, 0, 0, depth, H], [W, 0, W - depth, 0, W - depth, 0, depth, H]]) {
      const gr = ctx.createLinearGradient(x0, y0, x1, y1); gr.addColorStop(0, `rgba(${r},${g},${b},${k})`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); ctx.fillStyle = gr; ctx.fillRect(rx, ry, rw, rh);
    }
    ctx.restore();
  };
  if (state === "play") {
    const c = shotColour(WEAPON.shot.color, now), cx = W >> 1, cy = H >> 1, d = Math.max(1, Math.round(SC)) * 1.2;
    ctx.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},0.85)`; ctx.lineWidth = d;
    ctx.beginPath(); for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(cx + ax * 2.5 * d, cy + ay * 2.5 * d); ctx.lineTo(cx + ax * 6 * d, cy + ay * 6 * d); } ctx.stroke();
    if (feel.mark && now - feel.mark.t < (feel.mark.kill ? 220 : 120)) {
      ctx.strokeStyle = feel.mark.kill ? "#ff4646" : "#ffffff"; ctx.lineWidth = d * 1.3; ctx.beginPath();
      for (const [ax, ay] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.moveTo(cx + ax * 5 * d, cy + ay * 5 * d); ctx.lineTo(cx + ax * 9 * d, cy + ay * 9 * d); } ctx.stroke();
    }
  }
  if (state === "play" && feel.hurtDir && now - feel.hurtDir.t < 700) {
    const a = feel.hurtDir.ang, k = (1 - (now - feel.hurtDir.t) / 700) * (feel.hurtDir.big ? 0.9 : 0.6);
    const m = Math.abs(a) < 0.7 ? 0 : Math.abs(a) > 2.4 ? 2 : a > 0 ? 1 : 3;
    ctx.save(); ctx.globalCompositeOperation = "lighter"; const dep = 40 * SC;
    const gr = m === 0 ? ctx.createLinearGradient(0, 0, 0, dep) : m === 2 ? ctx.createLinearGradient(0, H, 0, H - dep) : m === 1 ? ctx.createLinearGradient(W, 0, W - dep, 0) : ctx.createLinearGradient(0, 0, dep, 0);
    gr.addColorStop(0, `rgba(255,30,20,${k})`); gr.addColorStop(1, "rgba(255,30,20,0)"); ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H); ctx.restore();
  }
  if (player.hurt > 0) { ctx.fillStyle = `rgba(220,20,20,${Math.min(0.35, player.hurt * 0.5)})`; ctx.fillRect(0, 0, W, H); }
  if (state === "play" && feel.flash && now - feel.flash.t < 220) { const k = 0.35 * (1 - (now - feel.flash.t) / 220), [r, g, b] = feel.flash.c; edge(r, g, b, k, 24 * SC); if (now - feel.flash.t < 120) { ctx.fillStyle = `rgba(${r},${g},${b},${0.14 * (1 - (now - feel.flash.t) / 120)})`; ctx.fillRect(0, 0, W, H); } }
  if (state === "play" && player.pu) { const P = POWERUPS[player.pu], left = Math.max(0, player.puUntil - simMs); if (left > 2000 || Math.floor(now / 150) % 2) edge(P.c[0], P.c[1], P.c[2], 0.16 + 0.06 * Math.sin(now / 160), 26 * SC); }
  if (state === "play" && player.hp > 0 && player.hp < 30) edge(255, 0, 0, 0.35 + 0.25 * Math.sin(now / 180), 30 * SC);
  if (player.slime > 0) { ctx.fillStyle = `rgba(40,220,5,${Math.min(1, player.slime) * 0.35})`; ctx.fillRect(0, 0, W, H); }
  if (boss && boss.hp > 0 && boss.seen) {
    const bw = Math.floor(W * 0.6), bx = (W - bw) >> 1, y0 = Math.round(6 * SC), hh = Math.round(5 * SC);
    ctx.fillStyle = "#14101c"; ctx.fillRect(bx - 2, y0 - 2, bw + 4, hh + 4); ctx.fillStyle = "#eb3c50"; ctx.fillRect(bx, y0, Math.floor(bw * boss.hp / boss.max), hh);
  }
  if (player.popup > 0) {
    const bw = Math.floor(W * 0.55), bh = Math.floor(H * 0.42), bx = Math.floor((W - bw) * player.popupX), by = Math.floor(H * 0.18);
    ctx.fillStyle = "#14101c"; ctx.fillRect(bx, by, bw, bh); ctx.fillStyle = "#f5f5fa"; ctx.fillRect(bx + SC, by + SC, bw - 2 * SC, bh - 2 * SC);
    ctx.fillStyle = "#2c60d2"; ctx.fillRect(bx + SC, by + SC, bw - 2 * SC, 10 * SC); ctx.fillStyle = "#e1323c"; ctx.fillRect(bx + bw - 11 * SC, by + SC, 10 * SC, 10 * SC);
    ctx.fillStyle = "#ffd23f"; ctx.fillRect(bx + SC, by + bh * 0.35, bw - 2 * SC, bh * 0.25);
  }
}

// ── Layout: the view fills the width (landscape: the height), crisp pixels ──
function fit() {
  const hud = document.getElementById("hud");
  // The real bar height (the 64 px face makes it taller in portrait); never less than the old 64.
  const hudH = Math.max(64, hud.offsetHeight || 64);
  const portrait = innerHeight > innerWidth * 1.15;
  // Portrait leaves room under the HUD for the stick and FIRE (touch only, not in controller mode).
  const controls = portrait && isTouch && !padMode ? 190 : 0;
  // 3× only pays off on a big picture; a window under ~1000 px wide draws at 2×.
  const k = SC > 2 && Math.min(innerWidth, (innerHeight - hudH) * 1.6) < 1000 ? 2 : SC;
  if (portrait) setRes(Math.round(240 * k), Math.round(Math.max(200, Math.min(400, Math.round(240 * (innerHeight - hudH - controls) / innerWidth))) * k));
  else {
    const aspect = Math.max(1.6, Math.min(WIDE_MAX, innerWidth / Math.max(1, innerHeight - hudH - controls)));
    setRes(2 * Math.round(100 * aspect * k), Math.round(200 * k));
  }
  const s = Math.min(innerWidth / W, (innerHeight - hudH - controls) / H);
  document.getElementById("wrap").style.justifyContent = controls ? "flex-start" : "center";
  view.style.width = `${Math.floor(W * s)}px`; view.style.height = `${Math.floor(H * s)}px`;
  hud.style.width = view.style.width;
  T3rect = "";
}
addEventListener("resize", fit);
fit();

// ── Start ──
const params = new URLSearchParams(location.search);
if (params.has("debug") && params.has("auto")) { AUTO = makeAutopilot({ phase: Math.max(0, parseInt(params.get("autophase") || "0", 10) || 0) }); AUTO_CAVE = Math.max(0, Math.min(LEVELS.length, parseInt(params.get("cave") || "0", 10) || 0)); }
let n = TESTER?.n ?? parseInt(params.get("n") || "", 10);
const monkeOf = () => n;
// Only a monke the app handed us (?n=) gets a share card, never the random stand-in (or a tester's look).
const OWN_MONKE = !TESTER && !!imageFor(n);
if (!imageFor(n)) { do n = 1 + Math.floor(Math.random() * 8888); while (!imageFor(n)); }
loadImage(imageFor(n)).then(readGrid).then(setFace).catch(() => { /* face stays blank */ });
startFace3D(n);
equip(n);
loadLevel();
const swatch = (c) => c === "rainbow" ? "linear-gradient(90deg,#f44,#fd4,#4f6,#4cf,#a4f)" : c;
if (ROYALE) {
  document.querySelector("#bananas span").textContent = "kills";
  card("JUNGLE ROYALE", [
    `<div class="dim">MONKE #${n}</div>`,
    `<div class="weapon"><i style="background:${swatch(WEAPON.shot.color)}"></i>${WEAPON.name}</div>`,
    `<div class="dim">Up to ${VS.SEATS} holders · OnlyTreasury bot monkes fill empty seats<br>First to ${VS.KILLS_TO_WIN} kills · ${VS.TIME / 60} minutes · same weapon power for all</div>`,
    hosted ? `<div class="cta">${tapWord()} to start</div>` : `<div class="tag">HOLDERS ONLY</div><div class="dim">${HOLDERS_ONLY}</div>`,
  ]);
} else if (DEMO) demoCard();
else {
  levelIx = unlocked() - 1; loadLevel();
  // The home screen hands over the cave: "pick" (a tapped cave) always starts it; "play" starts it on the first play of the day.
  const want = APPMODE ? parseInt(params.get("cave") || "", 10) : 0, how = params.get("p"), today = new Date().toLocaleDateString("en-CA");
  const okCave = want >= 1 && want <= LEVELS.length && !(want > FREE_CAVES && capped());
  if (okCave && (how === "pick" || store.get("lastplay") !== today)) { beaten = Math.max(beaten, want - 1); picked = true; levelIx = want - 1; loadLevel(); setTimeout(() => startCave(false), 0); } // after the rest of the module has loaded
  else { if (okCave) { beaten = Math.max(beaten, want - 1); picked = true; levelIx = want - 1; loadLevel(); } titleCard(); }
  if (inApp || TESTER || APP) post({ event: "progress" });
}
// ── Demo ending (2026-12-12, owner: "keep the demo going"): after cave 1, show what the full game holds
// and where your time would stand on the holders' board, then the two ways in (the app, a Saga Monke).
const TENSOR = "https://www.tensor.trade/trade/sagamonkes";
const DEMO_FOES = [["phone", "BANANA PHONE", "boss"], ["bear", "THE BEAR", "boss"], ["keeper", "GATEKEEPER", ""], ["video", "AUTOPLAY VIDEO", ""]];
const THEME_TINT = { jungle: "#5fd068", tech: "#46d4ff", garden: "#ff8fc8", hq: "#ffd23f", feed: "#ff6b6b", factory: "#ff9f43", cloud: "#b7d4ff" };
function demoPitch() {
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const caves = LEVELS.slice(1).map((lv, i) => `<span class="dc" style="border-color:${THEME_TINT[lv.theme] || "#6a6080"}">${i + 2} · ${esc(lv.name)}</span>`).join("");
  return [
    `<div class="dim" id="demorank">Checking the holders' board…</div>`,
    `<div class="tag">THE FULL GAME</div>`,
    `<div class="demofoes" id="demofoes">${DEMO_FOES.map(([, name, boss]) => `<figure><canvas width="32" height="32"></canvas><figcaption>${name}${boss ? "<b> BOSS</b>" : ""}</figcaption></figure>`).join("")}</div>`,
    `<div class="democaves">${caves}</div>`,
    `<div class="dim">Power-ups · a Daily Cave and streaks · a weekly challenge · all-time boards · bananas for every clear</div>`,
    `<div class="demobtns"><a class="share" href="https://onlymonkes.app/get" target="_blank" rel="noopener" data-cta="getapp">GET ONLYMONKES</a><a class="share" href="${TENSOR}" target="_blank" rel="noopener" data-cta="tensor">GET A SAGA MONKE</a></div>`,
    `<div class="dim">Saga Monke holders play all ${LEVELS.length} caves in the app · <a href="/viewer/tester">tester key?</a></div>`,
  ].join("");
}
function fillDemoEnd(ms) {
  funnel.step("demoend");
  // Enemy portraits from the game's own sprites (first frame), drawn pixel-sharp.
  msg.querySelectorAll("#demofoes canvas").forEach((cv, i) => {
    const set = SPR[DEMO_FOES[i][0]], spr = Array.isArray(set) ? set[0] : set; if (!spr) return;
    cv.width = spr.w; cv.height = spr.h;
    const img = new ImageData(spr.w, spr.h); new Uint32Array(img.data.buffer).set(spr.data); cv.getContext("2d").putImageData(img, 0, 0);
  });
  msg.querySelectorAll("a[data-cta]").forEach((a) => a.addEventListener("pointerdown", (e) => { e.stopPropagation(); funnel.step(a.dataset.cta); }));
  // Where this time would rank among holders (public all-time board, cave 1).
  fetch("/api/caves/board").then((r) => (r.ok ? r.json() : null)).then((d) => {
    const el = document.getElementById("demorank"); if (!el || state !== "won") return;
    const top = Array.isArray(d?.caves?.[1]) ? d.caves[1] : null;
    if (!top) { el.textContent = ""; return; }
    const rank = top.filter((r) => r.t < ms).length + 1;
    el.className = "tag";
    el.textContent = rank <= 10 ? `${fmtRun(ms)} would be #${rank} on the holders' all-time board` : `Holders' #10 time is ${fmtRun(top[9].t)} · can you beat it?`;
  }).catch(() => { const el = document.getElementById("demorank"); if (el) el.textContent = ""; });
}
function demoCard() {
  card("MONKECAVES", [
    `<div class="tag">DEMO · CAVE 1</div>`,
    `<div class="dim">MONKE #${n}</div>`,
    `<div class="weapon"><i style="background:${swatch(WEAPON.shot.color)}"></i>${WEAPON.name}</div>`,
    dailyButton(),
    `<div class="dim">Hunt the jeets · find the pink exit<br>The full game (${LEVELS.length} caves) is for Saga Monke holders</div>`,
    `<div class="dim"><a href="/viewer/tester">Have a tester key?</a></div>`,
    `<div class="cta">${tapWord()} to start cave 1</div>`,
  ]);
  wireDaily();
}

// ── Daily Cave (2026-12-05, games plan phase 2): one arena a day, the same for everyone ──
// Started from its button on the start card. Holders' times go on that day's board (the clear is
// posted with cave = the date as a number, which every app already forwards); the demo plays it too.
function dailyButton() {
  if (!DAILY_ON) return "";
  const day = dailyDay(), best = parseInt(store.get(`daily:${DAILY_VERSION}:${day}`) || "0", 10), lead = dailyTop?.[0];
  const sub = [streakLine(day), best ? `your best ${fmtRun(best)}` : "new today", lead ? `#1 ${String(lead.name || "Monke").replace(/[&<>"']/g, "")} ${fmtRun(lead.t)}` : ""].filter(Boolean).join(" · ");
  return `<button class="daily" data-daily>DAILY CAVE #${dailyNumber(day)}<small>${sub}</small></button>`;
}
// The streak this phone last heard from the board, while it's still alive (cleared today or yesterday).
function streakLine(day) {
  let s = null; try { s = JSON.parse(store.get("streak") || "null"); } catch { /* none */ }
  if (!s?.n || !s.d) return "";
  const y = new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  return s.d === day ? `STREAK ${s.n} DAYS` : s.d === y ? `STREAK ${s.n} DAYS · keep it going` : "";
}
// ── Weekly challenge (worker cavesWeekly.ts): one goal on one cave, Monday to Monday (UTC) ──
function weeklyButton() {
  if (!weekly || DEMO || ROYALE) return "";
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const done = store.get(`weekly:${weekly.week}`) === "1", open = weekly.cave <= unlocked();
  const left = Math.max(0, Math.ceil((Date.parse(weekly.ends) - Date.now()) / 86_400_000));
  const sub = done ? "✓ done this week" : open ? `+${weekly.bananas} bananas · cave ${weekly.cave} · ${left} day${left === 1 ? "" : "s"} left` : `unlock cave ${weekly.cave} to play it`;
  const fin = weekly.finished ? ` · ${weekly.finished} done` : "";
  return `<button class="daily weekly" data-weekly${open ? "" : " disabled"}>WEEKLY · ${esc(weekly.text)}<small>${sub}${fin}</small></button>`;
}
function wireWeekly() { msg.querySelector("button[data-weekly]")?.addEventListener("click", (e) => { e.stopPropagation(); if (weekly && (state === "title" || state === "dead")) { hardOn = false; /* the challenge is on normal */ if (state === "dead") playCave(weekly.cave - 1); else if (levelIx === weekly.cave - 1) { loadLevel(); titleCard(); } else pickCave(weekly.cave - 1); } }); }
if (!ROYALE && !DEMO) fetch("/api/caves/weekly").then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d?.week || !Number.isInteger(d.cave) || typeof d.text !== "string") return;
  weekly = d;
  if (state === "title") titleCard();
}).catch(() => {});
function wireDaily() { msg.querySelector("button[data-daily]")?.addEventListener("click", (e) => { e.stopPropagation(); startDaily(); }); }
function startDaily() {
  if ((state !== "title" && state !== "dead") || ROYALE) return;
  const lv = dailyCave(dailyDay());
  if (!lv) return;
  daily = lv; funnel.step("daily"); startCave(false);
}
function dailyClear() {
  const day = daily.daily, ms = Math.round(runTime()), num = dailyNumber(day), p = player;
  clearTime = ms; sfx.clear(); rec = null; lastRun = null; lastClear = null; state = "won"; funnel.step("dailyclear");
  const key = `daily:${DAILY_VERSION}:${day}`, best = parseInt(store.get(key) || "0", 10), isBest = !best || ms < best;
  if (isBest) store.set(key, String(ms));
  const tries = parseInt(store.get(`dailytries:${day}`) || "1", 10) || 1;
  const g = grade(ms, (daily.par || 0) * 1000, 1, 1, p.items / (totals.items || 1)), filled = { S: 5, A: 4, B: 3, C: 2, D: 1 }[g];
  dailyShare = `MonkeCaves Daily #${num} 🕳️ ${g}\n${"🟩".repeat(filled)}${"⬛".repeat(5 - filled)} ${fmtRun(ms)}\n${tries === 1 ? "first try" : `try ${tries}`} · ${p.kills} monkes down\nonlymonkes.app/get`;
  const tap = tapWord();
  card(`DAILY #${num} CLEAR`, [
    `<div class="grade g${g}"><b>${g}</b><span>GRADE</span></div>`,
    `<div class="big">${fmtRun(ms)}</div>`,
    isBest ? `<div class="tag">${best ? "NEW BEST TODAY" : "FIRST CLEAR TODAY"}</div>` : `<div class="dim">today's best ${fmtRun(best)}</div>`,
    `<div class="stats"><span>KILLS</span><b>${p.kills}</b><span>TRY</span><b>${tries}</b></div>`,
    `<button class="share" id="dshare">SHARE RESULT</button>`,
    `<pre class="dim" id="dsharetext" style="pointer-events:auto;user-select:text;-webkit-user-select:text;white-space:pre-wrap;text-align:left" hidden></pre>`,
    `<div class="dim">A new arena every day at 3am</div>`,
    `<div class="cta">${tap} for the cave menu</div>`,
  ]);
  document.getElementById("dshare")?.addEventListener("pointerdown", (e) => { e.stopPropagation(); shareDaily(); });
  if (t0 && (inApp || TESTER || APP) && !DEMO) post({ event: "clear", v: CAVES_VERSION, level: Number(day.replace(/-/g, "")), timeMs: ms, kills: p.kills, secrets: 0, bananas: p.bananas });
}
async function shareDaily() {
  const btn = document.getElementById("dshare"), pre = document.getElementById("dsharetext");
  if (inApp && window.ReactNativeWebView) post({ event: "shareText", text: dailyShare }); // apps from 2026-12-05 open the share sheet
  try { if (navigator.share && !window.ReactNativeWebView) { await navigator.share({ text: dailyShare }); return; } } catch { /* cancelled */ }
  try { await navigator.clipboard.writeText(dailyShare); if (btn) btn.textContent = "COPIED"; return; } catch { /* no clipboard in this view */ }
  if (pre) { pre.textContent = dailyShare; pre.hidden = false; }
}
if (!ROYALE && DAILY_ON) fetch(`/api/caves/daily?day=${dailyDay()}${TESTER ? "&board=testers" : ""}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!Array.isArray(d?.top)) return;
  dailyTop = d.top;
  if (state === "title") { const b = msg.querySelector("button[data-daily]"); if (b) b.outerHTML = dailyButton(); wireDaily(); }
}).catch(() => {});

// The all-time #1 per cave on the start card (worker caves.ts, public GET once CAVES_BOARD is "on").
function boardHtml() {
  const d = hardOn ? hardData : boardData; if (!d?.caves) return `<div class="stats" id="weektop" style="display:none"></div>`;
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Folded behind its title on a short screen (or when the holder folded it); open on a tall one.
  const shut = store.get("board") ? store.get("board") === "0" : innerHeight < 700;
  return `<div class="stats${shut ? " shut" : ""}" id="weektop"><button class="bt" data-board>${hardOn ? `👑 ${TESTER ? "TESTERS · " : ""}HARD FASTEST` : TESTER ? "TESTERS · ALL-TIME" : "ALL-TIME FASTEST"} ${shut ? "▸" : "▾"}</button>` + LEVELS.slice(0, hardOn ? Math.min(beaten, unlocked()) : unlocked()).map((_, i) => {
    const r = (d.caves[i + 1] || [])[0];
    const watch = r?.rp ? ` <button class="watch" data-watch-week="${esc(d.week)}" data-watch-cave="${i + 1}" data-watch-rank="1" data-watch-name="${esc(r.name || "Monke")}" data-watch-from="title" data-watch-hard="${hardOn ? 1 : ""}">▶</button>` : "";
    return `<span class="r">Cave ${i + 1} · ${r ? esc(r.name || "Monke") : "no time yet"}${watch}</span><b class="r">${r ? fmtRun(r.t) : "--"}</b>`;
  }).join("") + `</div>`;
}
if (!ROYALE && !DEMO) fetch(`/api/caves/board${BOARD_Q ? `?${BOARD_Q}` : ""}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
  if (!d?.caves) return;
  boardData = d;
  if (state === "title") titleCard();
}).catch(() => {});
// The HARD board, asked for when HARD is switched on (and again after a minute, so a new time shows).
function loadHardBoard() {
  if (ROYALE || DEMO || !hardOn || Date.now() - hardAsked < 60_000) return;
  hardAsked = Date.now();
  fetch(`/api/caves/board?mode=hard${BOARD_Q ? `&${BOARD_Q}` : ""}`).then((r) => (r.ok ? r.json() : null)).then((d) => {
    if (d?.mode !== "hard" || !d.caves) return; // a server without HARD answers with the normal board
    hardData = d;
    if (hardOn && state === "title") titleCard();
  }).catch(() => {});
}
// ▶ on a board row: fetch that week's run from the board (same origin) and play it.
msg.addEventListener("pointerdown", (e) => {
  const bt = e.target.closest?.("button[data-board]");
  if (bt) {
    e.stopPropagation(); e.preventDefault();
    const box = bt.parentElement, shut = !box.classList.contains("shut");
    box.classList.toggle("shut", shut); store.set("board", shut ? "0" : "1");
    bt.textContent = bt.textContent.replace(/[▸▾]$/, shut ? "▸" : "▾"); fitCard(); return;
  }
  if (msg.style.pointerEvents === "auto" && !e.target.closest?.("button, a")) { e.stopPropagation(); return; } // scrolling the card
  const b = e.target.closest?.("button[data-watch-cave]"); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  const { watchWeek: week, watchCave: cave, watchRank: rank, watchName: name, watchFrom: from, watchHard: isHard } = b.dataset;
  b.disabled = true;
  fetch(`/api/caves/replay?week=${encodeURIComponent(week)}&cave=${encodeURIComponent(cave)}&rank=${encodeURIComponent(rank)}${isHard ? "&mode=hard" : ""}${BOARD_Q ? `&${BOARD_Q}` : ""}`)
    .then((r) => (r.ok ? r.text() : null))
    .then((t) => { b.disabled = false; if (t && (state === "title" || state === "dead" || state === "clear" || state === "won")) startReplay(t, from === "title" ? "title" : "clear", `#${rank} ${name}`); })
    .catch(() => { b.disabled = false; });
}, true);
document.getElementById("fire").style.background = WEAPON.shot.color === "rainbow" ? swatch("rainbow") : WEAPON.shot.color;
setTimeout(() => document.getElementById("help").classList.add("gone"), 6000);

// ── Campaign (owner 2026-11-13): progress is saved, any beaten cave can be replayed, the next
// one unlocks when the one before it is beaten. The host (app) sends the holder's saved progress
// ({ type: "cavesProgress", max }, worker caves.ts, shared by phone and web); this device's own
// record covers a page with no host or no proof yet.
function capped() { return !!APP && !appAccess.full; } // free caves only until the full game is unlocked
function unlocked() { return DEMO ? 1 : Math.max(1, Math.min(LEVELS.length, beaten + 1, capped() ? FREE_CAVES : LEVELS.length)); }
function noteBeaten(c) {
  if (DEMO || ROYALE || !(c > beaten)) return;
  beaten = Math.min(LEVELS.length, c); store.set(BEATEN_KEY, String(beaten));
  if (state === "title") { if (!picked) { levelIx = unlocked() - 1; loadLevel(); } titleCard(); }
}
// NORMAL | HARD on the cave menu, once a cave is beaten. In HARD only beaten caves can be picked.
function caveOpen(i) { return i >= 0 && i < (hardOn ? Math.min(beaten, unlocked()) : unlocked()); }
function caveMark(i) { return hardOn ? (hardDone(i) ? "<i> 👑</i>" : "") : i < beaten ? "<i> ✓</i>" : ""; }
function hardBest(i) { return parseInt(store.get(`hardbest:${CAVES_VERSION}:${i + 1}`) || "0", 10); }
// Which caves are beaten on HARD: what the server has saved for this player once it has said so, else this device's own clears.
var hardSaved = null;
function hardDone(i) { return hardSaved ? hardSaved.includes(i + 1) : hardBest(i) > 0 || store.get(`harddone:${i + 1}`) === "1"; }
function hardCount() { return LEVELS.filter((_, i) => hardDone(i)).length; }
// All ten: the Crown gun finish. In the dApp the server says who has it, like every other look.
function crownEarned() { return APP ? appLooks.finishes.includes("crown") : hardCount() >= LEVELS.length; }
function noteHard(list) {
  if (!Array.isArray(list)) return;
  const had = hardCount();
  hardSaved = list.slice();
  for (const c of list) if (Number.isInteger(c) && c >= 1 && c <= LEVELS.length) store.set(`harddone:${c}`, "1");
  if (list.length >= LEVELS.length && !appLooks.finishes.includes("crown")) appLooks.finishes = [...appLooks.finishes, "crown"];
  applyLooks();
  if (state === "title" && hardOn && hardCount() !== had) titleCard();
}
function crownLine() {
  const k = hardCount();
  if (!crownEarned()) return `<div class="dim">👑 ${k} of ${LEVELS.length} beaten on HARD · beat all ${LEVELS.length} to earn the Crown gun</div>`;
  const on = T3skin.finish === "crown";
  return `<div class="mode"><button data-crown class="${on ? "on" : ""}">👑 CROWN GUN · ${on ? "ON" : "OFF"}</button></div>`;
}
function modeSwitch() {
  if (DEMO || ROYALE || beaten < 1) return "";
  return `<div class="mode"><button data-mode="0" class="${hardOn ? "" : "on"}">NORMAL</button><button data-mode="1" class="${hardOn ? "on hard" : "hard"}">👑 HARD</button></div>`
    + (hardOn ? `<div class="dim">Caves you've beaten, with elites${TESTER ? "" : " · double bananas, +100 for each first clear"}</div>${crownLine()}` : "");
}
function wireMode(redraw) {
  msg.querySelectorAll("button[data-mode]").forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const on = b.dataset.mode === "1"; if (on === hardOn) return;
    hardOn = on; if (state === "dead") checkpoint = null; // the other mode is a fresh run
    if (!caveOpen(levelIx) || daily) { daily = null; levelIx = Math.max(0, (hardOn ? Math.min(beaten, unlocked()) : unlocked()) - 1); }
    picked = true; if (state === "title") loadLevel(); sfx.pick?.(); redraw(); loadHardBoard();
  }));
  msg.querySelector("button[data-crown]")?.addEventListener("click", (e) => {
    e.stopPropagation(); store.set("skin", T3skin.finish === "crown" ? "classic" : "crown"); applyLooks(); sfx.pick?.(); redraw();
  });
  loadHardBoard();
}
function hardClear() {
  clearTime = runTime(); sfx.clear();
  lastRun = rec && t0 && !cpRun ? encodeReplay(rec, Math.round(clearTime)) : null; rec = null; lastClear = null;
  const p = player, best = hardBest(levelIx), isBest = !cpRun && (!best || clearTime < best), last = levelIx === LEVELS.length - 1;
  if (isBest) store.set(`hardbest:${CAVES_VERSION}:${levelIx + 1}`, String(Math.round(clearTime)));
  const hadCrown = crownEarned();
  store.set(`harddone:${levelIx + 1}`, "1");
  if (hardSaved && !hardSaved.includes(levelIx + 1)) hardSaved.push(levelIx + 1);
  const crown = !hadCrown && hardCount() >= LEVELS.length;
  state = last ? "won" : "clear";
  const pct = (a, b) => `${b ? Math.round((100 * a) / b) : 100}%`;
  card("HARD CLEAR", [
    `<div class="big">👑 ${fmtRun(clearTime)}</div>`,
    cpRun ? `<div class="dim">Checkpoint run: cleared, no board time</div>` : isBest ? `<div class="tag">${best ? "NEW HARD BEST" : "FIRST HARD CLEAR"}</div>` : `<div class="dim">hard best ${fmtRun(best)}</div>`,
    `<div class="stats"><span>KILLS</span><b>${pct(p.kills, totals.foes)}</b><span>ITEMS</span><b>${pct(p.items, totals.items)}</b><span>SECRETS</span><b>${secretsFound}/${secrets}</b></div>`,
    crown ? `<div class="tag">👑 ALL ${LEVELS.length} BEATEN ON HARD · CROWN GUN EARNED<br>switch it on in the HARD menu</div>` : `<div class="dim">👑 ${hardCount()} of ${LEVELS.length} beaten on HARD</div>`,
    lastRun ? `<button class="share" id="replaybtn">WATCH REPLAY</button>` : "",
    `<div class="cta">${tapWord()} ${last ? "for the cave menu" : `for cave ${levelIx + 2}${levelIx + 1 < beaten ? " · HARD" : " · normal"}`}</div>`,
  ]);
  document.getElementById("replaybtn")?.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (lastRun) startReplay(lastRun, "clear", "YOUR HARD RUN"); });
  hardAsked = 0; // the menu asks for the board again
  if (t0) post({ event: "clear", v: CAVES_VERSION, level: 100 + levelIx + 1, timeMs: Math.round(clearTime), kills: p.kills, secrets: secretsFound, bananas: p.bananas, replay: cpRun ? "checkpoint" : lastRun || undefined });
}
function pickCave(i) {
  if (state !== "title" || !caveOpen(i) || i === levelIx) return;
  picked = true; levelIx = i; loadLevel(); titleCard(); sfx.pick?.();
}
// ── On-brand cave menu (2026-12-23, owner): the dApp (and the website, which plays the same page) no
// longer opens on the retro cave select. The first play of a day goes straight into the cave; the
// OnlyMonkes-blue menu comes up after a death (Retry is the big button) and on later opens.
function playCave(i) {
  if (!caveOpen(i) || (state !== "title" && state !== "dead")) return;
  daily = null; picked = true; levelIx = i; sfx.pick?.(); startCave(false);
}
function menuCard(kind) {
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const dead = kind === "dead", open = unlocked(), more = LEVELS.length - open - 1;
  const caves = LEVELS.slice(0, open).map((lv, i) => `<button data-play="${i}"${caveOpen(i) ? "" : " disabled"} class="chip${i === levelIx && !daily ? " on" : ""}"><b>${i + 1}</b><span>${esc(lv.name)}</span>${caveMark(i)}</button>`).join("")
    + (capped() && open >= FREE_CAVES ? `<button data-shop class="chip lock"><b>${FREE_CAVES + 1}–${LEVELS.length}</b><span>Unlock the full game · $3</span></button>`
    : open < LEVELS.length ? `<button disabled class="chip lock"><b>${open + 1}</b><span>Locked · beat cave ${open}${more > 0 ? ` · ${more} more` : ""}</span></button>` : "");
  const name = daily ? daily.name : LEVELS[levelIx].name;
  const go = dead ? (checkpoint ? "CARRY ON" : daily ? "RETRY DAILY" : "RETRY") : daily ? "PLAY DAILY" : `PLAY CAVE ${levelIx + 1}${hardOn ? " · HARD" : ""}`;
  const sub = dead && checkpoint ? "from your last badge · no board time" : esc(name);
  card(dead ? "REKT" : "MONKECAVES", [
    TESTER ? `<div class="tag">${esc(testerLine(TESTER))}</div>` : "",
    `<button class="tgo" data-go>${go}<small>${sub}</small></button>`,
    dead && checkpoint ? `<button class="talt" data-clean>RETRY CLEAN RUN<small>counts for the board</small></button>` : "",
    modeSwitch(),
    `<div class="tchips${open > 5 ? " wide" : ""}">${caves}</div>`,
    dailyButton(),
    weeklyButton(),
    `<div class="tbar"><button data-shopmenu>SHOP</button><button data-home>HOME</button></div>`,
    boardHtml(),
  ]);
  msg.dataset.toon = "1"; fitCard();
  const q = (sel, fn) => msg.querySelector(sel)?.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
  q("button[data-go]", () => { if (dead && checkpoint) respawnAtCheckpoint(); else startCave(false); });
  q("button[data-clean]", () => startCave(false));
  q("button[data-shop]", () => { location.href = SHOP_URL; });
  q("button[data-shopmenu]", () => { location.href = SHOP_URL; });
  q("button[data-home]", () => { location.href = "/viewer/caves-app/"; });
  msg.querySelectorAll("button[data-play]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); playCave(+b.dataset.play); }));
  wireMode(() => menuCard(kind));
  wireDaily(); wireWeekly();
}
function titleCard() {
  if (APPMODE && !DEMO && !ROYALE) { menuCard("title"); return; }
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  // Unlocked caves, then the next locked one and a count of the rest (10 rows didn't fit a phone).
  const open = unlocked(), more = LEVELS.length - open - 1;
  const caves = LEVELS.slice(0, open).map((lv, i) => `<button data-cave="${i}"${caveOpen(i) ? "" : " disabled"} class="${i === levelIx ? "on" : ""}">${i + 1} · ${esc(lv.name)}${caveMark(i)}</button>`).join("")
    + (capped() && open >= FREE_CAVES ? `<button data-shop>${FREE_CAVES + 1}–${LEVELS.length} · UNLOCK THE FULL GAME · $3</button>`
    : open < LEVELS.length ? `<button disabled>${open + 1} · LOCKED · beat cave ${open}${more > 0 ? ` · ${more} more after it` : ""}</button>` : "");
  card("MONKECAVES", [
    TESTER ? `<div class="tag">${esc(testerLine(TESTER))}</div>` : "",
    `<div class="dim">MONKE #${n}</div>`,
    `<div class="weapon"><i style="background:${swatch(WEAPON.shot.color)}"></i>${WEAPON.name}</div>`,
    dailyButton(),
    weeklyButton(),
    modeSwitch(),
    `<div class="pick${open > 5 ? " wide" : ""}">${caves}</div>`,
    APPMODE ? `<div class="pick"><button data-shopmenu>SHOP · guns, ammo, looks</button></div>` : "",
    hardOn ? "" : `<div class="dim">${beaten >= LEVELS.length ? "Every cave beaten · more caves are coming" : `Beat a cave to unlock the next · ${LEVELS.length} caves so far`}<br>${TESTER ? "Your times go on the TESTERS board" : "Clears pay bananas once per cave a day"}</div>`,
    boardHtml(),
    `<div class="cta">${tapWord()} to play cave ${levelIx + 1}${hardOn ? " on HARD" : ""}</div>`,
  ]);
  msg.querySelector("button[data-shop]")?.addEventListener("click", (e) => { e.stopPropagation(); location.href = SHOP_URL; });
  msg.querySelector("button[data-shopmenu]")?.addEventListener("click", (e) => { e.stopPropagation(); location.href = SHOP_URL; });
  msg.querySelectorAll("button[data-cave]").forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); pickCave(+b.dataset.cave); }));
  wireMode(titleCard);
  wireDaily(); wireWeekly();
}
addEventListener("keydown", (e) => {
  if (state !== "title" || ROYALE || DEMO) return;
  if (e.code === "ArrowUp" || e.code === "ArrowLeft" || e.code === "KeyW") pickCave(levelIx - 1);
  if (e.code === "ArrowDown" || e.code === "ArrowRight" || e.code === "KeyS") pickCave(levelIx + 1);
});

// A checkpoint run carries on from the last badge with full health; the world stays as you left it.
// It still unlocks the next cave and pays its bananas, but posts no board time (the clear goes out
// with replay "checkpoint", which the worker treats as progress only) and sets no local best.
let checkpoint = null, cpBadges = 0, cpRun = false;
function respawnAtCheckpoint() {
  Object.assign(player, checkpoint, { hp: 100, ammo: Math.max(player.ammo, 30), hurt: 0, slime: 0, popup: 0 });
  camZ = null; state = "play"; cpRun = true; rec = null; say("BACK IN", "Checkpoint run: no board time", 1400);
}
function startCave(keepLoadout) {
  if (APPMODE) store.set("lastplay", new Date().toLocaleDateString("en-CA"));
  checkpoint = null; cpBadges = 0; cpRun = false;
  if (ROYALE) { startMatch(); return; }
  const carry = keepLoadout ? { hp: player.hp, bananas: player.bananas, ammo: player.ammo, kills: player.kills } : null;
  loadLevel(keepLoadout); state = "play"; setT0(0); replay = null; startRecording(carry); runHurt = 0;
  if (daily) {
    rec = null; // no replays for the daily (yet): its board keeps times only
    const k = `dailytries:${daily.daily}`; store.set(k, String((parseInt(store.get(k) || "0", 10) || 0) + 1));
    say(daily.name, `Daily Cave #${dailyNumber(daily.daily)} · beat every enemy to open the exit · the clock starts when you move`);
  } else if (hardRun()) say(`${LEVELS[levelIx].name} · HARD`, "Crowned enemies are elites: twice the health, a new attack, health when they fall");
  else say(LEVELS[levelIx].name, `${DEMO ? "Demo" : `Cave ${levelIx + 1} of ${LEVELS.length}`} · the clock starts when you move`);
  setTimeout(() => { if (state === "play") say(""); }, 2200);
  // This week's challenge is on this cave: say so once the name has shown.
  if (!daily && !DEMO && !hardOn && weekly && weekly.cave === levelIx + 1 && store.get(`weekly:${weekly.week}`) !== "1")
    setTimeout(() => { if (state === "play" && !daily) say("WEEKLY CHALLENGE", weekly.text, 2600); }, 2400);
}


// ── Jungle Royale ──
// Other monkes: their PFP (background cut away) on a pair of legs in their fur colour,
// holding a block in their weapon's colour. Loaded once per monke number.
const monkeSprites = new Map();
function monkeSprite(n) {
  if (monkeSprites.has(n)) return monkeSprites.get(n);
  monkeSprites.set(n, null);
  loadImage(imageFor(n)).then(readGrid).then((g) => {
    const w = 16, h = 22, data = new Uint32Array(w * h), count = new Map();
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (g.solid[y][x]) {
      const [r, gg, b] = g.px[y][x]; data[y * w + x] = rgb(r, gg, b);
      if (y >= 9) { const k = `${r},${gg},${b}`; count.set(k, (count.get(k) || 0) + 1); }
    }
    const fur = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0].split(",").map(Number) ?? [110, 80, 50];
    const leg = rgb(...fur.map((v) => v * 0.8)), dark = rgb(16, 14, 20);
    for (let y = 16; y < h; y++) for (const x0 of [5, 9]) for (let x = x0; x < x0 + 2; x++) data[y * w + x] = y === h - 1 ? dark : leg;
    const wpn = weaponFor(n), body = hexToRgb(wpn.held.body), acc = hexToRgb(wpn.held.accent);
    for (let y = 12; y < 15; y++) for (let x = 11; x < 16; x++) data[y * w + x] = rgb(...(y === 13 && x === 15 ? acc : body));
    monkeSprites.set(n, { ...smoothSprite({ w, h, data }), weapon: wpn, mask: shotMask(wpn.shot.shape) });
  }).catch(() => { /* drawn as a plate */ });
  return null;
}
const hexToRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const PLATE = makeSprite(["................", "....kkkkkkkk....", "...kyyyyyyyyk...", "...kyykyykyyk...", "...kyyyyyyyyk...", "...kyykkkkyyk...", "...kyyyyyyyyk...", "....kkkkkkkk....", "......kkkk......", ".....kyyyyk.....", ".....kyyyyk.....", ".....kyyyyk.....", "......k..k......", "......k..k......", ".....kk..kk.....", "................"], PAL);

const feedEl = document.getElementById("feed"), scoreEl = document.getElementById("score");
const nameOf = (id) => (id === me?.id ? "You" : royale?.fighters.find((f) => f.id === id)?.name ?? "?");
function feed(text) {
  const line = document.createElement("div");
  line.textContent = text;
  feedEl.prepend(line);
  while (feedEl.children.length > 4) feedEl.lastChild.remove();
  setTimeout(() => line.remove(), 4000);
}
function showScore() {
  scoreEl.innerHTML = "";
  for (const f of royale.standings()) {
    const row = document.createElement("div");
    if (f === me) row.className = "me";
    row.textContent = `${f.kills}  ${f === me ? "You" : f.name}${f.bot ? " · BOT" : ""}`;
    scoreEl.append(row);
  }
}

// Matches run on the match server; the app around the page hands it a holder proof.
let net = null; // { ws, you, bananas, standings, closedByUs }
function askHostForProof() {
  return new Promise((resolve) => {
    if (!hosted) { resolve(null); return; }
    if (APP) { resolve({ proof: { kind: "caves", token: APP.token } }); return; }
    const done = (v) => { removeEventListener("message", on); document.removeEventListener("message", on); clearTimeout(t); resolve(v); };
    const on = (e) => {
      if (!window.ReactNativeWebView && e.origin !== location.origin) return;
      let d = e.data;
      if (typeof d === "string") { try { d = JSON.parse(d); } catch { return; } }
      if (d?.type === "royaleProof") done(d.proof ? d : { error: d.error || "no proof" });
    };
    addEventListener("message", on); document.addEventListener("message", on);
    const t = setTimeout(() => done(null), 15000); // a wallet prompt can take a while
    post({ event: "royale-auth" });
  });
}

function startMatch() {
  loadLevel();
  scoreEl.hidden = true; feedEl.innerHTML = "";
  if (net?.ws?.readyState === 1) { state = "wait"; say("FINDING MONKES", "Holders first, bots fill the rest"); net.ws.send(JSON.stringify({ t: "again" })); return; }
  if (!hosted) { state = "over"; say("HOLDERS ONLY", HOLDERS_ONLY); return; }
  state = "wait"; say("CHECKING HOLDER", "One moment");
  askHostForProof().then((r) => {
    if (r?.proof) connect(r.proof);
    else { state = "over"; say("HOLDERS ONLY", `${r?.error ? `${r.error}<br>` : ""}${tapWord()} to try again`); }
  });
}
function begin() {
  for (const f of royale.fighters) if (f !== me) monkeSprite(f.n);
  takeSpawn();
  state = "play"; setT0(simMs || TICK_MS);
  scoreEl.hidden = false; showScore();
  say(ARENAS[0].name, `First to ${VS.KILLS_TO_WIN} kills`);
  setTimeout(() => { if (state === "play" && !me.dead) say(""); }, 1800);
}

function connect(proof) {
  const ws = new WebSocket(`${location.origin.replace(/^http/, "ws")}/api/royale/play`);
  net = { ws, you: null, closedByUs: false }; lastInput = null;
  say("FINDING MONKES", "Holders first, bots fill the rest");
  ws.onopen = () => ws.send(JSON.stringify({ t: "hello", v: ROYALE_VERSION, n, proof }));
  ws.onmessage = (e) => { let d; try { d = JSON.parse(e.data); } catch { return; } onServer(d); };
  ws.onclose = () => {
    if (net?.ws !== ws || net.closedByUs) return;
    if (state === "play" || state === "wait") { state = "over"; say("CONNECTION LOST", `${tapWord()} to rejoin`); }
    net = null;
  };
}
function onServer(d) {
  if (d.t === "err") { net.closedByUs = true; state = "over"; say("CAN'T JOIN", `${d.msg}${APP && /unlock/i.test(d.msg) ? `<br><a href="${SHOP_URL}" style="color:#ffc41e">Unlock Jungle Royale</a>` : ""}<br>${tapWord()} to try again`); net = null; return; }
  if (d.t === "welcome" && d.n !== n) { n = d.n; equip(n); loadImage(imageFor(n)).then(readGrid).then(setFace).catch(() => {}); startFace3D(n); }
  else if (d.t === "wait") say("FINDING MONKES", `${d.holders} holder${d.holders === 1 ? "" : "s"} in · bots fill the rest in ${d.startsIn}s`);
  else if (d.t === "start") {
    loadLevel();
    royale = createMatch(ARENAS[0]);
    royale.fighters.length = 0;
    net.you = d.you; lastInput = null;
    rosterFrom(d.fighters);
    me = royale.fighters.find((f) => f.id === d.you);
    begin();
  }
  else if (d.t === "roster" && royale) { rosterFrom(d.fighters); showScore(); }
  else if (d.t === "fix") { player.x = d.x; player.y = d.y; }
  else if (d.t === "s" && royale && me) takeSnapshot(d);
  else if (d.t === "over" && royale) { net.standings = d.standings; net.bananas = d.bananas; net.paid = null; royale.winner = d.winner; matchOver(); }
  // The server credited this match's bananas (capped per day); the phone app collects them.
  else if (d.t === "paid") { net.paid = d; if (d.bananas > 0) post({ event: "royale-paid" }); if (state === "over" && royale) matchOver(true); }
}
function rosterFrom(list) {
  const keep = new Map(royale.fighters.map((f) => [f.id, f]));
  royale.fighters.length = 0;
  for (const x of list) {
    const f = keep.get(x.id) ?? { id: x.id, x: 0, y: 0, a: 0, hp: VS.HP, ammo: 0, dead: 0, shield: 0, kills: 0, deaths: 0 };
    Object.assign(f, { n: x.n, name: x.id === net.you ? "You" : x.name, bot: !!x.bot });
    royale.fighters.push(f);
    if (x.id !== net.you) monkeSprite(x.n);
  }
  if (me) me = royale.fighters.find((f) => f.id === net.you) ?? me;
}
function takeSnapshot(d) {
  royale.time = d.tm;
  const was = me.dead;
  let scored = false;
  for (const [id, x, y, a, hp, dead, shield, kills, deaths] of d.f) {
    const f = royale.fighters.find((q) => q.id === id);
    if (!f) continue;
    if (f.kills !== kills || f.deaths !== deaths) scored = true;
    Object.assign(f, { hp, dead, shield, kills, deaths });
    if (f === me) { f.x = x; f.y = y; f.a = a; continue; }
    // Others glide to where the server says they are (royaleTick).
    if (f.tx === undefined || Math.hypot(x - f.x, y - f.y) > 3) { f.x = x; f.y = y; }
    f.tx = x; f.ty = y; f.a = a;
  }
  me.ammo = d.ammo;
  royale.shots = d.s.map(([x, y, vx, vy, by]) => ({ x, y, vx, vy, by }));
  royale.pickups.forEach((k, i) => { k.back = d.p[i] === "1" ? 0 : 1; });
  // Back from the dead: take the spawn the server picked.
  if (was && !me.dead) { takeSpawn(); say(""); }
  matchEvents(d.e.filter((e) => !(e.t === "shot" && e.by === me.id)));
  if (scored) showScore();
}

function takeSpawn() {
  Object.assign(player, { x: me.x, y: me.y, dx: Math.cos(me.a), dy: Math.sin(me.a), px: -Math.sin(me.a) * 0.66, py: Math.cos(me.a) * 0.66, hp: me.hp, ammo: me.ammo, hurt: 0 });
}
// Phones: aim assist bends the shot onto a monke within ~6° of the crosshair.
function royaleAim() {
  const p = player, a = Math.atan2(p.dy, p.dx);
  if (!isTouch || !settings.assist) return a;
  let best = null, bd = 0.105;
  for (const f of royale.fighters) {
    if (f === me || f.dead) continue;
    const d = Math.hypot(f.x - p.x, f.y - p.y), off = Math.abs(Math.atan2(Math.sin(Math.atan2(f.y - p.y, f.x - p.x) - a), Math.cos(Math.atan2(f.y - p.y, f.x - p.x) - a)));
    if (d < 14 && off < bd && lineOfSight(p.x, p.y, f.x, f.y)) { bd = off; best = Math.atan2(f.y - p.y, f.x - p.x); }
  }
  return best ?? a;
}
function matchEvents(events) {
  const p = player;
  for (const e of events) {
    if (e.t === "shot" && e.by === me.id) { p.kick = 1; p.flash = 0.06; sfx.throw(); }
    else if (e.t === "hit") {
      if (e.id === me.id) hurtPlayer(0, { x: e.fx, y: e.fy }, 0.25);
      else { const f = royale.fighters.find((x) => x.id === e.id); if (f) f.flashT = 0.12; if (e.by === me.id) sfx.hit(); }
    }
    else if (e.t === "kill") {
      feed(`${nameOf(e.by)} rekt ${nameOf(e.id)}`);
      if (e.by === me.id) { sfx.die(); p.grin = 1.5; }
      if (e.id === me.id) say("REKT", `by ${nameOf(e.by)} · back in ${VS.RESPAWN}s`);
    }
    else if (e.t === "pickup" && e.id === me.id) sfx.pick();
  }
}
// Inputs go out at most every 80 ms and only when something changed: the server keeps
// acting on the last one (a held trigger keeps firing), and every message counts against
// Cloudflare's request allowance.
const SEND_MS = 80;
let lastSent = 0, lastInput = null, fireCool = 0;
function royaleTick(dt) {
  const p = player, firing = keys.has("Space") || touch.fire || gpad.fire;
  p.kick = Math.max(0, p.kick - dt * 5); p.hurt = Math.max(0, p.hurt - dt); p.flash = Math.max(0, p.flash - dt);
  p.ouch = Math.max(0, p.ouch - dt); p.grin = Math.max(0, p.grin - dt);
  fireCool -= dt;
  if (firing && !me.dead && me.ammo <= 0 && fireCool <= 0 && performance.now() - (p.emptySaid || 0) > 2500) {
    p.emptySaid = performance.now(); sfx.empty(); say("OUT OF AMMO", "Find Seeker batteries"); setTimeout(() => { if (state === "play" && !me.dead) say(""); }, 1200);
  }
  const input = { x: p.x, y: p.y, a: Math.atan2(p.dy, p.dx), aim: royaleAim(), fire: firing };
  {
    // Your own shot kicks at once; the server decides whether it hits.
    if (firing && !me.dead && me.ammo > 0 && fireCool <= 0) { fireCool = VS.COOL; p.kick = 1; p.flash = 0.06; sfx.throw(); }
    const now = performance.now();
    if (net && now - lastSent >= SEND_MS && net.ws.readyState === 1) {
      const r = (v) => Math.round(v * 1000) / 1000;
      const msg = { t: "in", x: r(input.x), y: r(input.y), a: r(input.a), aim: r(input.aim), f: input.fire ? 1 : 0 };
      const was = lastInput;
      const turned = (p, q) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q))) > 0.01;
      if (!was || msg.f !== was.f || Math.hypot(msg.x - was.x, msg.y - was.y) > 0.005 || turned(msg.a, was.a) || turned(msg.aim, was.aim)) {
        lastSent = now; lastInput = msg;
        net.ws.send(JSON.stringify(msg));
      }
    }
    for (const f of royale.fighters) if (f !== me && f.tx !== undefined) { const k = Math.min(1, dt * 12); f.x += (f.tx - f.x) * k; f.y += (f.ty - f.y) * k; }
    for (const s of royale.shots) { s.x += s.vx * dt; s.y += s.vy * dt; }
  }
  for (const f of royale.fighters) f.flashT = Math.max(0, (f.flashT || 0) - dt);
  p.hp = me.hp; p.ammo = me.ammo;
  // The page draws the match's shots with each shooter's own weapon look.
  shots.length = 0;
  for (const s of royale.shots) {
    const by = royale.fighters.find((f) => f.id === s.by), spr = by && by !== me ? monkeSprites.get(by.n) : null;
    shots.push({ x: s.x, y: s.y, w: spr?.weapon, mask: spr?.mask });
  }
}
// What the 3D view draws in a match: the other fighters (stable objects, so each keeps its monke) and the pickups.
const r3 = { map: new Map(), list: [] };
function royaleThings(now) {
  const out = r3.list; out.length = 0;
  for (const f of royale.fighters) {
    if (f === me || f.dead) continue;
    if (f.shield > 0 && Math.floor(now / 90) % 2) continue;
    let t = r3.map.get(f.id);
    if (!t) { t = { kind: "fighter", id: f.id, px: f.x, py: f.y, speed: 0 }; r3.map.set(f.id, t); }
    const dt = Math.max(0.001, (now - (t.at || now)) / 1000); t.at = now;
    const sp = Math.hypot(f.x - t.px, f.y - t.py) / dt; t.speed += (Math.min(sp, 5) - t.speed) * 0.25; t.px = f.x; t.py = f.y;
    t.x = f.x; t.y = f.y; t.a = f.a || 0; t.n = f.n; t.name = f.bot ? `${f.name}` : f.name; t.flash = f.flashT > 0; t.held = monkeSprites.get(f.n)?.weapon?.held;
    out.push(t);
  }
  for (const k of royale.pickups) {
    if (k.back > 0) continue;
    let t = k.t3; if (!t) t = k.t3 = { kind: k.kind, big: !!k.big, x: k.x, y: k.y };
    out.push(t);
  }
  return out;
}
function royaleSprites(sprites, now) {
  for (const f of royale.fighters) {
    if (f === me || f.dead) continue;
    if (f.shield > 0 && Math.floor(now / 90) % 2) continue; // blinking just after a respawn
    sprites.push({ x: f.x, y: f.y, spr: monkeSprites.get(f.n) || PLATE, scale: 0.72, lift: 0, flash: f.flashT > 0 });
  }
  for (const k of royale.pickups) {
    if (k.back > 0) continue;
    const spr = k.kind === "health" ? (k.big ? SPR.healthBig : SPR.health) : (k.big ? SPR.ammoBig : SPR.ammo);
    sprites.push({ x: k.x, y: k.y, spr, scale: k.big ? 0.42 : 0.4, lift: 0 });
  }
}
function bananaLine() {
  const earned = net?.bananas ?? 0, paid = net?.paid;
  if (!earned) return `<div class="dim">No bananas this match · win or rekt monkes to earn them</div>`;
  if (!paid) return `<div class="tag">+${earned} BANANAS</div><div class="dim">Adding them to your balance…</div>`;
  const where = window.ReactNativeWebView ? "Added to your banana balance" : "They land in your balance in the phone app";
  const cap = paid.capped ? `<br>Daily limit: ${paid.max} Royale bananas a day${paid.bananas ? "" : " · reached"}` : "";
  return `<div class="tag">+${paid.bananas} BANANAS</div><div class="dim">${paid.bananas ? where : "No more today"}${cap}</div>`;
}
function matchOver(refresh = false) {
  state = "over"; showScore();
  const won = royale.winner === me.id, tap = tapWord();
  const list = royale.standings ? royale.standings() : [...royale.fighters].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const rows = list.map((f) => `<span>${f === me ? "You" : f.name}${f.bot ? " (bot)" : ""}</span><b>${f.kills} · ${f.deaths}</b>`).join("");
  if (!refresh) sfx.clear();
  card(won ? "YOU WIN" : "MATCH OVER", [
    `<div class="big">${won ? "TOP MONKE" : `${nameOf(royale.winner)} wins`}</div>`,
    `<div class="stats"><span>KILLS · DEATHS</span><b></b>${rows}</div>`,
    bananaLine(),
    `<div class="cta">${tap} for a rematch</div>`,
  ]);
}
// ── Pause: button, P / Esc, or leaving the app. The clock stops while paused. ──
const menu = document.getElementById("menu");
function setPaused(on) {
  if (on === !!paused || (on && state !== "play")) return;
  if (on) { paused = performance.now(); touch.fire = false; keys.clear(); document.exitPointerLock?.(); }
  else paused = 0; // the sim clock doesn't run while paused
  menu.hidden = !on;
}
document.getElementById("pause").addEventListener("pointerdown", (e) => { e.stopPropagation(); setPaused(true); });
addEventListener("keydown", (e) => { if (e.code === "KeyP" || e.code === "Escape") setPaused(!paused); if (e.code === "KeyM" || e.code === "Tab") { e.preventDefault(); showMap = !showMap; } });
document.getElementById("mapbtn").addEventListener("pointerdown", (e) => { e.stopPropagation(); showMap = !showMap; });
landscapeButton(document.getElementById("landbtn"), "caves");
// Full screen on a computer (2026-12-04): ⛶ or F; Esc comes back. Inside the website it needs the
// frame's fullscreen permission (src/web/shims/webview.tsx); without it the button stays hidden.
{
  const fs = document.getElementById("fsbtn");
  if (!isTouch && document.fullscreenEnabled && document.documentElement.requestFullscreen) {
    fs.hidden = false;
    const toggleFs = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" })).catch(() => {});
    fs.addEventListener("pointerdown", (e) => e.stopPropagation());
    fs.addEventListener("click", (e) => { e.stopPropagation(); fs.blur(); toggleFs(); });
    addEventListener("keydown", (e) => { if (e.code === "KeyF" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !(e.target instanceof HTMLInputElement)) toggleFs(); });
    document.addEventListener("fullscreenchange", () => { fs.toggleAttribute("data-on", !!document.fullscreenElement); fs.setAttribute("aria-label", document.fullscreenElement ? "Leave full screen" : "Full screen"); });
  }
}
document.addEventListener("visibilitychange", () => { if (document.hidden) setPaused(true); });
const sensEl = document.getElementById("m-sens"), sensVal = document.getElementById("m-sensv");
sensEl.value = String(settings.sens); sensVal.textContent = `${settings.sens.toFixed(1)}×`;
sensEl.addEventListener("input", () => { settings.sens = parseFloat(sensEl.value); sensVal.textContent = `${settings.sens.toFixed(1)}×`; store.set("sens", String(settings.sens)); });
const toggle = (id, key, label, storeKey = key, onHint = "") => {
  const el = document.getElementById(id), show = () => { el.textContent = `${label}: ${settings[key] ? "on" : "off"}`; };
  show(); el.addEventListener("click", () => {
    settings[key] = !settings[key]; store.set(storeKey, settings[key] ? "1" : "0"); show();
    if (settings[key] && onHint) { el.textContent = onHint; setTimeout(show, 2600); }
  });
};
toggle("m-assist", "assist", "Aim assist");
toggle("m-autofire", "autofire", "Auto-fire");
toggle("m-tilt", "tilt", "Tilt to aim", "tilt2", "Tilts while your right thumb is down");
toggle("m-motion", "motion", "Screen motion");
toggle("m-sharp", "sharp", "Sharp graphics");
toggle("m-music", "music", "Music");
// The GPU path starts the first time it's wanted; no WebGL 2 = the setting turns itself back off.
function startGL() { if (!GL && settings.gpu) { GL = createGL(); if (!GL) { settings.gpu = false; store.set("gpu", "0"); const el = document.getElementById("m-gpu"); if (el) el.textContent = "Graphics chip: not on this device"; } } }
toggle("m-gpu", "gpu", "Graphics chip (beta)");
{ const el = document.getElementById("m-toon"), show = () => { el.textContent = `Look: ${settings.toon ? "Cartoon 3D" : "Classic"}`; }; show(); el.addEventListener("click", () => { settings.toon = !settings.toon; store.set("toon", settings.toon ? "1" : "0"); show(); }); }
document.getElementById("m-gpu").addEventListener("click", startGL);
startGL();
document.getElementById("m-sharp").addEventListener("click", () => {
  // Turning it back on retries full sharpness; hdWatch steps down again if the phone needs it.
  if (settings.sharp) { hdIx = 0; store.set(HD_KEY, "0"); }
  setScale(settings.sharp ? HD_STEPS[hdIx] : 1);
});
if (!isTouch) for (const id of ["m-tilt", "m-sensrow", "m-autofire"]) document.getElementById(id).hidden = true;
// Desktop: aim assist is for a controller (v13), so its switch shows once one is connected.
if (!isTouch) { const sync = () => { document.getElementById("m-assist").hidden = ![...(navigator.getGamepads?.() ?? [])].some(Boolean); }; sync(); addEventListener("gamepadconnected", sync); addEventListener("gamepaddisconnected", sync); }
const soundBtn = document.getElementById("m-sound");
const showSound = () => { soundBtn.textContent = muted ? "Sound: off" : "Sound: on"; };
showSound();
soundBtn.addEventListener("click", () => { muted = !muted; store.set("muted", muted ? "1" : "0"); showSound(); });
document.getElementById("m-resume").addEventListener("click", () => setPaused(false));
// In the MonkeCaves dApp the shop and the start screen are one tap from the pause menu (they were only on the start screen).
if (APPMODE) {
  const go = (id, href) => { const b = document.getElementById(id); b.hidden = false; b.addEventListener("click", () => { location.href = href; }); };
  go("m-shop", SHOP_URL);
  go("m-home", "/viewer/caves-app/");
}
document.getElementById("m-restart").addEventListener("click", () => { setPaused(false); startCave(levelIx > 0); });

let last = performance.now();
// Test hooks only with ?debug=1 (headless playtests); never on a normal page.
if (params.has("debug")) window.__caves = { get skin() { return T3skin; }, ownShot: (i, t) => ownShot(i, t), floorH: (x, y) => floorH(x, y), kill() { player.hp = 0; }, start(i = 0) { levelIx = i; startCave(); }, setPos(x, y, a) { player.x = x; player.y = y; player.dx = Math.cos(a); player.dy = Math.sin(a); player.px = -Math.sin(a) * 0.66; player.py = Math.cos(a) * 0.66; }, get t3() { return T3; }, get t3failed() { return T3failed; }, addSplat: (x, y, z, c, r, goo) => addSplat(x, y, z, c, r, goo), splatList: () => splats.map((q) => ({ x: +q.x.toFixed(2), y: +q.y.toFixed(2), z: +q.z.toFixed(2), n: [q.nx, q.ny], goo: q.goo, solidBehind: !!solidAt(q.x + q.nx * 0.1, q.y + q.ny * 0.1), wall: wallAt(q.x + q.nx * 0.1, q.y + q.ny * 0.1) })), splatsSeen: () => splats.filter((q) => { const sx = q.x - player.x, sy = q.y - player.y; return sx * player.dx + sy * player.dy > 0.3 && Math.hypot(sx, sy) < 6; }).length, get gl() { return GL; }, get camZ() { return camZ; }, grade, get lastClear() { return lastClear; }, gpad, pollPad, player, things, shots, spits, keys, touch, turn, step: (dt) => update(dt), map, get door() { return door; }, get level() { return levelIx; }, get weapon() { return WEAPON; }, get state() { return state; }, get totals() { return totals; }, get secrets() { return [secretsFound, secrets]; }, get royale() { return royale; }, blocked: (x, y) => blockers.has(y * MW + x), wallAt, settings, assistTarget, frames: 0, goto(i) { if (DEMO) return; levelIx = i; loadLevel(); state = "play"; setT0(TICK_MS); say(""); }, TICK, get rec() { return rec; }, get lastRun() { return lastRun; }, get auto() { return AUTO?.info; }, get paused() { return paused; }, encodeRec: () => encodeReplay(rec), playReplay: (r) => startReplay(r), get replay() { return replay; }, hold: false, get scale() { return SC; }, setScale: (sc) => setScale(sc), probe() { window.__forceCPU = true; buf.fill(0xffff00ff); camZ = null; render(); window.__forceCPU = false; let n = 0; for (let i = 0; i < buf.length; i++) if (buf[i] === 0xffff00ff) n++; return n; }, bench(n) { const t = performance.now(); for (let i = 0; i < n; i++) render(); return (performance.now() - t) / n; },
  // Debug only: a pretend Royale match (no server) so the 3D arena can be looked at.
  fakeMatch(list) {
    net = { ws: { readyState: 3, send() {}, close() {} }, you: "me", closedByUs: true };
    onServer({ t: "start", you: "me", fighters: list.map((q, i) => ({ id: i ? "b" + i : "me", n: q.n, name: q.name, bot: !!i })) });
    return royale.fighters.map((f) => ({ id: f.id, spawns: royale.spawns?.length }));
  },
  snap(rows, ammo = 40) { takeSnapshot({ tm: 5, f: rows, ammo, s: [], e: [], p: "1".repeat(royale.pickups.length) }); },
  get royale() { return royale; }, get me() { return me; } };
let acc = 0, camPrev = null;
const camNow = () => ({ x: player.x, y: player.y, a: Math.atan2(player.dy, player.dx), st: state, lv: levelIx, exact: { x: player.x, y: player.y, dx: player.dx, dy: player.dy, px: player.px, py: player.py } });
const smooth = () => camPrev && state === "play" && !paused && camPrev.st === "play" && camPrev.lv === levelIx && Math.abs(camPrev.x - player.x) + Math.abs(camPrev.y - player.y) < 1;
function camSet(a, b, t) {
  const d = Math.atan2(Math.sin(b.a - a.a), Math.cos(b.a - a.a)), ang = a.a + d * t, c = Math.cos(ang), sn = Math.sin(ang);
  player.x = a.x + (b.x - a.x) * t; player.y = a.y + (b.y - a.y) * t;
  // Same plane length as the level start (0.66): plane = (-dy, dx) · 0.66.
  player.dx = c; player.dy = sn; player.px = -sn * 0.66; player.py = c * 0.66;
}
// ── Hands-on tutorial (2026-12-05, games plan phase 2): cave 1 teaches by doing, one step at a
// time — walk, look, shoot, grab a badge — instead of a wall of text. Once per device; each step
// ends when you've done it. Never in a replay, the autopilot or Jungle Royale.
const COACH = [
  { tag: "MOVE", get say() { return padMode ? "Left stick to walk" : isTouch ? "Left thumb: drag anywhere to walk" : "W A S D to walk (or a controller's left stick)"; }, done: (c) => Math.hypot(player.x - c.x0, player.y - c.y0) > 1.6 },
  { tag: "LOOK", get say() { return padMode ? "Right stick to look around" : isTouch ? "Right side: drag to look around" : "Mouse or ← → to look around"; }, done: (c) => c.turned > 1.4 },
  { tag: "FIGHT", get say() { return isTouch && settings.autofire ? "Point at an enemy: auto-fire shoots for you" : padMode ? "Press A or R to shoot an enemy" : isTouch ? "Hold FIRE to shoot an enemy" : "Click or Space to shoot an enemy"; }, done: () => player.kills > 0 },
  { tag: "BADGE", say: "Badges open doors, and each one is a checkpoint. Find one", done: () => (player.badges?.size || 0) > 0 },
];
const coachEl = document.getElementById("coach");
let coach = store.get("coach") === "done" ? null : { i: -1, x0: 0, y0: 0, turned: 0, face: 0 };
function coachTick() {
  if (!coach) return;
  const on = state === "play" && !paused && !replay && !AUTO && !ROYALE && levelIx === 0;
  if (!on) { coachEl.classList.add("gone"); return; }
  const face = Math.atan2(player.dy, player.dx);
  if (coach.i < 0) Object.assign(coach, { i: 0, x0: player.x, y0: player.y, face });
  let d = face - coach.face; d = Math.atan2(Math.sin(d), Math.cos(d)); coach.turned += Math.abs(d); coach.face = face;
  while (coach.i < COACH.length && COACH[coach.i].done(coach)) coach.i++;
  if (coach.i >= COACH.length) { coachEl.classList.add("gone"); store.set("coach", "done"); coach = null; return; }
  const st = COACH[coach.i], html = `<small>${coach.i + 1}/${COACH.length} · ${st.tag}</small>${st.say}`;
  if (coachEl.innerHTML !== html) coachEl.innerHTML = html;
  // The cave's start line ("LOST TEMPLE · the clock starts when you move") sits where the tip does:
  // while it shows, the tip goes just under it instead of on top of it.
  const line = msg.className !== "card" && msg.textContent ? msg.getBoundingClientRect() : null;
  const top = line && line.height ? `${Math.round(line.bottom + 8)}px` : "";
  if (coachEl.style.top !== top) coachEl.style.top = top;
  coachEl.classList.remove("gone");
}
const funnel = funnelMeter("caves", DEMO ? "demo" : TESTER ? "tester" : window.ReactNativeWebView ? "app" : "web");
const perf = perfMeter("caves", () => (SC === 1 ? (settings.sharp ? "1" : "classic") : String(SC)) + (GLF ? "/gl" : "") + (pace.half ? "/half" : ""));
function setScale(sc) { if (sc === SC) return; SC = sc; W = H = 0; fit(); }
// Auto quality: the time render() takes, averaged over 3 s of play after a 2 s warm-up. Over
// HD_BUDGET_MS steps down one notch (2 → 1.5 → 1) and remembers it on this device.
const HD_BUDGET_MS = 11;
const hdWatch = { t: 0, ms: 0, n: 0 };
function hdTick(ms, dtMs) {
  if (!settings.sharp || hdIx >= HD_STEPS.length - 1 || state !== "play" || paused || replay || AUTO) { hdWatch.t = hdWatch.ms = hdWatch.n = 0; return; }
  hdWatch.t += dtMs; if (hdWatch.t < 2000) return;
  hdWatch.ms += ms; hdWatch.n++;
  if (hdWatch.t < 5000) return;
  if (hdWatch.ms / hdWatch.n > HD_BUDGET_MS) { hdIx++; store.set(HD_KEY, String(hdIx)); setScale(HD_STEPS[hdIx]); }
  hdWatch.t = hdWatch.ms = hdWatch.n = 0;
}
let lastFrame = performance.now();
// Music follows the cave's theme; the fight layer comes in when awake foes are close, a boss is up or
// you just got hit, and stays ~4 s after the last of those so it doesn't flicker.
let music = null, fightUntil = 0;
function musicTick(now) {
  if (!audio) return;
  if (!music) { try { music = createMusic(audio); } catch { music = false; } }
  if (!music) return;
  const want = settings.music && !muted && !paused && !document.hidden && audio.state === "running";
  if (!want) { music.stop(); return; }
  music.setTheme(currentLevel()?.theme || "jungle");
  if (state === "play") {
    let near = 0;
    for (const t of things) if (isFoe(t) && t.seen && t.hp > 0 && !t.dieAt && Math.abs(t.x - player.x) + Math.abs(t.y - player.y) < 12) near++;
    if (near || (boss && boss.hp > 0 && boss.seen) || player.hurt > 0) fightUntil = now + 4000;
    music.setIntensity(player.pu ? 1 : now < fightUntil ? Math.min(1, 0.5 + near * 0.25 + (boss && boss.hp > 0 && boss.seen ? 0.5 : 0)) : 0);
  } else music.setIntensity(0);
  music.setVolume(state === "play" ? 0.85 : 0.55);
  music.start();
}
// Frame pacing (2026-12-11, owner: "why is it slow on the Seeker"): the picture is drawn by the
// CPU, and on a 120 Hz screen a frame that takes more than ~8 ms misses its slot, so frames came
// 8 and 17 ms apart in turn (telemetry: Seeker avg 99 fps, p95 17–25 ms) — a judder. When the
// phone can't hold the fast rate, draw every other refresh instead: a steady 60 (or 45 on 90 Hz),
// half the heat. The rules tick at 60 Hz either way, so nothing about play changes. ?fps=max skips it.
const pace = { gaps: [], hz: 0, half: false, last: 0, work: 0, n: 0, calm: 0, off: params.get("fps") === "max" };
function paceFrame(now, gap) {
  if (pace.off) return true;
  if (!pace.hz && gap > 4 && gap < 40) { pace.gaps.push(gap); if (pace.gaps.length >= 90) { pace.gaps.sort((a, b) => a - b); pace.hz = Math.round(1000 / pace.gaps[45]); } }
  if (pace.hz < 85 || !pace.half) { pace.last = now; return true; }
  // By the clock, not every other call: a late frame doesn't push the next one off the beat.
  const P = 1000 / pace.hz;
  if (now - pace.last < 1.5 * P) return false;
  pace.last = now; return true;
}
function paceCost(ms, playing) {
  if (pace.off || pace.hz < 85 || !playing) { pace.work = pace.n = 0; return; }
  pace.work += ms; pace.n++;
  if (pace.n < 60) return;
  const avg = pace.work / pace.n, budget = 1000 / pace.hz;
  if (!pace.half && avg > budget * 0.7) pace.half = true;
  else if (pace.half) { pace.calm = avg < budget * 0.4 ? pace.calm + 1 : 0; if (pace.calm >= 3) { pace.half = false; pace.calm = 0; } }
  pace.work = pace.n = 0;
}
let rafLast = 0;
function loop(now) {
  const gap = rafLast ? now - rafLast : 0; rafLast = now;
  if (!paceFrame(now, gap)) { requestAnimationFrame(loop); return; }
  const w0 = performance.now();
  perf.frame(now, state === "play" && !paused);
  musicTick(now);
  coachTick();
  if (!ROYALE && !replay && !AUTO) {
    funnel.playing(state === "play" && !daily ? levelIx + 1 : 0);
    if (state === "play" && t0) { funnel.step("start"); if (!daily) funnel.cave(levelIx + 1, "s"); }
    if (player.kills > 0) funnel.step("kill");
  }
  acc += Math.min(0.25, (now - last) / 1000); last = now;
  pollPad();
  // Fixed 60 Hz game ticks whatever the screen's refresh rate (replays depend on it).
  let steps = 0;
  if (!window.__caves?.hold) while (acc >= TICK && steps < 8) { camPrev = camNow(); update(TICK); acc -= TICK; steps++; }
  if (steps === 8 || window.__caves?.hold) acc = 0;
  // 2026-11-25: draw the camera between the last two ticks (acc / TICK of the way), so 90/120 Hz
  // screens get a new view every frame instead of repeated or uneven ones. Drawing only: the
  // player is put back right after, so the rules and replays never see the in-between view.
  const real = smooth() ? camNow() : null;
  if (real) camSet(camPrev, real, acc / TICK);
  if (window.__caves?.freeze) { requestAnimationFrame(loop); return; }
  const r0 = performance.now(); render(); hdTick(performance.now() - r0, now - lastFrame); lastFrame = now;
  if (window.__caves) window.__caves.frames++;
  if (real) Object.assign(player, real.exact); // the exact values back, bit for bit
  paceCost(performance.now() - w0, state === "play" && !paused);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
