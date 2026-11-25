#!/usr/bin/env node
// The games (web-app branch) and the leaderboard worker (master, worker-actions/src) must agree on
// the rules' version numbers, or every run is refused (or old-rules runs are accepted). They live
// on two branches and deploy separately, so this compares them before a deploy and in CI
// (2026-11-25). Running the full rules in the worker isn't possible on the free plan (10 ms CPU
// per request; a cave replay is thousands of ticks), so the worker only checks versions/limits.
//
//   node scripts/web/check-game-versions.mjs [masterRef=origin/master]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const REF = process.argv[2] || "origin/master";
const local = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const fromMaster = (f) => execFileSync("git", ["-C", ROOT, "show", `${REF}:${f}`], { encoding: "utf8" });
const grab = (src, name) => { const m = src.match(new RegExp(`export const ${name} = (\\d+)`)); return m ? +m[1] : null; };

const pairs = [
  ["MonkeCaves rules version", grab(local("public/viewer/caves-sim.js"), "CAVES_VERSION"), grab(fromMaster("worker-actions/src/caves.ts"), "CAVES_VERSION")],
  ["MonkeKart rules version", grab(local("public/viewer/racer-sim.js"), "RV"), grab(fromMaster("worker-actions/src/racer.ts"), "RACER_VERSION")],
  ["MonkeKart laps", grab(local("public/viewer/racer-sim.js"), "LAPS"), grab(fromMaster("worker-actions/src/racer.ts"), "LAPS")],
  ["MonkeKart cup tracks", grab(local("public/viewer/racer-sim.js"), "CUP_TRACKS"), grab(fromMaster("worker-actions/src/racer.ts"), "CUP_TRACKS")],
];
let bad = 0;
for (const [what, game, worker] of pairs) {
  const ok = game !== null && game === worker;
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${what}: game ${game} · worker (${REF}) ${worker}`);
}
if (bad) {
  console.log("\nThe game and the leaderboard worker disagree. Bump both together (and deploy the worker from master first).");
  process.exit(1);
}
