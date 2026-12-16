// StuntMonke (2026-12-16, designed by Ashman): the riding physics, with no drawing in it, so it
// can be tested on its own. A side view: the Banana Bike rolls along x and tips up on its back
// wheel (wheelie, pitch > 0) or onto its front wheel (stoppie, pitch < 0).
//
// Step 1: ride, wheelie, stoppie, crash. BananaPoints for a wheelie or stoppie are only banked
// when you put the bike down clean; a crash loses what you hadn't banked.

export const DT = 1 / 120;
const DEG = Math.PI / 180;

export const BIKE = {
  vMax: 15,          // m/s on the flat (about 34 mph)
  accel: 6.5,        // m/s² from rest with full gas
  brake: 9,          // m/s² front brake (stoppie)
  rearBrake: 4,      // m/s² rear brake
  drag: 0.25,        // m/s² rolling + air drag at speed
  wheelieBP: 78 * DEG,   // back-wheel balance point: past this the bike keeps going over
  loopOut: 104 * DEG,    // tail on the road and the monke goes over backwards
  stoppieBP: 62 * DEG,   // front-wheel balance point
  endoOver: 92 * DEG,    // over the bars
};

// How far up the bike is, for points and the meter. "sweet" is just under the balance point.
export const ZONES = [
  { name: "low", from: 4 * DEG, mult: 1 },
  { name: "good", from: 35 * DEG, mult: 1.5 },
  { name: "sweet", from: 62 * DEG, mult: 2.5 },
  { name: "danger", from: 84 * DEG, mult: 3 },
];
export const zoneOf = (a) => { let z = null; for (const q of ZONES) if (a >= q.from) z = q; return z; };

/** keys: { gas, brake, back, fwd, pop } — each 0/1 (or 0–1 from touch). */
export function createRun() {
  return {
    t: 0, x: 0, v: 0, a: 0, w: 0,  // a = pitch (rad), w = pitch speed
    mode: "ride",                   // ride | wheelie | stoppie | crashed
    pts: 0,                         // banked BananaPoints
    open: null,                     // the trick in progress: { kind, dist, time, pts, best }
    best: { wheelie: 0, stoppie: 0 },
    crash: null,                    // { kind, speed, deadly }
    popReady: true,
    events: [],                     // what happened this step, for the screen: {type, ...}
  };
}

function bank(r) {
  const o = r.open; r.open = null;
  if (!o) return;
  const p = Math.round(o.pts);
  if ((o.dist < 1.5 && o.time < 1) || p <= 0) return;
  r.pts += p;
  if (o.dist > r.best[o.kind]) r.best[o.kind] = o.dist;
  r.events.push({ type: "bank", kind: o.kind, pts: p, dist: o.dist });
}

function crash(r, kind) {
  const speed = r.v;
  // Ashman's rule: a crash at speed (or off a big trick) is game over; a slow tip-over is a bail
  // you walk away from and keep riding.
  const deadly = kind === "endo" ? speed > 3 : speed > 4.5;
  r.crash = { kind, speed, deadly, x: r.x, lost: Math.round(r.open?.pts || 0) };
  r.open = null;
  r.mode = "crashed";
  r.events.push({ type: "crash", ...r.crash });
}

export function step(r, k) {
  r.events.length = 0;
  r.t += DT;
  if (r.mode === "crashed") { r.v = Math.max(0, r.v - 6 * DT); r.x += r.v * DT; return r; }
  const B = BIKE, gas = +k.gas || 0, brake = +k.brake || 0, back = +k.back || 0, fwd = +k.fwd || 0;

  // speed
  const sp = r.v / B.vMax;
  let acc = gas * B.accel * Math.max(0, 1 - sp * sp) - B.drag * sp;
  if (brake) acc -= (r.mode === "wheelie" ? B.rearBrake : B.brake) * brake * (r.v > 0.05 ? 1 : 0);
  r.v = Math.max(0, r.v + acc * DT);
  r.x += r.v * DT;

  // pitch
  let al = 0;
  if (r.a >= 0) {
    // On the back wheel. Gravity pulls the front down below the balance point and over above it.
    const g = 9.5 * Math.sin(B.wheelieBP - r.a) / Math.max(0.25, Math.cos(r.a) * 0.6 + 0.4);
    al -= g;
    // Gas lifts the front, strongest at low speed (that's when the motor has the most push).
    const push = 4 + 4 * Math.max(0, 1 - sp * 1.2); // alone it can't lift the front off the flat: lean back or pop
    al += gas * push * (r.v > 0.3 ? 1 : 0.4);
    al += (back - fwd) * 5.5;             // lean back / forward
    if (r.mode === "wheelie" && brake) al -= 24 * brake; // tap the back brake to bring it down
    if (k.pop && r.popReady && r.a < 3 * DEG && r.v > 0.5) { r.w += 2.7 + 0.7 * back; r.popReady = false; r.events.push({ type: "pop" }); }
    // A stoppie is the front brake at speed while the back wheel is down.
    if (r.a < 1e-4 && brake && r.v > 1 && r.mode !== "wheelie") al -= 15 * brake * Math.min(1, r.v / 6) + fwd * 6;
  } else {
    // On the front wheel. Gravity brings the back down below the balance point, over above it.
    const b = -r.a;
    al += 12 * Math.sin(B.stoppieBP - b);
    if (brake && r.v > 0.05) al -= 15 * brake * Math.min(1, r.v / 6);
    al += (back - fwd) * 9;
    if (gas) al += 14 * gas;
  }
  if (!k.pop) r.popReady = true;
  r.w += al * DT;
  r.w *= Math.exp(-(r.a < 0 ? 4 : 1.6) * DT); // damping: the rider soaks some up (more on the nose)
  r.a += r.w * DT;

  // touching down
  if (r.mode === "wheelie" && r.a <= 0) { const hit = -r.w; r.a = 0; r.w = 0; bank(r); r.mode = "ride"; r.events.push({ type: "land", hard: hit > 4.5 }); }
  else if (r.mode === "stoppie" && r.a >= 0) { r.a = 0; r.w = 0; bank(r); r.mode = "ride"; r.events.push({ type: "land", hard: false }); }
  else if (r.mode === "ride") {
    const stoppieing = brake && r.v > 1;
    if (r.a < 0 && !stoppieing) { r.a = 0; if (r.w < 0) r.w = 0; }
    if (r.a > 1.5 * DEG) { r.mode = "wheelie"; r.open = { kind: "wheelie", dist: 0, time: 0, pts: 0 }; }
    else if (r.a < -1.5 * DEG) { r.mode = "stoppie"; r.open = { kind: "stoppie", dist: 0, time: 0, pts: 0 }; }
  }

  // crashes
  if (r.a > B.loopOut) return crash(r, "loop"), r;
  if (-r.a > B.endoOver) return crash(r, "endo"), r;

  // points while up: per metre, by how high the bike is
  if (r.open) {
    const o = r.open, d = r.v * DT;
    o.dist += d; o.time += DT;
    const z = zoneOf(Math.abs(r.a));
    const rate = r.open.kind === "stoppie" ? 14 : 10;
    if (z) o.pts += (d * rate + DT * 6) * z.mult; // a little for the time too, so a slow endo still pays
  }
  return r;
}

/** For tests and the screen: zone + multiplier now. */
export function meter(r) {
  const up = Math.abs(r.a), z = zoneOf(up);
  const bp = r.a >= 0 ? BIKE.wheelieBP : BIKE.stoppieBP;
  return { angle: r.a, frac: up / bp, zone: z?.name || null, mult: z?.mult || 0 };
}
