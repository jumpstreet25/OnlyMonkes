#!/usr/bin/env node
// MonkeCaves difficulty report + touch player (2026-12-04, owner: "can we autopilot the game with
// mobile, using touches and creating a plan?").
//
//   node scripts/web/caves-touch-bot.mjs [--ff] [--touch] [--caves 1,7] [--secs 420]
//   (CHROMIUM=/path/to/chrome to pick a browser; default: both passes, every cave)
//
// --ff     The play-test autopilot (caves-auto.js) clears each cave fast-forwarded and we count
//          what it cost: damage taken, lowest health, health picked up, deaths, time. Deterministic
//          and quick: the before/after number for any balance change.
// --touch  A phone (412×915, touch, coarse pointer) plays each cave in real time through the real
//          controls: the autopilot only makes the plan (where to walk, where to aim, when to shoot)
//          and this script turns it into touches on the screen, a left thumb on the floating stick
//          and a right thumb dragging on the turn zone or holding FIRE, sent as real touch events
//          (Chrome DevTools Input.dispatchTouchEvent). Catches what fast-forward can't: controls
//          that don't respond, a cave a thumb can't keep up with. Screenshot at every death.
//
// Serves public/ unbuilt, so the plan reads the very same game state the page runs on.
import { createRequire } from "node:module";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const PUB = path.join(ROOT, "public");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; };
const has = (k) => process.argv.includes(k);
const FF = has("--ff") || !has("--touch"), TOUCH = has("--touch") || !has("--ff");
const SECS = +arg("--secs", 420), SAMPLES = Math.max(1, +arg("--samples", 1));
const OUTDIR = arg("--out", fs.mkdtempSync(path.join(os.tmpdir(), "caves-bot-")));
const { LEVELS } = await import(pathToFileURL(path.join(PUB, "viewer/caves-levels.js")).href);
const CAVES = arg("--caves", "") ? arg("--caves").split(",").map(Number) : LEVELS.map((_, i) => i + 1);

const MIME = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".gif": "image/gif", ".json": "application/json", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp" };
const server = http.createServer((req, res) => {
  let p = path.join(PUB, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!fs.existsSync(p) && fs.existsSync(p + ".html")) p += ".html";
  if (!p.startsWith(PUB) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" }).end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required"] });

async function open(url, phone) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 412, height: 915 } });
  const page = await ctx.newPage();
  // The phone app's WebView flag: the web demo only opens cave 1.
  await page.addInitScript(() => { window.ReactNativeWebView = { postMessage() {} }; window.__ONLYMONKES_APP = 1; });
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + url);
  await page.waitForFunction(() => window.__caves, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  return { ctx, page, errors };
}
const pad = (s, n) => String(s).padEnd(n);
const row = (r) => `${pad(r.cave, 3)}${pad(r.name, 22)}${pad(r.result, 8)}${pad(r.time, 8)}${pad(r.damage, 8)}${pad(r.lowHp, 7)}${pad(r.heals, 7)}${pad(r.deaths, 7)}${r.kills}`;
const head = `${pad("#", 3)}${pad("cave", 22)}${pad("result", 8)}${pad("time", 8)}${pad("damage", 8)}${pad("lowHp", 7)}${pad("heals", 7)}${pad("deaths", 7)}kills`;
const report = { ff: [], touch: [] };

// ── Fast-forward: what the autopilot pays per cave. Damage = every drop in health, summed. ──
if (FF) {
  console.log("\nFAST-FORWARD (autopilot, fresh loadout per cave)\n" + head);
  for (const cave of CAVES) for (let sample = 0; sample < SAMPLES; sample++) {
    const { ctx, page } = await open(`/viewer/caves.html?debug=1&auto&n=8982&cave=${cave}&autophase=${sample * 97}`, false);
    for (let k = 0; k < 8 && (await page.evaluate(() => window.__caves.state)) !== "play"; k++) { await page.keyboard.press("Space"); await page.waitForTimeout(600); }
    const r = await page.evaluate((maxTicks) => {
      const c = window.__caves; c.hold = true;
      let last = c.player.hp, damage = 0, heals = 0, low = last, deaths = 0, ticks = 0;
      for (; ticks < maxTicks; ticks++) {
        c.step(c.TICK);
        const hp = c.player.hp;
        if (hp < last) damage += last - hp; else if (hp > last) heals += hp - last;
        low = Math.min(low, hp); last = hp;
        if (c.state === "dead") { deaths++; break; }
        if (c.state !== "play") break;
      }
      return { state: c.state, ticks, damage, heals, low, deaths, kills: c.player.kills, foes: c.totals.foes };
    }, 60 * 60 * 15);
    const out = { cave, name: LEVELS[cave - 1].name, result: r.deaths ? "DIED" : r.state === "play" ? "STUCK" : "clear", time: `${Math.round(r.ticks / 60)}s`, damage: r.damage, lowHp: Math.max(0, r.low), heals: r.heals, deaths: r.deaths, kills: `${r.kills}` };
    report.ff.push(out); if (SAMPLES === 1) console.log(row(out));
    if (sample === SAMPLES - 1 && SAMPLES > 1) {
      const rs = report.ff.filter((x) => x.cave === cave), avg = (k) => Math.round(rs.reduce((a, x) => a + x[k], 0) / rs.length);
      console.log(row({ cave, name: LEVELS[cave - 1].name, result: `${rs.filter((x) => x.result === "clear").length}/${rs.length}`, time: "", damage: avg("damage"), lowHp: avg("lowHp"), heals: avg("heals"), deaths: rs.reduce((a, x) => a + x.deaths, 0), kills: "" }));
    }
    await ctx.close();
  }
}

// ── Touch: the plan from the autopilot, played with two thumbs on the real controls. ──
const STICK_DEAD = 0.14, TURN_BASE = 0.0052, TURN_ACCEL = 1.4, TURN_MAXK = 2.4; // = caves.js
const turnK = (pxPerMs) => Math.min(TURN_MAXK, 1 + Math.max(0, pxPerMs - 0.25) * TURN_ACCEL);
async function touchRun(cave) {
  const { ctx, page, errors } = await open(`/viewer/caves.html?debug=1&n=8982`, true);
  const cdp = await ctx.newCDPSession(page);
  await page.evaluate(async (i) => {
    const { makeAutopilot } = await import("/viewer/caves-auto.js");
    window.__plan = makeAutopilot();
    window.__caves.goto(i);
  }, cave - 1);
  const ui = await page.evaluate(() => {
    const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height }; };
    return { fire: r("fire"), turn: r("turn"), R: document.getElementById("pad").offsetWidth / 2, W: innerWidth, H: innerHeight, touch: matchMedia("(pointer: coarse)").matches };
  });
  if (!ui.touch) throw new Error("page did not get a touch screen");
  // Two fingers: id 1 = left thumb (stick), id 2 = right thumb (turn drag or FIRE).
  const STICK_HOME = { x: ui.W * 0.24, y: ui.H * 0.72 }, TURN_HOME = { x: ui.W * 0.72, y: ui.H * 0.45 };
  let stick = null, right = null, rightMode = null, lastMoveAt = Date.now();
  const points = () => [stick, right].filter(Boolean).map((p) => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 }));
  // touchStart / touchMove list every finger down; touchEnd lists only the finger lifting (leaving a
  // finger out of a touchMove does NOT lift it, and pressing it again then jumps it back).
  const send = (type) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points() });
  const down = async (finger) => { if (finger === "stick") stick = { id: 1, ...STICK_HOME }; await send("touchStart"); };
  const up = async (which) => {
    const f = which === "stick" ? stick : right;
    if (which === "stick") stick = null; else { right = null; rightMode = null; }
    if (f) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [{ x: f.x, y: f.y, id: f.id }] });
  };
  const t0 = Date.now(), hpLog = [];
  let last = null, lastPlanAt = Date.now(), damage = 0, heals = 0, low = 100, deaths = 0, shots = 0;
  const deathsAt = [];
  while (Date.now() - t0 < SECS * 1000) {
    const now = Date.now(), dt = Math.min(0.1, (now - lastPlanAt) / 1000); lastPlanAt = now;
    const s = await page.evaluate((dt) => {
      const c = window.__caves, p = c.player;
      const a = c.state === "play" && !c.paused ? window.__plan(dt) : null;
      return { a, state: c.state, hp: p.hp, x: p.x, y: p.y, kills: p.kills, level: c.level };
    }, dt);
    if (last !== null) { if (s.hp < last) damage += last - s.hp; else if (s.hp > last) heals += s.hp - last; }
    last = s.hp; low = Math.min(low, s.hp);
    if (s.state === "dead") {
      deaths++; deathsAt.push([+s.x.toFixed(1), +s.y.toFixed(1)]);
      const shot = path.join(OUTDIR, `cave${cave}-death${deaths}.png`);
      await page.screenshot({ path: shot });
      if (stick) await up("stick"); if (right) await up("right");
      if (deaths >= 3) break;
      // "Tap FIRE to try again"
      right = { id: 2, x: ui.fire.x, y: ui.fire.y }; await send("touchStart"); await page.waitForTimeout(120); await up("right");
      await page.waitForTimeout(900); last = null; continue;
    }
    if (s.state !== "play" || !s.a) { if (s.state !== "play" && s.level !== cave - 1) break; if (["clear", "won"].includes(s.state) || (s.state !== "play" && s.state !== "dead" && s.level === cave - 1 && Date.now() - t0 > 3000)) break; await page.waitForTimeout(50); continue; }
    const a = s.a;
    // Left thumb: the stick, pushed to the planned move (past the dead zone).
    const vx = a.side, vy = -a.fwd, m = Math.min(1, Math.hypot(vx, vy));
    if (m > 0.05) {
      if (!stick) await down("stick");
      const n = (STICK_DEAD + m * (1 - STICK_DEAD)) * ui.R, k = n / Math.hypot(vx, vy);
      stick.x = STICK_HOME.x + vx * k; stick.y = STICK_HOME.y + vy * k;
    } else if (stick) await up("stick");
    // Right thumb: hold FIRE to shoot (and drag on it to aim), else drag on the turn zone.
    const want = a.fire ? "fire" : Math.abs(a.turn) > 0.002 ? "turn" : null;
    if (want !== rightMode) {
      if (right) await up("right");
      if (want) { const h = want === "fire" ? ui.fire : TURN_HOME; right = { id: 2, x: h.x, y: h.y }; rightMode = want; await send("touchStart"); lastMoveAt = Date.now(); if (want === "fire") shots++; }
    }
    if (right && Math.abs(a.turn) > 0.002) {
      // Pixels that give this turn on caves.js's drag curve (speed-dependent), for the time since the last move.
      const ms = Math.max(4, Date.now() - lastMoveAt);
      let dx = a.turn / TURN_BASE;
      for (let i = 0; i < 4; i++) dx = a.turn / (TURN_BASE * turnK(Math.abs(dx) / ms));
      right.x += dx;
      // Out of room: lift and put the thumb back down (FIRE: press again).
      if (right.x < ui.W * 0.52 || right.x > ui.W - 4) { const mode = rightMode; await up("right"); const h = mode === "fire" ? ui.fire : TURN_HOME; right = { id: 2, x: h.x, y: h.y }; rightMode = mode; await send("touchStart"); }
    }
    if (stick || right) { await send("touchMove"); lastMoveAt = Date.now(); }
    hpLog.push(s.hp);
    if (process.env.BOT_DEBUG && hpLog.length % 3 === 0 && Date.now() - t0 > 3500 && Date.now() - t0 < 8000) console.log(JSON.stringify({ t: Date.now() - t0, a: { f: +a.fwd.toFixed(2), s: +a.side.toFixed(2), t: +a.turn.toFixed(3), fire: a.fire }, hp: s.hp, x: +s.x.toFixed(2), y: +s.y.toFixed(2), in: await page.evaluate(() => { const c = window.__caves; return { mx: +c.touch.mx.toFixed(2), my: +c.touch.my.toFixed(2), fire: c.touch.fire, face: +Math.atan2(c.player.dy, c.player.dx).toFixed(2), info: window.__plan.info }; }), stick, right, rightMode }));
    await page.waitForTimeout(16);
  }
  const end = await page.evaluate(() => ({ state: window.__caves.state, kills: window.__caves.player.kills, level: window.__caves.level }));
  const cleared = end.level !== cave - 1 || ["clear", "won"].includes(end.state);
  if (!cleared) await page.screenshot({ path: path.join(OUTDIR, `cave${cave}-end.png`) });
  await ctx.close();
  return { cave, name: LEVELS[cave - 1].name, result: cleared ? "clear" : deaths >= 3 ? "DIED" : "TIMEOUT", time: `${Math.round((Date.now() - t0) / 1000)}s`, damage, lowHp: Math.max(0, low), heals, deaths, kills: `${end.kills}`, deathsAt, errors: errors.slice(0, 3) };
}
if (TOUCH) {
  console.log(`\nTOUCH (real time, phone 412×915, two thumbs; screenshots in ${OUTDIR})\n` + head);
  for (const cave of CAVES) {
    const r = await touchRun(cave).catch((e) => ({ cave, name: LEVELS[cave - 1].name, result: "ERROR", time: "-", damage: "-", lowHp: "-", heals: "-", deaths: "-", kills: String(e.message).slice(0, 60) }));
    report.touch.push(r); console.log(row(r) + (r.deathsAt?.length ? `  died at ${JSON.stringify(r.deathsAt)}` : "") + (r.errors?.length ? `  errors: ${r.errors.join(" | ")}` : ""));
  }
}
fs.writeFileSync(path.join(OUTDIR, "report.json"), JSON.stringify(report, null, 1));
console.log(`\nreport: ${path.join(OUTDIR, "report.json")}`);
await browser.close(); server.close();
