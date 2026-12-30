// MonkeKart race recording and replay (2026-12-30). The kart moves in fixed steps of 1/120 s and the track comes from its
// name, so a race is fully described by { track, how long the kart sat before GO, the start boost, what was held }. The
// game records that; replay() drives it again with the same rules and gives the real time, so a sent time never has to
// be believed. Rival karts are left out: they never change the player's race. Shared by the page and the referee.
import { DT, RV, TRACK_V, buildTrack, createRun, launch, step } from "./racer-sim.js";

export const REPLAY_V = 1;
/** The kart is already live on the grid (it can roll on a slope), so the wait before GO is part of the race. */
export const GRID_STEPS = Math.round(2.1 / DT);
/** The start boost comes at GO or just after. */
export const BOOST_STEPS = 60;
export const MAX_STEPS = Math.round(600 / DT);
const IDLE = { steer: 0, gas: 0, brake: 0, drift: false };

/** What is held, as one number: steering in hundredths (0 = full left, 200 = full right), then gas, brake, drift. */
export const pack = (i) => (Math.round(Math.max(-1, Math.min(1, +i.steer || 0)) * 100) + 100) | (i.gas > 0 ? 256 : 0) | (i.brake > 0 ? 512 : 0) | (i.drift ? 1024 : 0);
export const unpack = (m) => ({ steer: ((m & 255) - 100) / 100, gas: m & 256 ? 1 : 0, brake: m & 512 ? 1 : 0, drift: !!(m & 1024) });
export const goodInput = (m) => Number.isInteger(m) && m >= 0 && m < 2048 && (m & 255) <= 200;

/** keys: [steps, held, steps, held, …] from GO. grid: steps before GO. boost: [steps after GO, quality in hundredths] or null. */
export function recorder(course) {
  const rec = { v: REPLAY_V, rv: RV, tv: TRACK_V, course, grid: 0, boost: null, keys: [] };
  let n = 0;
  return {
    rec,
    /** One step before GO: what to feed the kart, or null once the wait is over (the kart then holds still). */
    idle() { if (rec.grid >= GRID_STEPS) return null; rec.grid++; return IDLE; },
    /** Records what is held for the next step and returns it exactly as the replay will see it. */
    hold(i) {
      const m = pack(i), a = rec.keys; n++;
      if (a.length && a[a.length - 1] === m) a[a.length - 2]++; else a.push(1, m);
      return unpack(m);
    },
    /** The start boost, as the replay will see it. */
    boost(q) {
      const h = Math.round(Math.max(0, Math.min(1, q)) * 100); if (rec.boost || n > BOOST_STEPS || !h) return 0;
      rec.boost = [n, h]; return h / 100;
    },
  };
}

/** Drives a recording again. Returns { ms, laps, secs } or { error }. */
export function replay(rec) {
  if (rec?.v !== REPLAY_V || rec.rv !== RV || rec.tv !== TRACK_V) return { error: "old game version" };
  const r = createRun(buildTrack(rec.course));
  for (let i = 0; i < rec.grid; i++) step(r, IDLE);
  let at = 0;
  for (let i = 0; i < rec.keys.length; i += 2) {
    const k = unpack(rec.keys[i + 1]);
    for (let j = 0; j < rec.keys[i]; j++) {
      if (r.done) return { error: "goes on after the finish" };
      if (rec.boost && rec.boost[0] === at) launch(r, rec.boost[1] / 100);
      step(r, k); at++;
    }
  }
  return r.done ? { ms: Math.round(r.t * 1000), laps: r.laps, secs: at * DT } : { error: "didn't finish" };
}
