#!/usr/bin/env node
// Headless play-tests for the games, run against the BUILT bundles (2026-11-25; Monke KO 2026-12-12).
//
//   node scripts/web/games-playtest.mjs            (CHROMIUM=/path/to/chrome to pick a browser)
//
// 1. Builds public/viewer into a temp folder with build-games.mjs and serves it locally.
// 2. MonkeCaves: the autopilot (caves-auto.js) clears every cave (fast-forwarded), then each
//    run is replayed in a fresh page and must reach the exit again — any drift (the sim no longer reproduces its own inputs tick for tick)
//    fails, since leaderboard replays depend on it. The second page also shows each weapon
//    type once, so a broken sprite or effect throws here.
// 3. MonkeKart: the autopilot must get round a good part of the track, with the four rival karts racing.
// 4. Any page error or console error fails; so does a frame rate under the floor (headless
//    software GL is slow, so the floors only catch something badly wrong).
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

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

// appMode: pretend to be the phone app's WebView (the web demo only allows cave 1).
async function open(url, appMode = false) {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 } });
  if (appMode) await page.addInitScript(() => { window.ReactNativeWebView = { postMessage() {} }; window.__ONLYMONKES_APP = 1; });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  // Off-site art (monke images) can fail to load on a CI box; that is not a game error.
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|net::ERR_/.test(m.text())) errors.push(m.text()); });
  // Don't wait for the off-site monke art (the "load" event): a slow image host timed the run out
  // (2026-12-11). The game itself starts on DOMContentLoaded; the checks below wait for its hook.
  await page.goto(BASE + url, { waitUntil: "domcontentloaded" });
  return { page, errors };
}
const fps = (page, ms) => page.evaluate((ms) => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(n / ((performance.now() - t0) / 1000)); }; requestAnimationFrame(f); }), ms);
const until = async (page, fn, ms, arg) => { const t = Date.now(); while (Date.now() - t < ms) { if (await page.evaluate(fn, arg)) return true; await page.waitForTimeout(100); } return false; };

// ── MonkeCaves ──
{
  const { page, errors } = await open("/viewer/caves.html?debug=1&n=8982&toon=0");
  if (!(await until(page, () => !!window.__caves, 15000))) fail("caves: debug hook never appeared");
  await page.waitForTimeout(1500);
  // A slow runner can still be loading the title: press again until the cave runs. Held, not tapped:
  // a tap can go down and up between two frames and the game never sees it (run 52838600493).
  for (let k = 0; k < 8 && (await page.evaluate(() => window.__caves.state)) !== "play"; k++) { await page.keyboard.down("Space"); await page.waitForTimeout(300); await page.keyboard.up("Space"); await page.waitForTimeout(700); }
  if (!(await until(page, () => window.__caves.state === "play", 5000))) fail(`caves: not playing after start (${await page.evaluate(() => window.__caves.state)})`);
  const rate = await fps(page, 3000);
  (rate >= 15 ? ok : fail)(`caves: ${rate.toFixed(1)} fps (floor 15)`);
  await page.close();
  // Cartoon 3D (caves-3d.js, 2026-12-18): the default look in cave 1. Software GL is slow, so this only
  // checks that it loads, draws real geometry and throws nothing; the rules tests above/below use ?toon=0.
  {
    const t = await open("/viewer/caves.html?debug=1&n=8982&toon=1");
    await until(t.page, () => !!window.__caves, 15000);
    // Software GL draws a few frames a second, so hold the key down long enough for a frame to see it.
    for (let k = 0; k < 8 && (await t.page.evaluate(() => window.__caves.state)) !== "play"; k++) { await t.page.keyboard.down("Space"); await t.page.waitForTimeout(1200); await t.page.keyboard.up("Space"); await t.page.waitForTimeout(500); }
    const drew = await until(t.page, () => { const c = window.__caves; return !!c.t3 && document.body.classList.contains("toon") && c.t3.info().calls > 5; }, 60000);
    const info = await t.page.evaluate(() => window.__caves.t3?.info?.() ?? null);
    const seen = await t.page.evaluate(() => ({ st: window.__caves.state, cls: document.body.className, failed: window.__caves.t3failed }));
    (drew ? ok : fail)(`caves 3d: cartoon cave 1 draws (${info ? `${info.calls} draw calls, ${info.tris} triangles` : "no renderer"}; state ${seen.st}, body "${seen.cls}"${seen.failed ? ", FAILED to start" : ""})`);
    if (t.errors.length) fail("caves 3d errors: " + t.errors.slice(0, 3).join(" | ")); else ok("caves 3d: no page errors");
    await t.page.close();
  }
  // The autopilot (caves-auto.js) clears every cave, fast-forwarded: the frame loop is held and
  // the rules are stepped directly (same 60 Hz ticks, same input path, just not in real time).
  // Each recorded run is then replayed the same way in a fresh page and must reach the exit
  // tick for tick. App mode (the WebView flag) because the web demo only allows cave 1.
  const ff = (page, done, maxTicks) => page.evaluate(({ done, maxTicks }) => {
    const c = window.__caves, isDone = new Function("c", `return (${done})(c)`);
    c.hold = true;
    for (let i = 0; i < maxTicks; i++) { c.step(c.TICK); if (isDone(c)) return i + 1; }
    return -1;
  }, { done: done.toString(), maxTicks });
  const runs = {};
  // CAVES=5,6 plays only those (a local shortcut); CI plays them all.
  const { LEVELS } = await import(pathToFileURL(path.join(ROOT, "public/viewer/caves-levels.js")).href);
  const only = (process.env.CAVES || "").split(",").map(Number).filter(Boolean);
  for (let cave = 1; cave <= LEVELS.length; cave++) {
    if (only.length && !only.includes(cave)) continue;
    // Up to four tries, the autopilot's timing shifted each time (autophase): the check is that the cave
    // can be cleared and its run replays, not that one autopilot run wins every fight (v13, 2026-12-04).
    let cleared = false, line = "";
    for (let k = 0; k < 4 && !cleared; k++) {
      const run = await open(`/viewer/caves.html?debug=1&auto&n=8982&cave=${cave}&autophase=${k * 97}`, true);
      await until(run.page, () => !!window.__caves, 15000);
      await run.page.waitForTimeout(800);
      const ticks = await ff(run.page, (c) => ["clear", "won", "dead"].includes(c.state), 60 * 60 * 15);
      const end = await run.page.evaluate(() => ({ st: window.__caves.state, kills: window.__caves.player.kills, hp: window.__caves.player.hp, lv: window.__caves.level }));
      cleared = ticks > 0 && end.st !== "dead" && end.lv === cave - 1;
      line += `${line ? "; " : ""}${cleared ? "cleared" : end.st === "dead" ? "died" : "stuck"} (${Math.round(Math.abs(ticks) / 60)} s, ${end.kills} kills, ${end.hp} hp)`;
      if (cleared) runs[cave] = await run.page.evaluate(() => window.__caves.lastRun);
      errors.push(...run.errors);
      await run.page.close();
    }
    (cleared ? ok : fail)(`caves: autopilot ${cleared ? "cleared" : "never cleared"} cave ${cave}: ${line}`);
  }
  if (errors.length) fail("caves errors: " + errors.slice(0, 3).join(" | ")); else ok("caves: no page errors while playing");

  for (const [cave, rec] of Object.entries(runs)) {
    const r2 = await open("/viewer/caves.html?debug=1&n=8982&toon=0", true);
    await until(r2.page, () => !!window.__caves, 15000);
    await r2.page.waitForTimeout(800);
    if (!rec || !(await r2.page.evaluate((rec) => window.__caves.playReplay(rec), rec))) { fail(`caves: cave ${cave} replay refused`); await r2.page.close(); continue; }
    await ff(r2.page, (c) => !c.replay, 60 * 60 * 15);
    const s = await r2.page.evaluate(() => ({ msg: document.getElementById("msg")?.textContent || "", on: !!window.__caves.replay }));
    const same = !s.on && /SAME RUN/.test(s.msg);
    (same ? ok : fail)(`caves: cave ${cave} replay ${same ? "reaches the exit tick for tick" : /Out of sync/.test(s.msg) ? "drifted" : "did not reach the exit"}`);
    if (r2.errors.length) fail(`caves: cave ${cave} replay errors: ` + r2.errors.slice(0, 2).join(" | "));
    await r2.page.close();
  }
  {
    const r2 = await open("/viewer/caves.html?debug=1&n=8982&toon=0");
    await until(r2.page, () => !!window.__caves, 15000);
    // Each weapon type draws and fires once.
    const types = await r2.page.evaluate(async () => {
      const m = await import("/viewer/caves-weapons.js"); const seen = {};
      for (let n = 1; n <= 9999; n++) { const w = m.weaponFor(n); if (!seen[w.held.t]) seen[w.held.t] = n; }
      return seen;
    }).catch(() => null);
    if (r2.errors.length) fail("caves errors: " + r2.errors.slice(0, 3).join(" | "));
    await r2.page.close();
    for (const [t, n] of Object.entries(types || {})) {
      const w = await open(`/viewer/caves.html?debug=1&n=${n}&toon=0`);
      await until(w.page, () => !!window.__caves, 15000);
      await w.page.waitForTimeout(800);
      // Stepped directly with the frame loop held (as the cave clears are): Space starts the cave,
      // then 1.5 s of game time with fire held. A slow or throttled runner can't skip it.
      const r = await w.page.evaluate(() => {
        const c = window.__caves; c.hold = true;
        for (let i = 0; i < 120 && c.state !== "play"; i++) { c.keys.add("Space"); c.step(c.TICK); }
        c.keys.clear();
        const a0 = c.player.ammo;
        for (let i = 0; i < 90; i++) { c.keys.add("Space"); c.step(c.TICK); }
        c.keys.delete("Space");
        return { a0, a1: c.player.ammo, st: c.state, paused: c.paused };
      });
      (!w.errors.length && r.a1 < r.a0 ? ok : fail)(`caves: ${t} (#${n}) fires${w.errors.length ? ": " + w.errors[0] : ""} (ammo ${r.a0} → ${r.a1}, ${r.st}${r.paused ? ", paused" : ""})`);
      await w.page.close();
    }
  }
}

// ── MonkeKart ──
{
  const { page, errors } = await open("/viewer/racer.html?debug=1&auto&n=1234&q=low");
  if (!(await until(page, () => window.__rc?.state === "race", 25000))) fail(`kart: never reached the race (${await page.evaluate(() => window.__rc?.state)})`);
  // Software GL runs three.js at ~1–4 fps on GitHub's runners (0.9 twice in the last week of 2026
  // with every racing check below passing). Best of up to 3 looks; the floor only catches a hang.
  let rate = 0;
  for (let i = 0; i < 3 && rate < 1; i++) rate = Math.max(rate, await fps(page, 3000));
  (rate >= 0.5 ? ok : fail)(`kart: ${rate.toFixed(1)} fps (floor 0.5, software GL)`);
  // Sampled every half second: forward steps add up; crossing the line wraps the index back to 0.
  let moved = 0, prev = await page.evaluate(() => window.__rc.run.idx);
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(500);
    const idx = await page.evaluate(() => window.__rc.run.idx);
    const d = idx - prev; moved += d >= 0 ? d : d < -20 ? idx : 0; prev = idx;
  }
  (moved > 20 ? ok : fail)(`kart: autopilot moved ${moved} track points in 12 s`);
  // Rival karts (2026-11-27): four on the grid, racing (past the line and lapping), drawn with a monke each.
  const rv = await page.evaluate(() => ({ n: window.__rc.rivals?.length ?? 0, prog: (window.__rc.rivals || []).map((v) => v.run.lap * v.run.T.N + v.run.idx), drawn: window.__rc.scene.children.filter((o) => o.isGroup && o.visible && o.children.some((c) => c.isSprite)).length }));
  (rv.n === 4 && rv.prog.every((p) => p > 20) && rv.drawn >= 1 ? ok : fail)(`kart: ${rv.n} rival karts racing (progress ${rv.prog.join(", ")}; ${rv.drawn} drawn near the camera)`);
  // Roadside scenery (2026-12-29): a bridge flag that spread round the whole lap once hid all of it.
  const pc = await page.evaluate(() => ({ gates: window.__rc.propCount.gates, crates: window.__rc.propCount.crates }));
  (pc.gates >= 3 && pc.crates >= 10 ? ok : fail)(`kart: ${pc.gates} jungle gates and ${pc.crates} crates on the demo track`);
  if (errors.length) fail("kart errors: " + errors.slice(0, 3).join(" | ")); else ok("kart: no page errors");
  await page.close();
}

// MonkeKart results screen, as a holder in the app: medal, laps and the board with your row.
{
  const { page, errors } = await open("/viewer/racer.html?debug=1&n=8982", true);
  await until(page, () => !!window.__rc?.par, 30000);
  const top = Array.from({ length: 10 }, (_, i) => ({ name: `Racer ${i + 1}`, n: 1000 + i, t: 90000 + i * 2000 }));
  await page.evaluate((top) => { const p = window.__rc.par; window.__rc.fakeFinish(Math.round(p * 1.05), [30000, 29000, 31000], { top, rank: 4, best: 96000, improved: true, paid: 20 }); }, top);
  // the cartoon karts draw at ~2 fps on CI's software GL: wait for the board, don't guess a time
  await until(page, () => document.querySelectorAll("#lbrows .lbrow").length === 10, 20000);
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({
    medal: document.querySelector(".res .medal")?.className, rows: document.querySelectorAll("#lbrows .lbrow").length,
    me: document.querySelector("#lbrows .lbrow.me .rk")?.textContent, earn: document.getElementById("earn")?.textContent, share: !!document.querySelector("[data-act=share]"),
  }));
  (r.medal === "medal s" && r.rows === 10 && r.me === "4" && /20/.test(r.earn || "") && r.share ? ok : fail)(`kart: results screen (${r.medal}, ${r.rows} board rows, you #${r.me}, earn "${r.earn}", share ${r.share})`);
  if (errors.length) fail("kart results errors: " + errors.slice(0, 3).join(" | "));
  await page.close();
}

// ── Monke KO ──
// Box helpers: the recogniser's recent actions as short strings ("punch:jab:L", "dodge:L*" = cancels its punch).
const boxActs = (page) => page.evaluate(() => window.__box.input.map((a) => a.a + (a.k ? ":" + a.k : "") + (a.side ? ":" + a.side : "") + (a.cancel != null ? "*" : "") + (a.on != null ? (a.on ? "+" : "-") : "")));
{
  // the pixel game (?view=2d): its sprite likeness check reads the 2D boxer
  const { page, errors } = await open("/viewer/box.html?view=2d&debug=1&auto&n=1234");
  if (!(await until(page, () => window.__box?.state === "fight", 15000))) fail(`box: never reached the fight (${await page.evaluate(() => window.__box?.state)})`);
  const rate = await fps(page, 3000);
  (rate >= 30 ? ok : fail)(`box: ${rate.toFixed(1)} fps (floor 30)`);
  // Likeness: the back-of-head boxer on screen uses this monke's own fur (stand-in only if arweave is unreachable).
  if (await until(page, () => window.__box.monkeLoaded, 15000)) {
    // Sampled with the fight held on a frame where the boxer stands still (not dodging, ducking or hit).
    const l = await page.evaluate(() => {
      const b = window.__box; b.hold = true;
      for (let i = 0; i < 600 && !(b.fight.phase === "fight" && b.fight.me.act === "idle" && b.fight.me.t > 4 && !b.fight.me.tired); i++) b.step(1);
      const out = { looks: b.looks(), drawn: b.drawnPlayerColours() };
      b.hold = false;
      return out;
    });
    (l.drawn.includes(l.looks.fur) && l.looks.back.includes(l.looks.fur) ? ok : fail)(`box: boxer drawn from Monke #1234's own colours (fur ${l.looks.fur}, shirt ${l.looks.cloth})`);
  } else console.log("skip box: likeness (monke art didn't load from arweave)");
  // The autopilot's whole fight, fast-forwarded, must win; its input log must replay to the same state.
  const r = await page.evaluate(() => {
    const b = window.__box; b.hold = true;
    for (let i = 0; i < 60 * 60 * 6 && b.fight.phase !== "done"; i++) b.step(1);
    return { res: b.fight.result, hash: b.hash(), again: b.replayHash(b.fight.log), inputs: b.fight.log.length };
  });
  (r.res?.win ? ok : fail)(`box: autopilot beats Rookie Rugrat (${r.res?.how ?? "no result"}, ${Math.round((r.res?.ticks ?? 0) / 60)} s)`);
  (r.hash === r.again ? ok : fail)(`box: fight replays tick for tick from its ${r.inputs} inputs`);
  // A win shows the DEPLOYED banner first (1.7 s), then the card.
  await until(page, () => !document.getElementById("msg").hidden && /FIGHT AGAIN/.test(document.getElementById("msg").textContent), 5000);
  const end = await page.evaluate(() => ({ st: window.__box.state, card: !document.getElementById("msg").hidden && /FIGHT AGAIN/.test(document.getElementById("msg").textContent) }));
  (end.st === "done" && end.card ? ok : fail)(`box: end card shown (${end.st})`);
  if (errors.length) fail("box errors: " + errors.slice(0, 3).join(" | ")); else ok("box: no page errors");
  await page.close();
}
// Monke KO's default view, cartoon 3D (2026-12-17): three.js + box3d.js load on demand and draw the
// same fight; the HUD and cards show cartoon portraits.
{
  const { page, errors } = await open("/viewer/box.html?debug=1&auto&n=1234");
  if (!(await until(page, () => window.__box?.state === "fight", 15000))) fail("box 3d: never reached the fight");
  (await until(page, () => window.__box.view3d, 30000) ? ok : fail)("box 3d: cartoon ring loaded (on-demand bundle)");
  const rate = await fps(page, 3000);
  (rate >= 3 ? ok : fail)(`box 3d: ${rate.toFixed(1)} fps (floor 3, software GL)`);
  // cartoon head shots are ~10 KB; the pixel stand-ins under 1 KB
  (await until(page, () => document.getElementById("foepic").src.length > 4000, 30000) ? ok : fail)("box 3d: cartoon portrait in the HUD");
  const how = await page.evaluate(() => { const b = window.__box; b.hold = true; for (let i = 0; i < 60 * 60 * 6 && b.fight.phase !== "done"; i++) b.step(1); b.hold = false; return `${b.fight.phase} ${b.fight.result?.how ?? ""}`; });
  // the end card follows a banner timed in drawn frames, slow on software GL
  (await until(page, () => !document.getElementById("msg").hidden && /FIGHT AGAIN/.test(document.getElementById("msg").textContent), 20000) ? ok : fail)(`box 3d: end card shown (${how}, ${await page.evaluate(() => window.__box.state)})`);
  if (errors.length) fail("box 3d errors: " + errors.slice(0, 3).join(" | ")); else ok("box 3d: no page errors");
  await page.close();
}
// Real touches (Chrome DevTools touch events) in both orientations: taps punch on touch-down, swipes are
// recognised before the finger lifts, a slow swipe still dodges, two fingers block.
for (const [label, vp] of [["portrait", { width: 412, height: 915 }], ["landscape", { width: 915, height: 412 }]]) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.addInitScript(() => { localStorage.setItem("om:landscape:ask", "0"); localStorage.setItem("om:box:fights", "9"); });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + "/viewer/box.html?view=2d&debug=1&n=1234", { waitUntil: "domcontentloaded" }); // input is the same in 3D; 2D keeps the latency test about input
  await until(page, () => !!window.__box, 15000);
  await page.evaluate(() => { window.__box.start(); window.__box.hold = true; });
  const L = await page.evaluate(() => window.__box.layout);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i })) });
  const tail = async (k) => (await boxActs(page)).slice(-k);
  const jabY = L.h - 70, hookY = L.split - 50;
  const sameAs = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  await touch("touchStart", [[90, jabY]]);
  const onDown = await tail(1);
  await touch("touchEnd", []);
  (sameAs(onDown, ["punch:jab:L"]) ? ok : fail)(`box ${label}: tap lower-left → left jab at touch-down (${onDown})`);
  await touch("touchStart", [[L.w - 90, hookY]]); await touch("touchEnd", []);
  (sameAs(await tail(1), ["punch:hook:R"]) ? ok : fail)(`box ${label}: tap upper-right → right hook (${await tail(1)})`);
  await page.waitForTimeout(80);
  await touch("touchStart", [[L.w - 90, jabY]]);
  for (let i = 1; i <= 3; i++) { await touch("touchMove", [[L.w - 90 - 12 * i, jabY]]); }
  const beforeLift = await tail(2);
  await touch("touchEnd", []);
  (sameAs(beforeLift, ["punch:jab:R", "dodge:L*"]) ? ok : fail)(`box ${label}: swipe left → dodge before lift, jab taken back (${beforeLift})`);
  await page.waitForTimeout(80);
  const t0 = Date.now();
  await touch("touchStart", [[90, jabY - 40]]);
  await page.waitForTimeout(150);
  for (let i = 1; i <= 2; i++) await touch("touchMove", [[90, jabY - 40 + 18 * i]]);
  const took = Date.now() - t0;
  await touch("touchEnd", []);
  // The jab is already out after the rest, so the duck follows it (it only takes a punch back while it winds up).
  // A swipe must start within 350 ms of touch-down; a software-rendered runner can space CDP moves a frame
  // (40–80 ms) apart, so when the moves themselves arrive past that window this is a skip, not a failure.
  const slow = await tail(2);
  if (took > 330 && !(/^duck/.test(slow[1] || ""))) console.log(`skip box ${label}: slow swipe moves took ${took} ms on this runner`);
  else (slow[0] === "punch:jab:L" && /^duck\*?$/.test(slow[1]) ? ok : fail)(`box ${label}: slow swipe down (150 ms rest) → duck, not a second punch (${slow}, ${took} ms)`);
  await page.waitForTimeout(80);
  await touch("touchStart", [[90, jabY], [L.w - 90, jabY]]);
  const blk = await tail(1);
  await touch("touchEnd", []);
  (sameAs(blk, ["block*+"]) && sameAs(await tail(1), ["block-"]) ? ok : fail)(`box ${label}: two fingers → block, lift → release (${blk}, ${await tail(1)})`);
  await page.waitForTimeout(80);
  await touch("touchStart", [[90, jabY]]); await touch("touchMove", [[96, jabY + 4]]); await touch("touchMove", [[100, jabY + 4]]); await touch("touchEnd", []);
  (sameAs(await tail(1), ["punch:jab:L"]) ? ok : fail)(`box ${label}: 10 px drag → just the tap (${await tail(1)})`);
  // Latency smoke test: running fight, three taps, touch → drawn frame.
  await page.evaluate(() => { window.__box.hold = false; window.__box.clearLatency(); });
  for (let i = 0; i < 3; i++) { await touch("touchStart", [[90, jabY]]); await touch("touchEnd", []); await page.waitForTimeout(250); }
  const lat = await page.evaluate(() => window.__box.latency);
  const med = lat.length ? [...lat].sort((a, b) => a - b)[Math.floor(lat.length / 2)] : null;
  (med != null && med < 100 ? ok : fail)(`box ${label}: touch → drawn frame median ${med?.toFixed(1)} ms (${lat.length} samples, smoke limit 100)`);
  const fit = await page.evaluate(() => { const ins = (el) => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.width > 0; }; return { canvas: ins(document.getElementById("view")), hud: ins(document.getElementById("hud")), land: window.__box.layout.land }; });
  (fit.canvas && fit.hud && fit.land === (label === "landscape") ? ok : fail)(`box ${label}: ring and HUD on screen (${JSON.stringify(fit)})`);
  if (errors.length) fail(`box ${label} errors: ` + errors.slice(0, 3).join(" | "));
  await ctx.close();
}

await browser.close();
server.close();
fs.rmSync(OUT, { recursive: true, force: true });
console.log(failures.length ? `\n${failures.length} play-test failure(s)` : "\nall game play-tests passed");
process.exit(failures.length ? 1 : 0);
