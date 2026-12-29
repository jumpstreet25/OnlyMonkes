#!/usr/bin/env -S node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON
// MonkeCaves difficulty report without a browser (2026-12-29): the real rules (caves-sim.js) and the
// play-test autopilot, slowed to a person's pace (0.4 s to react, 2.2 rad/s turn, a wobbling aim).
// About 1–3 s of CPU per run, so a balance change can be judged on many runs in about a minute.
// A guide, not a player: caves-touch-bot.mjs and real people have the last word.
//
//   node scripts/web/caves-difficulty.mjs [--caves 1,2,3] [--samples 12] [--hard] [--campaign] [--clip 0-3] [--deaths]
//   --campaign  caves in a row from the first one listed, carrying health and ammo as the game does
//   --deaths    where each lost run ended and what landed the last hit
import { registerHooks } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const PUB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const has = (k) => process.argv.includes(k);

if (isMainThread) {
  const caves = arg("--caves", "1,2,3,4,5,6,7,8,9,10").split(",").map(Number), samples = +arg("--samples", 12);
  const opt = { hard: has("--hard"), clip: +arg("--clip", 0), campaign: has("--campaign") };
  const jobs = [];
  for (let s = 0; s < samples; s++) if (opt.campaign) jobs.push({ caves, s }); else for (const c of caves) jobs.push({ caves: [c], s });
  const out = [], n = Math.min(jobs.length, Math.max(1, os.cpus().length - 2));
  await Promise.all(Array.from({ length: n }, () => new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: opt });
    const next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); resolve(); } };
    w.on("message", (m) => { out.push(...m); next(); }); w.on("error", reject); next();
  })));
  const avg = (a, k) => (a.length ? Math.round(a.reduce((t, r) => t + r[k], 0) / a.length) : 0);
  for (const c of caves) {
    const a = out.filter((r) => r.cave === c), won = a.filter((r) => r.end === "clear");
    console.log(`cave ${String(c).padStart(2)}  cleared ${won.length}/${a.length}  damage ${avg(a, "hurt")}  lowest hp ${avg(won, "low")}  time ${avg(won, "secs")}s  out of ammo ${avg(a, "dry")}s${opt.hard ? `  elites ${avg(a, "elites")}` : ""}`);
    if (has("--deaths")) for (const r of a.filter((r) => r.end !== "clear").sort((p, q) => p.secs - q.secs)) console.log(`    run ${r.s}: ${r.end} at ${r.at} after ${r.secs}s, last hits ${r.by}, kills ${r.kills}, ammo ${r.ammo}`);
  }
  console.log(`total    cleared ${out.filter((r) => r.end === "clear").length}/${out.length}`);
} else {
  registerHooks({ resolve: (s, c, next) => next(s.startsWith("/viewer/") ? pathToFileURL(PUB + s).href : s, c) });
  const at = (f) => import(pathToFileURL(path.join(PUB, "viewer", f)).href);
  const sim = await at("caves-sim.js"), { LEVELS } = await at("caves-levels.js"), { makeAutopilot } = await at("caves-auto.js");
  const { hard, clip } = workerData, p = sim.player;
  let hits = [];
  sim.fx.hurt = (n, from) => { hits.push(from?.kind ? (from.elite ? "ELITE " : "") + from.kind : from?.shot || "?"); };
  parentPort.on("message", ({ caves, s }) => {
    const rows = [];
    for (const c of caves) {
      let r = (s + 1) * 7919; const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      p.clip = clip; hits = [];
      sim.simLoad(LEVELS[c - 1], c - 1, { keepStats: rows.length > 0, hard });
      const auto = makeAutopilot({ phase: s * 37 }), elites = sim.things.filter((t) => t.elite).length;
      let end = null, i = 0, react = 0, wob = 0, hurt = 0, hp = p.hp, low = hp, dry = 0;
      for (; i < 60 * 60 * 12 && !end; i++) {
        const a = auto(1 / 60);
        react = auto.info.foe ? react + 1 : 0; if (i % 20 === 0) wob = (rnd() - 0.5) * 0.05;
        const cap = 2.2 / 60, t = Math.max(-cap, Math.min(cap, a.turn + (auto.info.foe ? wob : 0)));
        end = sim.simTick([Math.round(a.fwd * 256), Math.round(a.side * 256), Math.round(t * 16384), (a.fire && react > 24 ? 1 : 0) | 2]);
        if (p.hp < hp) hurt += hp - p.hp; hp = p.hp; low = Math.min(low, hp); if (!p.ammo) dry++;
      }
      rows.push({ cave: c, s, end: end ?? "ran out of time", secs: Math.round(i / 60), hurt, low, dry: dry / 60, elites, at: `${p.x.toFixed(0)},${p.y.toFixed(0)}`, by: hits.slice(-4).join(" "), kills: p.kills, ammo: p.ammo });
      if (end !== "clear") break;
    }
    parentPort.postMessage(rows);
  });
}
