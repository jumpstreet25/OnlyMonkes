#!/usr/bin/env node
// MonkeKart replay check (2026-11-26). The leaderboard keeps only finish times, so two things must hold:
//  1. A race is a pure function of its inputs: the autopilot races a set of tracks, every step's input
//     is recorded, and the recording replayed on a fresh run must finish in exactly the same time.
//  2. The physics can't change without a rules-version bump (RV, which the worker checks too): each
//     track's autopilot time is pinned in kart-golden.json for the current RV/TRACK_V. A different time
//     under the same version means the rules changed — bump RV (game + worker) and re-pin with --update.
//  3. The rival karts (2026-11-27) all finish, play out the same every time, and never change the player's time.
//
//   node scripts/web/check-kart-replay.mjs [--update]
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const sim = await import(pathToFileURL(path.join(ROOT, "public/viewer/racer-sim.js")).href);
const rivalsMod = await import(pathToFileURL(path.join(ROOT, "public/viewer/racer-rivals.js")).href);
const { RV, TRACK_V, DT, LAPS, buildTrack, createRun, launch, step, autopilot } = sim;
const GOLDEN = path.join(ROOT, "scripts/web/kart-golden.json");
const UPDATE = process.argv.includes("--update");
const MAX_STEPS = Math.round(600 / DT); // 10 minutes of race time

// One track per layout plus a cup leg and the demo track (a new layout should be added here).
const TRACKS = ["demo", "2026-11-14", "2026-11-21", "2026-11-26", "2026-12-01", "2026-W48-2", "cup-2024"];

function race(id, inputs) {
  const T = buildTrack(id), r = createRun(T), rec = [];
  launch(r, 0.8);
  let finish = null, walls = 0;
  for (let k = 0; k < MAX_STEPS && finish === null; k++) {
    const inp = inputs ? inputs[k] : autopilot(r);
    if (!inp) break;
    if (!inputs) rec.push({ ...inp });
    for (const e of step(r, inp)) { if (e.type === "finish") finish = e.ms; if (e.type === "wall") walls++; }
  }
  return { layout: T.layout, finish, laps: r.laps.slice(), walls, end: [r.x, r.z, r.a], rec };
}

const golden = fs.existsSync(GOLDEN) ? JSON.parse(fs.readFileSync(GOLDEN, "utf8")) : null;
const sameVersion = golden && golden.RV === RV && golden.TRACK_V === TRACK_V;
const out = { RV, TRACK_V, times: {} };
let bad = 0;
const ok = (m) => console.log(`ok   ${m}`), fail = (m) => { bad++; console.log(`FAIL ${m}`); };

for (const id of TRACKS) {
  const a = race(id);
  if (a.finish === null) { fail(`kart ${id}: the autopilot didn't finish ${LAPS} laps`); continue; }
  const b = race(id, a.rec);
  const same = b.finish === a.finish && b.laps.join() === a.laps.join() && b.end.join() === a.end.join();
  (same ? ok : fail)(`kart ${id} (${a.layout}): replay ${same ? "finishes identically" : `differs (${a.finish} vs ${b.finish} ms)`} — ${(a.finish / 1000).toFixed(3)} s, ${a.rec.length} steps, ${a.walls} wall hits`);
  out.times[id] = a.finish;
  if (sameVersion && !UPDATE) {
    const want = golden.times[id];
    if (want === undefined) console.log(`     (${id} not pinned yet — run with --update)`);
    else (want === a.finish ? ok : fail)(`kart ${id}: time ${want === a.finish ? "matches" : `${a.finish} ms, pinned ${want} ms —`} the pinned RV ${RV} time${want === a.finish ? "" : " (physics changed: bump RV in racer-sim.js + worker racer.ts, then --update)"}`);
  }
}

// 3. Rival karts (racer-rivals.js): every rival finishes every track, the field plays out the same twice,
//    and the player's run beside them is untouched (same finish as racing alone).
function field(id) {
  const T = buildTrack(id), p = createRun(T), rv = rivalsMod.createRivals(T, id);
  launch(p, 0.8); rivalsMod.launchRivals(rv);
  let pf = null;
  for (let k = 0; k < MAX_STEPS && (pf === null || rv.some((v) => v.finishStep === null)); k++) {
    if (pf === null) for (const e of step(p, autopilot(p))) if (e.type === "finish") pf = e.ms;
    rivalsMod.stepRivals(rv, p, true, k);
  }
  return { pf, fin: rv.map((v) => v.finishStep), tags: rv.map((v) => v.tag) };
}
for (const id of TRACKS) {
  const a = field(id), b = field(id);
  if (a.fin.some((f) => f === null)) { fail(`kart ${id}: a rival didn't finish (${a.tags.map((t, i) => `${t} ${a.fin[i]}`).join(", ")})`); continue; }
  const same = a.fin.join() === b.fin.join();
  (same && a.pf === out.times[id] ? ok : fail)(`kart ${id}: rivals all finish (${a.tags.map((t, i) => `${t} ${(a.fin[i] * DT).toFixed(1)}s`).join(", ")})${same ? "" : " — NOT the same twice"}${a.pf === out.times[id] ? "" : ` — the player's time changed beside them (${a.pf} vs ${out.times[id]})`}`);
}

if (UPDATE) {
  fs.writeFileSync(GOLDEN, JSON.stringify(out, null, 2) + "\n");
  console.log(`\npinned ${Object.keys(out.times).length} times for RV ${RV} / TRACK_V ${TRACK_V} in ${path.relative(ROOT, GOLDEN)}`);
} else if (!sameVersion) {
  fail(`kart-golden.json is for RV ${golden?.RV} / TRACK_V ${golden?.TRACK_V}, the game is RV ${RV} / TRACK_V ${TRACK_V}: re-pin with --update`);
}
if (bad) process.exit(1);
console.log("kart replay checks passed");
