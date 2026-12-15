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

// ── 4. Pixel sprites (box-sprite.js): hard pixels, ordered ramps, outline around the silhouette ──
{
  const { createSprite, ramp, reach } = await load("box-sprite.js");
  const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const rampsOk = [[255, 210, 63], [210, 58, 58], [28, 30, 30], [103, 82, 90], [240, 240, 240]].every((c) => { const r = ramp(c); return lum(r[0]) < lum(r[1]) && lum(r[1]) < lum(r[2]) && lum(r[2]) < lum(r[3]); });
  check(rampsOk, "colour ramps run outline < shadow < base < light (near-black cloth lifted so it shades)");
  const sp = createSprite(32, 32);
  const fur = sp.material([103, 82, 90], true), red = sp.material([210, 58, 58], true);
  sp.part().taper(16, 8, 14, 10, 12, fur);
  sp.part().line(6, 6, 26, 24, 3, fur);
  sp.part().oval(20, 20, 4.4, 4, red);
  sp.part().art([[[250, 0, 0], null], [null, [0, 250, 0]]], 2, 2);
  const px = sp.render(new Uint8ClampedArray(32 * 32 * 4));
  let soft = 0, opaque = 0;
  for (let i = 3; i < px.length; i += 4) { if (px[i] !== 0 && px[i] !== 255) soft++; if (px[i] === 255) opaque++; }
  check(soft === 0 && opaque > 100, `every sprite pixel is fully on or off: no anti-aliasing (${opaque} drawn, ${soft} blended)`);
  check(px[(2 * 32 + 2) * 4] === 250 && px[(3 * 32 + 3) * 4 + 1] === 250, "head art pixels keep their exact colours");
  const at = (x, y) => [px[(y * 32 + x) * 4], px[(y * 32 + x) * 4 + 1], px[(y * 32 + x) * 4 + 2], px[(y * 32 + x) * 4 + 3]];
  const outl = ramp([210, 58, 58])[0];
  const edge = at(20, 24); // the row just under the glove oval
  check(edge[3] === 255 && lum(edge) <= lum(outl) + 1, "silhouette edge takes the darkest step of the part it touches");
  const white = sp.render(new Uint8ClampedArray(32 * 32 * 4), { white: true });
  check(white[(20 * 32 + 20) * 4] === 255 && white[(20 * 32 + 20) * 4 + 1] === 255, "hit flash turns the fighter white");
  const a = reach(0, 0, 100, 0, 7, 7, 1);
  check(Math.abs(Math.hypot(a.gx, a.gy) - 13.72) < 0.01 && Math.abs(Math.hypot(a.ex, a.ey) - 7) < 1e-6, "arms keep their length: an out-of-reach glove stops at the arm's end");
}

// ── 5. Fighters from traits (box-outfits.js, box-traits.js) and the opponent cast (box-cast.js) ──
{
  const { fighterLook, FUR_TONES, OUTFITS } = await load("box-outfits.js");
  const { traitsOf, CLOTHING, FUR } = await load("box-traits.js");
  const { CAST, headRows, portraitRows } = await load("box-cast.js");
  check(same(traitsOf(1), { fur: "Dark", clothing: "IP Deal" }) && traitsOf(8982) === null, "trait table: #1 is Dark / IP Deal, a Wave 2 1/1 has no traits");
  check(CLOTHING.every((c) => OUTFITS[c]) && FUR.filter((f) => f !== "Solana").every((f) => FUR_TONES[f]), "every Clothing trait has an outfit, every plain Fur trait its tones");
  // A synthetic PFP: fur head, pink hair, white tee with a green logo in the bottom rows.
  const fur = [83, 82, 103], pink = [233, 22, 113], white = [250, 250, 250], green = [0, 183, 76], skin = [239, 211, 172];
  const px = [], solid = [];
  for (let y = 0; y < 16; y++) { px.push([]); solid.push([]); for (let x = 0; x < 16; x++) {
    let c = null;
    if (y >= 4 && y < 6 && x >= 5 && x < 10) c = pink; else if (y >= 6 && y < 13 && x >= 3 && x < 12) c = x >= 7 && y >= 7 ? skin : fur;
    else if (y >= 13 && x >= 3 && x < 10) c = x === 8 && y === 15 ? green : white;
    px[y].push(c ? [...c, 255] : [30, 30, 30, 255]); solid[y].push(!!c);
  } }
  const looks = { fur, furDark: [66, 65, 82], skin };
  const dressed = fighterLook(1, px, solid, looks, { fur: "Dark", clothing: "IP Deal" });
  check(dressed.outfit.name === "IP Deal" && same(dressed.outfit.main, white) && same(dressed.outfit.accent, green), "outfit colours come from the clothes visible in the PFP (white tee, green logo)");
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  check(d(dressed.gloves, dressed.shorts) > 120 && d(dressed.gloves, fur) > 70, `gloves stand out from trunks and fur (shorts ${dressed.shorts}, gloves ${dressed.gloves})`);
  const naked = fighterLook(5, px, solid, looks, { fur: "Dark", clothing: "None" });
  check(naked.outfit.body === "fur" && same(naked.shorts, pink) && d(naked.gloves, naked.shorts) > 120, `naked monke still gets trunks (from its pink hair) and contrasting gloves (${naked.gloves})`);
  const wave2 = fighterLook(8982, px, solid, looks, null);
  check(wave2.outfit.name === "PFP" && same(wave2.outfit.main, white), "no traits (Wave 2 1/1): outfit read from the PFP alone");
  const c = CAST.rugrat, rows = headRows(c);
  check(rows.every((r) => r.length === 16) && rows.flat().every((v) => v === null || Array.isArray(v)) && portraitRows(c).length === 16, "Rookie Rugrat: 16-wide head art with every letter in its palette, 16×16 portrait");
}

// ── 5b. 32×32 opponent portraits (box-portraits.js): one per cast, full size, every letter in its palette ──
{
  const { CAST } = await load("box-cast.js");
  const { portraitLetters, portrait32, portraitPalette } = await load("box-portraits.js");
  for (const id of Object.keys(CAST)) {
    const L = portraitLetters(id), pal = portraitPalette(id), px = portrait32(id);
    const ok = L && L.length === 32 && L.every((r) => r.length === 32) && L.every((r) => [...r].every((ch) => ch === "." || pal[ch]));
    const filled = px ? px.flat().filter(Boolean).length : 0;
    check(ok && filled > 32 * 32 * 0.6, `${id}: 32×32 portrait, every letter in its palette (${filled} of 1024 cells filled)`);
  }
}

// ── 6. The circuit (M3): every opponent's pattern is valid, its mechanic works, the autopilot beats it ──
{
  const { FOES, ROSTER } = await load("box-foes.js");
  const { CAST } = await load("box-cast.js");
  const KINDS = ["jab", "hook", "upper", "rug"];
  for (const id of ROSTER) {
    const d = FOES[id], steps = [...d.pattern, ...d.phase2];
    const ok = steps.every((st) => st.wait > 0 || st.taunt > 0 || st.pump > 0 || st.dump > 0 ||
      ((KINDS.includes(st.atk) || KINDS.includes(st.feint)) && (st.side === "L" || st.side === "R") && st.tell >= 28));
    check(ok && CAST[d.cast] && d.name && d.blurb, `${d.name}: valid pattern (${steps.length} steps), art "${d.cast}", blurb`);
    const f = sim.createFight({ seed: 1, foe: id });
    while (f.phase !== "done" && f.tick < 60 * 60 * 6) { for (const a of sim.autopilot(f)) sim.input(f, a); sim.step(f); }
    check(f.result?.win === true, `autopilot beats ${d.name} (${f.result?.how} in round ${f.result?.round}, ${Math.round((f.result?.ticks || 0) / 60)} s)`);
  }
  const fresh = (foe) => { const f = sim.createFight({ seed: 1, foe }); toFight(f); return f; };
  const until = (f, pred, max = 200) => { for (let i = 0; i < max; i++) { sim.step(f); for (const e of f.events) if (pred(e)) return e; } return null; };
  // Feint: pulls back at 70%, never lands.
  { const f = fresh("paper"); f.foe.act = "tell"; f.foe.t = 0; f.foe.atk = { k: "jab", side: "L", tell: 40, feint: true };
    const e = until(f, (e) => e.e === "feint" || (e.e === "hit" && e.who === "me"), 60);
    check(e?.e === "feint" && !e.fooled && f.me.hp === 100, "Paper Hands' feint pulls back without landing");
    const g = fresh("paper"); g.foe.def = { ...g.foe.def, pattern: [{ atk: "jab", side: "R", tell: 46 }] }; g.foe.step = 0;
    g.foe.act = "tell"; g.foe.t = 0; g.foe.atk = { k: "jab", side: "L", tell: 40, feint: true };
    for (let i = 0; i < 24; i++) sim.step(g);
    sim.input(g, { a: "dodge", side: "L" });
    const e2 = until(g, (e) => e.e === "feint", 30); until(g, (e) => e.e === "tell", 10);
    check(e2?.fooled && g.foe.atk?.tell === 36, `dodging the fake → "fooled": his real 46-tick jab comes in ${g.foe.atk?.tell}`); }
  // Panic: a 3-punch combo opens him (open), instead of covering up.
  { const f = fresh("paper"); f.foe.act = "open"; f.foe.t = 0; f.foe.wait = 400;
    let panic = false;
    for (let i = 0; i < 200 && !panic; i++) { if (i % 4 === 0) sim.input(f, { a: "punch", k: "jab", side: i % 8 ? "L" : "R", id: 100 + i }); sim.step(f); for (const e of f.events) if (e.e === "panic") panic = true; }
    check(panic && f.foe.act === "open", "Paper Hands panics (opens up) after a 3-hit combo");
    const g = fresh("rookie"); g.foe.act = "open"; g.foe.t = 0; g.foe.wait = 400; let shell = false;
    for (let i = 0; i < 200 && !shell; i++) { if (i % 4 === 0) sim.input(g, { a: "punch", k: "jab", side: i % 8 ? "L" : "R", id: 100 + i }); sim.step(g); for (const e of g.events) if (e.e === "shell") shell = true; }
    check(shell, "…while Rookie Rugrat covers up after the same combo"); }
  // Rug pull: can't be blocked, can't be ducked, a dodge avoids it; a landed one takes all Banana Power.
  for (const [move, want] of [[{ a: "block", on: true }, false], [{ a: "duck" }, false], [{ a: "dodge", side: "L" }, true]]) {
    const f = fresh("rug"); f.me.power = 2; f.foe.act = "tell"; f.foe.t = 0; f.foe.atk = { k: "rug", side: "R", tell: 20 };
    let got = null, stole = 0;
    for (let i = 0; i < 30 && got === null; i++) { if (f.foe.atk.tell - f.foe.t === 5) sim.input(f, move); sim.step(f); for (const e of f.events) { if (e.e === "avoid") got = true; if (e.e === "hit" && e.who === "me") got = false; if (e.e === "steal") stole = e.n; } }
    check(got === want && (want || (stole === 2 && f.me.power === 0)), `rug pull vs ${move.a}${move.side ? " " + move.side : ""} → ${want ? "avoided" : "hit, all 🍌 stolen"}`);
  }
  // Gas Fee: a punch into his guard costs 2 stamina.
  { const f = fresh("gas"); f.foe.act = "guard"; f.foe.t = 0; f.foe.wait = 300; const st = f.me.st;
    sim.input(f, { a: "punch", k: "jab", side: "L", id: 1 }); until(f, (e) => e.e === "block" && e.who === "foe", 40);
    check(st - f.me.st === 2, `Gas Fee: punching his guard costs 2 stamina (was ${st}, now ${f.me.st})`); }
  // Pump & Dump: each pump makes the next punch 6 ticks faster (never under 28); the dump opens him and resets.
  { const f = fresh("pump"); f.foe.pumps = 3; f.foe.def = { ...f.foe.def, pattern: [{ atk: "jab", side: "L", tell: 46 }, { dump: 30 }] }; f.foe.step = 0; f.foe.act = "guard"; f.foe.t = 0; f.foe.wait = 1;
    sim.step(f); sim.step(f);
    const t1 = f.foe.atk?.tell;
    f.foe.pumps = 5; f.foe.step = 0; f.foe.act = "guard"; f.foe.t = 0; f.foe.wait = 1; sim.step(f); sim.step(f);
    const t2 = f.foe.atk?.tell;
    f.foe.act = "guard"; f.foe.t = 0; f.foe.wait = 1; f.foe.step = 1; sim.step(f); sim.step(f);
    check(t1 === 28 && t2 === 28 && f.foe.act === "open" && f.foe.pumps === 0, `pumped tells: 3 pumps → ${t1}, 5 pumps → ${t2} (floor 28); dump opens him, pumps reset`);
    const g = fresh("pump"); g.foe.pumps = 1; g.foe.def = { ...g.foe.def, pattern: [{ atk: "jab", side: "L", tell: 46 }] }; g.foe.step = 0; g.foe.act = "guard"; g.foe.t = 0; g.foe.wait = 1; sim.step(g); sim.step(g);
    check(g.foe.atk?.tell === 40, `one pump: 46-tick jab comes in 40 ticks (${g.foe.atk?.tell})`); }
}

// Golden token (v2): three counters into perfect-dodge openings drop it once; a tap gives full power.
{
  const play = (f, feed) => { while (f.phase !== "done" && f.tick < 60 * 60 * 6) { for (const a of feed(f)) sim.input(f, a); sim.step(f); for (const e of f.events) f.seen = [...(f.seen || []), e.e]; } return f; };
  const grab = play(sim.createFight({ seed: 3, foe: "rookie" }), sim.autopilot);
  check(grab.seen.filter((e) => e === "token").length === 1 && grab.seen.includes("token-got") && grab.result.tokens === 1, "golden token drops once after 3 perfect counters, a tap catches it");
  const noGrab = play(sim.createFight({ seed: 3, foe: "rookie" }), (f) => sim.autopilot(f).filter((a) => a.a !== "token"));
  check(noGrab.seen.includes("token") && noGrab.seen.includes("token-gone") && !noGrab.seen.includes("token-got"), "an uncaught token gets away");
  const r = sim.replay({ seed: 3, foe: "rookie", log: grab.log });
  check(sim.fightHash(r) === sim.fightHash(grab) && r.me.tokens === 1, "a fight with the token replays tick for tick");
  // Plain (late) dodges never build the streak.
  const late = sim.createFight({ seed: 3, foe: "rookie" }); toFight(late);
  late.foe.act = "tell"; late.foe.atk = { k: "jab", side: "L", tell: 40 }; late.foe.t = 39; late.me.act = "dodge"; late.me.side = "L"; late.me.t = 12; late.me.streak = 2;
  sim.step(late);
  check(late.me.streak === 0 && late.foe.perfectOpen === false, "a plain dodge breaks the token streak");
  const tap = sim.createFight({ seed: 3, foe: "rookie" }); toFight(tap); sim.input(tap, { a: "token" }); sim.step(tap);
  check(tap.me.power === 0, "tapping with no token out does nothing");
}
// Round length is a fight setting, recorded with the replay.
{
  const f = sim.createFight({ seed: 1, foe: "rookie", roundSeconds: 45 }); toFight(f);
  const g = sim.createFight({ seed: 1, foe: "rookie", roundSeconds: 500 }); toFight(g);
  check(f.clock === 45 * 60 && g.clock === 90 * 60 && sim.createFight({}).roundTicks === 60 * 60, "roundSeconds: 45 s round, clamped to 90, default 60");
}
// Swipe up reports its side (for the hookSwipe switch).
{ const r = rec(); finger(r, 1, 300, 800, 0, [[0, -16, 16], [0, -18, 16]]); check(same(acts(r).filter((a) => a.startsWith("up")), ["up:R*"]), "swipe up carries the side it started on"); }

console.log(bad ? `\n${bad} Monke KO check(s) failed` : "\nall Monke KO checks passed");
process.exit(bad ? 1 : 0);
