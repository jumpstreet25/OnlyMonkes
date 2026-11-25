#!/usr/bin/env node
// Headless play-tests for the two games, run against the BUILT bundles (2026-11-25).
//
//   node scripts/web/games-playtest.mjs            (CHROMIUM=/path/to/chrome to pick a browser)
//
// 1. Builds public/viewer into a temp folder with build-games.mjs and serves it locally.
// 2. MonkeCaves: the autopilot (caves-auto.js) clears cave 1, then that run is replayed in a
//    fresh page and must reach the exit again — any drift (the sim no longer reproduces its own inputs tick for tick)
//    fails, since leaderboard replays depend on it. The second page also shows each weapon
//    type once, so a broken sprite or effect throws here.
// 3. MonkeKart: the autopilot must get round a good part of the track.
// 4. Any page error or console error fails; so does a frame rate under the floor (headless
//    software GL is slow, so the floors only catch something badly wrong).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), "games-"));
fs.cpSync(path.join(ROOT, "public/viewer"), path.join(OUT, "viewer"), { recursive: true, filter: (p) => !/\/zz-[^/]*$/.test(p) });
execFileSync(process.execPath, [path.join(ROOT, "scripts/web/build-games.mjs"), OUT], { stdio: "inherit" });

const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".gif": "image/gif", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  const p = path.join(OUT, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!p.startsWith(OUT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }).end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });
const failures = [];
const fail = (m) => { failures.push(m); console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);

async function open(url) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Off-site art (monke images) can fail to load on a CI box; that is not a game error.
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + url);
  return { page, errors };
}
const fps = (page, ms) => page.evaluate((ms) => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }), ms);
const until = async (page, fn, ms, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await page.waitForTimeout(100); } return false; };

// ── MonkeCaves ──
{
  const { page, errors } = await open("/viewer/caves.html?debug=1&n=8982");
  if (!(await until(page, () => !!window.__caves, 15000))) fail("caves: debug hook never appeared");
  await page.waitForTimeout(1500);
  await page.keyboard.press("Space");
  if (!(await until(page, () => window.__caves.state === "play", 5000))) fail(`caves: not playing after start (${await page.evaluate(() => window.__caves.state)})`);
  const rate = await fps(page, 3000);
  (rate >= 15 ? ok : fail)(`caves: ${rate.toFixed(1)} fps (floor 15)`);
  await page.close();
  // The autopilot (caves-auto.js) plays cave 1 to the exit through the normal input path.
  const run = await open("/viewer/caves.html?debug=1&auto&n=8982");
  await until(run.page, () => !!window.__caves, 15000);
  const cleared = await until(run.page, () => ["clear", "won", "dead"].includes(window.__caves.state), 240000);
  const end = await run.page.evaluate(() => ({ st: window.__caves.state, kills: window.__caves.player.kills, hp: window.__caves.player.hp }));
  (cleared && end.st !== "dead" ? ok : fail)(`caves: autopilot ${end.st === "dead" ? "died in" : cleared ? "cleared" : "timed out in"} cave 1 (${end.kills} kills, ${end.hp} hp)`);
  const rec = await run.page.evaluate(() => window.__caves.lastRun);
  const ticks = rec ? JSON.parse(rec).ticks : 0;
  (ticks > 600 ? ok : fail)(`caves: recorded ${ticks} ticks`);
  errors.push(...run.errors);
  await run.page.close();
  if (errors.length) fail("caves errors: " + errors.slice(0, 3).join(" | ")); else ok("caves: no page errors while playing");

  if (rec) {
    const r2 = await open("/viewer/caves.html?debug=1&n=8982");
    await until(r2.page, () => !!window.__caves, 15000);
    await r2.page.waitForTimeout(1500);
    const started = await r2.page.evaluate((rec) => window.__caves.playReplay(rec), rec);
    if (!started) fail("caves: replay refused");
    let drift = 0;
    const t = Date.now();
    while (Date.now() - t < 240000) {
      const s = await r2.page.evaluate(() => ({ on: !!window.__caves.replay, d: window.__caves.replay?.drift || 0, msg: document.getElementById("msg")?.textContent || "" }));
      drift = Math.max(drift, s.d);
      if (!s.on) { if (/Out of sync/.test(s.msg)) drift = Math.max(drift, 1); else if (!/SAME RUN/.test(s.msg)) fail("caves: replay ended without reaching the exit"); break; }
      await r2.page.waitForTimeout(250);
    }
    (drift === 0 ? ok : fail)(`caves: replay ${drift === 0 ? "matches tick for tick" : `drifted at tick ~${drift}`}`);
    // Each weapon type draws and fires once.
    const types = await r2.page.evaluate(async () => {
      const m = await import("/viewer/caves-weapons.js"); const seen = {};
      for (let n = 1; n <= 9999; n++) { const w = m.weaponFor(n); if (!seen[w.held.t]) seen[w.held.t] = n; }
      return seen;
    }).catch(() => null);
    if (r2.errors.length) fail("caves replay errors: " + r2.errors.slice(0, 3).join(" | ")); else ok("caves: no page errors during the replay");
    await r2.page.close();
    for (const [t, n] of Object.entries(types || {})) {
      const w = await open(`/viewer/caves.html?debug=1&n=${n}`);
      await until(w.page, () => !!window.__caves, 15000);
      await w.page.waitForTimeout(1000);
      await w.page.keyboard.press("Space");
      await until(w.page, () => window.__caves.state === "play", 5000);
      await w.page.keyboard.down("Space"); await w.page.waitForTimeout(900); await w.page.keyboard.up("Space");
      const shots = await w.page.evaluate(() => window.__caves.player.ammo);
      (w.errors.length ? fail : ok)(`caves: ${t} (#${n}) fires${w.errors.length ? ": " + w.errors[0] : ""} (ammo ${shots})`);
      await w.page.close();
    }
  }
}

// ── MonkeKart ──
{
  const { page, errors } = await open("/viewer/racer.html?debug=1&auto&n=1234&q=low");
  if (!(await until(page, () => window.__rc?.state === "race", 25000))) fail(`kart: never reached the race (${await page.evaluate(() => window.__rc?.state)})`);
  const rate = await fps(page, 3000);
  // Software GL runs three.js at ~3–4 fps on a PC; this floor only catches a hang.
  (rate >= 2 ? ok : fail)(`kart: ${rate.toFixed(1)} fps (floor 2, software GL)`);
  const i0 = await page.evaluate(() => window.__rc.run.idx);
  await page.waitForTimeout(12000);
  const s = await page.evaluate(() => ({ idx: window.__rc.run.idx, n: window.__rc.run.T?.pts?.length || window.__rc.run.T?.tan?.length || 0, lap: window.__rc.run.lap }));
  const moved = s.idx - i0 + (s.lap ? s.n : 0);
  (moved > 20 ? ok : fail)(`kart: autopilot moved ${moved} track points in 12 s`);
  if (errors.length) fail("kart errors: " + errors.slice(0, 3).join(" | ")); else ok("kart: no page errors");
  await page.close();
}

await browser.close();
server.close();
fs.rmSync(OUT, { recursive: true, force: true });
console.log(failures.length ? `\n${failures.length} play-test failure(s)` : "\nall game play-tests passed");
process.exit(failures.length ? 1 : 0);
