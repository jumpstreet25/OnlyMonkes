// Builds many daily tracks and drives each with the sim's autopilot: every track must be
// finishable (3 laps, no stuck car) in a sane time. Also reports the mix of layouts and features
// (RV 3: circuit / figure-8 overpass / long, tunnels, river bridges, hills; RV 4: jumps + airtime; RV 5: hazards, air tricks, weekly cup tracks; RV 6: oil before bends, taller hills, longer tunnels).
// node --no-warnings scripts/racer/check-tracks.mjs [days]
import { buildTrack, createRun, step, autopilot, cupTracks, DT, CLEARANCE } from "../../public/viewer/racer-sim.js";
const days = Number(process.argv[2] || 60), ids = ["demo"];
for (let d = 0; d < days; d++) ids.push(new Date(Date.UTC(2026, 10, 10) + d * 86_400_000).toISOString().slice(0, 10));
for (let w = 48; w < 52; w++) ids.push(...cupTracks(`2026-W${w}`));
let bad = 0; const laps = [], lens = [], walls = [], climbs = []; let tBuild = 0;
const mix = {}, feat = { tunnel: 0, river: 0, overpass: 0, jumps: 0 }; const airs = [], lands = []; let wallAfterLand = 0, airBoosts = 0, slips = 0, oils = 0, hazards = 0;
for (const id of ids) {
  const t0 = performance.now(); let T;
  try { T = buildTrack(id); } catch (e) { bad++; console.log(id, "NO TRACK"); continue; }
  tBuild += performance.now() - t0;
  mix[T.layout] = (mix[T.layout] || 0) + 1;
  if (T.tunnel) feat.tunnel++; if (T.river) feat.river++; feat.jumps += T.jumps.length; hazards += T.hazards.length;
  if (T.cross) { feat.overpass++; const gap = T.y[T.cross.up] - T.y[T.cross.down]; if (gap < CLEARANCE) { bad++; console.log(id, "LOW OVERPASS", gap.toFixed(1)); } }
  climbs.push(Math.max(...T.y) - Math.min(...T.y));
  const r = createRun(T); let w = 0, steps = 0;
  let lastLand = -1e9, maxAir = 0;
  while (!r.done && steps < 600 / DT) {
    for (const e of step(r, autopilot(r))) {
      if (e.type === "wall") { w++; if (steps - lastLand < 60) wallAfterLand++; }
      if (e.type === "slip") slips++; if (e.type === "oil") oils++;
      if (e.type === "land") { lastLand = steps; lands.push(e.impact); maxAir = Math.max(maxAir, e.air); if (e.boost) airBoosts++; }
    }
    steps++;
  }
  airs.push(maxAir);
  if (!r.done) { bad++; console.log(id, T.layout, "NOT FINISHED lap", r.lap, "idx", r.idx, "/", T.N); continue; }
  laps.push(r.laps[1] / 1000); lens.push(T.length); walls.push(w);
}
const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], mn = (a) => Math.min(...a), mx = (a) => Math.max(...a);
console.log(`${ids.length} tracks · bad ${bad} · length ${mn(lens)}/${med(lens)}/${mx(lens)} · lap s ${mn(laps).toFixed(1)}/${med(laps).toFixed(1)}/${mx(laps).toFixed(1)} · walls med ${med(walls)} · build avg ${(tBuild / ids.length).toFixed(1)} ms`);
console.log(`airtime max per track s ${mn(airs).toFixed(2)}/${med(airs).toFixed(2)}/${mx(airs).toFixed(2)} · landings ${lands.length} (impact med ${med(lands)} max ${mx(lands)}) · air boosts ${airBoosts} · walls within 0.5 s of landing ${wallAfterLand}`);
console.log(`hazards ${hazards} · autopilot hit peels ${slips}, oil ${oils}`);
console.log(`layouts ${JSON.stringify(mix)} · features ${JSON.stringify(feat)} · height range m ${mn(climbs).toFixed(0)}/${med(climbs).toFixed(0)}/${mx(climbs).toFixed(0)}`);
