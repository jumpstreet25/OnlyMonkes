// MonkeKart (was Monke RC) — the rules, with no DOM or three.js so they run in Node checks and (later)
// on the worker. One track per local calendar day (3am→3am) built from the date; a fixed 120 Hz step so a run
// plays the same everywhere. World: x/z ground plane, y up, heading a
// (forward = (cos a, sin a) in x/z). Each track point also has a height T.y[i].
import * as fm from "./fixed-math.js";   // same bits on every device, so a run can be ridden again by the referee
export const RV = 6;
/** Track shapes are seeded with this, not RV, so a physics-only bump keeps the day's track (RV 5). */
export const TRACK_V = 5;
export const DT = 1 / 120;
export const LAPS = 3;
// RV 2 (2026-11-12, owner: "without boost the car travels slow"): RV 1's drag cancelled
// ~28% of V_MAX (real cruise ~56, boost 108 = +93%). Now throttle reaches V_MAX exactly
// (drag only when coasting), cruise is +60% (~90), boost is a +40% bonus, roads and
// tracks are wider/larger to match, grass and shallow wall scrapes keep most speed.
// RV 3 (2026-11-20, owner: "Bridges, tunnels, over-passes, hills, mountains, and make the tracks
// very different every 24hrs"): every point has a height (hills, grades capped) and gravity pulls
// along slopes; each day picks a layout — classic circuit, figure-8 whose crossing is an overpass,
// or a long stretched course — and features: a tunnel through a mountain, a river the road bridges.
// RV 4 (2026-11-23, owner: "add hills, tunnels and such … maybe ramps too"): the car has a height of
// its own and leaves the road — off kicker ramps (1–2 a track, on long straights with room to land)
// and over fast crests. Steeper hills (15% grades, taller), a tunnel on almost every track and longer.
// A clean straight landing after real airtime gives a short boost.
// RV 5 (2026-11-23, owner: "no shortcuts, no ghosts, build the rest"): air tricks — press DRIFT in
// the air to spin; every full spin landed adds boost, landing mid-spin is a bail. Banana peels (spin
// out) and oil slicks (no grip) lie on the road. Weekly cup: three tracks in a row (cupTracks). No
// ghost recording any more.
// RV 6 (2026-11-24, owner: "needs smoothing out", "bananas and oil both causing the same effect", "we
// need hills, depth, tunnels, bridges"): oil is now a SLIDE, not a slip — no speed lost, no spin, but
// the steering locks for OIL_S and the kart carries on the way it was pointing; harmless on a straight,
// into the wall on a bend, so oil lies just before corners. Taller hills (grade cap 18%), longer tunnels
// (TRACK_V 5, new tracks), and the renderer stands high road on viaducts.
export const ROAD_W = 32;          // road width
export const SHOULDER = 8;         // grass strip between road edge and barrier
export const V_MAX = 90;           // top speed on road
export const V_GRASS = 50;         // speed cap on grass (grass drag settles it near 44)
export const V_BOOST = 126;
const ACCEL = 82, BRAKE = 120, DRAG = 0.35, GRASS_DRAG = 0.4;
const GRIP = 9, DRIFT_GRIP = 2.2, TURN = 2.6, DRIFT_TURN = 3.4;
const BOOST_PAD_S = 1.0, PADS = 6; // 4–6 pads by track length
/** Drift boost levels: hold a drift past `charge` for a boost of `s` seconds (blue → yellow → pink). */
export const DRIFT_TIERS = [{ charge: 0.5, s: 0.5 }, { charge: 1.1, s: 0.9 }, { charge: 1.8, s: 1.4 }];
export const driftTier = (charge) => DRIFT_TIERS.reduce((t, d, i) => (charge >= d.charge ? i + 1 : t), 0);
/** Start boost for pressing right before GO (racer.js times it; quality 0..1). */
export const LAUNCH_MAX_S = 1.0;
export const CLEARANCE = 13;       // overpass: height between the two roads where they cross
export const TUNNEL_H = 15;        // tunnel ceiling over the road
const GRAV = 30;                   // pull along the slope (units/s² per unit of grade)
const RAMP = 52;                   // overpass ramp half-length in points (4 units each)
export const G = 70;               // gravity in the air (arcade: short, punchy jumps)
export const KICK = 8, KICK_H = 4.5; // kicker ramp: 8 points (32 units) up to a 4.5-high lip
const LAND = 48;                   // straight road needed after a lip
const AIR_BOOST_S = 0.45, AIR_BOOST_MIN = 0.45; // clean landing after this much airtime → boost
export const SPIN_S = 0.42;        // one air spin takes this long
export const TRICK_BOOST_S = 0.4, TRICK_BOOST_MAX = 1.4; // per full spin landed, capped
const BAIL_KEEP = 0.55;            // landing mid-spin keeps this much speed
export const PEEL_R = 2.4, OIL_R = 5;  // hazard radius
const SLIP_S = 0.7, SLIP_KEEP = 0.6, OIL_S = 0.55;
export const LAYOUTS = ["circuit", "eight", "long"];
// Solana Cup (2026-12-29, owner): special tracks named "cup-<era>", not dates. Same builder and rules as a
// daily track, from a hand-picked seed (scripts/racer/pick-era-seed.mjs), with more kickers and bounce pads.
// Daily tracks never read this table, so their shapes and times can't change.
export const ERAS = {
  "cup-2024": { seed: "monke-mania-863", layout: "long", jumps: 4, kickH: [4.5, 6.5], bounces: 4 },
};
export const BOUNCE_VY = 31, BOUNCE_R = 6; // bounce pad: thrown straight up (~0.9 s of air), radius on the road

export function hashSeed(s) { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// The race day is the player's own calendar date, turning over at 3am local time (owner 2026-11-14:
// "I want the track to match the day … based on time zone"), like the daily word games: everyone
// on Sunday plays the Sunday track, one board per date. HOLDS launch a track early: a date inside
// [from, until) plays the `until` track — First Snow (2026-11-15) from its 5pm Nov 14 launch, and the
// first hilly figure-8 (2026-11-21) from its Nov 20 evening launch (owner: "ship the new level now").
// Keep in step with worker racer.ts HOLDS. The worker accepts every date that is "today" somewhere
// (UTC−12 … UTC+14).
export const DAY_START_H = 3;
export const HOLDS = [["2026-11-14", "2026-11-15"], ["2026-11-20", "2026-11-21"]];
export const holdDay = (id) => { for (const [from, until] of HOLDS) if (id >= from && id < until) return until; return id; };
const pad = (v) => String(v).padStart(2, "0");
export function todayId(d = new Date()) {
  const t = new Date(d.getTime() - DAY_START_H * 3600_000);
  return holdDay(`${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`);
}
/** When the track after `id` arrives, in the player's local time (ms). */
export function nextTrackAt(id) {
  const [y, m, d] = id.split("-").map(Number);
  return new Date(y, m - 1, d + 1, DAY_START_H, 0).getTime();
}

/** Weekly cup (RV 5): the ISO week of a race day, and its three tracks. Keep in step with worker racer.ts. */
export function cupWeek(dayId) {
  const [y, m, d] = dayId.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d));
  const wd = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - wd);
  const y0 = Date.UTC(t.getUTCFullYear(), 0, 1), w = Math.ceil(((t.getTime() - y0) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${pad(w)}`;
}
export const CUP_TRACKS = 3;
export const cupTracks = (week) => Array.from({ length: CUP_TRACKS }, (_, k) => `${week}-${k + 1}`);
/** The Monday of a cup week, for the look (themeFor takes a date). */
export function cupMonday(week) {
  const [y, w] = week.split("-W").map(Number), j4 = new Date(Date.UTC(y, 0, 4)), wd = j4.getUTCDay() || 7;
  return new Date(j4.getTime() + ((w - 1) * 7 + 1 - wd) * 86400000).toISOString().slice(0, 10);
}
/** Week cup (2026-12-04): Monday–Saturday of a cup week, one track each; Sunday is the catch-up
 *  day. All six stay open until Monday 3am New York. Keep in step with worker racer.ts weekDays. */
export const addDays = (id, k) => new Date(Date.parse(`${id}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
export const weekDays = (week) => Array.from({ length: 6 }, (_, k) => addDays(cupMonday(week), k));
export const isSunday = (id) => new Date(`${id}T12:00:00Z`).getUTCDay() === 0;
/** This week's tracks open on this device: Monday up to today (all six on Sunday). */
export const openDays = (today = todayId()) => weekDays(cupWeek(today)).filter((d) => d <= today);

// ── Track ──
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3));
}

function sampleLoop(ctrl, step) {
  const dense = [], n = ctrl.length;
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i - 1 + n) % n], p1 = ctrl[i], p2 = ctrl[(i + 1) % n], p3 = ctrl[(i + 2) % n];
    for (let k = 0; k < 40; k++) dense.push(catmull(p0, p1, p2, p3, k / 40));
  }
  // resample evenly by arc length
  const pts = [dense[0]]; let acc = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    let seg = fm.hypot(b[0] - a[0], b[1] - a[1]), from = a;
    while (acc + seg >= step) {
      const t = (step - acc) / seg;
      const p = [from[0] + (b[0] - from[0]) * t, from[1] + (b[1] - from[1]) * t];
      pts.push(p); seg -= step - acc; acc = 0; from = p;
    }
    acc += seg;
  }
  if (fm.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < step * 0.5) pts.pop();
  return pts;
}

/** Pairs of points far apart along the loop but closer than `clear` on the ground (i < j). */
function overlaps(pts, clear) {
  const n = pts.length, gap = Math.ceil((clear * 2.2) / 4), out = [];
  for (let i = 0; i < n; i += 2) for (let j = i + gap; j < n; j += 2) {
    if (n - (j - i) < gap) continue;
    const d = fm.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
    if (d < clear) out.push([i, j, d]);
  }
  return out;
}

export const cyc = (a, b, N) => { const d = Math.abs(a - b) % N; return Math.min(d, N - d); };
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

function ctrlCircuit(r) {
  const n = 9 + Math.floor(r() * 4), base = (230 + r() * 70) * 1.2, ctrl = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.35;
    let rad = base * (0.62 + r() * 0.6);
    if (r() < 0.22) rad *= 0.55; // pinch → hairpin
    ctrl.push([fm.cos(ang) * rad * 1.15, fm.sin(ang) * rad]);
  }
  return ctrl;
}
/** A long course: a stretched loop (2–2.6 : 1) with a few pinches. */
function ctrlLong(r) {
  const n = 12 + Math.floor(r() * 4), base = (210 + r() * 50) * 1.2, ax = 2 + r() * 0.6, ctrl = [];
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 + (r() - 0.5) * 0.25;
    let rad = base * (0.75 + r() * 0.4);
    if (r() < 0.18) rad *= 0.62;
    ctrl.push([fm.cos(ang) * rad * ax, fm.sin(ang) * rad * 0.8]);
  }
  return ctrl;
}
/** Figure-8: points on a lemniscate (crossing at the origin), lobes fattened and jittered away from the crossing. */
function ctrlEight(r) {
  const n = 20, a = (300 + r() * 80) * 1.2, fat = 1.3 + r() * 0.5, tilt = (r() - 0.5) * 0.5, ctrl = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2, nearX = Math.min(cyc(i, n / 4, n), cyc(i, (3 * n) / 4, n)) <= 1;
    const den = 1 + fm.sin(t) * fm.sin(t), j = nearX ? 1 : 0.88 + r() * 0.24;
    const x = ((a * fm.cos(t)) / den) * j, z = ((a * fm.sin(t) * fm.cos(t)) / den) * fat * j;
    ctrl.push([x * fm.cos(tilt) - z * fm.sin(tilt), x * fm.sin(tilt) + z * fm.cos(tilt)]);
  }
  return ctrl;
}

/**
 * Builds the track for a course id. The day's seed picks a layout (circuit 40%, figure-8 35%, long
 * 25%), a hill profile and features. Loops are sampled every 4 units; any place where the road comes
 * near itself is rejected unless it is the figure-8 crossing, where one road climbs over the other
 * with at least CLEARANCE between them.
 */
export function buildTrack(id) {
  const era = ERAS[id] || null;
  const seed = hashSeed(`monke-rc:${TRACK_V}:${era ? era.seed : id}`);
  const roll = rng(seed ^ 0x1a40)();
  const layout = era ? era.layout : id === "demo" ? "circuit" : roll < 0.4 ? "circuit" : roll < 0.75 ? "eight" : "long";
  for (let attempt = 0; attempt < 80; attempt++) {
    const r = rng(seed + attempt * 7919);
    const ctrl = layout === "eight" ? ctrlEight(r) : layout === "long" ? ctrlLong(r) : ctrlCircuit(r);
    const pts = sampleLoop(ctrl, 4);
    if (pts.length < 260 || pts.length > 900) continue;
    const N = pts.length, clear = ROAD_W + 2 * SHOULDER + 22;
    const ov = overlaps(pts, clear);
    let cross = null;
    if (layout === "eight") {
      if (!ov.length) continue;
      const m = ov.reduce((b, p) => (p[2] < b[2] ? p : b));
      // one crossing only
      if (ov.some(([i, j]) => cyc(i, m[0], N) > 22 || cyc(j, m[1], N) > 22)) continue;
      // flat top of the overpass: covers every point of the upper road that is near the lower one
      const plateau = 3 + Math.max(...ov.map(([i]) => cyc(i, m[0], N)));
      cross = [m[0], m[1], plateau];
    } else if (ov.length) continue;
    const tan = [], nor = [], curv = [];
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 1 + N) % N], b = pts[(i + 1) % N];
      const dx = b[0] - a[0], dz = b[1] - a[1], l = fm.hypot(dx, dz);
      tan.push([dx / l, dz / l]); nor.push([-dz / l, dx / l]);
    }
    let maxCurv = 0;
    for (let i = 0; i < N; i++) {
      const t0 = tan[(i - 3 + N) % N], t1 = tan[(i + 3) % N];
      const c = fm.atan2(t0[0] * t1[1] - t0[1] * t1[0], t0[0] * t1[0] + t0[1] * t1[1]) / 24;
      curv.push(c); maxCurv = Math.max(maxCurv, Math.abs(c));
    }
    if (maxCurv > 0.06) continue; // tighter than a ~17-unit radius: undriveable at RV 2 speeds
    if (cross) {
      const [ci, cj] = cross, d = tan[ci][0] * tan[cj][0] + tan[ci][1] * tan[cj][1];
      if (Math.abs(d) > 0.6) continue; // the roads must cross at a wide angle
    }
    // Start on the straightest stretch, never on an overpass ramp.
    let start = -1, bestSum = Infinity;
    for (let i = 0; i < N; i++) {
      if (cross && (cyc(i, cross[0], N) < cross[2] + RAMP + 30 || cyc(i, cross[1], N) < cross[2] + RAMP + 30)) continue;
      let s = 0; for (let k = -12; k <= 12; k++) s += Math.abs(curv[(i + k + N) % N]);
      if (s < bestSum) { bestSum = s; start = i; }
    }
    if (start < 0) continue;
    const rot = (arr) => arr.slice(start).concat(arr.slice(0, start));
    const T = { id, seed, layout, pts: rot(pts), tan: rot(tan), nor: rot(nor), curv: rot(curv), N, length: N * 4 };
    if (cross) T.cross = { up: (cross[0] - start + N) % N, down: (cross[1] - start + N) % N, plateau: cross[2] };
    // Heights: a few periodic waves, flat at the start line and calm around the crossing, plus the overpass ramp.
    const hr = rng(seed ^ 0x4111), hk = hr();
    const amp = id === "demo" ? 3 : hk < 0.1 ? 14 : hk < 0.4 ? 24 : hk < 0.75 ? 36 : 48;
    // RV 6: long rolling hills, not short bumps — the short waves used up the grade cap before the hills got tall
    const waves = [1, 2, 3, 5].map((k) => ({ k, a: hr() / (k > 2 ? k : 1), ph: hr() * Math.PI * 2 }));
    const wsum = waves.reduce((s, w) => s + w.a, 0);
    const raw = (i) => waves.reduce((s, w) => s + w.a * fm.sin((2 * Math.PI * w.k * i) / N + w.ph), 0) / wsum;
    const calm = (i) => {
      let w = smooth(10, 34, cyc(i, 0, N));
      if (T.cross) w *= smooth(T.cross.plateau + RAMP * 0.6, T.cross.plateau + RAMP * 1.4, Math.min(cyc(i, T.cross.up, N), cyc(i, T.cross.down, N)));
      return w;
    };
    const hills = []; for (let i = 0; i < N; i++) hills.push((raw(i) - raw(0)) * calm(i));
    let grade = 0; for (let i = 0; i < N; i++) grade = Math.max(grade, Math.abs(hills[(i + 1) % N] - hills[i]) / 4);
    const scale = Math.min(amp, 0.18 / Math.max(1e-6, grade));
    T.y = hills.map((h) => h * scale);
    if (T.cross) {
      const H = CLEARANCE + 3, P = T.cross.plateau;
      for (let i = 0; i < N; i++) {
        const d = cyc(i, T.cross.up, N);
        if (d <= P) T.y[i] += H;
        else if (d < P + RAMP) T.y[i] += (H * (1 + fm.cos((Math.PI * (d - P)) / RAMP))) / 2;
      }
      if (overlaps(T.pts, clear).some(([i, j]) => Math.abs(T.y[i] - T.y[j]) < CLEARANCE)) continue;
    }
    // Features: a tunnel on a gentle stretch, a river line the road bridges (renderer carves the valley).
    const fr = rng(seed ^ 0x7a11);
    const busy = (i, pad) => cyc(i, 0, N) < 40 + pad || (T.cross && (cyc(i, T.cross.up, N) < T.cross.plateau + RAMP + pad || cyc(i, T.cross.down, N) < T.cross.plateau + RAMP + pad));
    const wantTunnel = id !== "demo" && (layout !== "eight" ? fr() < 0.95 : fr() < 0.8);
    if (wantTunnel) {
      // RV 6: 70–110 points (4–6 s at cruise); a shorter one if the long one doesn't fit
      for (const len of [70 + Math.floor(fr() * 41), 55, 40]) {
        for (let tries = 0; tries < 80 && !T.tunnel; tries++) {
          const a = Math.floor(fr() * N), b = a + len;
          let ok = true;
          for (let i = a - 6; i <= b + 6 && ok; i++) { const k = ((i % N) + N) % N; if (busy(k, 10) || Math.abs(T.curv[k]) > 0.026) ok = false; }
          if (ok) T.tunnel = { a: a % N, len };
        }
        if (T.tunnel) break;
      }
    }
    const wantRiver = id !== "demo" && (!T.tunnel || fr() < 0.5);
    if (wantRiver) {
      for (let tries = 0; tries < 60; tries++) {
        const i = Math.floor(fr() * N);
        if (busy(i, 14) || (T.tunnel && cyc(i, (T.tunnel.a + T.tunnel.len / 2) % N, N) < T.tunnel.len / 2 + 40)) continue;
        let s = 0; for (let k = -8; k <= 8; k++) s += Math.abs(T.curv[(i + k + N) % N]);
        if (s > 0.25) continue;
        const t = T.tan[i], skew = (fr() - 0.5) * 0.7, ang = fm.atan2(t[1], t[0]) + Math.PI / 2 + skew;
        T.river = { i, x: T.pts[i][0], z: T.pts[i][1], dx: fm.cos(ang), dz: fm.sin(ang) };
        break;
      }
    }
    // Kicker ramps: on a long straight (kicker + LAND points of landing), clear of the start, the
    // overpass, the tunnel, the river bridge and each other. Baked into the road heights; the lip
    // drops back to the road, so the car flies (step() handles the air).
    T.jumps = [];
    const jr = rng(seed ^ 0x1ea9), want = era ? era.jumps : id === "demo" ? 1 : jr() < 0.35 ? 2 : 1;
    const bendMax = era ? 0.018 : 0.012, jumpGap = era ? N / (want + 2) : N / 4;
    for (let tries = 0; tries < (era ? 3000 : 300) && T.jumps.length < want; tries++) {
      const i = 60 + Math.floor(jr() * (N - 120));
      let ok = true;
      for (let k = -KICK - 6; k <= LAND && ok; k++) {
        const q = (i + k + N) % N;
        if (busy(q, 6) || inTunnel(T, q, 8) || Math.abs(T.curv[q]) > bendMax || (T.river && cyc(q, T.river.i, N) < 22)) ok = false;
      }
      if (!ok || T.jumps.some((j) => cyc(j.i, i, N) < jumpGap)) continue;
      const kh = era ? era.kickH[T.jumps.length % era.kickH.length] : KICK_H;
      T.jumps.push({ i });
      for (let k = 0; k <= KICK; k++) T.y[(i - KICK + k + N) % N] += kh * (k / KICK) * (k / KICK);
    }
    // Boost pads on the straighter parts, away from the start and out of the tunnel.
    T.pads = [];
    const pr = rng(seed ^ 0xb005);
    const nPads = Math.min(PADS, Math.max(4, Math.round(N / 100)));
    for (let tries = 0; tries < 400 && T.pads.length < nPads; tries++) {
      const i = 40 + Math.floor(pr() * (N - 80));
      let s = 0; for (let k = -6; k <= 6; k++) s += Math.abs(T.curv[(i + k) % N]);
      if (s > 0.2 || inTunnel(T, i) || T.pads.some((p) => Math.abs(p.i - i) < N / 10) || T.jumps.some((j) => cyc(j.i, i, N) < KICK + LAND)) continue;
      T.pads.push({ i, off: (pr() - 0.5) * (ROAD_W * 0.45) });
    }
    // Hazards: banana peels on straighter road, oil slicks just before a bend (RV 6: oil is a slide,
    // so it matters where the road turns), one side of the road (there is always a clear lane), away
    // from the start, pads, jumps and their landings, the tunnel, and each other.
    T.hazards = [];
    const zr = rng(seed ^ 0xba7a), nHaz = id === "demo" ? 2 : 3 + Math.floor(zr() * 3);
    const bendAhead = (i) => { let s = 0; for (let k = 8; k <= 30; k++) s += Math.abs(T.curv[(i + k) % N]); return s; };
    const nOil = id === "demo" ? 1 : Math.max(1, Math.round(nHaz * 0.4));
    for (let tries = 0; tries < 1200 && T.hazards.length < nHaz; tries++) {
      const i = 50 + Math.floor(zr() * (N - 100)), kind = T.hazards.filter((h) => h.kind === "oil").length < nOil && tries < 800 ? "oil" : "peel";
      let s = 0; for (let k = -10; k <= 10; k++) s += Math.abs(T.curv[(i + k) % N]);
      if (s > (kind === "oil" ? 0.45 : 0.3) || busy(i, 4) || inTunnel(T, i, 6) || T.pads.some((p) => cyc(p.i, i, N) < 14) || T.jumps.some((j) => cyc(j.i, i, N) < 16 || ((i - j.i + N) % N) < LAND + 6)) continue;
      if (kind === "oil" && bendAhead(i) < 0.25) continue;
      if (T.hazards.some((h) => cyc(h.i, i, N) < N / 12)) continue;
      const sgn = zr() < 0.5 ? -1 : 1;
      T.hazards.push({ i, kind, off: sgn * (kind === "oil" ? 5 + zr() * 5 : 3 + zr() * 9) });
    }
    // Bounce pads (Solana Cup only): on straighter road with room to come down, clear of everything above.
    if (era?.bounces) {
      T.bounces = [];
      const br = rng(seed ^ 0xb0a7);
      for (let tries = 0; tries < 3000 && T.bounces.length < era.bounces; tries++) {
        const i = 45 + Math.floor(br() * (N - 90));
        let ok = !busy(i, 4);
        for (let k = -4; k <= 26 && ok; k++) if (Math.abs(T.curv[(i + k + N) % N]) > 0.02 || inTunnel(T, (i + k + N) % N, 4)) ok = false;
        if (!ok || T.jumps.some((j) => cyc(j.i, i, N) < 34 || (i - j.i + N) % N < LAND + 4) || T.bounces.some((b) => cyc(b.i, i, N) < 40)) continue;
        if (T.pads.some((p) => cyc(p.i, i, N) < 8) || T.hazards.some((h) => (h.i - i + N) % N < 30 || cyc(h.i, i, N) < 8)) continue;
        T.bounces.push({ i, off: (br() < 0.5 ? -1 : 1) * (3 + br() * 4) });
      }
    }
    T.checkpoints = [0.25, 0.5, 0.75].map((f) => Math.floor(N * f));
    return T;
  }
  throw new Error(`no track for ${id}`);
}

/** Is centreline index i inside the tunnel (with `pad` extra points at each end)? */
export function inTunnel(T, i, pad = 0) { return !!T.tunnel && ((i - T.tunnel.a + pad + T.N) % T.N) <= T.tunnel.len + 2 * pad; }
/** Grade at index i (rise per unit forward). */
export function slopeAt(T, i) { const N = T.N; return (T.y[(i + 1) % N] - T.y[(i - 1 + N) % N]) / 8; }
/** Road height under (x, z) near centreline index i: straight between neighbouring points
 *  (RV 4 — continuous when the nearest point changes, so a car doesn't get kicked by a step). */
export function heightAt(T, i, x, z) {
  const p = T.pts[i], t = T.tan[i], N = T.N, along = (x - p[0]) * t[0] + (z - p[1]) * t[1];
  const j = along >= 0 ? (i + 1) % N : (i - 1 + N) % N, f = Math.min(1, Math.abs(along) / 4);
  return T.y[i] + (T.y[j] - T.y[i]) * f;
}

/** Closest centreline index to (x, z), searching ±w around a hint. */
export function nearest(T, x, z, hint, w = 30) {
  let best = hint, bd = Infinity;
  for (let k = -w; k <= w; k++) {
    const i = (hint + k + T.N) % T.N, p = T.pts[i], d = (p[0] - x) * (p[0] - x) + (p[1] - z) * (p[1] - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

/** Signed sideways distance from the centreline at index i (+ = right of travel). */
export function sideOf(T, i, x, z) { const p = T.pts[i], n = T.nor[i]; return (x - p[0]) * n[0] + (z - p[1]) * n[1]; }

// ── Run ──
export function hazardXZ(T, h) { const p = T.pts[h.i], n = T.nor[h.i]; return [p[0] + n[0] * h.off, p[1] + n[1] * h.off]; }

export function createRun(T) {
  const p = T.pts[0], t = T.tan[0];
  return {
    T, x: p[0] - t[0] * 10, z: p[1] - t[1] * 10, a: fm.atan2(t[1], t[0]), y: T.y[T.N - 3], vy: 0, air: false, airT: 0,
    vf: 0, vl: 0, steer: 0, idx: T.N - 3, lap: 0, cp: 0, t: 0, started: false, done: false,
    lapStart: 0, laps: [], boost: 0, driftCharge: 0, drifting: false, grass: false, hitWall: 0, lastPad: -1,
    cpTimes: [], spin: 0, spinA: 0, spins: 0, trickHeld: false, slip: 0, oil: 0, hazCd: 0, slipA: 0, slideA: 0,
  };
}

export const speedOf = (r) => fm.hypot(r.vf, r.vl);

/** Start boost: called once at GO with how well the press was timed (0..1). */
export function launch(r, quality) {
  const s = Math.max(0, Math.min(1, quality)) * LAUNCH_MAX_S;
  if (s > 0.15) r.boost = Math.max(r.boost, s);
  return s;
}

/**
 * One fixed step. input: { steer: -1..1 (+ = right), gas: 0..1, brake: 0..1, drift: bool, reverse?: bool }.
 * Returns events: { type: "lap", n, ms } | { type: "finish", ms } | { type: "wall", speed } |
 * { type: "pad" } | { type: "driftBoost", s } | { type: "checkpoint", n, ms }.
 */
export function step(r, input) {
  const ev = [];
  if (r.done) return ev;
  if (r.started) r.t += DT;
  const T = r.T;
  // steering eases toward the input; faster cars turn a little less. Spun out on a peel or sliding on oil: no steering.
  const steerIn = r.slip > 0 || r.oil > 0 ? 0 : Math.max(-1, Math.min(1, input.steer));
  r.steer += (steerIn - r.steer) * Math.min(1, DT * 10);
  // Air tricks: a fresh DRIFT press in the air starts a spin (toward the steer, right if none).
  const press = !!input.drift && !r.trickHeld; r.trickHeld = !!input.drift;
  if (r.air && press && !r.spin) { r.spin = input.steer < -0.2 ? -1 : 1; r.spinA = 0; }
  if (r.spin) {
    r.spinA += (Math.PI * 2 / SPIN_S) * DT;
    if (r.spinA >= Math.PI * 2) { r.spins++; ev.push({ type: "spin", n: r.spins }); r.spin = 0; r.spinA = 0; }
  }
  if (r.slip > 0) { r.slip -= DT; r.slipA += 14 * DT; } else r.slipA = 0;
  if (r.oil > 0) { r.oil -= DT; r.slideA = fm.sin(r.oil * 22) * 0.16 * (r.oil / OIL_S); } else r.slideA = 0;
  if (r.hazCd > 0) r.hazCd -= DT;
  const spd = speedOf(r);
  const drift = !r.air && !!input.drift && spd > 40 && Math.abs(r.steer) > 0.35;
  const tier = driftTier(r.driftCharge);
  if (r.drifting && !drift && tier > 0) { const s = DRIFT_TIERS[tier - 1].s; r.boost = Math.max(r.boost, s); ev.push({ type: "driftBoost", s, tier }); }
  if (!drift) r.driftCharge = 0;
  r.drifting = drift;
  if (drift) r.driftCharge += DT * (0.6 + Math.abs(r.steer) * 0.6);
  const turnK = (drift ? DRIFT_TURN : TURN) * Math.min(1, spd / 18) * (1 - Math.min(0.3, spd / 400)) * (r.air ? 0.5 : 1);
  r.a += r.steer * turnK * DT * Math.sign(r.vf || 1);
  // forward/lateral velocity in the car's frame
  const vmax = r.boost > 0 ? V_BOOST : r.grass ? V_GRASS : V_MAX;
  const gas = r.air ? 0 : input.gas ?? 0;
  if (r.boost > 0) { r.vf += ACCEL * 1.6 * DT; r.boost = Math.max(0, r.boost - DT); }
  else if (input.brake > 0 && !r.air) r.vf = r.vf > 0 ? Math.max(0, r.vf - BRAKE * input.brake * DT) : r.vf - BRAKE * input.brake * DT * 0.35 * (input.gas === 0 && input.reverse ? 1 : 0);
  else r.vf += ACCEL * gas * (1 - Math.max(0, r.vf) / vmax) * DT * 1.6;
  // Coasting drag only on the road (throttle settles exactly at vmax); grass always drags.
  if (r.air) { /* no road drag in the air */ }
  else if (r.grass) r.vf -= r.vf * GRASS_DRAG * DT;
  else if (r.boost <= 0 && !(gas > 0)) r.vf -= r.vf * DRAG * DT;
  if (r.vf > vmax) r.vf += (vmax - r.vf) * Math.min(1, DT * 3);
  if (!r.air) r.vf -= GRAV * slopeAt(T, r.idx) * DT; // uphill slows, downhill speeds up
  if (r.vf < -18) r.vf = -18;
  // turning pushes velocity sideways; grip pulls it back in line
  const turnRate = r.steer * turnK * Math.sign(r.vf || 1);
  r.vl += -turnRate * r.vf * DT * (drift ? 0.55 : 0.18);
  r.vl *= fm.exp(-(drift ? DRIFT_GRIP : GRIP) * DT * (r.oil > 0 ? 0.15 : 1));
  const ca = fm.cos(r.a), sa = fm.sin(r.a);
  r.x += (ca * r.vf - sa * r.vl) * DT;
  r.z += (sa * r.vf + ca * r.vl) * DT;
  // where on the track
  const prev = r.idx;
  r.idx = nearest(T, r.x, r.z, r.idx);
  const side = sideOf(T, r.idx, r.x, r.z), lim = ROAD_W / 2 + SHOULDER;
  r.grass = !r.air && Math.abs(side) > ROAD_W / 2;
  // Height: on the road the car follows it; where the road falls away faster than gravity
  // (a kicker lip, a fast crest) it flies until it comes back down.
  const g = heightAt(T, r.idx, r.x, r.z);
  if (r.air) {
    r.vy -= G * DT; r.y += r.vy * DT; r.airT += DT;
    if (r.y <= g) {
      const impact = -r.vy, bail = !!r.spin, clean = !bail && Math.abs(r.vl) < 6, spins = r.spins;
      r.y = g; r.vy = 0; r.air = false;
      if (impact > 34) r.vf *= 0.93;
      if (bail) r.vf *= BAIL_KEEP;
      const boost = clean && (spins > 0 || r.airT >= AIR_BOOST_MIN);
      if (boost) r.boost = Math.max(r.boost, Math.min(TRICK_BOOST_MAX, (r.airT >= AIR_BOOST_MIN ? AIR_BOOST_S : 0) + TRICK_BOOST_S * spins));
      ev.push({ type: "land", air: +r.airT.toFixed(2), impact: Math.round(impact), boost, spins: clean ? spins : 0, bail });
      r.airT = 0; r.spin = 0; r.spinA = 0; r.spins = 0;
    }
  } else {
    const ball = r.y + r.vy * DT - 0.5 * G * DT * DT;
    if (g < ball - 0.08) { r.air = true; r.airT = 0; r.y = ball; r.vy -= G * DT; ev.push({ type: "air" }); }
    else { const cap = speedOf(r) * 0.6 + 2; r.vy = Math.max(-cap, Math.min(cap, (g - r.y) / DT)); r.y = g; }
  }
  if (Math.abs(side) > lim) {
    // barrier: put the car back inside, lose speed, bounce off the wall's angle
    const n = T.nor[r.idx], push = Math.abs(side) - lim, sg = Math.sign(side);
    r.x -= n[0] * sg * (push + 0.3); r.z -= n[1] * sg * (push + 0.3);
    const t = T.tan[r.idx], along = fm.atan2(t[1], t[0]);
    let da = fm.atan2(fm.sin(r.a - along), fm.cos(r.a - along));
    const hit = Math.abs(fm.sin(da)) * Math.abs(r.vf);
    r.a -= da * 0.35;
    // a shallow scrape keeps ~90% of the speed, a head-on hit keeps ~42%
    r.vf *= 0.97 - Math.min(0.55, Math.abs(fm.sin(da)) * 0.8);
    r.vl = -r.vl * 0.3 - sg * 4;
    if (r.hitWall <= 0 && hit > 8) ev.push({ type: "wall", speed: hit });
    r.hitWall = 0.25;
  }
  r.hitWall -= DT;
  // boost pads
  for (const p of T.pads) {
    const di = (r.idx - p.i + T.N) % T.N;
    if (!r.air && di <= 3 && Math.abs(side - p.off) < 6.5 && r.lastPad !== p.i) { r.lastPad = p.i; r.boost = Math.max(r.boost, BOOST_PAD_S); ev.push({ type: "pad" }); }
  }
  // bounce pads (Solana Cup): straight up, keeping the speed; the air code above brings the kart down
  if (T.bounces && !r.air) for (const b of T.bounces) {
    if (cyc(r.idx, b.i, T.N) > 2) continue;
    const [bx, bz] = hazardXZ(T, b);
    if (fm.hypot(r.x - bx, r.z - bz) < BOUNCE_R + 1) { r.air = true; r.airT = 0; r.vy = BOUNCE_VY; r.y += 0.05; r.drifting = false; r.driftCharge = 0; ev.push({ type: "bounce", i: b.i }); break; }
  }
  // hazards (on the ground only): a peel spins the kart out; oil locks the steering (a slide, full speed)
  if (!r.air && r.hazCd <= 0) for (const h of T.hazards || []) {
    if (cyc(r.idx, h.i, T.N) > 3) continue;
    const [hx, hz] = hazardXZ(T, h), d = fm.hypot(r.x - hx, r.z - hz);
    if (h.kind === "peel" && d < PEEL_R + 1.4) { r.slip = SLIP_S; r.vf *= SLIP_KEEP; r.hazCd = 1; r.drifting = false; r.driftCharge = 0; ev.push({ type: "slip" }); }
    else if (h.kind === "oil" && d < OIL_R + 1) { r.oil = OIL_S; r.steer *= 0.25; r.hazCd = 1; r.drifting = false; r.driftCharge = 0; ev.push({ type: "oil" }); }
  }
  // checkpoints and laps (moving forward past each in order; the line is index 0)
  const fwd = (a, b) => { const d = (b - a + T.N) % T.N; return d > 0 && d < T.N / 2; };
  if (r.cp < 3 && fwd(prev, r.idx) && passed(prev, r.idx, T.checkpoints[r.cp], T.N)) {
    r.cp++;
    ev.push({ type: "checkpoint", n: r.lap * 3 + r.cp, ms: Math.round(r.t * 1000) });
    r.cpTimes.push(r.t);
  }
  if (fwd(prev, r.idx) && prev > r.idx) {
    if (!r.started) { r.started = true; }
    else if (r.cp === 3) {
      const ms = Math.round((r.t - r.lapStart) * 1000);
      r.laps.push(ms); r.lap++; r.cp = 0; r.lapStart = r.t; r.lastPad = -1;
      ev.push({ type: "lap", n: r.lap, ms });
      if (r.lap >= LAPS) { r.done = true; ev.push({ type: "finish", ms: Math.round(r.t * 1000) }); }
    }
  }
  return ev;
}

function passed(a, b, c, N) { return ((c - a + N) % N) <= ((b - a + N) % N) && ((c - a + N) % N) > 0; }

/** A simple driver used by the checks and the debug autopilot: aims a few points ahead. */
export function autopilot(r, look = 9, skill = 1) {
  const T = r.T, i = (r.idx + look) % T.N, p = T.pts[i];
  // steer around a hazard coming up: aim at the far side of the road from it
  let off = 0;
  for (const h of T.hazards || []) { const d = (h.i - r.idx + T.N) % T.N; if (d > 0 && d < 40) off = h.off > 0 ? h.off - 11 : h.off + 11; }
  off = Math.max(-ROAD_W / 2 + 3, Math.min(ROAD_W / 2 - 3, off));
  const n = T.nor[i], want = fm.atan2(p[1] + n[1] * off - r.z, p[0] + n[0] * off - r.x);
  const da = fm.atan2(fm.sin(want - r.a), fm.cos(want - r.a));
  let curveAhead = 0; for (let k = 4; k < 30; k += 2) curveAhead = Math.max(curveAhead, Math.abs(T.curv[(r.idx + k) % T.N]));
  const target = V_MAX * (1 - Math.min(0.62, curveAhead * 11 / skill));
  const spd = speedOf(r);
  return { steer: Math.max(-1, Math.min(1, da * 2.4)), gas: spd < target ? 1 : 0, brake: spd > target + 8 ? 0.6 : 0, drift: Math.abs(da) > 0.5 && spd > 40 };
}
