#!/usr/bin/env node
// StuntMonke checks without a browser (2026-12-16): the riding rules (stunt-sim.js) on scripted
// riders, so a tuning change that breaks a move is caught before it ships.
//  1. A wheelie can be started and held at top speed (Ashman: "start and hold a wheelie while going fast").
//  2. Level 1 never ends: ramps keep coming, and holding only the gas rides past 1 km.
//  2b. Points: 3/s wheelie, 5/s stoppie, 1 every 5 s riding + 10 every minute; money = half the points.
//  3. A backflip and the Backflip-Tailwhip land off the big ramp.
//  4. Endo, burnout, bunny hop, tailwhip off a small kicker and a two-trick combo all bank.
//  5. Every training lesson can be checked, and every crash has a title and Monke lines.
//
//   node scripts/web/check-stunt.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const load = (f) => import(pathToFileURL(path.join(ROOT, "public/viewer", f)).href);
const { createRun, step, DT, level1, trainingTrack, moneyFor, RATE, RIDES, MPH } = await load("stunt-sim.js");
const { LESSONS } = await load("stunt-train.js");
const { pickLine, CRASH_TITLE } = await load("stunt-voice.js");

let bad = 0;
const ok = (cond, what) => { console.log(`${cond ? "ok  " : "FAIL"} ${what}`); if (!cond) bad++; };
const lvl = (ramps) => ({ id: "test", finish: Infinity, ramps: ramps.map((r) => ({ ...r })) });
const BIG = [{ x: 60, len: 5.5, h: 3, kind: "kick" }, { x: 68, len: 30, h: 3, kind: "hill" }];
const KICK = [{ x: 60, len: 3, h: 0.9, kind: "kick" }];
function ride(track, ctl, secs, u) {
  const r = createRun(track, u), evs = [];
  for (let i = 0; i < secs / DT; i++) { step(r, ctl(i * DT, r)); evs.push(...r.events.map((e) => ({ ...e }))); if (r.mode === "crashed") break; }
  return { r, evs, moves: evs.filter((e) => e.type === "bank").flatMap((e) => e.moves) };
}
const hold = (target) => (t, r) => {
  if (t < 3) return { gas: 1 };
  if (r.mode === "ride" && t < 3.3) return { gas: 1, pop: 1, back: 1 };
  const u = (target - r.a) * 3 - r.w * 0.8;
  return { gas: u > 0 ? 1 : 0, brake: u < -0.6 ? 1 : 0, back: u > 0.8 ? 1 : 0 };
};

{ const { r } = ride(trainingTrack(), hold(1.05), 12); ok(r.mode === "wheelie" && r.v > 0.95 * RIDES.banana.mph * MPH && r.line?.dist > 80, `wheelie held at ${(r.v * 2.237).toFixed(0)} mph for ${r.line?.dist.toFixed(0)} m`); }
{ const t = level1(1), bigs = new Set(); const { r } = ride(t, (_, r) => { for (const p of t.ramps) if (p.h >= 3) bigs.add(p.x); return { gas: 1 }; }, 120); ok(r.mode !== "crashed" && r.x > 1000, `level 1 on the gas alone: ${r.mode} at ${r.x.toFixed(0)} m`);
  ok(t.ramps.some((p) => p.x > r.x) && t.ramps.every((p) => p.x + p.len > r.x - 130), `ramps keep coming (${t.ramps.length} near the rider)`);
  ok(bigs.size >= 3, `big ramps show up (${bigs.size} in ${r.x.toFixed(0)} m)`); }
{ const { r } = ride(trainingTrack(), () => ({ gas: 0 }), 70); ok(r.pts === 0, "standing still earns nothing"); }
{ const { r } = ride(trainingTrack(), (t) => ({ gas: t < 3 ? 1 : 0.06 }), 61); ok(r.rideT >= 60 && r.pts === 12 * RATE.ride5s + RATE.rideMinute, `a minute riding: ${r.pts} points (12 + 10)`); }
{ const { r, evs } = ride(trainingTrack(), hold(1.05), 13.1); const secs = r.line ? r.line.time : 0;
  ok(r.mode === "wheelie" && Math.abs(r.line.pts - secs * RATE.wheelie) < 0.5, `wheelie pays ${RATE.wheelie}/s (${r.line.pts.toFixed(1)} in ${secs.toFixed(1)} s)`); }
ok(moneyFor(2000) === 1000 && moneyFor(7) === 3, "money = half the points (2,000 → $1,000)");
{ const fast = createRun(lvl([]), { motor: 3, battery: 3 }), slow = createRun(lvl([]));
  for (let i = 0; i < 20 / DT; i++) { step(fast, { gas: 1 }); step(slow, { gas: 1 }); }
  ok(fast.v > slow.v * 1.1, `upgrades make the bike faster (${fast.v.toFixed(1)} vs ${slow.v.toFixed(1)} m/s)`); }
for (const [id, R] of Object.entries(RIDES)) {
  const r = createRun(lvl([]), { ride: id }); for (let i = 0; i < 40 / DT; i++) step(r, { gas: 1 });
  const mph = r.v / MPH; ok(Math.abs(mph - R.mph) < R.mph * 0.06, `${R.name} tops out at ${mph.toFixed(0)} mph (shop says ${R.mph})`);
  const big = lvl([{ x: 60, len: 5.5, h: 3, kind: "kick" }, { x: 68, len: 30, h: 3, kind: "hill" }]);
  const lands = [4.4, 4.8, 5.2].some((rel) => { const o = ride({ ...big, ramps: big.ramps.map((p) => ({ ...p })) }, (t, r) => ({ gas: 1, back: r.air && r.air.spin < rel ? 1 : 0 }), 14, { ride: id }); return o.r.mode !== "crashed" && o.moves.includes("backflip"); });
  ok(lands, `${R.name} can backflip the big ramp`);
}
const big = lvl(BIG);
const landed = (r) => r.mode !== "crashed" && r.x > 110;
{ const { r, moves } = ride(big, (t, r) => ({ gas: 1, back: r.air && r.air.spin < 4.4 ? 1 : 0, whip: r.air && r.air.t > 0.15 && r.air.t < 0.2 ? 1 : 0 }), 12, { ride: "city" }); ok(landed(r) && moves.includes("bftw"), "Backflip-Tailwhip lands (City Monke)"); }
{ const { moves } = ride(trainingTrack(), (t, r) => ({ gas: t < 2 ? 1 : 0, brake: t > 2 ? (r.a < -0.5 ? 0.4 : 1) : 0 }), 6); ok(moves.includes("endo"), "endo"); }
{ const { moves } = ride(trainingTrack(), (t) => ({ gas: 1, brake: t < 2 ? 1 : 0 }), 3); ok(moves.includes("burnout"), "burnout"); }
{ const { moves } = ride(trainingTrack(), (t) => ({ gas: 1, fwd: t > 2 && t < 2.2 ? 1 : 0, pop: t > 2.1 && t < 2.2 ? 1 : 0 }), 4); ok(moves.includes("hop"), "bunny hop"); }
{ const { moves } = ride(lvl(KICK), (t, r) => ({ gas: 1, whip: r.air && r.air.t < 0.05 ? 1 : 0 }), 12); ok(moves.includes("tailwhip"), "tailwhip off a small kicker"); }
{ const { r, moves } = ride(lvl(KICK), (t, r) => ({ gas: 1, bar: r.air && r.air.t < 0.05 ? 1 : 0 }), 12); ok(landed(r) && moves.includes("barspin"), "barspin off a small kicker lands"); }
{ const { r, moves } = ride(lvl(KICK), (t, r) => ({ gas: 1, bar: r.air && r.air.t < 0.05 ? 1 : 0 }), 12, { ride: "scooter" }); ok(landed(r) && moves.includes("barspin"), "barspin on the scooter"); }
{ const { moves } = ride(lvl(KICK), (t, r) => ({ gas: 1, bar: r.air && r.air.t < 0.05 ? 1 : 0 }), 12, { ride: "board" }); ok(!moves.includes("barspin"), "no barspin on the skateboard"); }
{ const { evs } = ride(trainingTrack(), (t, r) => ({ ...hold(0.95)(t, r), tricks: { wave: t > 4 && t < 5 ? 1 : 0, knee: t > 5 && t < 6 ? 1 : 0 }, ...(t > 6.5 ? { gas: 0, brake: 1 } : {}) }), 8);
  ok(evs.some((e) => e.type === "bank" && e.combo >= 1.5), "two tricks in one wheelie make a combo"); }
ok(LESSONS.every((l) => l.title && l.tip && typeof l.check === "function"), `${LESSONS.length} training lessons`);
for (const k of ["loop", "endo", "whip", "bar", "kickflip", "loopland", "noseland", "smash", "handsoff", "bail"]) ok(!!CRASH_TITLE[k] && pickLine(k, { speed: 10 }).text.length > 5, `crash "${k}" has a title and lines`);
if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); }
