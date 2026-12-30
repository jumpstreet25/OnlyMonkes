// The games the referee can ride again. Each one: check(rec) refuses anything malformed before any riding,
// secs(rec) is how long the run claims to be, replay(rec) gives the real result.
// hunt: #4151 can be in it. timed: a race; result { map, ms }, and each player's fastest per track is kept. Add a game by adding a row.
import { DT, MAP_RAMPS, RIDES } from "../../public/viewer/stunt-sim.js";
import { MAX_STEPS, replay as rideStunt } from "../../public/viewer/stunt-replay.js";
import { DT as KART_DT, ERAS } from "../../public/viewer/racer-sim.js";
import { BOOST_STEPS, GRID_STEPS, MAX_STEPS as KART_MAX, goodInput, replay as driveKart } from "../../public/viewer/racer-replay.js";

const own = (o, k) => typeof k === "string" && Object.hasOwn(o, k), int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
const UPS = ["motor", "battery", "susp", "gyro", "speed"];
const goodBike = (u) => u && typeof u === "object" && !Array.isArray(u) && (u.ride === undefined || own(RIDES, u.ride)) && UPS.every((k) => u[k] === undefined || int(u[k], 0, 1000));

const stunt = {
  hunt: true,
  secs: (rec) => { let n = 0; for (let i = 0; i < rec.keys.length; i += 2) n += rec.keys[i]; return n * DT; },
  check(rec) {
    if (!rec || typeof rec !== "object" || !own(MAP_RAMPS, rec.map) || !int(rec.seed, 0, 4294967295) || !goodBike(rec.up)) return "bad recording";
    if (rec.hunt !== null && !int(rec.hunt?.nth, 1, 3)) return "bad recording";
    const k = rec.keys, m = rec.marks;
    if (!Array.isArray(k) || k.length % 2 || !k.length || k.length > 60_000 || !Array.isArray(m) || m.length > 2000) return "bad recording";
    let total = 0;
    for (let i = 0; i < k.length; i += 2) { if (!int(k[i], 1, MAX_STEPS) || !int(k[i + 1], 0, (1 << 21) - 1)) return "bad recording"; total += k[i]; }
    if (total > MAX_STEPS) return "run too long";
    let at = 0;
    for (const x of m) { if (!Array.isArray(x) || !int(x[0], at, total) || !["mount", "swap", "bail"].includes(x[1]) || !goodBike(x[2])) return "bad recording"; at = x[0]; }
    return null;
  },
  /** The street must be the dealt one, and #4151 only where he was dealt. A run without him is always fine: the game hides him on a restart. */
  dealt: (rec, d) => rec.seed === d.s && (rec.hunt === null || rec.hunt.nth === d.n),
  replay(rec) { const o = rideStunt(rec); return o.error ? o : { pts: o.pts, dist: Math.round(o.dist * 10) / 10, secs: o.secs, caught: !!o.caught }; },
  /** Things a person rarely does. They never reject a run; they put it on top of the owner's review pile. */
  signs(rec) {
    const secs = Math.max(1, this.secs(rec)), n = rec.keys.length / 2, out = [];
    if (n / secs > 25) out.push(`${Math.round(n / secs)} input changes a second`);
    let shortest = 0; for (let i = 0; i < rec.keys.length; i += 2) if (rec.keys[i] <= 2) shortest++;
    if (n > 60 && shortest / n > 0.5) out.push("most inputs last under 1/60 s");
    const seen = new Map(); for (let i = 0; i < rec.keys.length; i += 2) if (rec.keys[i] < 600) seen.set(rec.keys[i], (seen.get(rec.keys[i]) || 0) + 1);
    if (n > 60 && Math.max(0, ...seen.values()) / n > 0.6) out.push("inputs change on a steady clock");
    return out;
  },
};

const steps = (k) => { let n = 0; for (let i = 0; i < k.length; i += 2) n += k[i]; return n; };
const kart = {
  timed: true,
  secs: (rec) => (rec.grid + steps(rec.keys)) * KART_DT,
  check(rec) {
    if (!rec || typeof rec !== "object" || !own(ERAS, rec.course) || !int(rec.grid, 0, GRID_STEPS)) return "bad recording";   // Solana Cup tracks only
    if (rec.boost !== null && !(Array.isArray(rec.boost) && rec.boost.length === 2 && int(rec.boost[0], 0, BOOST_STEPS) && int(rec.boost[1], 1, 100))) return "bad recording";
    const k = rec.keys; if (!Array.isArray(k) || k.length % 2 || !k.length || k.length > 100_000) return "bad recording";
    for (let i = 0; i < k.length; i += 2) if (!int(k[i], 1, KART_MAX) || !goodInput(k[i + 1])) return "bad recording";
    return steps(k) > KART_MAX ? "run too long" : null;
  },
  dealt: () => true,   // the track is the same for everyone
  replay(rec) { const o = driveKart(rec); return o.error ? o : { map: rec.course, ms: o.ms, secs: o.secs, caught: false }; },
  /** The run is dealt at the countdown, so slow motion shows as a race that took longer on our clock than on the kart's. */
  signs(rec, tookMs) { const extra = Math.round(tookMs / 1000 - this.secs(rec)); return extra > 8 ? [`${extra} s longer on our clock than in the race (paused, slowed down or sent late)`] : []; },
};
export const GAMES = { stunt, kart };
