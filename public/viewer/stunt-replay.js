// StuntMonke run recording and replay (2026-12-29). The ride is a fixed 120 steps a second and the
// street comes from a seed, so a run is fully described by { map, seed, hunt, what the player held }.
// The game records that; replay() rides it again with the same rules and gives the real result, so a
// submitted score or a #4151 catch never has to be believed. Shared by the page and the checker.
import { DT, STUNT_VERSION, makeTrack, createRun, step, remount, swapBike, bail } from "./stunt-sim.js";

export const REPLAY_V = 1;
const LEAN = 15, TRICK_IDS = ["handdrag", "feetend"];
const q = (x) => Math.round(Math.max(0, Math.min(1, +x || 0)) * LEAN);
/** What is held down, as one number: 4 bits each for gas, brake, back, fwd, then the buttons. */
export function pack(k) {
  let m = q(k.gas) | (q(k.brake) << 4) | (q(k.back) << 8) | (q(k.fwd) << 12) | (k.pop ? 1 << 16 : 0) | (k.whip ? 1 << 17 : 0) | (k.bar ? 1 << 18 : 0);
  TRICK_IDS.forEach((id, i) => { if (k.tricks?.[id]) m |= 1 << (19 + i); });
  return m;
}
export function unpack(m) {
  const tricks = {}; TRICK_IDS.forEach((id, i) => { if (m & (1 << (19 + i))) tricks[id] = 1; });
  return { gas: (m & 15) / LEAN, brake: ((m >> 4) & 15) / LEAN, back: ((m >> 8) & 15) / LEAN, fwd: ((m >> 12) & 15) / LEAN, pop: (m >> 16) & 1, whip: (m >> 17) & 1, bar: (m >> 18) & 1, tricks };
}
const cleanUp = (u = {}) => Object.fromEntries(["ride", "motor", "battery", "susp", "gyro", "speed"].filter((k) => u[k] !== undefined).map((k) => [k, u[k]]));

/** keys: [steps, held, steps, held, …]. marks: [step, "mount" | "swap" | "bail", upgrades] at that step. */
export function recorder({ map, seed, hunt, upgrades }) {
  const rec = { v: REPLAY_V, sv: STUNT_VERSION, map, seed, hunt: hunt ? { nth: hunt.nth } : null, up: cleanUp(upgrades), keys: [], marks: [], steps: 0 };
  return {
    rec,
    /** Records what is held for the next step and returns it exactly as the replay will see it. */
    hold(k) {
      const m = pack(k), a = rec.keys;
      if (a.length && a[a.length - 1] === m) a[a.length - 2]++; else a.push(1, m);
      rec.steps++; return unpack(m);
    },
    mark(kind, upgrades) { rec.marks.push([rec.steps, kind, cleanUp(upgrades)]); },
  };
}

export const MAX_STEPS = 60 * 60 * 120;   // an hour
/** Rides a recording again. Returns { pts, dist, secs, caught, crash } or { error }. */
export function replay(rec, limit = MAX_STEPS) {
  if (rec?.v !== REPLAY_V || rec.sv !== STUNT_VERSION) return { error: "old game version" };
  if (!Array.isArray(rec.keys) || !Array.isArray(rec.marks) || rec.keys.length % 2 || !Number.isInteger(rec.seed)) return { error: "bad recording" };
  const ints = (n, hi) => Number.isInteger(n) && n >= 0 && n < hi;
  let total = 0;
  for (let i = 0; i < rec.keys.length; i += 2) { if (!ints(rec.keys[i], limit + 1) || !rec.keys[i] || !ints(rec.keys[i + 1], 1 << 21)) return { error: "bad recording" }; total += rec.keys[i]; }
  if (total > limit) return { error: "run too long" };
  const track = makeTrack(rec.map, rec.seed); if (rec.hunt) track.hunt = { nth: rec.hunt.nth };
  let r = createRun(track, rec.up), at = 0, mi = 0;
  const marks = () => {
    for (; mi < rec.marks.length && rec.marks[mi][0] <= at; mi++) {
      const [, kind, up] = rec.marks[mi];
      if (kind === "swap") swapBike(r, up);
      else if (kind === "mount" && r.mode === "crashed" && !r.crash.deadly) r = remount(r, up);
      else if (kind === "bail" && r.mode !== "crashed") bail(r);
      else return "bad recording";
    }
  };
  for (let i = 0; i < rec.keys.length; i += 2) {
    const k = unpack(rec.keys[i + 1]);
    for (let j = 0; j < rec.keys[i]; j++) { const e = marks(); if (e) return { error: e }; step(r, r.mode === "crashed" ? {} : k); at++; }
  }
  { const e = marks(); if (e) return { error: e }; }
  return { pts: r.pts, dist: r.dist, secs: at * DT, caught: r.caught || null, crash: r.crash?.kind || null, monke: track.monke?.state || null };
}
