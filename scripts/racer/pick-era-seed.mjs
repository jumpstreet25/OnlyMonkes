// Finds a seed for a Solana Cup track (racer-sim.js ERAS): tries many and scores what the track holds and
// how it drives. node --no-warnings scripts/racer/pick-era-seed.mjs cup-2024 [tries]
import { ERAS, buildTrack, createRun, step, autopilot, DT } from "../../public/viewer/racer-sim.js";
const id = process.argv[2], tries = Number(process.argv[3] || 400), era = ERAS[id], stem = era.seed.replace(/-\d+$/, "");
const out = [];
for (let k = 0; k < tries; k++) {
  era.seed = `${stem}-${k}`;
  let T; try { T = buildTrack(id); } catch { continue; }
  if (T.jumps.length < era.jumps || T.bounces.length < era.bounces || !T.tunnel || T.N < 480 || T.N > 760) continue;
  const r = createRun(T), n = { wall: 0, bounce: 0, land: 0, slip: 0, oil: 0 }; let s = 0, air = 0;
  while (!r.done && s++ < 300 / DT) for (const e of step(r, autopilot(r))) { if (e.type in n) n[e.type]++; if (e.type === "land") air = Math.max(air, e.air); }
  if (!r.done) continue;
  out.push({ seed: era.seed, N: T.N, river: !!T.river, tunnel: T.tunnel.len, climb: Math.round(Math.max(...T.y) - Math.min(...T.y)), s: +(r.t).toFixed(1), air, ...n });
}
out.sort((a, b) => a.wall - b.wall || b.climb - a.climb);
console.log(out.length, "of", tries); console.table(out.slice(0, 12));
