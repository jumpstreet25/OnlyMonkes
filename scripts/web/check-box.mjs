#!/usr/bin/env node
// Monke KO checks without a browser (2026-12-12):
//  1. Touch controls (box-input.js) on recorded pointer sequences: taps punch on touch-down,
//     swipes defend (and take back a punch that's still winding up), delay swipers, two-finger
//     block, flicks, thresholds in CSS px, the banana button.
//  2. Rules (box-sim.js): cancel into a dodge, avoid rules per attack, the autopilot beats the
//     first opponent, standing still loses, and every fight replays tick for tick from its log.
//  3. Likeness (box-looks.js): the back view is built from the monke's own colours.
//
//   node scripts/web/check-box.mjs
import path from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const load = (f) => import(pathToFileURL(path.join(ROOT, "public/viewer", f)).href);
const { createRecognizer } = await load("box-input.js");
const sim = await load("box-sim.js");
const { looksFromGrid, palette, hex } = await load("box-looks.js");

let bad = 0;
const check = (ok, what) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) bad++; };
const acts = (r) => r.drain().map((a) => a.a + (a.k ? ":" + a.k : "") + (a.side ? ":" + a.side : "") + (a.cancel != null ? "*" : "") + (a.on != null ? (a.on ? "+" : "-") : ""));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function rec(opts) { const r = createRecognizer(opts); r.setLayout({ w: 412, h: 915, split: 600, power: null }); return r; }
// A finger: down at (x,y) at t, then moves [dx,dy,dt]..., then up.
function finger(r, id, x, y, t, moves = [], upAfter = 40) {
  r.down(id, x, y, t);
  let cx = x, cy = y, ct = t;
  for (const [dx, dy, dt] of moves) { cx += dx; cy += dy; ct += dt; r.move(id, cx, cy, ct); }
  r.up(id, cx, cy, ct + upAfter);
}

// ── 1. Controls ──
{
  let r = rec(); finger(r, 1, 100, 800, 0);
  check(same(acts(r), ["punch:jab:L"]), "tap lower-left → left jab, at touch-down");
  r = rec(); r.down(1, 300, 300, 0);
  check(same(acts(r), ["punch:hook:R"]), "tap upper-right → right hook, before lift");
  r = rec(); finger(r, 1, 300, 800, 0, [[-12, 1, 16], [-14, 2, 16]]);
  check(same(acts(r), ["punch:jab:R", "dodge:L*"]), "swipe left (26 px / 32 ms) → dodge left, cancelling the jab");
  r = rec(); finger(r, 1, 100, 800, 0, [[0, 0, 150], [2, 14, 20], [1, 14, 20]]);
  check(same(acts(r), ["punch:jab:L", "duck*"]), "delay swiper (rest 150 ms, then swipe down) → duck, cancelling the jab");
  r = rec(); finger(r, 1, 100, 800, 0, [[0, 0, 260], [-30, 0, 30]]);
  check(same(acts(r), ["punch:jab:L", "dodge:L"]), "late swipe (290 ms) → dodge without cancelling the punch");
  r = rec(); finger(r, 1, 100, 800, 0, [[0, 0, 300], [0, 0, 100], [-30, 0, 30]]);
  check(same(acts(r), ["punch:jab:L"]), "drift after 350 ms → no swipe");
  r = rec(); finger(r, 1, 100, 800, 0, [[6, 2, 30], [4, 1, 30]]);
  check(same(acts(r), ["punch:jab:L"]), "10 px drag and lift → just the tap");
  r = rec(); finger(r, 1, 100, 800, 0, [[14, 0, 20]]);
  check(same(acts(r), ["punch:jab:L", "dodge:R*"]), "fast flick (14 px in 20 ms) → dodge");
  r = rec(); r.down(1, 100, 800, 0); r.move(1, 120, 818, 40);
  check(same(acts(r), ["punch:jab:L"]), "diagonal 20×18 px → waits for more travel");
  r.move(1, 140, 830, 60);
  check(same(acts(r), ["dodge:R*"]), "…then the bigger axis wins at 1.5× the threshold");
  r = rec(); r.down(1, 100, 800, 0); r.up(1, 60, 802, 60);
  check(same(acts(r), ["punch:jab:L", "dodge:L*"]), "no pointermoves (WebView gaps): travel checked at lift");
  r = rec(); r.down(1, 100, 800, 0); r.down(2, 300, 800, 40);
  check(same(acts(r), ["punch:jab:L", "block*+"]), "two fingers within 80 ms → block, taking back the first punch");
  r.up(2, 300, 800, 400);
  check(same(acts(r), ["block-"]), "lifting a finger ends the block");
  r = rec(); r.down(1, 100, 800, 0); r.up(1, 100, 800, 60); r.down(2, 300, 800, 200);
  check(same(acts(r), ["punch:jab:L", "punch:jab:R"]), "two taps 200 ms apart → two punches");
  r = rec(); r.down(1, 100, 800, 0); r.down(2, 300, 800, 150);
  check(same(acts(r), ["punch:jab:L", "punch:jab:R"]), "second finger after 80 ms → a punch, not a block");
  r = rec(); r.down(1, 100, 800, 0); r.up(1, 100, 800, 20); r.down(2, 110, 800, 30);
  check(same(acts(r), ["punch:jab:L"]), "same side again within 50 ms → bounce dropped");
  r = rec(); r.setLayout({ power: { x: 206, y: 790, r: 40 } }); finger(r, 1, 210, 800, 0);
  check(same(acts(r), ["power"]), "tap the banana → uppercut, no jab");
  r = rec({ swipePx: 32 }); finger(r, 1, 100, 800, 0, [[-14, 0, 40], [-14, 0, 40]]);
  check(same(acts(r), ["punch:jab:L"]), "swipe distance Long (32 px): 28 px is not a swipe");
  r = rec({ swipePx: 16 }); finger(r, 1, 100, 800, 0, [[-9, 0, 40], [-9, 0, 40]]);
  check(same(acts(r), ["punch:jab:L", "dodge:L*"]), "swipe distance Short (16 px): 18 px is a swipe");
}

// ── 2. Rules ──
const run = (feed, maxTicks = 60 * 60 * 6) => {
  const f = sim.createFight({ seed: 1, foe: "rookie" });
  while (f.phase !== "done" && f.tick < maxTicks) { for (const a of feed(f)) sim.input(f, a); sim.step(f); }
  return f;
};
const toFight = (f) => { while (f.phase !== "fight") sim.step(f); };
{
  const f = sim.createFight({});
  toFight(f);
  sim.input(f, { a: "punch", k: "jab", side: "L", id: 7 }); sim.step(f); sim.step(f);
  sim.input(f, { a: "dodge", side: "R", cancel: 7 }); sim.step(f);
  check(f.me.act === "dodge" && f.me.side === "R", "a dodge cancels its own punch while it winds up");
  const g = sim.createFight({});
  toFight(g);
  sim.input(g, { a: "punch", k: "hook", side: "L", id: 9 });
  for (let i = 0; i < sim.PUNCH.hook.s + 1; i++) sim.step(g);
  sim.input(g, { a: "dodge", side: "R", cancel: 9 }); sim.step(g);
  check(g.me.act === "punch" && g.me.buf?.act.a === "dodge", "…but once the punch is out, the dodge waits in the buffer");
}
{
  // Avoid rules: jab any dodge/duck; hook duck or away; uppercut dodge only.
  const cases = [["jab", "L", { a: "dodge", side: "R" }, true], ["jab", "L", { a: "duck" }, true], ["hook", "L", { a: "dodge", side: "R" }, true],
    ["hook", "L", { a: "dodge", side: "L" }, false], ["hook", "R", { a: "duck" }, true], ["upper", "L", { a: "duck" }, false], ["upper", "L", { a: "dodge", side: "L" }, true]];
  for (const [k, side, move, want] of cases) {
    const f = sim.createFight({});
    toFight(f);
    f.foe.act = "tell"; f.foe.t = 0; f.foe.atk = { k, side, tell: 20 };
    let got = null;
    for (let i = 0; i < 30 && got === null; i++) {
      if (f.foe.atk.tell - f.foe.t === 5) sim.input(f, move);
      sim.step(f);
      for (const e of f.events) { if (e.e === "avoid") got = true; if (e.e === "hit" && e.who === "me") got = false; }
    }
    check(got === want, `${k} from ${side}, ${move.a}${move.side ? " " + move.side : ""} → ${want ? "avoided" : "hit"}`);
  }
}
{
  const f = run((f) => sim.autopilot(f));
  check(f.result?.win === true, `autopilot beats Rookie Rugrat (${f.result?.how} in round ${f.result?.round}, ${Math.round((f.result?.ticks || 0) / 60)} s, ${f.result?.perfects} perfect dodges, ${f.result?.counters} counters)`);
  const again = sim.replay({ seed: 1, foe: "rookie", log: f.log });
  check(sim.fightHash(again) === sim.fightHash(f), `replay of the autopilot fight matches tick for tick (${f.log.length} inputs, hash ${sim.fightHash(f)})`);
  const idle = run(() => []);
  check(idle.result && !idle.result.win, `standing still loses (${idle.result?.how} in round ${idle.result?.round})`);
  // A messy player: random taps and swipes. It must replay exactly as well.
  let s = 99;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const kinds = [{ a: "punch", k: "jab", side: "L" }, { a: "punch", k: "hook", side: "R" }, { a: "dodge", side: "L" }, { a: "duck" }, { a: "block", on: true }, { a: "block", on: false }, { a: "power" }];
  let id = 0;
  const messy = run(() => (rnd() < 0.08 ? [{ ...kinds[Math.floor(rnd() * kinds.length)], id: ++id }] : []));
  const messy2 = sim.replay({ seed: 1, foe: "rookie", log: messy.log });
  check(sim.fightHash(messy2) === sim.fightHash(messy), `replay of a random-input fight matches (${messy.log.length} inputs, ${messy.result?.how ?? messy.phase})`);
  const blocker = run((f) => (f.phase === "fight" && f.me.act === "idle" ? [{ a: "block", on: true }] : []));
  check(blocker.result && !blocker.result.win, `only blocking doesn't win (uppercuts are unblockable): ${blocker.result?.how}`);
}

// ── 3. Likeness ──
{
  const bg = [34, 40, 40, 255], fur = [200, 60, 120, 255], skin = [240, 210, 174, 255], shirt = [20, 180, 90, 255], hat = [250, 220, 0, 255];
  const px = [], solid = [];
  for (let y = 0; y < 16; y++) {
    const row = [], srow = [];
    for (let x = 0; x < 16; x++) {
      let c = bg;
      if (y >= 3 && y <= 4 && x >= 5 && x <= 10) c = hat;
      if (y >= 5 && y <= 12 && x >= 4 && x <= 11) c = fur;
      if (y >= 7 && y <= 11 && x >= 6 && x <= 11) c = skin;
      if (y === 9 && (x === 7 || x === 10)) c = [0, 0, 0, 255];
      if (y >= 8 && y <= 9 && x === 4) c = skin;
      if (y >= 13 && x >= 3 && x <= 10) c = shirt;
      row.push(c); srow.push(c !== bg);
    }
    px.push(row); solid.push(srow);
  }
  const L = looksFromGrid(px, solid);
  check(hex(L.fur) === "#c83c78", `fur colour read from the art (${hex(L.fur)})`);
  check(hex(L.cloth) === "#14b45a", `shirt colour read from the art (${hex(L.cloth)})`);
  const pal = palette(L.back);
  check(pal.has("#c83c78") && pal.has("#fadc00"), "back of the head keeps fur and the hat");
  check(!pal.has("#000000"), "…and no eyes (the face is behind it)");
  const ears = L.back.map((r) => r.map((c) => (c && hex(c) === "#f0d2ae" ? 1 : 0)));
  check(ears.some((r) => r[4]) && ears.some((r) => r[11]), "ears on both sides");
}

console.log(bad ? `\n${bad} Monke KO check(s) failed` : "\nall Monke KO checks passed");
process.exit(bad ? 1 : 0);
