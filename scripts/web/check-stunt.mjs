#!/usr/bin/env node
// StuntMonke checks without a browser (2026-12-16): the riding rules (stunt-sim.js) on scripted
// riders, so a tuning change that breaks a move is caught before it ships.
//  1. A wheelie can be started and held at top speed (Ashman: "start and hold a wheelie while going fast").
//  2. Level 1 never ends: ramps keep coming, and holding only the gas rides past 1 km.
//  2b. Points: 3/s wheelie, 5/s stoppie, 1 every 5 s riding + 10 every minute; money = half the points.
//  3. A backflip and the Backflip-Tailwhip land off the big ramp.
//  4. Endo, burnout, bunny hop, tailwhip off a small kicker and a two-trick combo all bank.
//  5. Every training lesson can be checked, and every crash has a title and Monke lines.
//  6. #4151 and the run recorder.
//
//   node scripts/web/check-stunt.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const load = (f) => import(pathToFileURL(path.join(ROOT, "public/viewer", f)).href);
const { createRun, step, DT, level1, trainingTrack, moneyFor, RATE, RIDES, MPH, makeTrack, extendTrack, MAP_RAMPS, PAD_BOOST, INFERNO, SPEED_MAX, TRICKS, COP } = await load("stunt-sim.js");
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
{ const top = (u) => { const r = createRun(lvl([]), { ride: "city", ...u }); for (let i = 0; i < 40 / DT; i++) step(r, { gas: 1 }); return r.v / MPH; };
  const d = top({ speed: 3 }) - top({});
  ok(d > 2.5 && d < 3.5, `Extra Speed: 3 buys = +${d.toFixed(1)} mph`);
  ok(Math.abs(top({ speed: 99 }) - top({ speed: SPEED_MAX })) < 0.2, "Extra Speed stops at its maximum"); }
{ const tricks = (a) => Object.keys(a); ok(tricks(TRICKS).join() === "handdrag,feetend", "only two held tricks (plus T for the tailwhip)"); }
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
{ const { evs } = ride(trainingTrack(), (t, r) => ({ ...hold(0.95)(t, r), tricks: { handdrag: t > 4 && t < 5 ? 1 : 0, feetend: t > 5 && t < 6 ? 1 : 0 }, ...(t > 6.5 ? { gas: 0, brake: 1 } : {}) }), 8);
  ok(evs.some((e) => e.type === "bank" && e.combo >= 1.5), "two tricks in one wheelie make a combo"); }
ok(LESSONS.every((l) => l.title && l.tip && typeof l.check === "function"), `${LESSONS.length} training lessons`);
for (const k of ["loop", "endo", "whip", "bar", "kickflip", "loopland", "noseland", "smash", "handsoff", "bail", "toxic"]) ok(!!CRASH_TITLE[k] && pickLine(k, { speed: 10 }).text.length > 5, `crash "${k}" has a title and lines`);

// ── 6. Boost strips and the Inferno level (Storm Kong / Ultra Ape only, endless, launch cap 13) ──
{ const pad = { x: 100, len: 8 }, tr = { id: "t", finish: Infinity, ramps: [], pads: [pad], dirty: true };
  const r = createRun(tr, { ride: "city" }); let before = 0, after = 0, got = false;
  for (let i = 0; i < 20 / DT; i++) { before = r.v; step(r, { gas: 1 }); if (r.events.some((e) => e.type === "boost")) { got = true; after = r.v; break; } }
  ok(got && Math.abs(after / before - PAD_BOOST) < 0.01, `a boost strip gives +5% once (${(after / before).toFixed(3)}x)`);
  let n = 0; for (let i = 0; i < 4 / DT; i++) { step(r, { gas: 1 }); n += r.events.filter((e) => e.type === "boost").length; } ok(n === 0, "and not again on the same strip"); }
for (const m of ["boulevard", "ramps", "cliffs", "cyber"]) { const t = makeTrack(m, 7), pads = new Map(), kicks = []; for (let x = 0; x <= 4000; x += 100) { extendTrack(t, x); for (const p of t.pads) pads.set(p.x, p); for (const q of t.ramps) if (q.kind === "kick") kicks.push(q.x); }
  ok(pads.size > 0 && [...pads.keys()].every((px) => kicks.some((kx) => kx - px >= 2 && kx - px <= 12)), `${m}: boost strips sit in front of jumps (${pads.size} in 4 km)`); }
function inferno(ride, seed, o = {}) {
  const track = makeTrack("inferno", seed), r = createRun(track, { ride, ...(o.up || {}) }); let flights = [], from = 0;
  for (let i = 0; i < 300 / DT; i++) {
    const was = !!r.air; step(r, { gas: o.gas ? o.gas(r) : 1 });
    if (r.air && !was) from = r.air.cx; if (!r.air && was) flights.push(r.x - from);
    if (r.mode === "crashed" || r.x > (o.to || 3500)) break;
  }
  return { r, flights, track };
}
ok(MAP_RAMPS.inferno.launchVy === 13 && makeTrack("boulevard").launchVy === undefined, "Inferno launch cap is 13 and only there");
for (const ride of ["storm", "ultra"]) for (const seed of [1, 2, 3]) { const { r, flights } = inferno(ride, seed); ok(r.mode !== "crashed" && flights.length >= 10, `${RIDES[ride].name} rides Inferno seed ${seed} to ${Math.round(r.x)} m (${flights.length} jumps, ${Math.round(Math.min(...flights))}–${Math.round(Math.max(...flights))} m)`); }
{ const { flights } = inferno("storm", 9); ok(Math.min(...flights) >= INFERNO.pitMax + 15, `Storm Kong's shortest flight (${Math.round(Math.min(...flights))} m) clears the widest pit (${INFERNO.pitMax} m) by 15 m+`); }
{ const { r } = inferno("storm", 4, { gas: (r) => (r.x > 300 ? 0 : 1) }); ok(r.mode === "crashed" && r.crash.kind === "toxic" || r.mode !== "crashed" && false, "lifting off the gas before the ramp drops you in the toxic waste"); }
{ const { r } = inferno("hopper", 4, { to: 4000 }); ok(r.mode === "crashed", `the Jungle Hopper is too slow for Inferno (${r.crash.kind} at ${Math.round(r.x)} m)`); }
// ── 7. Highway maps (Ashman, 2026-12-17) ──
{ const t = makeTrack("highway", 3); for (let x = 0; x <= 3000; x += 100) extendTrack(t, x); ok(t.ramps.length === 0 && t.pads.length === 0, "Highway has no ramps"); }
{ const t = makeTrack("ramps", 3), hs = new Set(); for (let x = 0; x <= 6000; x += 100) { extendTrack(t, x); for (const r of t.ramps) if (r.kind === "kick") hs.add(r.h >= 2.5 ? "large" : r.h >= 1.05 ? "medium" : "small"); }
  ok(hs.has("small") && hs.has("medium") && hs.has("large"), `Ramps has small, medium and large (${[...hs]})`); }
{ const t = makeTrack("police", 3); let big = 0; for (let x = 0; x <= 6000; x += 100) { extendTrack(t, x); for (const r of t.ramps) if (r.h > 1.3) big++; } ok(big === 0, "Police Chase has little ramps only"); }
{ const flat = (n) => { const t = makeTrack("police", n); return ride(t, () => ({ gas: 1 }), 90, { ride: "city" }); };
  const a = flat(3); ok(a.r.mode !== "crashed" && (a.r.stats.escapes || 0) >= 1, `flat out you lose the police (${a.r.stats.escapes || 0} escapes, ${a.r.mode})`);
  const b = ride(makeTrack("police", 3), (t) => ({ gas: t < 8 ? 1 : 0 }), 60, { ride: "city" });
  ok(b.r.mode === "crashed" && b.r.crash?.kind === "busted", `lifting off the gas gets you busted (${b.r.crash?.kind})`);
  const c = ride(makeTrack("police", 3), () => ({ gas: 1 }), 90, { ride: "banana" }); ok(c.r.mode !== "crashed", "the starter bike can run from them too"); }
// ── 8. Extra Speed at its maximum (+50 mph) ──
for (const [map, ride] of [["inferno", "ultra"], ["inferno", "storm"], ["police", "ultra"], ["ramps", "ultra"]]) {
  let worst = null; for (const seed of [1, 2, 3]) { const r = createRun(makeTrack(map, seed), { ride, speed: SPEED_MAX, battery: 3 }); for (let t = 0; t < 90 && r.mode !== "crashed"; t += DT) step(r, { gas: 1 }); if (r.mode === "crashed") worst = `${r.crash.kind} (seed ${seed})`; }
  ok(!worst, `${ride} at +${SPEED_MAX} mph survives ${map} flat out${worst ? ": " + worst : ""}`);
}
ok(SPEED_MAX === 50, "Extra Speed goes up to 50");
// ── 9. Big Banana (200 mph) ──
for (const map of ["boulevard", "cliffs", "cyber", "ramps", "police", "inferno"]) {
  let worst = null; for (const seed of [1, 2, 3]) for (const speed of [0, SPEED_MAX]) { const r = createRun(makeTrack(map, seed), { ride: "bigbanana", speed, battery: speed ? 3 : 0 }); for (let t = 0; t < 60 && r.mode !== "crashed"; t += DT) step(r, { gas: 1 }); if (r.mode === "crashed") worst = `${r.crash.kind} (seed ${seed}, +${speed})`; }
  ok(!worst, `Big Banana rides ${map} flat out${worst ? ": " + worst : ""}`);
}
ok(RIDES.bigbanana.mph === 200 && RIDES.bigbanana.price === 50000 && Object.values(RIDES).every((R) => R === RIDES.bigbanana || R.mph < 200 && R.price < 50000), "Big Banana: 200 mph, $50,000, the best ride");
// ── 10. Inferno levels (2026-12-17): Cloud Breaker, Red Sky Pipe, the top board and scooter ──
const { PIPE, pipeView, pipeProfile, INFERNO_RIDES } = await load("stunt-sim.js");
ok(["inferno", "clouds", "redpipe"].every((m) => MAP_RAMPS[m]), "Inferno has three levels: Inferno, Cloud Breaker and Red Sky Pipe");
ok(RIDES.infboard.kind === "board" && RIDES.infkick.kind === "scooter" && RIDES.infboard.mph > RIDES.board.mph && RIDES.infkick.mph > RIDES.scooter.mph && INFERNO_RIDES.includes("infboard") && INFERNO_RIDES.includes("infkick"), "the top skateboard and scooter are Inferno rides");
ok(Object.values(RIDES).filter((R) => R.kind === "board").every((R) => R.mph <= RIDES.infboard.mph) && Object.values(RIDES).filter((R) => R.kind === "scooter").every((R) => R.mph <= RIDES.infkick.mph), "Magma Deck / Hellfire Kick are the fastest of their kind");
for (const ride of INFERNO_RIDES) for (const seed of [1, 2, 3]) {
  const t = makeTrack("clouds", seed), r = createRun(t, { ride }); let top = 0, jumps = 0, far = 0, from = 0;
  for (let i = 0; i < 100 / DT && r.mode !== "crashed"; i++) {
    step(r, { gas: 1 });
    for (const e of r.events) if (e.type === "takeoff") { jumps++; from = r.air.cx; }
    if (r.air) { top = Math.max(top, r.air.cy); far = Math.max(far, r.air.cx - from); }
  }
  ok(r.mode !== "crashed" && jumps >= 5 && top >= 25 && far >= 90, `${RIDES[ride].name} flies Cloud Breaker seed ${seed} flat out (${jumps} jumps, up to ${top.toFixed(0)} m, ${far.toFixed(0)} m long, ${r.x.toFixed(0)} m)${r.crash ? " crashed: " + r.crash.kind : ""}`);
}
{ const t = makeTrack("clouds", 1); extendTrack(t, 0); const k = t.ramps.find((q) => q.kind === "kick"); ok(Math.atan2(k.h, k.len) > 35 * Math.PI / 180, `Cloud Breaker kickers are steep (${(Math.atan2(k.h, k.len) * 180 / Math.PI).toFixed(0)}°)`); }
{ let worst = null;
  for (const ride of INFERNO_RIDES) for (const seed of [1, 2]) {
    const r = createRun(makeTrack("clouds", seed), { ride, speed: SPEED_MAX, battery: 3 }); for (let t = 0; t < 90 && r.mode !== "crashed"; t += DT) step(r, { gas: 1 });
    if (r.mode === "crashed") worst = worst || `${ride}: ${r.crash.kind} at ${r.x.toFixed(0)} m`; }
  ok(!worst, `Cloud Breaker with +${SPEED_MAX} mph and battery 3${worst ? ": " + worst : ""}`); }
// the pipe: folded line, symmetric, lips at 0 and W
ok(Math.abs(pipeProfile(0) - PIPE.H) < 1e-6 && Math.abs(pipeProfile(PIPE.W) - PIPE.H) < 1e-6 && pipeProfile(PIPE.W / 2) === 0 && Math.abs(pipeProfile(3) - pipeProfile(PIPE.W - 3)) < 1e-9, `the half pipe is ${PIPE.W.toFixed(0)} m wide and ${PIPE.H.toFixed(1)} m tall, with a flat bottom and matching walls`);
ok(pipeView(PIPE.W * 1.25).dir === -1 && Math.abs(pipeView(PIPE.W * 1.25).x - PIPE.W * 0.75) < 1e-9 && pipeView(PIPE.W / 2).dir === 1, "the ride unfolds: past a lip you face the other way");
for (const ride of INFERNO_RIDES) {
  const t = makeTrack("redpipe", 1), r = createRun(t, { ride }); let lips = 0, hi = 0, dirs = new Set();
  for (let i = 0; i < 90 / DT && r.mode !== "crashed"; i++) { step(r, { gas: 1 }); for (const e of r.events) if (e.type === "takeoff") lips++; if (r.air) hi = Math.max(hi, r.air.cy - PIPE.H); dirs.add(pipeView(r.air ? r.air.cx : r.x).dir); }
  ok(r.mode !== "crashed" && lips >= 8 && hi >= 5 && dirs.size === 2, `${RIDES[ride].name} rides the half pipe back and forth (${lips} airs, up to ${hi.toFixed(1)} m over the lip)${r.crash ? " crashed: " + r.crash.kind : ""}`);
}
{ const top = (ride) => { const r = createRun(makeTrack("redpipe", 1), { ride }); return r.bike.topMs; }; ok(Math.abs(top("storm") - top("infboard")) < 1e-9 && top("bigbanana") === PIPE.top, `every ride has the same speed in the pipe (${(PIPE.top * 2.237).toFixed(0)} mph)`); }
{ // a backflip in the pipe: lean back through the air, let go, land on the wall
  const r = createRun(makeTrack("redpipe", 1), { ride: "ultra" }); let flips = 0, let_go = false;
  for (let i = 0; i < 60 / DT && r.mode !== "crashed"; i++) { if (!r.air) let_go = false; else if (r.air.spin > 5.8) let_go = true; step(r, { gas: 1, back: r.air && !let_go ? 1 : 0 }); flips = Math.max(flips, r.stats.flips); }
  ok(r.mode !== "crashed" && flips >= 1, `a backflip over the lip lands (${flips} flips, ${r.crash ? r.crash.kind : "ok"})`); }
// 6. #4151 (stunt-sim.js HUNT) and the run recorder: every ride can catch him, riding through on the gas can't, he never
//    changes the street, and a recorded run rides again to the same result (that is what stops made-up scores).
{ const { recorder, replay } = await load("stunt-replay.js"), sim = await load("stunt-sim.js");
  const hunt = (ride, seed, ctl, map = "boulevard") => {
    const up = { ride }, t = makeTrack(map, seed); t.hunt = { nth: 1 + (seed % 3) };
    let r = createRun(t, up), wait = 0; const rec = recorder({ map, seed, hunt: t.hunt, upgrades: up }), evs = [];
    for (let i = 0; i < 150 / DT; i++) {
      step(r, rec.hold(ctl(r, t))); for (const e of r.events) evs.push(e.type);
      if (r.mode === "crashed") { if (r.crash.deadly) break; if (++wait > 170) { rec.mark("mount", up); r = sim.remount(r, up); wait = 0; } }
      if (t.monke && r.x > t.monke.x + 90) break;
    }
    const p = replay(JSON.parse(JSON.stringify(rec.rec)));
    return { r, t, evs, rec: rec.rec, same: !p.error && p.pts === r.pts && p.dist === r.dist && !!p.caught === !!r.caught };
  };
  // a rider who holds a no-crash trick for a moment on the big ramps only
  const trick = (id) => (r, t) => ({ gas: 1, tricks: r.air && !r.air.hop && t.ramps.some((p) => p.h >= 3 && p.kind === "kick" && r.air.cx - p.x < 90 && r.air.cx > p.x) && r.air.t < 0.45 ? { [id]: 1 } : {} });
  let same = 0, all = 0; const missing = [];
  for (const ride of Object.keys(RIDES)) {
    let got = 0; for (let k = 0; k < 6; k++) { const o = hunt(ride, 500 + k * 91, trick("feetend")); all++; same += o.same; got += !!o.r.caught; }
    if (!got) missing.push(ride);
    const g = hunt(ride, 500, () => ({ gas: 1 })); all++; same += g.same; if (g.r.caught) missing.push(ride + " (caught on the gas alone)");
  }
  ok(!missing.length, `#4151 can be caught on every ride, and never on the gas alone${missing.length ? ": " + missing.join(", ") : ""}`);
  let s = 7; const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647); let held = {}, crashes = 0;
  for (let k = 0; k < 30; k++) { const o = hunt(["banana", "scooter", "storm"][k % 3], 9000 + k, () => { if (rnd() < 0.03) held = { gas: rnd() < 0.85 ? 1 : rnd(), brake: rnd() < 0.1 ? 1 : 0, back: rnd() < 0.2 ? rnd() : 0, fwd: rnd() < 0.15 ? rnd() : 0, pop: rnd() < 0.2 ? 1 : 0, whip: rnd() < 0.1 ? 1 : 0, bar: rnd() < 0.1 ? 1 : 0 }; return held; }); all++; same += o.same; crashes += !!o.r.crash; }
  ok(same === all, `recorded runs ride again to the same points, distance and catch (${same}/${all}, ${crashes} ended in a crash)`);
  const a = makeTrack("boulevard", 42), b = makeTrack("boulevard", 42); b.hunt = { nth: 1 }; extendTrack(a, 3000); extendTrack(b, 3000);
  ok(JSON.stringify([a.ramps, a.pads, a.seed]) === JSON.stringify([b.ramps, b.pads, b.seed]) && !a.monke && !!b.monke, "#4151 doesn't change the street");
  const o = hunt("storm", 500, trick("feetend")); const faked = { ...o.rec, seed: 501 };
  ok(replay({ ...o.rec, keys: [0, 1] }).error && replay({ ...o.rec, marks: [[0, "mount", {}]] }).error && replay(faked).dist !== o.r.dist, "a broken or edited recording is refused or gives another result"); }

if (bad) { console.log(`\n${bad} check(s) failed`); process.exit(1); 
}
