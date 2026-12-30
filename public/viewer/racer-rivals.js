// MonkeKart rival karts (2026-11-27). Four computer-driven karts race the same track on the same rules
// (racer-sim.js step()), so they jump, drift, boost, slip on peels and scrape walls like the player.
// No DOM or three.js: the play-tests and check-kart-replay.mjs drive them in Node.
//
// The player's own run is never touched. Contact pushes the rival aside and slows it, never the player,
// so a finish time stays a pure function of the player's inputs: the leaderboard, medals, par and the
// pinned replay times don't change and RV doesn't need a bump.
//
// The field is fixed per track (seeded from the course id): the same four rivals, at the same pace,
// all day. The ACE drives a little faster than par (beating it means a gold-medal race); the others sit
// around silver and bronze pace.
import * as fm from "./fixed-math.js";   // same bits on every device, so a run can be ridden again by the referee
import { DT, LAPS, ROAD_W, V_MAX, createRun, launch, step, nearest, speedOf, sideOf, rng, hashSeed, heightAt } from "./racer-sim.js";

export const RIVALS = 4;
// pace: autopilot cornering skill; top: straight-line speed as a share of V_MAX; lane: preferred line
// (+ right of the centre line); start: launch quality at GO.
const PROFILES = [
  { tag: "ACE", skill: 1.06, top: 1.0, look: 10, start: 0.95 },
  { tag: "PRO", skill: 0.97, top: 0.98, look: 9, start: 0.8 },
  { tag: "RACER", skill: 0.92, top: 0.96, look: 9, start: 0.6 },
  { tag: "ROOKIE", skill: 0.85, top: 0.93, look: 8, start: 0.3 },
];
const R_CAR = 3.1;            // collision circle per kart (two karts touch at 2·R)
const HALF = ROAD_W / 2 - 3;  // furthest a rival aims from the centre line

/**
 * The field for a course. The player starts at the back (the pinned start of createRun); the rivals line
 * up in two rows ahead, just past the line, the quicker pair in front (ACE/PRO, sides seeded per course),
 * so a race is working through the pack. Their head start is ~1–2 kart lengths and is part of their pace.
 */
export function createRivals(T, courseId) {
  const r = rng(hashSeed(`kart-rivals:${courseId}`));
  const flip = [r() < 0.5 ? 1 : -1, r() < 0.5 ? 1 : -1];
  return PROFILES.map((prof, p) => {
    const run = createRun(T);
    const row = p < 2 ? 0 : 1, side = (p % 2 === 0 ? 1 : -1) * flip[row];
    const t = T.tan[0], nr = T.nor[0], ahead = row === 0 ? 22 : 10, lat = side * 8.5;
    run.x += t[0] * ahead + nr[0] * lat; run.z += t[1] * ahead + nr[1] * lat;
    run.idx = nearest(T, run.x, run.z, 0);
    run.y = heightAt(T, run.idx, run.x, run.z);
    run.started = true; // already over the line: their first crossing completes lap 1
    return {
      run, prof, tag: prof.tag, slot: p, phase: r() * Math.PI * 2, wander: 1 + r() * 1.5, lane: side * (1 + r() * 2),
      off: side * 8.5, finishStep: null, walls: 0, spills: 0, prev: { x: run.x, z: run.z, y: run.y, a: run.a },
    };
  });
}

/** Distance along the race (track points); laps count, so it orders the field. */
export function progress(run) {
  const T = run.T;
  if (run.done) return LAPS * T.N + 1e6 - (run.finishAt ?? 0);
  if (!run.started) return run.idx - T.N;
  return run.lap * T.N + run.idx;
}

/** One rival's inputs: the autopilot's line, offset into its own lane, moving over for karts ahead. */
function drive(rv, others) {
  const r = rv.run, T = r.T, p = rv.prof;
  let want = rv.lane + fm.sin(r.idx / 61 + rv.phase) * rv.wander;
  // a hazard coming up: aim at the far side of the road from it
  for (const h of T.hazards || []) { const d = (h.i - r.idx + T.N) % T.N; if (d > 0 && d < 40) want = h.off > 0 ? h.off - 11 : h.off + 11; }
  // traffic: a kart just ahead in my line → go round it on the roomier side
  const ca = fm.cos(r.a), sa = fm.sin(r.a), mySide = sideOf(T, r.idx, r.x, r.z);
  for (const o of others) {
    if (o === r || o.done) continue;
    const dx = o.x - r.x, dz = o.z - r.z, ahead = dx * ca + dz * sa, lat = -dx * sa + dz * ca;
    if (ahead > 0 && ahead < 22 && Math.abs(lat) < 7 && Math.abs((o.y ?? 0) - (r.y ?? 0)) < 5) {
      const theirs = sideOf(T, r.idx, o.x, o.z);
      want = theirs > mySide ? Math.max(-HALF, theirs - 9) : Math.min(HALF, theirs + 9);
      if (theirs > HALF - 6) want = theirs - 9; else if (theirs < -HALF + 6) want = theirs + 9;
    }
  }
  want = Math.max(-HALF, Math.min(HALF, want));
  rv.off += (want - rv.off) * Math.min(1, DT * 2.5); // ease across the road, no twitching
  const i = (r.idx + p.look) % T.N, pt = T.pts[i], n = T.nor[i];
  const aim = fm.atan2(pt[1] + n[1] * rv.off - r.z, pt[0] + n[0] * rv.off - r.x);
  const da = fm.atan2(fm.sin(aim - r.a), fm.cos(aim - r.a));
  let curveAhead = 0; for (let k = 4; k < 30; k += 2) curveAhead = Math.max(curveAhead, Math.abs(T.curv[(r.idx + k) % T.N]));
  const target = V_MAX * p.top * (1 - Math.min(0.62, (curveAhead * 11) / p.skill));
  const spd = speedOf(r);
  return { steer: Math.max(-1, Math.min(1, da * 2.4)), gas: spd < target ? 1 : 0, brake: spd > target + 8 ? 0.6 : 0, drift: Math.abs(da) > 0.5 && spd > 40 };
}

/** After the line a rival rolls on and slows down (step() freezes a finished run in place). */
function coast(rv) {
  const r = rv.run, T = r.T;
  r.vf *= fm.exp(-1.1 * DT); r.vl *= fm.exp(-4 * DT);
  const i = (r.idx + 8) % T.N, pt = T.pts[i], n = T.nor[i];
  const aim = fm.atan2(pt[1] + n[1] * rv.off - r.z, pt[0] + n[0] * rv.off - r.x);
  r.a += fm.atan2(fm.sin(aim - r.a), fm.cos(aim - r.a)) * Math.min(1, DT * 2);
  r.x += fm.cos(r.a) * r.vf * DT; r.z += fm.sin(r.a) * r.vf * DT;
  r.idx = nearest(T, r.x, r.z, r.idx); r.y = heightAt(T, r.idx, r.x, r.z); r.drifting = false; r.boost = 0;
}

/** Launch the field at GO. */
export function launchRivals(rivals) { for (const rv of rivals) launch(rv.run, rv.prof.start); }

/**
 * One fixed step for the whole field. `player` is the player's run (read only, never changed);
 * `racing` = after GO (before it they sit on the grid like the player). `k` = steps since GO, stamped on
 * each finish so the final order is by who crossed first. Returns { bump } when the player touched a rival.
 */
export function stepRivals(rivals, player, racing, k) {
  const cars = [player, ...rivals.map((v) => v.run)];
  let bump = 0;
  for (const rv of rivals) {
    const r = rv.run; rv.prev.x = r.x; rv.prev.z = r.z; rv.prev.y = r.y; rv.prev.a = r.a;
    if (r.done) { coast(rv); continue; }
    const inp = racing ? drive(rv, cars) : { steer: 0, gas: 0, brake: 0, drift: false };
    for (const e of step(r, inp)) {
      if (e.type === "finish") { rv.finishStep = k; r.finishAt = k; }
      else if (e.type === "wall") rv.walls++;
      else if (e.type === "slip" || e.type === "oil") rv.spills++;
    }
  }
  // Contact: circles in the ground plane, only on the same level (the figure-8 overpass).
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a], B = cars[b];
    if (Math.abs((A.y ?? 0) - (B.y ?? 0)) > 4) continue;
    let dx = B.x - A.x, dz = B.z - A.z; const d = fm.hypot(dx, dz);
    if (d >= R_CAR * 2 || d < 1e-6) continue;
    dx /= d; dz /= d;
    const push = R_CAR * 2 - d;
    if (a === 0) { // the player: only the rival moves (and loses a little speed)
      B.x += dx * push; B.z += dz * push; B.vf *= 0.994; B.vl += (dx * -fm.sin(B.a) + dz * fm.cos(B.a)) * 6;
      bump = Math.max(bump, Math.abs((A.vf - B.vf)) + 4);
    } else {
      A.x -= dx * push / 2; A.z -= dz * push / 2; B.x += dx * push / 2; B.z += dz * push / 2;
      // the one behind (along its own heading) brakes into the one ahead
      const behindA = dx * fm.cos(A.a) + dz * fm.sin(A.a) > 0;
      (behindA ? A : B).vf *= 0.995;
    }
  }
  return { bump };
}

/** Race position of the player (1-based) among the field. */
export function playerPlace(player, rivals, playerFinishStep) {
  let ahead = 0;
  for (const rv of rivals) {
    if (player.done) { if (rv.finishStep !== null && rv.finishStep < playerFinishStep) ahead++; }
    else if (progress(rv.run) > progress(player)) ahead++;
  }
  return ahead + 1;
}
