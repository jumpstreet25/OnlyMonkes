// StuntMonke (2026-12-16, designed by Ashman): the riding rules, with no drawing in it, so it can
// be tested on its own. A side view: the Banana Bike rolls along x over the street and its ramps,
// tips up on its back wheel (wheelie, a > 0) or onto its front wheel (stoppie, a < 0), and flies
// off ramps (air: flips, tailwhips, barspins, air tricks).
//
// BananaPoints (Ashman, 2026-12-16: "a little harder to get points"): 3 a second in a wheelie, 5 a
// second in a stoppie, 1 for every 5 seconds riding and 10 more for every minute riding. Tricks
// multiply the wheelie/stoppie rate by difficulty; flips and whips pay a fixed amount. A "line" opens
// when a wheelie, stoppie, burnout or jump starts and is banked when you put the bike down clean;
// a crash loses the open line. Levels are endless: a run ends only in a fast crash (game over),
// and pays half its points as money for the shop (moneyFor). A slow tip-over is a bail: hop back on.

import * as fm from "./fixed-math.js";   // same bits on every device, so a run can be ridden again by the referee
export const DT = 1 / 120;
/** Scoring/money version, checked by the worker (worker-actions/src/stunt.ts STUNT_VERSION). */
export const STUNT_VERSION = 1;
/** Money for a run: half the BananaPoints (Ashman: 2,000 points = $1,000). The worker checks the same. */
export const moneyFor = (pts) => Math.floor(pts / 2);
export const RATE = { wheelie: 3, stoppie: 5, air: 3, burnout: 2, ride5s: 1, rideMinute: 10 };
const DEG = Math.PI / 180, TAU = Math.PI * 2, G = 9.8;
export const WB = 1.25, R = 0.375;          // wheelbase, wheel radius (m)
export const COM = { x: 0.5, y: 0.95 };     // bike + rider centre, from the back wheel's contact point

export const BIKE = {
  vMax: 15,          // reference speed (m/s) for the handling numbers; each ride sets its own top speed
  accel: 6.5,
  brake: 9, rearBrake: 4, drag: 0.25,
  wheelieBP: 85 * DEG, loopOut: 112 * DEG,   // Ashman 2026-12-17: a little more room back in a wheelie (was 78 / 104)
  stoppieBP: 62 * DEG, endoOver: 92 * DEG,
};

// How far up the bike is: points multiplier. "sweet" is just under the balance point.
export const ZONES = [
  { name: "low", from: 4 * DEG, mult: 1 },
  { name: "good", from: 35 * DEG, mult: 1.5 },
  { name: "sweet", from: 66 * DEG, mult: 2.5 },
  { name: "danger", from: 90 * DEG, mult: 3 },
];
export const zoneOf = (a) => { let z = null; for (const q of ZONES) if (a >= q.from) z = q; return z; };

// Tricks: hold the key during a wheelie, stoppie or jump. tier = bananas (difficulty).
// mult: points multiplier on one wheel; airPts: points for holding it in the air.
// ctrl: how much of your lean control is left; wobble: how much it shakes the balance;
// noGas: both hands off the bars (the throttle is on the bars); handsOffLand: landing with it
// still held is a crash.
export const TRICKS = {
  handdrag: { key: "KeyR", label: "R", name: "Hand Drag", air: "Hand Drag", tier: 2, mult: 2.0, airPts: 12, ctrl: 0.85, wobble: 0.35 },
  feetend:  { key: "KeyY", label: "Y", name: "Feet Back", air: "Feet Back", tier: 3, mult: 3.0, airPts: 18, ctrl: 0.55, wobble: 1.0, tipBack: 1.6 },
};
// Keyboard (Ashman, 2026-12-17): only three trick keys — T tailwhip (in the air), R Hand Drag, Y Feet Back (hold).
// A bind is a key or an array of keys that must all be down.
export const TRICK_BINDS = { handdrag: ["KeyR"], feetend: ["KeyY"] };
export const trickOn = (id, down) => TRICK_BINDS[id].some((b) => (Array.isArray(b) ? b.every((c) => down.has(c)) : down.has(b)));
// The big moves: fixed points
export const MOVES = {
  endo: { name: "Endo", tier: 2, pts: 10 },
  burnout: { name: "Burnout", tier: 1, pts: 0 },
  hop: { name: "Bunny Hop", tier: 1, pts: 2 },
  backflip: { name: "Backflip", tier: 3, pts: 60 },
  frontflip: { name: "Frontflip", tier: 3, pts: 75 },
  tailwhip: { name: "Tailwhip", tier: 3, pts: 40 },
  barspin: { name: "Barspin", tier: 2, pts: 25 },
  whipbar: { name: "WHIP + BARSPIN", tier: 4, pts: 120 },
  bftw: { name: "BACKFLIP-TAILWHIP", tier: 4, pts: 250 },
};
/** Landing nose-up (back wheel first) is forgiven this much more than nose-down. */
const LAND_BACK = 14 * DEG;
const HOLD_TO_COUNT = 0.35;  // a trick counts in the combo once held this long

// ── The ground ──
// track.ramps: { x, len, h, kind: "kick" (a wedge with a drop at the end) | "hill" (up a quarter
// of the way, then down: the landing side of a big jump) | "land" (Inferno: starts at h, slopes down to the ground) }.
export function heightAt(track, x) {
  if (track.pipe) return pipeProfile(pipeView(x).x);
  let h = 0;
  for (const r of track.ramps) {
    if (x < r.x || x > r.x + r.len) continue;
    const t = (x - r.x) / r.len;
    h = Math.max(h, r.kind === "kick" ? r.h * t : r.kind === "land" ? r.h * (1 - t) : (t < 0.25 ? r.h * t / 0.25 : r.h * (1 - (t - 0.25) / 0.75)));
  }
  return h;
}
/** A toxic pit (Inferno): the ground is gone between x and x + len. */
export const pitAt = (track, x) => (track.pits ? track.pits.find((p) => x >= p.x && x <= p.x + p.len) || null : null);
const kickAt = (track, x) => track.ramps.find((r) => r.kind === "kick" && x >= r.x && x < r.x + r.len) || null;
/** Ground angle under the bike when its back wheel is at x. */
export function groundAngle(track, x) {
  const k = kickAt(track, x);
  if (k) return fm.atan2(k.h, k.len);                 // back wheel on a kicker: the ramp's angle
  return fm.atan2(heightAt(track, x + WB) - heightAt(track, x), WB);
}

// Shop upgrades (levels 0–3): motor = acceleration, battery = top speed, suspension = harder
// landings, gyro = a steadier wheelie.
export const UPGRADES = {
  motor: { name: "Motor", what: "Faster acceleration", prices: [150, 400, 900] },
  battery: { name: "Battery", what: "+5% top speed a level", prices: [150, 400, 900] },
  susp: { name: "Suspension", what: "Survive harder landings", prices: [200, 500, 1100] },
  gyro: { name: "Gyro", what: "Steadier wheelies and stoppies", prices: [250, 600, 1300] },
};
/** Extra Speed (Ashman, 2026-12-17): +1 mph on every ride per buy, 10,000 Banana Cash each, up to 50. */
export const SPEED_PRICE = 10000, SPEED_MAX = 50;
// Rides (Ashman, 2026-12-16; bikes and the board +8% on 2026-12-17, scooter unchanged): top speed in mph and price in Banana Cash. The starter is the
// slowest so every buy is faster. Faster rides also pull harder (accel grows with top speed).
// stand: ridden standing up (scooter, board). Looks are in stunt-rides.js.
export const MPH = 0.44704;
/** The rides that may enter the Inferno levels (Inferno, Cloud Breaker, Red Sky Pipe); the worker's INFERNO_RIDES is the same list. */
export const INFERNO_RIDES = ["storm", "ultra", "bigbanana", "infboard", "infkick"];
export const RIDES = {
  banana:  { name: "Banana Bike",   kind: "bike",    mph: 30,  price: 0,     what: "Your first e-moto" },
  board:   { name: "Banana Board",  kind: "board",   mph: 30,  price: 110,   what: "Electric skateboard · T = kickflip", stand: true },
  city:    { name: "City Monke",    kind: "bike",    mph: 40,  price: 300,   what: "Step-through e-moped" },
  scooter: { name: "Kong Kick",     kind: "scooter", mph: 55,  price: 500,   what: "Dual-motor e-scooter", stand: true },
  hopper:  { name: "Jungle Hopper", kind: "bike",    mph: 55,  price: 1000,  what: "Light electric dirt bike" },
  storm:   { name: "Storm Kong",    kind: "bike",    mph: 90,   price: 5000,  what: "Big electric MX bike" },
  ultra:   { name: "Ultra Ape",     kind: "bike",    mph: 110, price: 10000, what: "Electric supermoto rocket" },
  bigbanana: { name: "Big Banana",  kind: "bike",    mph: 200, price: 50000, what: "A banana. With wheels. The fastest thing in the shop." },
  // Inferno levels (Ashman, 2026-12-17): the top skateboard and the top scooter, built for the Inferno maps
  infboard: { name: "Magma Deck",    kind: "board",   mph: 105, price: 9000,  what: "Rocket-powered board · the top skateboard · T = kickflip", stand: true },
  infkick:  { name: "Hellfire Kick", kind: "scooter", mph: 100, price: 8000,  what: "Twin-rocket e-scooter · the top scooter", stand: true },
};
/** A ramp can't throw you higher than this (m/s up), so fast rides fly far, not into space. */
export const MAX_LAUNCH_VY = 9.5;
/** Boost strips (Ashman, 2026-12-17): a conveyor before a jump gives +5% speed once as you roll onto it. */
export const PAD_BOOST = 1.05;
export const PAD_LEN = 8;
function bikeFor(u = {}) {
  const lv = (k) => Math.max(0, Math.min(3, u[k] | 0));
  const ride = RIDES[u.ride] || RIDES.banana, top = (ride.mph + Math.max(0, Math.min(SPEED_MAX, u.speed | 0))) * MPH, pull = fm.pow(top / BIKE.vMax, 0.7);
  const accel = BIKE.accel * pull * (1 + 0.12 * lv("motor")), k = BIKE.drag / accel;
  const settle = (-k + Math.sqrt(k * k + 4)) / 2;   // drag holds you at this share of vMax: aim so the real top speed is the shop's
  return { ...BIKE, ride: RIDES[u.ride] ? u.ride : "banana", bars: ride.kind !== "board", brake: BIKE.brake * Math.max(1, pull), accel, topMs: top * (1 + 0.05 * lv("battery")), vMax: (top / settle) * (1 + 0.05 * lv("battery")), impact: 13.5 + 2 * lv("susp") + 0.15 * Math.max(0, Math.min(SPEED_MAX, u.speed | 0)) + 0.09 * Math.max(0, ride.mph - 110), landTol: (50 + 4 * lv("susp")) * DEG, damp: 2 + 0.6 * lv("gyro"), steady: 1 - 0.15 * lv("gyro") };
}

export function createRun(track, upgrades) {
  const bike = bikeFor(upgrades);
  if (track.pipe) { const k = Math.min(1, PIPE.top / bike.topMs); bike.vMax *= k; bike.topMs *= k; }   // the half pipe is the same speed for every ride: it's about the air
  track.pace = bike.topMs;   // Inferno spaces its hazards by how far this rider flies (about 2.9 × top speed)
  if (track.gen) extendTrack(track, 0);
  return {
    track, bike, t: 0, x: track.pipe ? track.pipe.W / 2 : 0, v: 0, a: 0, w: 0, rideT: 0, dist: 0,
    mode: "ride",                 // ride | wheelie | stoppie | air | crashed
    air: null,                    // { cx, cy, vx, vy, p, w, spin, whip, whips, t, hop }
    pts: 0, line: null,           // line: the open points line
    held: {},                     // trick id → seconds held (this line)
    tricks: {},                   // trick id → 1 while its key is down
    best: { wheelie: 0, stoppie: 0, air: 0, combo: 1 },
    crash: null, popReady: true, whipReady: true, barReady: true,
    stats: { flips: 0, whips: 0, bars: 0, bftw: 0, endos: 0, hops: 0, jumps: 0, burnouts: 0, tricks: new Set() },
    events: [],
  };
}

// Police chase (Ashman, 2026-12-17): a patrol car wakes up 40 m into the run, 70 m behind you, and drives at a share of
// your ride's top speed (80% at first, +5% each time you shake it). Lose speed (brake, a crash recovery, a ramp face) and it
// closes in; under 3 m behind you is BUSTED. Get 220 m ahead and you "lose them" for bonus points, then a faster one picks you up.
export const COP = { wake: 40, start: 70, busted: 3, escape: 220, base: 0.8, step: 0.05, maxLevel: 2, accel: 7 };
function copStep(r) {
  const px = r.air ? r.air.cx : r.x;
  let C = r.cop;
  if (!C) { if (px > COP.wake) r.cop = C = { x: px - COP.start, v: r.v * 0.9, level: 0, peak: r.v }; else return false; }
  C.peak = Math.max(C.peak, r.v);   // the car tracks the fastest you have gone so far, so it only gains when you slow down
  const top = Math.min(r.bike.topMs, C.peak) * (COP.base + COP.step * C.level);
  C.v = C.v < top ? Math.min(top, C.v + COP.accel * DT) : Math.max(top, C.v - COP.accel * DT);
  C.x += C.v * DT;
  r.copGap = px - C.x;
  if (r.copGap < COP.busted) { crash(r, "busted", true); return true; }
  if (r.copGap > COP.escape) {
    C.level = Math.min(COP.maxLevel, C.level + 1);
    const pts = 40 * C.level; r.pts += pts; r.stats.escapes = (r.stats.escapes || 0) + 1;
    r.events.push({ type: "escape", pts, level: C.level });
    C.x = px - COP.start; C.v = r.v * 0.9;
  }
  return false;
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
  const speed = r.air ? fm.hypot(r.air.vx, r.air.vy) : r.v;
  if (deadly === undefined) deadly = kind === "endo" ? speed > 3 : speed > 4.5;
  r.crash = { kind, speed, deadly, x: r.x, lost: Math.round(r.line?.pts || 0) };
  if (r.track.monke?.state === "held") { r.track.monke.state = "gone"; r.events.push({ type: "slipped", why: "crash" }); }
  r.air = null; r.v = Math.max(r.v, speed * 0.6);
  r.line = null;
  r.mode = "crashed";
  r.events.push({ type: "crash", ...r.crash });
}

// Wobble: two sines, so a trick shakes the balance the same way every time (fair, and testable).
const wob = (t) => fm.sin(t * 5.3) * 0.6 + fm.sin(t * 8.9 + 1.3) * 0.4;

/** After a slow crash the monke gets back on and rides on: the points, bests and time are kept. */
export function remount(old, upgrades) {
  const { x, pts, best, stats, t, dist, rideT, caught } = old;
  return Object.assign(createRun(old.track, upgrades), { x, pts, best, stats, t, dist, rideT, caught });
}
/** Pause → Crash out: the run ends here, whatever was in the air is lost. */
export function bail(r) {
  r.line = null; r.air = null; r.mode = "crashed";
  if (r.track.monke?.state === "held") r.track.monke.state = "gone";
  r.crash = { type: "crash", kind: "bail", speed: Math.max(6, r.v), deadly: true, x: r.x, lost: 0 }; r.events.push(r.crash);
}
/** A different ride (or upgrade) in the middle of a run. */
export function swapBike(r, upgrades) { r.bike = createRun(trainingTrack(), upgrades).bike; r.v = Math.min(r.v, r.bike.vMax); }

/** keys: { gas, brake, back, fwd, pop, whip, bar } (0/1) and keys.tricks: { wave: 1, … } */
export function step(r, k) {
  r.events.length = 0;
  r.t += DT;
  const T = r.track;
  if (r.mode === "crashed") {
    r.v = Math.max(0, r.v - 6 * DT); r.x += r.v * DT;
    return r;
  }
  // riding time: 1 point every 5 seconds and 10 more every minute (not while stopped)
  const moving = (r.air ? fm.hypot(r.air.vx, r.air.vy) : r.v) > 0.3;
  if (moving) {
    const before = r.rideT; r.rideT += DT;
    if (Math.floor(r.rideT / 5) > Math.floor(before / 5)) { r.pts += RATE.ride5s; r.events.push({ type: "ride", pts: RATE.ride5s }); }
    if (Math.floor(r.rideT / 60) > Math.floor(before / 60)) { r.pts += RATE.rideMinute; r.events.push({ type: "minute", pts: RATE.rideMinute, minutes: Math.floor(r.rideT / 60) }); }
  }
  if (T.gen) extendTrack(T, r.air ? r.air.cx : r.x);
  if (T.gen?.chase && copStep(r)) return r;
  const B = r.bike, gas0 = +k.gas || 0, brake = +k.brake || 0, back = +k.back || 0, fwd = +k.fwd || 0;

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
  let acc = gas * B.accel * Math.max(0, 1 - sp * sp) - B.drag * sp - G * fm.sin(th);
  if (brake && !burning) acc -= (r.mode === "wheelie" ? B.rearBrake : B.brake) * brake * (r.v > 0.05 ? 1 : 0);
  if (burning) acc = -r.v * 8;
  r.v = Math.max(0, r.v + acc * DT);
  const xBefore = r.x;
  r.x += r.v * fm.cos(th) * DT; r.dist += r.v * DT;

  // burnout: gas + brake when stopped spins the back wheel on the spot
  if (burning) {
    if (!r.line) openLine(r, "burnout");
    if (r.line.kind === "burnout") { r.line.time += DT; r.line.pts += RATE.burnout * DT; }
  } else if (r.line?.kind === "burnout") {
    if (r.line.time >= 1) { r.line.moves.push("burnout"); r.stats.burnouts++; bank(r); } else r.line = null;
  }

  // pitch
  let al = 0;
  if (r.a >= 0) {
    // On the back wheel. Gravity pulls the front down below the balance point and over above it.
    al -= 9.5 * fm.sin(B.wheelieBP - r.a) / Math.max(0.25, fm.cos(r.a) * 0.6 + 0.4);
    // Gas lifts the front by the same amount at any speed (the motor's torque): on its own it
    // can't lift the front off the flat, but once it's up it holds it — feather it to balance.
    if (!burning) al += gas * 7.2;
    al += (back - fwd) * 5.5 * ctrl + tipBack;
    if (r.mode === "wheelie") {
      if (brake) al -= 24 * brake;                         // tap the back brake to bring it down
      al += wobble * 3.2 * B.steady * wob(r.t);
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
    al += 12 * fm.sin(B.stoppieBP + r.a);
    if (brake && r.v > 0.05) al -= 15 * brake * Math.min(1, r.v / 6);
    al += (back - fwd) * 9 * ctrl - tipBack;
    if (gas) al += 14 * gas;
    al += wobble * 2.4 * B.steady * wob(r.t);
  }
  if (!k.pop) r.popReady = true;
  r.w += al * DT;
  r.w *= fm.exp(-(r.a < 0 ? 2 + B.damp : B.damp) * DT);   // damping: the rider soaks some up (more on the nose)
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

  // boost strip: +5% once as the back wheel rolls onto it
  if (T.pads) {
    const pad = T.pads.find((q) => r.x >= q.x && r.x < q.x + q.len);
    if (pad && r.padHit !== pad.x) { r.padHit = pad.x; r.v *= PAD_BOOST; r.events.push({ type: "boost", x: pad.x }); }
  }

  // off the end of a kicker: fly
  const k0 = kickAt(T, xBefore);
  if (k0 && r.x >= k0.x + k0.len) { takeoff(r, fm.atan2(k0.h, k0.len), k0.h, false); return r; }
  // half pipe: the lip (every W metres of the unfolded ride) throws you up; a stalled climb gets a nudge over so nobody sticks to the wall
  if (T.pipe) {
    const W = T.pipe.W;
    if (Math.floor(r.x / W) > Math.floor(xBefore / W)) { takeoff(r, T.pipe.alpha, T.pipe.H, false); return r; }
    if (r.v < 1.5 && th > 0.35) r.v = 1.5;
  }
  // no ground: the back wheel (or a front wheel that isn't up in a wheelie) in a toxic pit
  if (T.pits && (pitAt(T, r.x) || (r.mode !== "wheelie" && !kickAt(T, r.x) && pitAt(T, r.x + WB * fm.cos(th))))) return crash(r, "toxic", true), r;

  // points while up: per metre, by how high the bike is and the tricks held
  if (r.line && (r.mode === "wheelie" || r.mode === "stoppie")) {
    const o = r.line, d = r.v * DT;
    o.dist += d; o.time += DT; o.minV = Math.min(o.minV, r.v);
    o.pts += DT * (o.kind === "stoppie" ? RATE.stoppie : RATE.wheelie) * (1 + multSum);
  }
  return r;
}

function hop(r, th) {
  r.stats.hops++;
  takeoff(r, th, heightAt(r.track, r.x), true);
  r.air.vy += 3.4; r.air.w = 0;
  r.events.push({ type: "pop" });
}

function takeoff(r, th, h, isHop) {
  const p = th + r.a, c = fm.cos(p), s = fm.sin(p);
  r.air = {
    cx: r.x + COM.x * c - COM.y * s, cy: h + COM.x * s + COM.y * c,
    vx: r.v * fm.cos(th), vy: Math.min(r.track.launchVy ?? MAX_LAUNCH_VY, r.v * fm.sin(th)),
    p, w: r.w * 0.6, spin: 0, whip: -1, whips: 0, bar: -1, bars: 0, nb: 0, nf: 0, bftw: null, t: 0, hop: isHop,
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
  const mk = T.monke;
  if (mk?.state === "hang" && fm.hypot(A.cx - mk.x, A.cy - mk.y) < HUNT.reach) { mk.state = "held"; r.events.push({ type: "grab" }); }
  // lean spins the bike: ↑ backflip, ↓ frontflip
  A.w += (back - fwd) * 15 * DT;
  // hands off the lean, the rider levels the bike out for the landing (to the nearest full turn)
  if (!back && !fwd) {
    let tgt = 0;   // Inferno levels with an assist (Sky ramps, half pipe): hands off, the bike levels out to the slope it will land on
    if (T.gen?.assist) {
      if (T.pipe && A.vy > 0.5) tgt = T.pipe.alpha;
      else { const c0 = fm.cos(A.p), s0 = fm.sin(A.p), x0 = A.cx - COM.x * c0 + COM.y * s0, lim = T.pipe ? 1.5 : 0.6; tgt = Math.max(-lim, Math.min(T.pipe ? lim : 0.25, groundAngle(T, x0))); }
    }
    let off = fm.atan2(fm.sin(A.p - tgt), fm.cos(A.p - tgt)); if (T.gen?.assist && Math.abs(off) > 2.6) off = Math.abs(off);   // almost upside down to the landing: always roll nose-down, never stall halfway
    A.w -= (off * 10 + A.w * 6) * DT;
  }
  A.w = Math.max(-11, Math.min(11, A.w)) * fm.exp(-0.6 * DT);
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
  // barspin (bikes + scooter): the handlebars spin a full turn; the monke lets go, then grabs them back
  if (k.bar && r.barReady && A.bar < 0 && r.bike.bars) { A.bar = 0; r.barReady = false; r.events.push({ type: "bar" }); }
  if (!k.bar) r.barReady = true;
  if (A.bar >= 0) {
    A.bar += DT / 0.35;
    if (A.bar >= 1) {
      A.bar = -1; A.bars++; r.stats.bars++;
      // a barspin while the bike is still whipping round = the double
      addMove(r, A.whip >= 0 ? "whipbar" : "barspin");
    }
  }
  r.line.time = A.t;
  r.line.pts += DT * RATE.air;  // air time
  r.dist += A.vx * DT;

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
  const c = fm.cos(A.p), s = fm.sin(A.p);
  const rx = A.cx - COM.x * c + COM.y * s, ry = A.cy - COM.x * s - COM.y * c;  // back wheel contact
  const fx = rx + WB * c, fy = ry + WB * s;
  if (T.pits && ((ry <= 0 && pitAt(T, rx)) || (fy <= 0 && pitAt(T, fx)))) return crash(r, "toxic", true), r;
  if (ry > heightAt(T, rx) + 0.001 && fy > heightAt(T, fx) + 0.001) return r;

  // touchdown
  const th = groundAngle(T, rx);
  const rel = fm.atan2(fm.sin(A.p - th), fm.cos(A.p - th));     // bike vs ground, −π..π
  const along = A.vx * fm.cos(th) + A.vy * fm.sin(th);
  // speed into the ground; landing on the up side of a ramp mostly rolls up it (fast rides fly far
  // and often come down on the next ramp's face), so only a little of that counts
  const into = A.vx * fm.sin(th), impact = (th > 0 ? into * 0.15 : into) - A.vy * fm.cos(th);
  const handsOff = Object.keys(r.tricks).some((id) => TRICKS[id].noGas || TRICKS[id].handsOffLand);
  r.x = rx; r.v = Math.max(0, along);
  if (A.whip >= 0) return crash(r, "whip", r.v > 3), r;
  if (A.bar >= 0) return crash(r, "bar", r.v > 3), r;
  if (Math.abs(rel) > r.bike.landTol + (rel > 0 ? LAND_BACK : 0)) return crash(r, rel > 0 ? "loopland" : "noseland", r.v > 3 || impact > 6), r;
  if (impact > r.bike.impact + (T.impactBonus || 0)) return crash(r, "smash", true), r;
  if (handsOff && !A.hop) return crash(r, "handsoff", r.v > 3), r;
  r.air = null;
  if (mk?.state === "held") {
    const trick = r.line.used.size > 0 || r.line.moves.some((m) => m !== "hop");
    mk.state = trick ? "caught" : "gone";
    if (trick) r.caught = { t: r.t, x: r.x };
    r.events.push({ type: trick ? "caught" : "slipped", why: "trick" });
  }
  r.events.push({ type: "land", hard: impact > 7, air: true, time: A.t });
  if (rel > 4 * DEG) { r.a = rel; r.w = A.w * 0.3; bank(r); r.mode = "wheelie"; openLine(r, "wheelie"); }
  else if (rel < -4 * DEG) { r.a = rel; r.w = 0; bank(r); r.mode = "stoppie"; openLine(r, "stoppie"); }
  else { r.a = 0; r.w = 0; r.mode = "ride"; bank(r); }
  return r;
}

/** For the screen: zone + multiplier now. */
export function meter(r) {
  const up = Math.abs(r.a), z = zoneOf(up);
  const bp = r.a >= 0 ? BIKE.wheelieBP : BIKE.stoppieBP;
  return { angle: r.a, frac: up / bp, zone: z?.name || null, mult: z?.mult || 0 };
}

// ── Maps: endless ──
// Every map is an endless street with a seeded random ramp every 60–120 m (spaced by gap):
// mostly small kickers, sometimes a mid kicker with a landing hill (mid), a big flip ramp (big,
// and at least every ~500 m), and on some maps rolling hills with no kicker (bump). The first
// stretch is gentle. The looks are in stunt-maps.js.
// pad = chance a big or mid jump has a boost strip in front of it. Inferno (Storm Kong / Ultra Ape only):
// endless gauntlets of boost strip → flaming kicker → toxic pit → long landing hill, with a higher launch cap.
export const MAP_RAMPS = {
  boulevard: { gap: 1, big: 0.15, mid: 0.2, bump: 0, pad: 0.6 },
  highway: { none: true },                                                  // Highway (2026-12-17): a clear road, no ramps
  ramps: { gap: 1.1, big: 0.25, mid: 0.3, bump: 0, pad: 0.6 },              // small, medium and large ramps
  police: { small: true, chase: true, gap: 0.9, big: 0, mid: 0, bump: 0, pad: 0 }, // little ramps only, with the police on your tail
  cliffs: { gap: 1, big: 0.14, mid: 0.14, bump: 0.3, pad: 0.6 },
  cyber: { gap: 0.75, big: 0.16, mid: 0.26, bump: 0, pad: 0.6 },
  inferno: { inferno: true, launchVy: 13, impactBonus: 4, gap: 1 },
  // Cloud Breaker (Ashman, 2026-12-17): steep kickers (≈40°) that throw you 20+ m up and far, onto a long landing slope sized to the ride
  clouds: { sky: true, assist: true, launchVy: 24, impactBonus: 20, gap: 1 },
  // Red Sky Pipe: one big half pipe, ridden back and forth (the ride runs on an unfolded, repeating profile; the page folds it back into the pipe)
  redpipe: { pipe: true, assist: true, launchVy: 15, impactBonus: 8, gap: 1 },
};
const PDEG = Math.PI / 180;
/** The half pipe (metres). R = wall radius, alpha = how far up the wall goes (85° ≈ vertical), B = half the flat bottom, top = the pipe's top speed (m/s). */
export const PIPE = (() => {
  const R = 10.5, alpha = 85 * PDEG, B = 7, E = R * fm.sin(alpha);
  return { R, alpha, B, E, H: R * (1 - fm.cos(alpha)), W: 2 * E + 2 * B, top: 19 };
})();
/** Pipe height at a view position v (0 … W, the two lips are at 0 and W). */
export function pipeProfile(v) {
  const { R, E, W, H } = PIPE;
  if (v <= 0 || v >= W) return H;
  if (v < E) { const d = E - v; return R - Math.sqrt(R * R - d * d); }
  if (v > W - E) { const d = v - (W - E); return R - Math.sqrt(R * R - d * d); }
  return 0;
}
/** The ride runs on an unfolded line (always forward); the pipe folds it: x = where you are in the pipe, dir = which way you face. */
export function pipeView(u) { const W = PIPE.W, m = ((u % (2 * W)) + 2 * W) % (2 * W); return m <= W ? { x: m, dir: 1 } : { x: 2 * W - m, dir: -1 }; }
/** Cloud Breaker kickers and landing slopes. */
export const SKY = { runUp: 380, kickLen: 12, kicks: [9, 10, 11], slopeMax: 0.6 };
/** Inferno pit widths: Storm Kong's worst full-throttle flight at launch cap 13 is the limit (checked in check-stunt.mjs). */
export const INFERNO = { runUp: 350, kickLen: 9, kickH: 4, landLen: 100, landH: 3, pitMin: 48, pitStep: 7, pitMax: 76 };
export function makeTrack(map = "boulevard", seed = (Date.now() % 1e9) | 0) {
  const gen = MAP_RAMPS[map] || MAP_RAMPS.boulevard;
  return { id: map, finish: Infinity, gen, seed, genX: gen.inferno ? INFERNO.runUp : gen.sky ? SKY.runUp : 60, n: 0, ramps: [], pads: [], pits: [], launchVy: gen.launchVy, impactBonus: gen.impactBonus || 0, pipe: gen.pipe ? PIPE : undefined, dirty: true };
}
export const level1 = (seed) => makeTrack("boulevard", seed);
function rng(track) { track.seed = (track.seed * 1664525 + 1013904223) >>> 0; return track.seed / 4294967296; }
/** Adds ramps up to 300 m ahead of x and drops ones well behind. */
export function extendTrack(track, x) {
  let changed = false;
  const P = typeof track.gen === "object" ? track.gen : MAP_RAMPS.boulevard;
  if (P.inferno) return extendInferno(track, x);
  if (P.sky) return extendSky(track, x);
  if (P.pipe) { track.genX = x + 400; return; }
  if (P.none) { track.genX = x + 400; return; }
  while (track.genX < x + 300) {
    const at = track.genX, roll = rng(track), early = at < 300, gap = () => (60 + rng(track) * 60) * P.gap * (P.chase ? Math.max(1, (track.pace || 0) / 35) : 1);   // Police Chase: ramps stay about as far apart in seconds at any speed
    if (!early && !P.small && (roll < P.big || at - (track.lastBig ?? 0) > 450)) {
      track.lastBig = at;
      if (rng(track) < P.pad) track.pads.push({ x: at - 10, len: PAD_LEN });
      track.ramps.push({ x: at, len: 5.5, h: 3, kind: "kick" }, { x: at + 8, len: 30, h: 3, kind: "hill" });
      hangMonke(track, at);
      track.genX = at + 40 + gap();
    } else if (!early && roll < P.big + P.mid) {
      const h = 1.1 + rng(track) * 0.4;
      if (rng(track) < P.pad) track.pads.push({ x: at - 10, len: PAD_LEN });
      track.ramps.push({ x: at, len: 3.4, h, kind: "kick" }, { x: at + 6, len: 15, h, kind: "hill" });
      track.genX = at + 22 + gap() * 0.85;
    } else if (!early && roll < P.big + P.mid + P.bump) {
      const len = 22 + rng(track) * 22, h = 1.2 + rng(track) * 1.6;
      track.ramps.push({ x: at, len, h, kind: "hill" });
      track.genX = at + len + gap() * 0.6;
    } else {
      track.ramps.push({ x: at, len: 2.6 + rng(track) * 1, h: 0.6 + rng(track) * 0.6, kind: "kick" });
      track.genX = at + gap();
    }
    changed = true;
  }
  trimTrack(track, x, changed);
}
// #4151 (the OnlyTreasury monke, 2026-12-29): in a few runs he hangs in the air off one big ramp. track.hunt = { nth }
// says which big ramp; it is dealt with the run's seed, never picked here, and changes nothing else about the street.
// He hangs near the top of a full-speed jump for this ride. A catch = touch him, do a trick on that same jump and land it.
// It pays no BananaPoints: points stay what the riding earned.
export const HUNT = { reach: 2.1, ramps: 3 };
function hangMonke(track, at) {
  const H = track.hunt; if (!H || track.monke) return;
  H.seen = (H.seen || 0) + 1; if (H.seen < H.nth) return;
  const lip = at + 5.5, th = fm.atan2(3, 5.5), v = (track.pace || RIDES.banana.mph * MPH) * 0.96;   // the climb costs a little speed
  const vx = v * fm.cos(th), vy = Math.min(track.launchVy ?? MAX_LAUNCH_VY, v * fm.sin(th)), t = Math.min(0.75, (vy / G) * 0.9);
  const cx = lip + COM.x * fm.cos(th) - COM.y * fm.sin(th), cy = 3 + COM.x * fm.sin(th) + COM.y * fm.cos(th);
  track.monke = { x: cx + vx * t, y: cy + vy * t - G * t * t / 2 + 0.6, ramp: at, state: "hang" };   // hang → held → caught | gone
}
function trimTrack(track, x, changed) {
  const keep = track.ramps.filter((r) => r.x + r.len > x - 120);
  if (keep.length !== track.ramps.length) { track.ramps = keep; changed = true; }
  if (track.pads) { const kp = track.pads.filter((q) => q.x + q.len > x - 120); if (kp.length !== track.pads.length) { track.pads = kp; changed = true; } }
  if (track.pits) { const kp = track.pits.filter((q) => q.x + q.len > x - 120); if (kp.length !== track.pits.length) { track.pits = kp; changed = true; } }
  if (changed) track.dirty = true;
}
/** Inferno: gauntlet n = boost strip, flaming kicker, toxic pit (wider each time, then it starts over a bit
 *  shorter), long landing hill, then a recovery straight. Between gauntlets, sometimes a plain flaming kicker. */
function extendInferno(track, x) {
  const I = INFERNO;
  let changed = false;
  while (track.genX < x + 400) {
    const at = track.genX, n = track.n++, width = Math.min(I.pitMax, I.pitMin + (n % 5) * I.pitStep);
    track.pads.push({ x: at, len: PAD_LEN });
    const kx = at + PAD_LEN + 4;
    track.ramps.push({ x: kx, len: I.kickLen, h: I.kickH, kind: "kick" });
    const px = kx + I.kickLen;
    track.pits.push({ x: px, len: width });
    track.ramps.push({ x: px + width, len: I.landLen, h: I.landH, kind: "land" });
    const FL = 2.9 * (track.pace || 50) + 20;   // a full-throttle flight, plus a margin
    let end = Math.max(px + width + I.landLen + 90 + rng(track) * 70, at + FL);
    if (rng(track) < 0.5) {   // a plain flaming kicker for points
      track.pads.push({ x: end, len: PAD_LEN });
      track.ramps.push({ x: end + PAD_LEN + 4, len: 6, h: 3, kind: "kick" }, { x: end + PAD_LEN + 12, len: 40, h: 3, kind: "hill" });
      end = Math.max(end + PAD_LEN + 12 + 40 + 80 + rng(track) * 60, end + FL);
    }
    track.genX = end; changed = true;
  }
  trimTrack(track, x, changed);
}
/** Cloud Breaker: boost strip → steep kicker → a long gap in the sky → a big landing slope. The slope is worked out from how far this
 *  ride flies at full throttle (the same flight maths as the rules above), so it starts under the top of the flight and runs 20% past where it comes down. */
function extendSky(track, x) {
  let changed = false;
  while (track.genX < x + 800) {
    const at = track.genX, n = track.n++, kh = SKY.kicks[n % SKY.kicks.length], kl = SKY.kickLen;
    const v = (track.pace || 40) * PAD_BOOST, th0 = fm.atan2(kh, kl), vx = v * fm.cos(th0), vy = Math.min(track.launchVy, v * fm.sin(th0));
    const D = vx * (vy + Math.sqrt(vy * vy + 2 * G * kh)) / G;       // from the kicker's end to the ground
    const xa = D * 0.42, ya = kh + (vy / vx) * xa - (G * xa * xa) / (2 * vx * vx);   // the slope's top sits under the flight, early enough that a rider a bit under full speed still clears it
    const ha = Math.max(8, ya - 3), len = Math.max(D * 1.2 - xa, ha / SKY.slopeMax);
    track.pads.push({ x: at, len: PAD_LEN });
    const kx = at + PAD_LEN + 4, ke = kx + kl;
    track.ramps.push({ x: kx, len: kl, h: kh, kind: "kick" }, { x: ke + xa, len, h: ha, kind: "land" });
    track.genX = Math.max(ke + xa + len + 110 + rng(track) * 90, at + 2.9 * (track.pace || 40) + 60);
    changed = true;
  }
  trimTrack(track, x, changed);
}
export function trainingTrack() { return { id: "training", name: "Training", finish: Infinity, ramps: [], dirty: true }; }
