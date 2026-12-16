// StuntMonke (2026-12-16, designed by Ashman): the riding rules, with no drawing in it, so it can
// be tested on its own. A side view: the Banana Bike rolls along x over the street and its ramps,
// tips up on its back wheel (wheelie, a > 0) or onto its front wheel (stoppie, a < 0), and flies
// off ramps (air: flips, tailwhips, air tricks).
//
// BananaPoints: a "line" opens when a wheelie, stoppie, burnout or jump starts and is banked when
// you put the bike down clean. Harder tricks pay more; different tricks in one line make a combo.
// A crash loses the open line; a fast crash is game over (Ashman's rule).

export const DT = 1 / 120;
const DEG = Math.PI / 180, TAU = Math.PI * 2, G = 9.8;
export const WB = 1.25, R = 0.375;          // wheelbase, wheel radius (m)
export const COM = { x: 0.5, y: 0.95 };     // bike + rider centre, from the back wheel's contact point

export const BIKE = {
  vMax: 15,          // m/s on the flat (about 34 mph)
  accel: 6.5,
  brake: 9, rearBrake: 4, drag: 0.25,
  wheelieBP: 78 * DEG, loopOut: 104 * DEG,
  stoppieBP: 62 * DEG, endoOver: 92 * DEG,
};

// How far up the bike is: points multiplier. "sweet" is just under the balance point.
export const ZONES = [
  { name: "low", from: 4 * DEG, mult: 1 },
  { name: "good", from: 35 * DEG, mult: 1.5 },
  { name: "sweet", from: 62 * DEG, mult: 2.5 },
  { name: "danger", from: 84 * DEG, mult: 3 },
];
export const zoneOf = (a) => { let z = null; for (const q of ZONES) if (a >= q.from) z = q; return z; };

// Tricks: hold the key during a wheelie, stoppie or jump. tier = bananas (difficulty).
// mult: points multiplier on one wheel; airPts: points for holding it in the air.
// ctrl: how much of your lean control is left; wobble: how much it shakes the balance;
// noGas: both hands off the bars (the throttle is on the bars); handsOffLand: landing with it
// still held is a crash.
export const TRICKS = {
  wave:     { key: "KeyJ", label: "J", name: "One-Hand Wave",   air: "One-Hander", tier: 1, mult: 1.5, airPts: 300, ctrl: 0.9, wobble: 0.25 },
  knee:     { key: "KeyK", label: "K", name: "Knee Tap",        air: "Can-Can",    tier: 1, mult: 1.8, airPts: 400, ctrl: 0.8, wobble: 0.45 },
  sitback:  { key: "KeyU", label: "U", name: "Banana Sit-Back", air: "Seat Grab",  tier: 2, mult: 2.0, airPts: 500, ctrl: 0.9, wobble: 0.3, tipBack: 2.2 },
  stand:    { key: "KeyI", label: "I", name: "Seat Stand",      air: "Superman",   tier: 2, mult: 2.5, airPts: 900, ctrl: 0.65, wobble: 0.9, handsOffLand: true },
  nohands:  { key: "KeyL", label: "L", name: "No Hands",        air: "No-Hander",  tier: 3, mult: 3.0, airPts: 800, ctrl: 0.35, wobble: 1.2, noGas: true },
  tailgrab: { key: "KeyO", label: "O", name: "Tail Grab",       air: "Tail Grab",  tier: 3, mult: 3.2, airPts: 1000, ctrl: 0.45, wobble: 1.0, noGas: true },
};
export const TRICK_KEYS = Object.fromEntries(Object.entries(TRICKS).map(([id, t]) => [t.key, id]));
// The big moves: fixed points
export const MOVES = {
  endo: { name: "Endo", tier: 2, pts: 400 },
  burnout: { name: "Burnout", tier: 1, pts: 0 },
  hop: { name: "Bunny Hop", tier: 1, pts: 150 },
  backflip: { name: "Backflip", tier: 3, pts: 2500 },
  frontflip: { name: "Frontflip", tier: 3, pts: 3000 },
  tailwhip: { name: "Tailwhip", tier: 3, pts: 1500 },
  bftw: { name: "BACKFLIP-TAILWHIP", tier: 4, pts: 10000 },
};
const HOLD_TO_COUNT = 0.35;  // a trick counts in the combo once held this long

// ── The ground ──
// track.ramps: { x, len, h, kind: "kick" (a wedge with a drop at the end) | "hill" (up a quarter
// of the way, then down: the landing side of a big jump) }.
export function heightAt(track, x) {
  let h = 0;
  for (const r of track.ramps) {
    if (x < r.x || x > r.x + r.len) continue;
    const t = (x - r.x) / r.len;
    h = Math.max(h, r.kind === "kick" ? r.h * t : (t < 0.25 ? r.h * t / 0.25 : r.h * (1 - (t - 0.25) / 0.75)));
  }
  return h;
}
const kickAt = (track, x) => track.ramps.find((r) => r.kind === "kick" && x >= r.x && x < r.x + r.len) || null;
/** Ground angle under the bike when its back wheel is at x. */
export function groundAngle(track, x) {
  const k = kickAt(track, x);
  if (k) return Math.atan2(k.h, k.len);                 // back wheel on a kicker: the ramp's angle
  return Math.atan2(heightAt(track, x + WB) - heightAt(track, x), WB);
}

export function createRun(track) {
  return {
    track, t: 0, x: 0, v: 0, a: 0, w: 0,
    mode: "ride",                 // ride | wheelie | stoppie | air | crashed | finished
    air: null,                    // { cx, cy, vx, vy, p, w, spin, whip, whips, t, hop }
    pts: 0, line: null,           // line: the open points line
    held: {},                     // trick id → seconds held (this line)
    tricks: {},                   // trick id → 1 while its key is down
    best: { wheelie: 0, stoppie: 0, air: 0, combo: 1 },
    crash: null, popReady: true, whipReady: true,
    stats: { flips: 0, whips: 0, bftw: 0, endos: 0, hops: 0, jumps: 0, burnouts: 0, tricks: new Set() },
    events: [],
  };
}

function openLine(r, kind) {
  r.line = { kind, dist: 0, time: 0, pts: 0, used: new Set(), moves: [], minV: r.v };
  r.held = {};
}
export function comboMult(line) { const n = line.used.size + line.moves.filter((m) => m !== "hop").length; return n >= 2 ? 1 + 0.5 * (n - 1) : 1; }

function bank(r) {
  const o = r.line; r.line = null;
  if (!o) return;
  const cm = comboMult(o);
  const p = Math.round(o.pts * cm);
  const short = (o.kind === "wheelie" || o.kind === "stoppie") && o.dist < 1.5 && o.time < 1;
  if ((short && !o.moves.length) || p <= 0) return;
  r.pts += p;
  if (o.kind === "wheelie" || o.kind === "stoppie") r.best[o.kind] = Math.max(r.best[o.kind], o.dist);
  if (o.kind === "air") r.best.air = Math.max(r.best.air, o.time);
  r.best.combo = Math.max(r.best.combo, cm);
  r.events.push({ type: "bank", kind: o.kind, pts: p, dist: o.dist, time: o.time, combo: cm, used: [...o.used], moves: [...o.moves] });
}

function addMove(r, id) {
  if (!r.line) return;
  r.line.moves.push(id); r.line.pts += MOVES[id].pts;
  r.events.push({ type: "move", id, name: MOVES[id].name, pts: MOVES[id].pts, tier: MOVES[id].tier });
}

function crash(r, kind, deadly) {
  const speed = r.air ? Math.hypot(r.air.vx, r.air.vy) : r.v;
  if (deadly === undefined) deadly = kind === "endo" ? speed > 3 : speed > 4.5;
  r.crash = { kind, speed, deadly, x: r.x, lost: Math.round(r.line?.pts || 0) };
  r.air = null; r.v = Math.max(r.v, speed * 0.6);
  r.line = null;
  r.mode = "crashed";
  r.events.push({ type: "crash", ...r.crash });
}

// Wobble: two sines, so a trick shakes the balance the same way every time (fair, and testable).
const wob = (t) => Math.sin(t * 5.3) * 0.6 + Math.sin(t * 8.9 + 1.3) * 0.4;

/** keys: { gas, brake, back, fwd, pop, whip } (0/1) and keys.tricks: { wave: 1, … } */
export function step(r, k) {
  r.events.length = 0;
  r.t += DT;
  const T = r.track;
  if (r.mode === "crashed") {
    r.v = Math.max(0, r.v - 6 * DT); r.x += r.v * DT;
    return r;
  }
  if (r.mode === "finished") { r.v = Math.max(0, r.v - 4 * DT); r.x += r.v * DT; r.a *= 0.95; r.tricks = {}; return r; }
  const B = BIKE, gas0 = +k.gas || 0, brake = +k.brake || 0, back = +k.back || 0, fwd = +k.fwd || 0;

  // tricks held
  let ctrl = 1, wobble = 0, noGas = false, tipBack = 0, multSum = 0;
  const up = r.mode === "wheelie" || r.mode === "stoppie" || r.mode === "air";
  r.tricks = {};
  for (const id in TRICKS) {
    if (!k.tricks?.[id]) continue;
    const t = TRICKS[id];
    r.tricks[id] = 1;
    ctrl = Math.min(ctrl, t.ctrl); wobble += t.wobble; if (t.noGas) noGas = true; tipBack += t.tipBack || 0;
    if (up && r.line) {
      const was = r.held[id] || 0, now = was + DT;
      r.held[id] = now;
      if (was < HOLD_TO_COUNT && now >= HOLD_TO_COUNT) {
        r.line.used.add(id); r.stats.tricks.add(id);
        if (r.mode === "air") r.line.pts += t.airPts;
        r.events.push({ type: "trick", id, name: r.mode === "air" ? t.air : t.name, tier: t.tier });
      }
      if (now >= HOLD_TO_COUNT) multSum += t.mult - 1;
    }
  }
  const gas = noGas ? 0 : gas0;

  if (r.mode === "air") return stepAir(r, k, back, fwd);

  // ── On the ground ──
  const th = groundAngle(T, r.x);
  const sp = r.v / B.vMax;
  const burning = r.mode === "ride" && gas0 && brake && r.v < 0.8 && !noGas;
  let acc = gas * B.accel * Math.max(0, 1 - sp * sp) - B.drag * sp - G * Math.sin(th);
  if (brake && !burning) acc -= (r.mode === "wheelie" ? B.rearBrake : B.brake) * brake * (r.v > 0.05 ? 1 : 0);
  if (burning) acc = -r.v * 8;
  r.v = Math.max(0, r.v + acc * DT);
  const xBefore = r.x;
  r.x += r.v * Math.cos(th) * DT;

  // burnout: gas + brake when stopped spins the back wheel on the spot
  if (burning) {
    if (!r.line) openLine(r, "burnout");
    if (r.line.kind === "burnout") { r.line.time += DT; r.line.pts += 70 * DT; }
  } else if (r.line?.kind === "burnout") {
    if (r.line.time >= 1) { r.line.moves.push("burnout"); r.stats.burnouts++; bank(r); } else r.line = null;
  }

  // pitch
  let al = 0;
  if (r.a >= 0) {
    // On the back wheel. Gravity pulls the front down below the balance point and over above it.
    al -= 9.5 * Math.sin(B.wheelieBP - r.a) / Math.max(0.25, Math.cos(r.a) * 0.6 + 0.4);
    // Gas lifts the front by the same amount at any speed (the motor's torque): on its own it
    // can't lift the front off the flat, but once it's up it holds it — feather it to balance.
    if (!burning) al += gas * 7.2;
    al += (back - fwd) * 5.5 * ctrl + tipBack;
    if (r.mode === "wheelie") {
      if (brake) al -= 24 * brake;                         // tap the back brake to bring it down
      al += wobble * 3.2 * wob(r.t);
    }
    if (k.pop && r.popReady && r.a < 3 * DEG && r.v > 0.5 && r.mode === "ride") {
      r.popReady = false;
      if (fwd) { hop(r, th); return r; }                   // ↓ + Space: bunny hop
      r.w += 2.6 + 0.7 * back + 0.04 * r.v;               // the pop works at any speed
      r.events.push({ type: "pop" });
    }
    // A stoppie is the front brake at speed while the back wheel is down.
    if (r.a < 1e-4 && brake && !burning && r.v > 1 && r.mode !== "wheelie") al -= 15 * brake * Math.min(1, r.v / 6) + fwd * 6;
  } else {
    // On the front wheel. Gravity brings the back down below the balance point, over above it.
    al += 12 * Math.sin(B.stoppieBP + r.a);
    if (brake && r.v > 0.05) al -= 15 * brake * Math.min(1, r.v / 6);
    al += (back - fwd) * 9 * ctrl - tipBack;
    if (gas) al += 14 * gas;
    al += wobble * 2.4 * wob(r.t);
  }
  if (!k.pop) r.popReady = true;
  r.w += al * DT;
  r.w *= Math.exp(-(r.a < 0 ? 4 : 2) * DT);   // damping: the rider soaks some up (more on the nose)
  r.a += r.w * DT;

  // touching down / starting a wheelie or stoppie
  if (r.mode === "wheelie" && r.a <= 0) { const hit = -r.w; r.a = 0; r.w = 0; bank(r); r.mode = "ride"; r.events.push({ type: "land", hard: hit > 4.5 }); }
  else if (r.mode === "stoppie" && r.a >= 0) {
    r.a = 0; r.w = 0;
    if (r.line && r.line.minV < 0.5 && r.line.dist > 0.3) { addMove(r, "endo"); r.stats.endos++; }
    bank(r); r.mode = "ride"; r.events.push({ type: "land", hard: false });
  } else if (r.mode === "ride") {
    const stoppieing = brake && r.v > 1;
    if (r.a < 0 && !stoppieing) { r.a = 0; if (r.w < 0) r.w = 0; }
    if (r.a > 1.5 * DEG) { if (r.line?.kind === "burnout") r.line = null; r.mode = "wheelie"; openLine(r, "wheelie"); }
    else if (r.a < -1.5 * DEG) { r.mode = "stoppie"; openLine(r, "stoppie"); }
  }

  // crashes on the ground
  if (r.a > B.loopOut) return crash(r, "loop"), r;
  if (-r.a > B.endoOver) return crash(r, "endo"), r;

  // off the end of a kicker: fly
  const k0 = kickAt(T, xBefore);
  if (k0 && r.x >= k0.x + k0.len) { takeoff(r, Math.atan2(k0.h, k0.len), k0.h, false); return r; }

  // points while up: per metre, by how high the bike is and the tricks held
  if (r.line && (r.mode === "wheelie" || r.mode === "stoppie")) {
    const o = r.line, d = r.v * DT;
    o.dist += d; o.time += DT; o.minV = Math.min(o.minV, r.v);
    const z = zoneOf(Math.abs(r.a));
    const rate = o.kind === "stoppie" ? 14 : 10;
    if (z) o.pts += (d * rate + DT * 6) * z.mult * (1 + multSum);
  }
  if (r.x >= T.finish) finish(r);
  return r;
}

function finish(r) {
  bank(r);
  r.mode = "finished";
  r.events.push({ type: "finish", pts: r.pts });
}

function hop(r, th) {
  r.stats.hops++;
  takeoff(r, th, heightAt(r.track, r.x), true);
  r.air.vy += 3.4; r.air.w = 0;
  r.events.push({ type: "pop" });
}

function takeoff(r, th, h, isHop) {
  const p = th + r.a, c = Math.cos(p), s = Math.sin(p);
  r.air = {
    cx: r.x + COM.x * c - COM.y * s, cy: h + COM.x * s + COM.y * c,
    vx: r.v * Math.cos(th), vy: r.v * Math.sin(th),
    p, w: r.w * 0.6, spin: 0, whip: -1, whips: 0, nb: 0, nf: 0, bftw: null, t: 0, hop: isHop,
  };
  if (r.line && (r.line.kind === "wheelie" || r.line.kind === "stoppie")) { r.line.kind = "air"; r.line.time = 0; }
  else openLine(r, "air");
  if (isHop) addMove(r, "hop"); else r.stats.jumps++;
  r.mode = "air";
  r.events.push({ type: "takeoff", hop: isHop });
}

function stepAir(r, k, back, fwd) {
  const A = r.air, T = r.track;
  A.t += DT;
  A.vy -= G * DT;
  A.cx += A.vx * DT; A.cy += A.vy * DT;
  // lean spins the bike: ↑ backflip, ↓ frontflip
  A.w += (back - fwd) * 15 * DT;
  // hands off the lean, the rider levels the bike out for the landing (to the nearest full turn)
  if (!back && !fwd) { const off = Math.atan2(Math.sin(A.p), Math.cos(A.p)); A.w -= (off * 10 + A.w * 6) * DT; }
  A.w = Math.max(-11, Math.min(11, A.w)) * Math.exp(-0.6 * DT);
  A.p += A.w * DT; A.spin += A.w * DT;
  // tailwhip: the bike spins round under the monke
  if (k.whip && r.whipReady && A.whip < 0) { A.whip = 0; r.whipReady = false; r.events.push({ type: "whip" }); }
  if (!k.whip) r.whipReady = true;
  if (A.whip >= 0) {
    A.whip += DT / 0.5;
    if (A.whip >= 1) {
      A.whip = -1; A.whips++;
      // a backflip past halfway (or done) + a tailwhip = the monke trick
      if (!A.bftw && A.spin > Math.PI) { A.bftw = "whip"; addMove(r, "bftw"); r.stats.bftw++; }
      else { addMove(r, "tailwhip"); r.stats.whips++; }
    }
  }
  r.line.time = A.t;
  r.line.pts += DT * 120;  // air time

  // flips, counted as they come round
  const nb = Math.floor((A.spin + 0.6) / TAU), nf = Math.floor((-A.spin + 0.6) / TAU);
  if (nb > A.nb) {
    A.nb = nb; r.stats.flips++;
    if (nb === 1 && A.bftw === "whip") { /* already counted with the tailwhip */ }
    else if (!A.bftw && A.whips > 0) { A.bftw = "flip"; addMove(r, "bftw"); r.stats.bftw++; }
    else addMove(r, "backflip");
  }
  if (nf > A.nf) { A.nf = nf; r.stats.flips++; addMove(r, "frontflip"); }

  // where the wheels are
  const c = Math.cos(A.p), s = Math.sin(A.p);
  const rx = A.cx - COM.x * c + COM.y * s, ry = A.cy - COM.x * s - COM.y * c;  // back wheel contact
  const fx = rx + WB * c, fy = ry + WB * s;
  if (ry > heightAt(T, rx) + 0.001 && fy > heightAt(T, fx) + 0.001) return r;

  // touchdown
  const th = groundAngle(T, rx);
  const rel = Math.atan2(Math.sin(A.p - th), Math.cos(A.p - th));     // bike vs ground, −π..π
  const along = A.vx * Math.cos(th) + A.vy * Math.sin(th);
  const impact = A.vx * Math.sin(th) - A.vy * Math.cos(th);           // speed into the ground
  const handsOff = Object.keys(r.tricks).some((id) => TRICKS[id].noGas || TRICKS[id].handsOffLand);
  r.x = rx; r.v = Math.max(0, along);
  if (A.whip >= 0) return crash(r, "whip", r.v > 3), r;
  if (Math.abs(rel) > 50 * DEG) return crash(r, rel > 0 ? "loopland" : "noseland", r.v > 3 || impact > 6), r;
  if (impact > 11) return crash(r, "smash", true), r;
  if (handsOff && !A.hop) return crash(r, "handsoff", r.v > 3), r;
  r.air = null;
  r.events.push({ type: "land", hard: impact > 7, air: true, time: A.t });
  if (rel > 4 * DEG) { r.a = rel; r.w = A.w * 0.3; bank(r); r.mode = "wheelie"; openLine(r, "wheelie"); }
  else if (rel < -4 * DEG) { r.a = rel; r.w = 0; bank(r); r.mode = "stoppie"; openLine(r, "stoppie"); }
  else { r.a = 0; r.w = 0; r.mode = "ride"; bank(r); }
  if (r.x >= T.finish) finish(r);
  return r;
}

/** For the screen: zone + multiplier now. */
export function meter(r) {
  const up = Math.abs(r.a), z = zoneOf(up);
  const bp = r.a >= 0 ? BIKE.wheelieBP : BIKE.stoppieBP;
  return { angle: r.a, frac: up / bp, zone: z?.name || null, mult: z?.mult || 0 };
}

// ── Levels ──
export const LEVEL1 = {
  id: "level1", name: "Level 1 · Banana Boulevard", finish: 660,
  ramps: [
    { x: 70, len: 2.6, h: 0.6, kind: "kick" },
    { x: 140, len: 3, h: 0.8, kind: "kick" },
    { x: 215, len: 3, h: 0.9, kind: "kick" },
    { x: 290, len: 3.2, h: 1.0, kind: "kick" }, { x: 296, len: 14, h: 1.0, kind: "hill" },
    { x: 370, len: 3.5, h: 1.2, kind: "kick" },
    { x: 450, len: 3, h: 1.0, kind: "kick" },
    { x: 545, len: 5.5, h: 3.0, kind: "kick" }, { x: 553, len: 30, h: 3.0, kind: "hill" },
  ],
  medals: [["bronze", 4000], ["silver", 10000], ["gold", 20000], ["banana", 35000]],
};
export function trainingTrack() { return { id: "training", name: "Training", finish: Infinity, ramps: [] }; }
