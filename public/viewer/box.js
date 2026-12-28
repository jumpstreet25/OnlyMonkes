/**
 * Monke KO page (M0/M1, 2026-12-12): fixed 60 Hz rules (box-sim.js) drawn on a small pixel canvas
 * scaled by whole device pixels, touch controls from box-input.js, sounds made in WebAudio,
 * optional vibration. See box.html for the controls and URL flags.
 */
import { imageFor, bustFor, loadImage, readGrid } from "/viewer/monkeImage.js";
import { solidFromPx } from "/viewer/blockShape.js";
import { landscapeButton } from "/viewer/landscape.js";
import { createRecognizer } from "/viewer/box-input.js";
import { looksFromGrid, palette, hex } from "/viewer/box-looks.js";
import { FOES, ROSTER } from "/viewer/box-foes.js";
import { createSprite, reach } from "/viewer/box-sprite.js";
import { fighterLook, drawOutfitBack, FUR_TONES } from "/viewer/box-outfits.js";
import { traitsOf } from "/viewer/box-traits.js";
import { CAST, headRows, portraitRows } from "/viewer/box-cast.js";
import { createFight, input, step, autopilot, replay, fightHash, TICK_MS, PUNCH, EVADE, ROUND_TICKS, POWER_MAX, STAM_MAX, TOKEN_TICKS } from "/viewer/box-sim.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTO = params.has("auto");
const DEBUG = params.has("debug");
const inApp = !!(window.ReactNativeWebView && window.__ONLYMONKES_APP === 1);
// The free demo (2026-12-17, owner: "the games aren't free"): a bare browser plays Rookie Rugrat
// only; the full circuit is for holders in the app — its WebView, or the web app framing this page
// from our own origin (same rule as MonkeCaves). ?mode=demo forces the demo.
const IN_APP = inApp || (() => { try { return parent !== window && parent.location.origin === location.origin; } catch { return false; } })();
const DEMO = !IN_APP || params.get("mode") === "demo";
// The username made on /viewer/psg1/ (the PSG1 app), shown instead of "Monke #n".
const PLAYER = (() => { try { const v = localStorage.getItem("om:player:name") || ""; return /^[A-Za-z0-9_]{3,16}$/.test(v) ? v : ""; } catch { return ""; } })();
const GET_URL = "/get", TENSOR_URL = "https://www.tensor.trade/trade/sagamonkes";

// ── Options (‖ menu) ──
// Owner switches (2026-12-13, Grok's Snapper brief): the open design questions, built and set to
// today's game. hookSwipe: a swipe up on a side also throws a hook (taps in the upper zone always
// do). roundSeconds: 60 now, 45 for a quicker round. hapticsBridge: in the app, also send each
// buzz to the app for its stronger haptics (the app ignores it until it handles the message).
// Override for testing with ?hookSwipe=1&roundSeconds=45&hapticsBridge=1.
const OPTIONS = { hookSwipe: false, roundSeconds: 60, hapticsBridge: false };
if (params.has("hookSwipe")) OPTIONS.hookSwipe = params.get("hookSwipe") === "1";
if (params.has("roundSeconds")) OPTIONS.roundSeconds = Math.max(30, Math.min(90, parseInt(params.get("roundSeconds"), 10) || 60));
if (params.has("hapticsBridge")) OPTIONS.hapticsBridge = params.get("hapticsBridge") === "1";
// Cartoon 3D (default since 2026-12-17; ?view=2d = the pixel game): box3d.js draws the same fight
// in three.js. Rules, input, sound and HUD are shared; the 2D canvas stays on top (drawn at OVER×
// so it stays sharp) for the token and hit flashes.
const VIEW3D = params.get("view") !== "2d";
const OVER = VIEW3D ? 3 : 1;
let ring3d = null, ring3dFor = null, ring3dMod = null;
document.documentElement.classList.toggle("v3d", VIEW3D);
const OPT_KEY = "om:box:opts";
const reducedDefault = matchMedia("(prefers-reduced-motion: reduce)").matches;
const opts = { swipe: 24, vibe: true, sound: true, motion: !reducedDefault, hints: true };
try { Object.assign(opts, JSON.parse(localStorage.getItem(OPT_KEY) || "{}")); } catch { /* fresh */ }
const saveOpts = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); } catch { /* private mode */ } };

// ── Your monke ──
let n = parseInt(params.get("n") || "", 10);
const OWN = !!imageFor(n);
if (!OWN) { do n = 1 + Math.floor(Math.random() * 8888); while (!imageFor(n)); }
// Circuit (M3): beating an opponent unlocks the next. ?foe=<id> picks one directly (tests, links).
const CAREER_KEY = "om:box:career";
let beaten = 0;
try { beaten = Math.max(0, Math.min(ROSTER.length, parseInt(localStorage.getItem(CAREER_KEY) || "0", 10) || 0)); } catch { /* private mode */ }
let foeDef = DEMO ? FOES[ROSTER[0]] : FOES[params.get("foe")] || FOES[ROSTER[Math.min(beaten, ROSTER.length - 1)]];
const unlocked = (id) => (DEMO ? ROSTER.indexOf(id) === 0 : ROSTER.indexOf(id) <= beaten || id === params.get("foe"));

// Stand-in looks until the art arrives (and if arweave can't be reached).
function standInGrid(furC, clothC) {
  const bg = [34, 40, 40, 255], fur = [...furC, 255], skin = [240, 210, 174, 255], cloth = [...clothC, 255];
  const px = [];
  for (let y = 0; y < 16; y++) {
    const row = [];
    for (let x = 0; x < 16; x++) {
      let c = bg;
      if (y >= 5 && y <= 12 && x >= 4 && x <= 11 && !((y === 5 || y === 12) && (x === 4 || x === 11))) c = fur;
      if (y >= 7 && y <= 11 && x >= 6 && x <= 11) c = skin;
      if ((y === 9) && (x === 7 || x === 10)) c = [0, 0, 0, 255];
      if (y >= 8 && y <= 9 && x === 4) c = skin;
      if (y >= 13 && x >= 3 && x <= 10) c = cloth;
      row.push(c);
    }
    px.push(row);
  }
  return { px, solid: solidFromPx(px) };
}
const GRID_V = 1;
async function gridFor(num) {
  const k = `om:box:grid:${GRID_V}:${num}`;
  try { const c = JSON.parse(localStorage.getItem(k) || "null"); if (c?.px) return { px: c.px, solid: solidFromPx(c.px) }; } catch { /* rebuild */ }
  const g = readGrid(await loadImage(imageFor(num)));
  try { localStorage.setItem(k, JSON.stringify({ px: g.px })); } catch { /* full */ }
  return g;
}

// ── Sprites ──
function rowsCanvas(rows, fill = null) {
  const c = document.createElement("canvas");
  c.width = 16; c.height = rows.length;
  const x = c.getContext("2d");
  rows.forEach((r, y) => r.forEach((col, i) => { if (col) { x.fillStyle = fill || hex(col); x.fillRect(i, y, 1, 1); } }));
  return c;
}
const me = { looks: null, head: null, headW: null, loaded: false };
const foe = { looks: null, head: null, headW: null, loaded: false };
// head = the art, headW = white silhouette; foe.rows / me.looks.back feed the sprite grid
function setMe(g, loaded) { me.grid = g; me.headBox = null; const tr = loaded ? traitsOf(n) : null; me.looks = looksFromGrid(g.px, g.solid, FUR_TONES[tr?.fur] || null); me.look = fighterLook(n, g.px, g.solid, me.looks, tr); me.head = rowsCanvas(me.looks.back); me.headW = rowsCanvas(me.looks.back, "#fff"); me.loaded = loaded; }
// Opponents are original characters (box-cast.js), not Saga Monkes.
function setFoe(c) { foe.c = c; foe.rows = headRows(c); foe.head = rowsCanvas(foe.rows); foe.headW = rowsCanvas(foe.rows, "#fff"); foe.loaded = true; foe.pic = toonPics.foes[foeDef.cast] || rowsCanvas(portraitRows(c)).toDataURL(); }
// 3D: cartoon head shots (box3d.js portraits) replace the pixel ones once they're drawn.
const toonPics = { me: null, foes: {} };
setMe(standInGrid([110, 92, 98], [70, 70, 90]), false);
setFoe(CAST[foeDef.cast]);
function pickFoe(id) { foeDef = FOES[id]; setFoe(CAST[foeDef.cast]); foeSf = null; $("foename").textContent = foeDef.name; $("foepic").src = foe.pic; }
// 3D waits for your art (up to 8 s; then the stand-in monke, swapped for yours if it arrives later)
let gridDone = false;
gridFor(n).then((g) => setMe(g, true)).catch(() => {}).finally(() => { gridDone = true; if (VIEW3D) drawPortraits(); });
if (VIEW3D) setTimeout(() => { if (!gridDone) { gridDone = true; drawPortraits(); } }, 8000);
function drawPortraits() {
  load3d().then(({ portraits }) => portraits({ n: me.loaded ? n : 0, meLook: me.look, casts: Object.fromEntries(ROSTER.map((id) => [FOES[id].cast, CAST[FOES[id].cast]])) }))
    .then((p) => {
      Object.assign(toonPics, p);
      foe.pic = toonPics.foes[foeDef.cast] || foe.pic;
      $("mepic").src = pic(n); $("foepic").src = foe.pic;
      for (const k in castPic) delete castPic[k];
      if (pageState === "title" && !$("msg").hidden) titleCard();
    })
    .catch((e) => console.warn("portraits unavailable", e));
}

// ── Canvas + layout ──
const view = $("view");
const view3d = VIEW3D ? Object.assign(document.createElement("canvas"), { id: "view3d" }) : null;
if (view3d) { view3d.style.cssText = "position:fixed;display:block"; view.before(view3d); view.style.imageRendering = "auto"; }
let ctx = view.getContext("2d");
let W = 180, H = 320, land = false, S = null;
const SCENES = {
  // Portrait: the ring is the top ~60% of the screen and the control deck sits under it, so
  // thumbs never cover the opponent's tells. Landscape: the ring fills the height.
  // foeHip / playerHip = top of the shorts. Proportions (2026-12-12): your boxer is about a third
  // of the opponent's width and stands with its head at his belt, so his whole upper body (face,
  // shoulders, gloves: every tell) stays in view.
  p: { W: 180, H: 200, foeX: 90, foeHip: 108, playerX: 90, playerHip: 174, ropes: [56, 68, 80], floor: 82 },
  l: { W: 320, H: 180, foeX: 160, foeHip: 96, playerX: 160, playerHip: 156, ropes: [52, 64, 76], floor: 78 },
};
let inputLayout = { w: innerWidth, h: innerHeight, split: 0, power: null };
const powerEl = $("power");
function layout() {
  const w = innerWidth, h = innerHeight;
  land = w > h;
  document.body.classList.toggle("land", land);
  S = land ? SCENES.l : SCENES.p;
  W = S.W; H = S.H;
  if (view.width !== W * OVER || view.height !== H * OVER) { view.width = W * OVER; view.height = H * OVER; }
  const dpr = devicePixelRatio || 1;
  const top = land ? 0 : Math.round(Math.min(104, h * 0.12));
  const maxH = land ? h : h * 0.62;
  // pixel game: whole-number scale (crisp pixels); 3D: as big as fits
  const scale = VIEW3D ? Math.min((w * dpr) / W, (maxH * dpr) / H) : Math.max(1, Math.floor(Math.min((w * dpr) / W, (maxH * dpr) / H)));
  const cw = (W * scale) / dpr, ch = (H * scale) / dpr;
  view.style.width = cw + "px"; view.style.height = ch + "px";
  view.style.left = Math.round((w - cw) / 2) + "px"; view.style.top = (land ? Math.round((h - ch) / 2) : top) + "px";
  // 3D fills the screen sideways, and everything above the deck upright (behind the HUD)
  if (view3d) Object.assign(view3d.style, { left: "0px", top: "0px", width: w + "px", height: (land ? h : Math.round(top + ch)) + "px" });
  ctx.imageSmoothingEnabled = false;
  const deckTop = land ? h : Math.round(top + ch);
  const deck = $("deck");
  deck.style.top = deckTop + "px"; deck.hidden = land;
  // Portrait: the deck's upper row is hooks, the lower row jabs (the ring above counts as hook too).
  const split = land ? h * 0.5 : deckTop + (h - deckTop) * 0.45;
  const power = { x: w / 2, y: land ? h * 0.9 : split, r: 40 };
  inputLayout = { w, h, split, deckTop, powerAt: power };
  powerEl.style.left = power.x + "px"; powerEl.style.top = power.y + "px";
  rec.setLayout({ w, h, split: inputLayout.split, power: null });
  drawZones();
}

// ── Input ──
const rec = createRecognizer({ swipePx: opts.swipe });
const isUi = (e) => !!e.target?.closest?.("button, #menu, #msg, .landpick");
let lastInputAt = 0;
addEventListener("pointerdown", (e) => {
  if (isUi(e)) return;
  audio(); lastInputAt = e.timeStamp;
  if (tokenHit(e.clientX, e.clientY)) { keyQueue.push({ a: "token", t: e.timeStamp }); tokenFingers.add(e.pointerId); return; }
  rec.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
}, { passive: true });
// The golden token: a tap on it (generous target) catches it instead of throwing a jab.
const tokenFingers = new Set();
function tokenAt() {
  if (!f || !(f.token > 0)) return null;
  const k = 1 - f.token / TOKEN_TICKS; // 0 → 1 as it falls
  return { x: W / 2 + Math.sin(k * 9) * W * 0.12, y: 8 + k * H * 0.5, k };
}
function tokenHit(cx, cy) {
  const t = tokenAt(); if (!t) return false;
  const r = view.getBoundingClientRect(), sx = r.width / W;
  return (cx - (r.left + t.x * sx)) ** 2 + (cy - (r.top + t.y * sx)) ** 2 <= Math.max(44, 14 * sx) ** 2;
}
addEventListener("pointermove", (e) => { if (isUi(e) || tokenFingers.has(e.pointerId)) return; rec.move(e.pointerId, e.clientX, e.clientY, e.timeStamp); }, { passive: true });
addEventListener("pointerup", (e) => tokenFingers.delete(e.pointerId) || rec.up(e.pointerId, e.clientX, e.clientY, e.timeStamp), { passive: true });
addEventListener("pointercancel", (e) => tokenFingers.delete(e.pointerId) || rec.cancel(e.pointerId, e.timeStamp), { passive: true });
addEventListener("contextmenu", (e) => e.preventDefault());
const keyQueue = [];
const KEYS = {
  KeyA: { a: "dodge", side: "L" }, ArrowLeft: { a: "dodge", side: "L" }, KeyD: { a: "dodge", side: "R" }, ArrowRight: { a: "dodge", side: "R" },
  KeyS: { a: "duck" }, ArrowDown: { a: "duck" }, KeyJ: { a: "punch", k: "jab", side: "L" }, KeyK: { a: "punch", k: "jab", side: "R" },
  KeyU: { a: "punch", k: "hook", side: "L" }, KeyI: { a: "punch", k: "hook", side: "R" }, KeyE: { a: "power" }, ArrowUp: { a: "up" }, KeyT: { a: "token" },
};
let keyId = 1e6;
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  if (e.code === "Escape") { togglePause(); return; }
  if (e.code === "Enter" && !$("msg").hidden) { $("msg").querySelector("button.go")?.click(); return; }
  if (e.code === "Space") { e.preventDefault(); keyQueue.push({ a: "block", on: true, t: e.timeStamp }); return; }
  const k = KEYS[e.code];
  if (k) { audio(); keyQueue.push({ ...k, id: ++keyId, t: e.timeStamp }); }
});
addEventListener("keyup", (e) => { if (e.code === "Space") keyQueue.push({ a: "block", on: false, t: e.timeStamp }); });

// Controller (2026-12-28, PlaySolana PSG1: a touch screen with built-in controls; any standard pad
// works). Punches sit where the buttons sit: X left jab, A right jab, Y left hook, B right hook.
// Stick or D-pad: dodge left / right, duck; up catches the golden token. L block, R uppercut, Start
// pause. On the cards A / Start is the main button and left / right picks the opponent.
// The first pad input hides the touch hints; a touch or a key brings them back.
const PAD_ACTS = { 2: { a: "punch", k: "jab", side: "L" }, 0: { a: "punch", k: "jab", side: "R" }, 3: { a: "punch", k: "hook", side: "L" }, 1: { a: "punch", k: "hook", side: "R" },
  5: { a: "power" }, 7: { a: "power" }, L: { a: "dodge", side: "L" }, R: { a: "dodge", side: "R" }, D: { a: "duck" } };
const PAD_HOW = `<li><b>X / A</b> left / right jab · <b>Y / B</b> left / right hook</li><li><b>Stick or D-pad</b> ← → dodge · ↓ duck</li><li><b>L</b> hold to block · <b>Start</b> pause</li><li>Counter openings to fill 🍌, then <b>R</b> to uppercut</li>`;
let padMode = false, padHeld = new Set(), padBlock = false, padCardAt = 0;
function setPadMode(on) {
  if (on === padMode) return;
  padMode = on;
  document.body.classList.toggle("pad", on);
  if (on) document.querySelector(".landpick")?.remove(); // tap-only card; no choice is saved
  if (pageState === "title" && !$("msg").hidden) titleCard();
}
addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" || e.pointerType === "mouse") setPadMode(false); }, { capture: true });
addEventListener("keydown", () => setPadMode(false), { capture: true });
function pollPad(now) {
  const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g?.connected);
  const held = new Set();
  if (p) {
    p.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) held.add(i); });
    // The stick lets go later than it grabs, so a shaky thumb is one dodge, not three.
    const ax = p.axes[0] || 0, ay = p.axes[1] || 0, far = (k) => (padHeld.has(k) ? 0.35 : 0.6);
    if (held.has(14) || -ax > far("L")) held.add("L");
    if (held.has(15) || ax > far("R")) held.add("R");
    if (held.has(13) || ay > far("D")) held.add("D");
    if (held.has(12) || -ay > far("U")) held.add("U");
  }
  const down = [...held].filter((k) => !padHeld.has(k)), hit = (k) => down.includes(k);
  padHeld = held;
  const fighting = pageState === "fight" && !paused;
  // Block follows the button even when the pad disconnects or the fight is paused.
  const block = fighting && (held.has(4) || held.has(6));
  if (block !== padBlock) { padBlock = block; if (fighting) keyQueue.push({ a: "block", on: block, t: now }); }
  if (fighting) padCardAt = now;
  if (!down.length) return;
  setPadMode(true); audio();
  if (pageState === "fight") {
    if (hit(9)) { togglePause(); return; }
    if (paused) { if (hit(0)) togglePause(false); return; }
    for (const k of down) if (PAD_ACTS[k]) keyQueue.push({ ...PAD_ACTS[k], id: ++keyId, t: now });
    if (hit("U")) keyQueue.push({ a: f?.token > 0 ? "token" : "up", t: now });
    return;
  }
  if ($("msg").hidden || now - padCardAt < 900) return; // a last punch must not press the card's button
  if (hit(0) || hit(9)) { $("msg").querySelector("button.go, button.again")?.click(); return; }
  if (pageState === "done" && hit(1)) { $("msg").querySelector("button.circuit")?.click(); return; }
  const turn = hit("R") ? 1 : hit("L") ? -1 : 0;
  if (turn && pageState === "title") $("msg").querySelector(`button[data-foe="${ROSTER[ROSTER.indexOf(foeDef.id) + turn]}"]`)?.click();
}

// ── Sound ──
let ac = null;
function audio() { if (!opts.sound) return null; if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { ac = null; } } if (ac?.state === "suspended") ac.resume(); return ac; }
let noiseBuf = null;
function noise(a) { if (!noiseBuf) { noiseBuf = a.createBuffer(1, a.sampleRate * 0.4, a.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; } const s = a.createBufferSource(); s.buffer = noiseBuf; return s; }
function tone(freq, dur, type = "square", vol = 0.08, glide = 0) {
  const a = ac; if (!a || !opts.sound) return;
  const t = a.currentTime, o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * glide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
}
function thud(vol = 0.25, f0 = 160, dur = 0.14, bright = 900) {
  const a = ac; if (!a || !opts.sound) return;
  const t = a.currentTime, s = noise(a), lp = a.createBiquadFilter(), g = a.createGain();
  lp.type = "lowpass"; lp.frequency.value = bright;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(lp).connect(g).connect(a.destination); s.start(t); s.stop(t + dur);
  tone(f0, dur, "sine", vol * 0.8, 0.4);
}
function whoosh(vol = 0.06) {
  const a = ac; if (!a || !opts.sound) return;
  const t = a.currentTime, s = noise(a), bp = a.createBiquadFilter(), g = a.createGain();
  bp.type = "bandpass"; bp.frequency.setValueAtTime(1800, t); bp.frequency.exponentialRampToValueAtTime(500, t + 0.14);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
  s.connect(bp).connect(g).connect(a.destination); s.start(t); s.stop(t + 0.16);
}
const bell = () => { tone(880, 0.9, "sine", 0.09); tone(1320, 0.6, "sine", 0.05); };
const TELL_SOUND = { jab: () => tone(660, 0.06), hook: () => { tone(520, 0.06); }, upper: () => { tone(400, 0.06); setTimeout(() => tone(400, 0.06), 90); }, rug: () => { tone(260, 0.08, "sawtooth", 0.05); setTimeout(() => tone(220, 0.1, "sawtooth", 0.05), 100); } };
let feeT = 0;
const buzz = (p) => {
  if (!opts.vibe || navigator.userActivation?.hasBeenActive === false) return;
  if (OPTIONS.hapticsBridge && inApp) {
    const kind = Array.isArray(p) || p >= 40 ? "heavy" : p >= 20 ? "medium" : "light";
    try { window.ReactNativeWebView.postMessage(JSON.stringify({ type: "box", event: "haptic", kind })); } catch { /* ok */ }
    return;
  }
  try { navigator.vibrate?.(p); } catch { /* not allowed */ }
};

// ── Fight state ──
let f = null;
let pageState = "title"; // title → fight (sim phases) → done
let paused = false;
const fx = { shake: 0, shakeMag: 0, flashMe: 0, flashFoe: 0, red: 0, sparks: [], shell: 0, frame: 0, recover: 0, recoverPose: null, hitSide: "L", meGlove: null };
const big = $("big"), say = $("say");
function pop(text, sub = "") { big.innerHTML = text + (sub ? `<small>${sub}</small>` : ""); big.classList.remove("pop"); void big.offsetWidth; big.classList.add("pop"); }
let sayT = 0;
function callout(text, cls = "", ms = 900) { say.textContent = text; say.className = "on " + cls; clearTimeout(sayT); sayT = setTimeout(() => { say.className = ""; }, ms); }

function startFight() {
  f = createFight({ seed: 1, foe: foeDef.id, roundSeconds: OPTIONS.roundSeconds });
  pageState = "fight";
  dropStaleInput();
  $("msg").hidden = true;
  fx.sparks.length = 0; fx.shake = 0; fx.shell = 0; fx.recover = 0; fx.recoverPose = null; fx.meGlove = null;
  fights++;
  try { localStorage.setItem("om:box:fights", String(fights)); } catch { /* ok */ }
  showZones(opts.hints && fights <= 2);
  pop("ROUND 1", `vs ${foeDef.name}`);
  acc = 0;
}
let fights = +(localStorage.getItem("om:box:fights") || 0) || 0;

function handleEvents(events) {
  for (const e of events) {
    switch (e.e) {
      case "swing": whoosh(0.035); break;
      case "tell": TELL_SOUND[e.k]?.(); break;
      case "dodge": case "duck": whoosh(0.05); break;
      case "avoid":
        recoverFrom(true);
        if (e.perfect) { tone(1250, 0.12, "triangle", 0.07); callout("PERFECT!", "good", 700); buzz(12); }
        break;
      case "hit":
        if (e.who === "foe") {
          thud(e.k === "upper" ? 0.45 : e.counter ? 0.32 : 0.22, e.k === "upper" ? 90 : 150, e.k === "upper" ? 0.25 : 0.14);
          buzz(e.k === "upper" ? [30, 20, 40] : e.k === "hook" ? 20 : 10);
          fx.flashFoe = 3; fx.hitSide = f.me.side || "L"; addSpark("foe");
          if (e.k === "upper" || e.counter) shake(e.k === "upper" ? 4 : 2, e.k === "upper" ? 9 : 5);
          if (e.counter && e.k !== "upper") callout("COUNTER!", "good", 600);
        } else {
          thud(0.4, 110, 0.2, 600); buzz(25); fx.flashMe = 3; fx.red = 5; recoverFrom(false);
          shake(3, 7);
        }
        break;
      case "block": thud(0.1, 300, 0.06, 2000); if (e.who === "me") { buzz(8); recoverFrom(false); } break;
      case "power": tone(990, 0.08, "triangle", 0.07); setTimeout(() => tone(1320, 0.1, "triangle", 0.07), 70); callout(e.n >= POWER_MAX ? "🍌 UPPERCUT READY" : `🍌 ${e.n}/${POWER_MAX}`, "good", 900); break;
      case "gassed": callout("GASSED — dodge to get your wind back", "bad", 1500); tone(200, 0.15, "sawtooth", 0.05, 0.6); break;
      case "second-wind": callout("SECOND WIND", "good", 900); break;
      case "shell": fx.shell = 40; break;
      case "feint": { const a = f.foe.atk; if (a) { fx.recoverPose = foeWindup(a.k, a.side); fx.recover = RECOVER_FRAMES; } callout(e.fooled ? "FOOLED! Here it comes" : "FAKE!", e.fooled ? "bad" : "", e.fooled ? 700 : 500); break; }
      case "panic": callout(`${foeDef.name} panics! Hit him!`, "good", 900); tone(880, 0.06, "square", 0.05); break;
      case "steal": callout(e.n > 1 ? `RUGGED! −${e.n} 🍌` : "−1 🍌 stolen", "bad", 900); tone(300, 0.12, "sawtooth", 0.05, 0.5); break;
      case "fee": if (f.tick - feeT > 90) { feeT = f.tick; callout("⛽ GAS FEE: −2 stamina", "bad", 900); } break;
      case "pump": callout(`📈 PUMP ×${e.n}`, "bad", 600); tone(500 + 120 * e.n, 0.07, "triangle", 0.05); break;
      case "dump": callout("📉 DUMP! He's wide open", "good", 1000); tone(700, 0.08, "triangle", 0.06); setTimeout(() => tone(350, 0.14, "triangle", 0.06), 90); break;
      case "taunt": callout(`${foeDef.name}: "come on!"`, "", 800); break;
      case "down": pop("DOWN!"); buzz(60); bell(); break;
      case "count": pop(String(e.n)); tone(500, 0.05, "square", 0.05); break;
      case "up": callout(e.who === "me" ? "BACK UP!" : `${foeDef.name} is back up`, e.who === "me" ? "good" : "", 1100); break;
      case "mash": tone(700 + 30 * (f.me.mash % 8), 0.03, "square", 0.03); break;
      case "bell":
        bell();
        if (e.round) pop(`ROUND ${e.round}`, "FIGHT!");
        else { pop("END OF ROUND"); showZones(false); }
        break;
      case "token": callout("🪙 GOLDEN TOKEN! " + (padMode ? "Press up!" : "Tap it!"), "good", 1600); tone(1568, 0.1, "triangle", 0.08); setTimeout(() => tone(2093, 0.16, "triangle", 0.08), 90); buzz([15, 30, 15]); break;
      case "token-got": callout(`🍌🍌🍌 FULL BANANA POWER`, "good", 1200); tone(1047, 0.08, "triangle", 0.08); setTimeout(() => tone(1319, 0.08, "triangle", 0.08), 70); setTimeout(() => tone(1568, 0.14, "triangle", 0.08), 140); buzz([20, 20, 30]); break;
      case "token-gone": callout("The token got away", "", 800); break;
      case "end": if (e.win) pop("DEPLOYED", e.how === "DEC" ? "on points" : e.how); setTimeout(showEnd, e.win ? 1700 : 1200); break;
    }
  }
}
// Taps made while no fight was running (end card, pause) must not land in the next one.
function dropStaleInput() { rec.drain(); keyQueue.length = 0; pendingLat = []; }
// After his punch lands (or misses) he steps back out of the lunge instead of snapping back.
function recoverFrom(whiff) { const a = f?.foe.atk; if (!a) return; fx.recoverPose = foeStrike(a.k, a.side, whiff); fx.recover = RECOVER_FRAMES; }
function shake(mag, frames) { if (!opts.motion) return; fx.shakeMag = mag; fx.shake = frames; }
function addSpark(who) { fx.sparks.push({ who, t: 7 }); }

// ── Loop ──
let acc = 0, lastT = performance.now();
const frameTimes = new Float32Array(120); let ftI = 0;
const latency = [];
let pendingLat = [];
function tick() {
  if (!f) return;
  const acts = rec.drain().concat(keyQueue.splice(0));
  for (let a of acts) {
    if (OPTIONS.hookSwipe && a.a === "up" && f.phase === "fight") a = { a: "punch", k: "hook", side: a.side || "R", id: ++keyId, cancel: a.cancel, t: a.t };
    input(f, a); if (a.t) pendingLat.push(a.t);
  }
  if (AUTO) for (const a of autopilot(f)) input(f, a);
  step(f);
  handleEvents(f.events);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(100, now - lastT); lastT = now;
  pollPad(now);
  frameTimes[ftI++ % frameTimes.length] = dt;
  if (f && pageState === "fight" && !paused && !api.hold) {
    acc += f.slow > 0 ? dt * 0.5 : dt;
    let k = 0;
    while (acc >= TICK_MS && k < 6) { tick(); acc -= TICK_MS; k++; }
    if (k === 6) acc = 0;
  }
  draw();
  hud();
  if (pendingLat.length) { const t = performance.now(); for (const s of pendingLat) latency.push(t - s); if (latency.length > 200) latency.splice(0, latency.length - 200); pendingLat = []; }
  if (DEBUG) debugPanel();
}

// ── Drawing ──
// Both fighters are posed figures: a pose places the body (offset, lean, crouch, scale) and the two
// gloves; arms are two fixed-length segments with an elbow, so a glove that can't be reached pulls
// up short instead of stretching the arm. A punch at you is the whole opponent lunging toward the
// camera (bigger and lower on screen), not a longer arm. Every part gets a dark outline.
const C = {
  bgTop: "#1a1030", bgBot: "#0d0b14", mat: "#1f4d3a", matLine: "#2c6a50",
  ropes: ["#FFD23F", "#E91671", "#6CB4EE"], post: "#d9d9e6", glove: "#FFD23F", gloveDark: "#8a6a00", out: "#0b0710", shoe: "#26222e",
};
let crowd = null;
function buildCrowd() {
  crowd = [];
  let s = 7;
  const r = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const top = S.ropes[0] - 6;
  for (let y = 4; y < top; y += 5) for (let x = 2; x < W; x += 5) if (r() < 0.8) crowd.push({ x: x + Math.floor(r() * 2), y, c: `hsl(${Math.floor(r() * 360)},${30 + Math.floor(r() * 30)}%,${22 + Math.floor(r() * 18)}%)`, p: Math.floor(r() * 4) });
}
let crowdFor = "";
function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); }
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const lerp = (a, b, k) => a + (b - a) * k;
function lerpPose(A, B, k) {
  const o = {};
  for (const key in A) {
    const a = A[key], b = B[key];
    o[key] = typeof a === "number" ? lerp(a, b ?? a, k) : a && typeof a === "object" ? lerpPose(a, b || a, k) : a;
  }
  return o;
}
const pose = (base, over) => ({ ...base, L: { ...base.L }, R: { ...base.R }, ...over });
function evadeAmount(t) { if (t <= 4) return ease(t / 4); if (t >= EVADE.dur - 6) return ease(Math.max(0, (EVADE.dur - t) / 6)); return 1; }


// The ring is static except for the crowd's bob (4 phases): drawn once per size into 4 canvases.
let ringCache = null;
function drawRing() {
  if (crowdFor !== `${W}x${H}`) {
    buildCrowd(); crowdFor = `${W}x${H}`; ringCache = [];
    const real = ctx;
    for (let ph = 0; ph < 4; ph++) {
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      ctx = c.getContext("2d");
      const g = ctx.createLinearGradient(0, 0, 0, S.floor);
      g.addColorStop(0, C.bgTop); g.addColorStop(1, C.bgBot);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      for (const p of crowd) { const up = (ph + p.p) % 4 === 0 ? 1 : 0; rect(p.x, p.y - up, 3, 3, p.c); }
      rect(0, S.floor, W, H - S.floor, C.mat);
      for (let i = 1, y = S.floor + 3; y < H; i++, y += 3 + i * 2) rect(0, y, W, 1, C.matLine);
      rect(6, S.ropes[0] - 10, 4, S.floor - S.ropes[0] + 12, C.post);
      rect(W - 10, S.ropes[0] - 10, 4, S.floor - S.ropes[0] + 12, C.post);
      S.ropes.forEach((y, i) => rect(8, y, W - 16, 2, C.ropes[i]));
      ringCache.push(c);
    }
    ctx = real;
  }
  ctx.drawImage(ringCache[Math.floor(fx.frame / 8) % 4], 0, 0);
}

// ── Opponent poses (local units at scale 1; origin = top of the shorts; y up is negative) ──
const FOE_GUARD = { x: 0, y: 0, s: 1, lean: 0, crouch: 0, hdx: 0, hdy: 0, L: { x: -19, y: -40, s: 1.15 }, R: { x: 19, y: -40, s: 1.15 } };
function foeWindup(k, side) {
  const sg = side === "L" ? -1 : 1, G = side;
  if (k === "jab") return pose(FOE_GUARD, { lean: sg * 3, s: 0.97, y: -2, [G]: { x: sg * 20, y: -56, s: 1 } });
  if (k === "hook") return pose(FOE_GUARD, { lean: -sg * 6, crouch: 2, [G]: { x: sg * 38, y: -44, s: 1.05 } });
  if (k === "rug") return pose(FOE_GUARD, { crouch: 11, lean: sg * 3, L: { x: -16, y: 2, s: 1 }, R: { x: 16, y: 2, s: 1 } }); // both gloves low, reaching for the rug
  return pose(FOE_GUARD, { crouch: 9, lean: sg * 2, [G]: { x: sg * 16, y: -6, s: 1 } });
}
function foeStrike(k, side, whiff = false) {
  const sg = side === "L" ? -1 : 1, G = side, w = whiff ? 1.06 : 1;
  if (k === "jab") return pose(FOE_GUARD, { s: 1.3 * w, y: 16 * w, lean: -sg * 2, [G]: { x: sg * 4, y: 0, s: 1.85 } });
  if (k === "hook") return pose(FOE_GUARD, { s: 1.28 * w, y: 14 * w, lean: -sg * 7, [G]: { x: -sg * 8, y: -4, s: 1.85 } });
  if (k === "rug") return pose(FOE_GUARD, { s: 1.3 * w, y: 18 * w, crouch: 6, lean: -sg * 3, L: { x: -10, y: 8, s: 1.8 }, R: { x: 10, y: 8, s: 1.8 } }); // low sweep at your feet
  return pose(FOE_GUARD, { s: 1.3 * w, y: 16 * w, crouch: -4, [G]: { x: sg * 3, y: -8, s: 1.95 } });
}
const FOE_OPEN = pose(FOE_GUARD, { crouch: 4, hdy: 3, L: { x: -18, y: -6, s: 1 }, R: { x: 18, y: -6, s: 1 } });
const FOE_TAUNT = pose(FOE_GUARD, { s: 0.98, y: -2, L: { x: -32, y: -14, s: 1 }, R: { x: 32, y: -14, s: 1 } });
const FOE_HURT = pose(FOE_GUARD, { s: 0.93, y: -5, hdy: -3, L: { x: -24, y: -40, s: 1 }, R: { x: 24, y: -40, s: 1 } });
const FOE_SHELL = pose(FOE_GUARD, { crouch: 2, L: { x: -7, y: -60, s: 1.05 }, R: { x: 7, y: -60, s: 1.05 } });
const RECOVER_FRAMES = 14;

function foePose(F, act, t) {
  let p;
  if (act === "tell") {
    const { k, side, tell } = F.atk;
    const wu = foeWindup(k, side), lungeAt = tell - 10;
    if (F.t < lungeAt) { p = lerpPose(FOE_GUARD, wu, ease(F.t / 8)); if (F.t % 6 < 3 && F.t > 8) p.x += 1; }
    else p = lerpPose(wu, foeStrike(k, side), Math.pow((F.t - lungeAt) / 10, 2));
  } else if (act === "open") {
    // Dazed: he stumbles off his whiffed punch, body and head wobbling out of step, gloves hanging.
    const ft = F.t ?? t, w = Math.min(1, ft / 8), a = ft / 5;
    p = pose(FOE_OPEN, {
      x: Math.sin(a * 0.5) * 6 * w, y: 2 + Math.abs(Math.sin(a * 0.5)) * 2,
      lean: Math.sin(a) * 6 * w, hdx: Math.sin(a + 1.4) * 5 * w, hdy: 4 + Math.sin(a * 2) * 1.5,
      L: { x: -20 + Math.sin(a) * 3, y: -4 + Math.sin(a + 1) * 3, s: 1 }, R: { x: 20 + Math.sin(a) * 3, y: -2 + Math.sin(a + 2) * 3, s: 1 },
    });
  } else if (act === "taunt") {
    // Taunt: chin up, one glove on the hip, the other waving you in, a little bounce.
    const ft = F.t ?? t, sp = ease(Math.min(1, ft / 10)), wave = Math.sin(ft / 3.5) > 0 ? 0 : 9;
    p = lerpPose(FOE_GUARD, pose(FOE_TAUNT, {
      y: -2 - (Math.floor(ft / 8) % 2) * 2, lean: -3, hdx: 3, hdy: -3,
      L: { x: -26, y: -2, s: 1 }, R: { x: 40, y: -58 + wave, s: 1.05 },
    }), sp);
  }
  else if (act === "pump") {
    // Pump: both gloves up, flexing, bouncing higher with every pump.
    const ft = F.t ?? t, sp = ease(Math.min(1, ft / 6)), b = Math.floor(ft / 6) % 2;
    p = lerpPose(FOE_GUARD, pose(FOE_GUARD, { y: -3 - b * 2 - (F.pumps || 0), crouch: -2, hdy: -2, L: { x: -30, y: -62 - b * 3, s: 1.05 }, R: { x: 30, y: -62 - b * 3, s: 1.05 } }), sp);
  }
  else if (act === "hurt") { p = lerpPose(FOE_HURT, FOE_GUARD, ease(F.t / F.wait)); p.hdx = F.t < 6 ? (fx.hitSide === "L" ? 4 : -4) : 0; }
  else p = fx.shell > 0 ? pose(FOE_SHELL, {}) : pose(FOE_GUARD, {});
  if (act === "guard" || act === "open") { p.x += Math.sin(t / 45) * 3; p.y += Math.floor(t / 20) % 2; p.L.y += Math.floor(t / 20) % 2 ? 1 : 0; }
  if (fx.recover > 0 && fx.recoverPose) p = lerpPose(p, fx.recoverPose, ease(fx.recover / RECOVER_FRAMES));
  return p;
}

// ── Fighter sprites (box-sprite.js): one grid cell = one head-art pixel; foe ×3 (×4 at the lunge), you ×2 ──
const rgbOf = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function sprSurface(w, h) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d"); const img = x.createImageData(w, h);
  return { spr: createSprite(w, h), c, x, img };
}
const SPR_LINE = [18, 12, 24];
function blitSprite(sf, ax, ay, ox, oy, k, white) {
  sf.spr.render(sf.img.data, { white, flat: true, line: SPR_LINE });
  sf.x.putImageData(sf.img, 0, 0);
  ctx.drawImage(sf.c, Math.round(ax - ox * k), Math.round(ay - oy * k), sf.w * k, sf.h * k);
}
/** A glove: padded oval, cuff toward the elbow, thumb on the inside. */
function sprGlove(sp, gx, gy, ex, ey, r, m, cuff, inner) {
  const dx = ex - gx, dy = ey - gy, d = Math.hypot(dx, dy) || 1;
  // Small gloves stay one clean shape; detail (cuff, thumb) only where there are pixels for it.
  if (r >= 4) sp.part().oval(gx + (dx / d) * r * 0.95, gy + (dy / d) * r * 0.95, r * 0.45, r * 0.45, cuff);
  sp.part().oval(gx, gy, r + 0.4, r, m);
  if (r >= 4.5 && inner) sp.part().oval(gx + inner * r * 0.72, gy + r * 0.2, r * 0.34, r * 0.44, m);
  if (r >= 2) { sp.dot(gx - r * 0.45, gy - r * 0.5, m, 3); if (r >= 4) sp.dot(gx - r * 0.45 + 1, gy - r * 0.5, m, 3); }
}
const FOE_SPR = { w: 76, h: 68, ox: 38, oy: 48 };
const ME_SPR = { w: 52, h: 50, ox: 26, oy: 38 };
let foeSf = null, meSf = null;

// Opponent body: shared boxer build, dressed per character (box-cast.js): tank top, velvet jacket or
// hi-vis vest, a chest emblem, and a tail/fin. Taller heads (ears) grow upward from the same chin.
function foeTail(sp, O, Q, c, wag) {
  const m = sp.material(c.tail, true);
  if (c.tailKind === "rat") sp.part().line(O(6), Q(4), O(13), Q(2), 2, m).line(O(13), Q(2), O(16 + wag), Q(-4), 2, m).line(O(16 + wag), Q(-4), O(14 + wag), Q(-9), 2, m);
  else if (c.tailKind === "fox") {
    sp.part().line(O(6), Q(2), O(13), Q(-1), 4, m).line(O(13), Q(-1), O(16 + wag), Q(-7), 4, m);
    sp.part().oval(O(16 + wag), Q(-9), 2.2, 2.2, sp.material(c.tailTip));
  } else if (c.tailKind === "fin") {
    sp.part().line(O(6), Q(3), O(12), Q(1), 3, m).line(O(12), Q(1), O(16 + wag), Q(-4), 2, m).line(O(12), Q(1), O(17), Q(4 + wag), 2, m);
  } else if (c.tailKind === "puff") sp.part().oval(O(8), Q(2), 2.2, 2, m);
}
function buildFoe(sp, p, c) {
  sp.clear();
  const O = (x) => FOE_SPR.ox + x, Q = (y) => FOE_SPR.oy + y;
  const fur = sp.material(c.fur, true), shirt = sp.material(c.shirt, true), trim = sp.material(c.trim);
  const shorts = sp.material(c.shorts, true), band = sp.material([236, 236, 244]), shoe = sp.material([44, 38, 52]);
  const glove = sp.material(c.gloves, true), cuff = sp.material([236, 236, 236]), fold = sp.material([150, 146, 140]);
  const tx = p.lean / 3, ty = p.crouch / 3, wag = Math.round(Math.sin(fx.frame / 9) * 1.5);
  if (c.tailKind) foeTail(sp, O, Q, c, wag); // behind him, on his left (your right)
  sp.part().rect(O(-6), Q(5), 4, 10, fur); sp.part().rect(O(2), Q(5), 4, 10, fur);
  sp.part().rect(O(-7), Q(14), 6, 3, shoe); sp.part().rect(O(1), Q(14), 6, 3, shoe);
  sp.part().taper(O(0), Q(0), 16, 17, 6, shorts).rect(O(-8), Q(0), 16, 1, band);
  const y0 = Q(-15 + ty), h = 15 - ty;
  sp.part().taper(O(tx), y0, 17, 14, h, shirt);
  if (c.jacket) {
    // velvet jacket: white shirt V at the neck, gold lapels and hem
    const inner = sp.material([244, 240, 236]);
    for (let i = 0; i < 6; i++) { const w2 = Math.max(0, 3 - Math.floor(i / 2)); sp.rect(O(-w2 + tx), y0 + i, w2 * 2, 1, inner); sp.dot(O(-w2 - 1 + tx), y0 + i, trim).dot(O(w2 + tx), y0 + i, trim); }
    sp.rect(O(-7 + tx), y0 + h - 1, 14, 1, trim);
    sp.dot(O(-4 + tx), y0 + 8, trim, 3).dot(O(-4 + tx), y0 + 10, trim, 3);
  } else if (c.vest) {
    // hi-vis vest over bare fur: fur neck and shoulders, two reflective stripes
    sp.part().rect(O(-4 + tx), y0, 8, 3, fur).rect(O(-3 + tx), y0 + 3, 6, 1, fur);
    sp.rect(O(-7 + tx), y0 + Math.round(h * 0.38), 14, 1, trim).rect(O(-7 + tx), y0 + Math.round(h * 0.68), 14, 1, trim);
  } else {
    // tank top: fur at the neckline and shoulders, white trim round the neck and hem
    sp.rect(O(-7 + tx), y0 + h - 1, 14, 1, trim);
    sp.part().rect(O(-3 + tx), y0, 6, 2, fur).rect(O(-2 + tx), y0 + 2, 4, 1, fur);
    sp.dot(O(-4 + tx), y0, trim).dot(O(-3 + tx), y0 + 2, trim).dot(O(-2 + tx), y0 + 3, trim).dot(O(-1 + tx), y0 + 3, trim).dot(O(tx), y0 + 3, trim).dot(O(1 + tx), y0 + 3, trim).dot(O(2 + tx), y0 + 2, trim).dot(O(3 + tx), y0, trim);
  }
  if (c.emblem) sp.pattern(c.emblem, O(-2 + tx), y0 + 5, { W: [trim, 2] });
  sp.part().art(foe.rows, O(-8 + tx + p.hdx / 3), Q(-28 + ty + p.hdy / 3) - (foe.rows.length - 13));
  const order = p.L.s > p.R.s ? ["R", "L"] : ["L", "R"];
  const out = {};
  for (const side of order) {
    const sg = side === "L" ? -1 : 1, g = p[side];
    const sx = O(sg * 8 + tx), sy = Q(-13 + ty);
    const a = reach(sx, sy, O(g.x / 3 + tx * 0.5), Q(g.y / 3 + ty), 7.6, 7.6, -sg);
    const sleeve = c.jacket ? shirt : fur;
    sp.part().oval(sx, sy, 2.6, 2.6, sleeve).line(sx, sy, a.ex, a.ey, 3, sleeve).line(a.ex, a.ey, a.gx, a.gy, 3, fur);
    sprGlove(sp, a.gx, a.gy, a.ex, a.ey, 3.1 * g.s, glove, cuff, -sg);
    if (c.gloveLines) { const r = 3.1 * g.s; sp.dot(a.gx - r * 0.5, a.gy + 0.5, fold, 1).dot(a.gx, a.gy - r * 0.1, fold, 1).dot(a.gx + r * 0.45, a.gy + r * 0.4, fold, 1); } // creased paper
    out[side] = { x: a.gx - FOE_SPR.ox, y: a.gy - FOE_SPR.oy };
  }
  return out;
}
function buildFoeDown(sp, c) {
  sp.clear();
  const O = (x) => FOE_SPR.ox + x, Q = (y) => FOE_SPR.oy + y;
  const fur = sp.material(c.fur, true), shirt = sp.material(c.shirt, true), shorts = sp.material(c.shorts, true);
  const shoe = sp.material([44, 38, 52]), glove = sp.material(c.gloves, true), cuff = sp.material([236, 236, 236]);
  if (c.tailKind) { const tail = sp.material(c.tail, true); sp.part().line(O(20), Q(5), O(26), Q(8), c.tailKind === "fox" ? 4 : 2, tail).line(O(26), Q(8), O(30), Q(6), c.tailKind === "fox" ? 4 : 2, tail); }
  sp.part().rect(O(10), Q(-1), 10, 3, fur); sp.part().rect(O(10), Q(3), 10, 3, fur);
  sp.part().rect(O(19), Q(-2), 3, 4, shoe); sp.part().rect(O(19), Q(3), 3, 4, shoe);
  sp.part().rect(O(4), Q(-3), 7, 10, shorts);
  sp.part().rect(O(-11), Q(-3), 15, 10, shirt);
  sp.part().art(foe.rows, O(-24), Q(-5) - (foe.rows.length - 13));
  sprGlove(sp, O(-5), Q(-1), O(-9), Q(2), 3, glove, cuff, 0);
  sprGlove(sp, O(1), Q(4), O(-3), Q(4), 3, glove, cuff, 0);
}

function drawFoe() {
  const F = f?.foe, t = fx.frame;
  const act = F ? (f.phase === "foedown" || (f.phase === "done" && f.result?.win) ? "down" : F.act) : "guard";
  const white = fx.flashFoe > 0;
  if (!foeSf) foeSf = { ...sprSurface(FOE_SPR.w, FOE_SPR.h), w: FOE_SPR.w, h: FOE_SPR.h };
  if (act === "down") { buildFoeDown(foeSf.spr, foe.c); blitSprite(foeSf, S.foeX, S.foeHip + 24, FOE_SPR.ox, FOE_SPR.oy, 3, white); return; }
  const p = foePose(F || { act: "guard" }, act, t);
  const k = p.s >= 1.15 ? 4 : 3;
  const g = buildFoe(foeSf.spr, p, foe.c);
  const ax = S.foeX + p.x, ay = S.foeHip + p.y;
  blitSprite(foeSf, ax, ay, FOE_SPR.ox, FOE_SPR.oy, k, white);
  if (F?.pumps && (act === "pump" || act === "tell" || act === "guard")) {
    // 📈 one green candle per pump over his head
    for (let i = 0; i < F.pumps; i++) { const cx = ax + (13 + i * 3) * k, hgt = (3 + i * 2) * k, cy = ay - 18 * k - hgt; /* beside his head, growing */ rect(cx, cy - k, Math.max(1, k / 3), hgt + 2 * k, "#7dffb0"); rect(cx - k, cy, 2 * k + 1, hgt, "#2ecc71"); }
  }
  const blinkSide = act === "tell" && F.t < F.atk.tell * 0.6 && Math.floor(F.t / 4) % 2 === 0 ? F.atk.side : null;
  if (blinkSide) { const q = g[blinkSide]; rect(ax + q.x * k - 1, ay + q.y * k - 1, 3, 3, "#fff"); }
  if (act === "open") {
    const hx = ax + (p.lean + p.hdx) / 3 * k, hy = ay - 23 * k;
    for (let i = 0; i < 3; i++) { const a = t / 6 + (i * Math.PI * 2) / 3, sx = hx + Math.cos(a) * 18, sy = hy + Math.sin(a) * 4; rect(sx - 1, sy, 3, 1, "#FFD23F"); rect(sx, sy - 1, 1, 3, "#FFD23F"); }
    if (Math.floor(t / 12) % 2) rect(hx + 24, hy + 14 + (t % 12) / 3, 2, 3, "#9fd8ff");
  }
  if (act === "taunt" && Math.floor(t / 15) % 2 === 0) {
    const hx = ax - 14 * k, hy = ay - 31 * k;
    rect(hx, hy, 9, 9, C.out); rect(hx + 1, hy + 1, 7, 7, "#fff"); rect(hx + 4, hy + 2, 1, 3, C.out); rect(hx + 4, hy + 6, 1, 1, C.out);
  }
}

// ── Your boxer (from behind, smaller than the opponent so his whole upper body stays in view) ──
const ME_GUARD = { x: 0, y: 0, s: 1, lean: 0, crouch: 0, hdx: 0, hdy: 0, L: { x: -17, y: -28, s: 0.85 }, R: { x: 17, y: -28, s: 0.85 } };
function mePose(M, t) {
  let p = pose(ME_GUARD, { y: Math.floor(t / 30) % 2 });
  if (!M) return p;
  if (M.act === "dodge" || M.act === "duck") {
    const k = evadeAmount(M.t);
    if (M.act === "dodge") { const sg = M.side === "L" ? -1 : 1; p.x = sg * 24 * k; p.lean = sg * 4 * k; }
    else { p.crouch = 11 * k; p.L.y += 8 * k; p.R.y += 8 * k; }
  } else if (M.act === "block") { p.L = { x: -5, y: -37, s: 0.9 }; p.R = { x: 5, y: -37, s: 0.9 }; }
  else if (M.act === "hurt" && M.t < 10) { p.y += 3; p.hdx = M.t % 4 < 2 ? 2 : -2; }
  if (M.tired && M.act !== "block") { p.L.y += 8; p.R.y += 8; }
  if (M.act === "punch") {
    const P = PUNCH[M.k], sg = M.side === "L" ? -1 : 1;
    let k;
    if (M.t < P.s) k = -0.25 * (M.t / P.s); else if (M.t < P.s + P.a) k = 1; else k = 1 - (M.t - P.s - P.a) / P.r;
    const kk = Math.max(0, k);
    // lean in and up toward him; the glove aims at his body/head
    p.y -= 38 * kk; p.s = 1 - 0.08 * kk; p.lean = sg * 3 * kk;
    if (M.k === "upper") { p.crouch = -4 * kk; p.y -= 6 * kk; }
    const aimX = S.foeX + (M.k === "hook" ? -sg * 2 : sg * 7), aimY = S.foeHip - (M.k === "jab" ? 24 : M.k === "hook" ? 36 : 42);
    const ax = S.playerX + p.x, ay = S.playerHip + p.y;
    const g = p[M.side];
    const tx = (aimX - ax) / p.s, ty = (aimY - ay) / p.s;
    const wind = M.k === "hook" ? { x: sg * 24, y: -26 } : M.k === "upper" ? { x: sg * 10, y: -12 } : { x: g.x, y: g.y + 4 };
    if (k < 0) { g.x = lerp(g.x, wind.x, -k * 4); g.y = lerp(g.y, wind.y, -k * 4); }
    else { g.x = lerp(wind.x, tx, kk); g.y = lerp(wind.y, ty, kk); g.s = 0.85 - 0.15 * kk; }
  }
  const won = f && f.phase === "done" && f.result?.win;
  if (f && (f.phase === "foedown" || won)) { p.x += 58; if (won) { p.L = { x: -10, y: -50, s: 0.85 }; p.R = { x: 10, y: -50, s: 0.85 }; } }
  if (f && (f.phase === "mydown" || (f.phase === "done" && f.result && !f.result.win && f.result.how !== "DEC" && f.result.how !== "DRAW"))) { p.crouch = 14; p.y += 6; p.L = { x: -14, y: -8, s: 0.85 }; p.R = { x: 14, y: -8, s: 0.85 }; }
  return p;
}

// Your fighter at the PFP's own proportions: the head is ~10 cells wide, the body narrower (as in
// the NFT's bottom rows), drawn ×3 like the opponent. Pose numbers are canvas px → cells = /ME_K.
const ME_K = 3;
function headBox(rows) {
  let x0 = 99, x1 = -1, y1 = -1;
  rows.forEach((r, y) => r.forEach((c, x) => { if (c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } }));
  return { cx: (x0 + x1 + 1) / 2, bottom: y1 + 1 };
}
function buildMe(sp, p, look, punching = null) {
  sp.clear();
  const O = (x) => ME_SPR.ox + x, Q = (y) => ME_SPR.oy + y;
  const o = look.outfit, bare = o.body === "fur";
  const fur = sp.material(look.fur, true), shorts = sp.material(look.shorts, true), shoe = sp.material(look.shoes, true);
  const glove = sp.material(look.gloves, true), cuff = sp.material([236, 236, 236]);
  const main = bare ? fur : sp.material(o.main, true);
  const acc = o.accent ? sp.material(o.accent) : null, chain = o.chain ? sp.material(o.chain) : null;
  const upper = o.sleeve === "none" ? fur : main, lower = o.sleeve === "long" ? main : fur;
  const tx = p.lean / ME_K, ty = p.crouch / ME_K, legH = Math.max(2, Math.round(4 - ty * 0.4));
  sp.part().rect(O(-3), Q(3), 2, legH, fur); sp.part().rect(O(1), Q(3), 2, legH, fur);
  sp.part().rect(O(-3.5), Q(3 + legH), 3, 2, shoe); sp.part().rect(O(0.5), Q(3 + legH), 3, 2, shoe);
  sp.part().taper(O(0), Q(0), 8, 9, 3, shorts);
  for (let x = -4; x < 4; x++) sp.dot(O(x), Q(0), shorts, 3);
  // back of the outfit (or bare fur), with its trait detail
  const w = 9, x0 = O(tx) - 4, y0 = Q(-7 + ty), h = Math.max(4, Math.round(7 - ty));
  sp.part().taper(O(tx), y0, w, 8, h, main);
  drawOutfitBack(sp, look, { main, accent: acc, chain, fur }, x0, y0, w, h);
  const out = {};
  for (const side of ["L", "R"]) {
    const sg = side === "L" ? -1 : 1, g = p[side];
    const sx = O(sg * 3.5 + tx), sy = Q(-6 + ty);
    const a = reach(sx, sy, O(g.x / ME_K + tx * 0.5), Q(g.y / ME_K + ty), 7, 7, -sg);
    sp.part().oval(sx, sy, 1.6, 1.6, upper).line(sx, sy, a.ex, a.ey, 2, upper);
    sp.part().line(a.ex, a.ey, a.gx, a.gy, 2, lower);
    out[side] = { a, s: g.s };
  }
  if (o.hood) sp.part().taper(O(tx), Q(-9 + ty), 7, 9, 2, main);
  // From behind, the gloves are in front of the face: drawn before the head, peeking out at its
  // sides; a punch carries the glove up past the head.
  const gloveOf = (side) => { const { a, s } = out[side]; sprGlove(sp, a.gx, a.gy, a.ex, a.ey, 2.9 * s, glove, cuff, 0); out[side] = { x: a.gx - ME_SPR.ox, y: a.gy - ME_SPR.oy }; };
  for (const side of ["L", "R"]) if (side !== punching) gloveOf(side);
  const hb = me.headBox || (me.headBox = headBox(me.looks.back));
  sp.part().art(me.looks.back, O(tx + p.hdx / ME_K) - hb.cx, Q(-6 + ty + p.hdy / ME_K) - hb.bottom);
  if (punching) gloveOf(punching); // a thrown punch is out in front of the head
  return out;
}

function drawMe() {
  const M = f?.me;
  const white = fx.flashMe > 0;
  const p = mePose(M, fx.frame);
  if (!meSf) meSf = { ...sprSurface(ME_SPR.w, ME_SPR.h), w: ME_SPR.w, h: ME_SPR.h };
  const g = buildMe(meSf.spr, p, me.look, M?.act === "punch" ? M.side : null);
  const ax = S.playerX + p.x, ay = S.playerHip + p.y;
  blitSprite(meSf, ax, ay, ME_SPR.ox, ME_SPR.oy, ME_K, white);
  if (M?.tired && Math.floor(fx.frame / 10) % 2) { rect(ax + 12, ay - 44, 2, 3, "#9fd8ff"); rect(ax - 14, ay - 40, 2, 3, "#9fd8ff"); }
  if (M?.act === "punch") { const q = g[M.side]; fx.meGlove = { x: ax + q.x * ME_K, y: ay + q.y * ME_K }; }
}

function draw() {
  fx.frame++;
  ctx.setTransform(OVER, 0, 0, OVER, 0, 0);
  ctx.save();
  if (fx.shake > 0) { fx.shake--; const m = fx.shakeMag; ctx.translate((fx.frame % 2 ? m : -m) * (fx.shake / 8), (fx.frame % 3 - 1) * m * 0.5); }
  if (!draw3d()) {
    // 3D still loading: a plain navy ring, never a flash of the pixel game
    if (VIEW3D) { ctx.fillStyle = "#0e1a33"; ctx.fillRect(-8, -8, W + 16, H + 16); }
    else { drawRing(); drawFoe(); drawMe(); }
  }
  if (VIEW3D && ring3d) fx.sparks.length = 0; // 3D draws its own impact star
  for (const s of fx.sparks) {
    if (s.x == null) {
      if (s.who === "foe" && fx.meGlove) { s.x = fx.meGlove.x; s.y = fx.meGlove.y - 4; }
      else if (s.who === "foe") { s.x = S.foeX; s.y = S.foeHip - 40; }
      else { s.x = S.playerX; s.y = S.playerHip - 34; }
    }
    const r = 9 - s.t;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) rect(s.x + ax * r, s.y + ay * r, 2, 2, s.t > 3 ? "#fff" : "#FFD23F");
    s.t--;
  }
  fx.sparks = fx.sparks.filter((s) => s.t > 0);
  const tk = tokenAt();
  if (tk) {
    // A spinning golden coin: its width follows the spin; a pulsing ring says "tap me".
    const cx = Math.round(tk.x), cy = Math.round(tk.y), wob = Math.abs(Math.cos(fx.frame / 5));
    const rw = Math.max(1, Math.round(7 * wob)), rh = 7;
    ctx.fillStyle = "#2a1a00"; ctx.beginPath(); ctx.ellipse(cx, cy, rw + 1, rh + 1, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#FFC21A"; ctx.beginPath(); ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2); ctx.fill();
    if (rw > 3) { ctx.fillStyle = "#FFE88A"; ctx.fillRect(cx - 1, cy - 4, 2, 8); }
    const ring = 10 + ((fx.frame >> 1) % 8);
    ctx.strokeStyle = `rgba(255,214,70,${0.9 - (ring - 10) / 9})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx + 0.5, cy + 0.5, ring, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
  if (fx.red > 0) { ctx.fillStyle = `rgba(255,40,60,${0.05 * fx.red})`; ctx.fillRect(0, 0, W, H); fx.red--; }
  if (fx.flashMe > 0) fx.flashMe--; if (fx.flashFoe > 0) fx.flashFoe--; if (fx.shell > 0) fx.shell--; if (fx.recover > 0) fx.recover--;
}

// 3D view: three.js + box3d.js load on demand; the ring is (re)built for your monke and this opponent.
function load3d() {
  // The site build swaps in box3d's hashed bundle (build-games.mjs LAZY); unbuilt, the plain module.
  const url = typeof __BOX3D_URL__ !== "undefined" ? __BOX3D_URL__ : "/viewer/box3d.js";
  return (ring3dMod ||= import(new URL(url, location.href).href));
}
function draw3d() {
  if (!VIEW3D) return false;
  const key = `${n}:${foeDef.id}:${me.loaded}`;
  if (ring3dFor !== key && foe.c && gridDone) {
    ring3dFor = key;
    const want = key;
    load3d().then(({ createRing3D }) => createRing3D(view3d, { n: me.loaded ? n : 0, meLook: me.look, cast: foe.c, castId: foeDef.cast }))
      .then((r) => { if (ring3dFor === want) { ring3d?.dispose(); ring3d = r; } else r.dispose(); })
      .catch((e) => { console.warn("3D view unavailable", e); });
  }
  if (!ring3d) return false;
  const F = f?.foe, M = f?.me, t = fx.frame;
  const won = !!f && f.phase === "done" && f.result?.win;
  const foeDown = !!F && (f.phase === "foedown" || won);
  const act = F ? F.act : "guard";
  let punch = null;
  if (M?.act === "punch") {
    const P = PUNCH[M.k], k = M.t < P.s ? -0.25 * (M.t / P.s) : M.t < P.s + P.a ? 1 : 1 - (M.t - P.s - P.a) / P.r;
    punch = { side: M.side, kind: M.k, k };
  }
  const meDown = !!f && (f.phase === "mydown" || (f.phase === "done" && f.result && !f.result.win && f.result.how !== "DEC" && f.result.how !== "DRAW"));
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, view.width, view.height); ctx.restore();
  ring3d.render({
    W, H, land, foeP: foeDown ? null : foePose(F || { act: "guard" }, act, t), foeDown,
    meP: mePose(M, t), M, punch, meDown, meWon: won, flashFoe: fx.flashFoe > 0, flashMe: fx.flashMe > 0, shake: fx.shake > 0 ? fx.shakeMag : 0, frame: fx.frame,
  });
  return true;
}

// ── HUD ──
const hudEls = { mehp: $("mehp"), foehp: $("foehp"), stam: $("stam"), time: $("time"), rnd: $("rnd"), mash: $("mash"), mashbar: $("mashbar") };
let hudKey = "";
function hud() {
  if (!f) return;
  const M = f.me, F = f.foe;
  const ready = M.power >= POWER_MAX && f.phase === "fight";
  rec.setLayout({ power: ready ? { ...inputLayout.powerAt } : null });
  const secs = Math.ceil(Math.max(0, f.clock) / 60);
  const key = [M.hp, F.hp, M.st, M.tired, M.power, secs, f.round, f.phase, M.mash].join(",");
  if (key === hudKey) return;
  hudKey = key;
  hudEls.mehp.style.width = Math.max(0, M.hp) + "%";
  hudEls.foehp.style.width = Math.max(0, (F.hp / F.def.hp) * 100) + "%";
  hudEls.stam.className = "pips" + (M.tired ? " gassed" : "");
  hudEls.stam.innerHTML = Array.from({ length: STAM_MAX }, (_, i) => `<i class="${i < M.st ? "" : "off"}"></i>`).join("") + (M.tired ? `<span id="gassed">GASSED</span>` : "");
  hudEls.time.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  hudEls.rnd.textContent = `ROUND ${f.round}`;
  powerEl.classList.toggle("ready", ready);
  powerEl.querySelectorAll(".dots i").forEach((d, i) => d.classList.toggle("on", i < M.power));
  const downMe = f.phase === "mydown";
  hudEls.mash.hidden = !downMe;
  if (downMe) hudEls.mashbar.style.width = Math.min(100, (M.mash / M.need) * 100) + "%";
}

// ── Zone hints (first two fights) ──
function drawZones() {
  const z = $("zones"), { w, h, split } = inputLayout;
  const top = land ? 56 : inputLayout.deckTop + 6;
  z.innerHTML = `<div style="left:0;top:${top}px;width:${w / 2}px;height:${split - top}px">L HOOK</div><div style="left:${w / 2}px;top:${top}px;width:${w / 2}px;height:${split - top}px">R HOOK</div>
    <div style="left:0;top:${split}px;width:${w / 2}px;height:${h - split}px">L JAB</div><div style="left:${w / 2}px;top:${split}px;width:${w / 2}px;height:${h - split}px">R JAB</div>
    <p style="top:${split - 14}px">Swipe ← → dodge · ↓ duck · two thumbs block</p>`;
}
let zonesT = 0;
function showZones(on) { const z = $("zones"); clearTimeout(zonesT); z.classList.toggle("gone", !on); if (on) zonesT = setTimeout(() => z.classList.add("gone"), 25000); }

// ── Cards: title, end, pause ──
const pic = (num) => (num === n && toonPics.me) || bustFor(num) || imageFor(num) || "";
const castPic = {};
const foePic = (id) => castPic[id] || (castPic[id] = toonPics.foes[FOES[id].cast] || rowsCanvas(portraitRows(CAST[FOES[id].cast])).toDataURL());
function rosterStrip() {
  return `<div class="roster">${ROSTER.map((id, i) => {
    const open = unlocked(id), won = DEMO ? i === 0 && beaten > 0 : i < beaten;
    return `<button data-foe="${id}" class="${id === foeDef.id ? "on" : ""} ${open ? "" : "locked"}" ${open ? "" : "disabled"} aria-label="${FOES[id].name}${open ? "" : " (locked)"}">
      <img src="${foePic(id)}" alt=""><i>${open ? (won ? "✓" : i + 1) : "🔒"}</i></button>`;
  }).join("")}</div>`;
}
function titleCard() {
  $("msg").hidden = false;
  $("msg").innerHTML = `<div class="card"><h1>MONKE KO</h1>
    ${rosterStrip()}
    <div class="vs"><img src="${pic(n)}" alt=""><span>VS</span><img src="${foe.pic}" alt=""></div>
    <div class="who"><span>${PLAYER ? `${DEMO ? `<b class="demo">DEMO</b> ` : ""}${PLAYER}` : OWN ? `Monke #${n}` : `<b class="demo">DEMO</b> stand-in Monke #${n}`}</span><span>${foeDef.name}</span></div>
    <div class="blurb">${foeDef.blurb || ""}</div>
    <ul>${padMode ? PAD_HOW : `<li><b>Tap</b> left / right to jab · higher up to hook</li><li><b>Swipe</b> ← → to dodge · ↓ to duck</li><li><b>Two thumbs</b> at once to block</li><li>Counter openings to fill 🍌, then <b>tap the banana</b> to uppercut</li>`}</ul>
    <button class="go">FIGHT${padMode ? " (A)" : ""}</button>
    ${DEMO ? `<div class="note"><b class="demo">FREE DEMO</b> Rookie Rugrat. The full circuit is in the OnlyMonkes app, free with a Saga Monke, and you box as your own monke.</div>` : ""}</div>`;
  $("msg").querySelector(".go").addEventListener("click", () => { audio(); startFight(); });
  $("msg").querySelector(".roster").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-foe]");
    if (!b || b.disabled || b.dataset.foe === foeDef.id) return;
    pickFoe(b.dataset.foe); titleCard();
  });
}
function showEnd() {
  if (!f?.result) return;
  pageState = "done";
  const r = f.result;
  const head = r.how === "DRAW" ? "DRAW" : r.win ? "DEPLOYED" : r.how === "DEC" ? "DECISION LOSS" : `${r.how}'D`;
  const secs = Math.round(r.ticks / 60);
  const idx = ROSTER.indexOf(foeDef.id), firstWin = r.win && idx === beaten;
  if (firstWin) { beaten = idx + 1; try { localStorage.setItem(CAREER_KEY, String(beaten)); } catch { /* private mode */ } }
  const next = !DEMO && r.win && idx >= 0 && idx + 1 < ROSTER.length ? ROSTER[idx + 1] : null;
  const unlockLine = DEMO ? (r.win ? `<div class="unlock">That's the free demo! ${ROSTER.length - 1} more fighters wait in the OnlyMonkes app.</div>` : "")
    : firstWin ? (next ? `<div class="unlock">🔓 ${FOES[next].name} unlocked</div>` : `<div class="unlock">🏆 Circuit cleared! More opponents are coming.</div>`) : "";
  const demoActs = DEMO && r.win ? `<a class="go" href="${GET_URL}" target="_top">GET ONLYMONKES</a><div class="acts2"><a class="btn" href="${TENSOR_URL}" target="_blank" rel="noopener">GET A SAGA MONKE</a><a class="btn" href="/games" target="_top">MORE GAMES</a></div>` : "";
  $("msg").hidden = false;
  $("msg").innerHTML = `<div class="card"><h1>${head}</h1>
    <div class="vs"><img src="${pic(n)}" alt=""><span>${r.win ? "🏆" : "VS"}</span><img src="${foe.pic}" alt=""></div>
    <div class="stats">${r.win ? `${r.how === "DEC" ? "Won on points" : r.how} · you beat ${foeDef.name}` : `${foeDef.name} wins`} · round ${r.round} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}<br>
    Perfect dodges ${r.perfects} · counters ${r.counters}${r.tokens ? " · 🪙 golden token" : ""} · damage ${r.dealt} dealt / ${r.taken} taken</div>
    ${unlockLine}
    ${next ? `<button class="go next">NEXT: ${FOES[next].name.toUpperCase()}</button>` : ""}
    ${demoActs}
    <div class="acts2"><button class="again">FIGHT AGAIN</button><button class="circuit">CIRCUIT</button></div></div>`;
  $("msg").querySelector(".next")?.addEventListener("click", () => { audio(); pickFoe(next); startFight(); });
  $("msg").querySelector(".again").addEventListener("click", () => { audio(); startFight(); });
  $("msg").querySelector(".circuit").addEventListener("click", () => { pageState = "title"; f = null; titleCard(); });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: "box", event: "end", foe: foeDef.id, win: r.win, how: r.how, ticks: r.ticks }));
}
function menu() {
  const seg = (k, vals) => `<div class="seg">${vals.map(([v, l]) => `<button data-k="${k}" data-v="${v}" class="${opts[k] === v ? "on" : ""}">${l}</button>`).join("")}</div>`;
  $("menu").innerHTML = `<div class="card"><h2>Paused</h2>
    <div class="row">Swipe distance ${seg("swipe", [[16, "Short"], [24, "Normal"], [32, "Long"]])}</div>
    <div class="row">Vibration ${seg("vibe", [[true, "On"], [false, "Off"]])}</div>
    <div class="row">Sound ${seg("sound", [[true, "On"], [false, "Off"]])}</div>
    <div class="row">Screen shake ${seg("motion", [[true, "On"], [false, "Off"]])}</div>
    <div class="row">Control hints ${seg("hints", [[true, "On"], [false, "Off"]])}</div>
    <div class="acts"><button class="resume">RESUME</button><button class="restart">RESTART FIGHT</button></div></div>`;
}
$("menu").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.k) {
    const k = b.dataset.k, raw = b.dataset.v;
    opts[k] = raw === "true" ? true : raw === "false" ? false : +raw;
    saveOpts();
    if (k === "swipe") rec.setOption("swipePx", opts.swipe);
    if (k === "hints") showZones(opts.hints && pageState === "fight");
    menu();
    return;
  }
  if (b.classList.contains("resume")) togglePause(false);
  if (b.classList.contains("restart")) { togglePause(false); startFight(); }
});
function togglePause(on = !paused) {
  if (pageState !== "fight") return;
  paused = on;
  rec.reset(performance.now());
  if (f?.me.blockHeld) input(f, { a: "block", on: false });
  $("menu").hidden = !paused;
  if (paused) menu(); else dropStaleInput();
  lastT = performance.now();
}
$("pause").addEventListener("click", (e) => { e.stopPropagation(); togglePause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) togglePause(true); });

// ── Debug ──
function pct(a, p) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; }
function frameStats() { const a = Array.from(frameTimes).filter((v) => v > 0); const avg = a.reduce((s, v) => s + v, 0) / (a.length || 1); return { fps: avg ? 1000 / avg : 0, p95: pct(a, 0.95) }; }
let dbgN = 0;
function debugPanel() {
  if (++dbgN % 10) return;
  const fs = frameStats();
  const acts = rec.recent().slice(-5).map((a) => a.a + (a.k ? ":" + a.k : "") + (a.side ? ":" + a.side : "") + (a.cancel ? "*" : "") + (a.on != null ? (a.on ? "+" : "-") : "")).join(" ");
  $("dbg").hidden = false;
  $("dbg").textContent = `fps ${fs.fps.toFixed(0)} · frame p95 ${fs.p95.toFixed(1)} ms\nlatency med ${pct(latency, 0.5).toFixed(0)} · p95 ${pct(latency, 0.95).toFixed(0)} ms (n ${latency.length})\n${f ? `${f.phase} t${f.tick} me:${f.me.act}${f.me.t} foe:${f.foe.act}${f.foe.t}` : pageState}\n${acts}`;
}

// ── Hook for play-tests (window.__box) ──
const api = {
  hold: false,
  get state() { if (pageState !== "fight" || !f) return pageState; return f.phase === "mydown" || f.phase === "foedown" ? "down" : f.phase; },
  get fight() { return f; },
  get tick() { return f?.tick ?? 0; },
  get input() { return rec.recent(); },
  get latency() { return latency.slice(); },
  get fps() { return frameStats().fps; },
  get frameMs() { return frameStats().p95; },
  get layout() { return { ...inputLayout, land, W, H }; },
  get n() { return n; },
  get own() { return OWN; },
  get monkeLoaded() { return me.loaded; },
  fighter() { return me.look; },
  get foe() { return foeDef.id; },
  get beaten() { return beaten; },
  pickFoe(id) { if (FOES[id]) { pickFoe(id); if (pageState !== "fight") titleCard(); } },
  looks() { return { fur: hex(me.looks.fur), cloth: hex(me.looks.cloth), back: [...palette(me.looks.back)] }; },
  /** Colours actually on the canvas inside the player's head box (likeness check). */
  drawnPlayerColours() {
    for (let i = 0; i < 4; i++) draw(); // let hit flashes fade
    const x0 = Math.max(0, S.playerX - 12), y0 = S.playerHip - 42;
    const d = ctx.getImageData(x0, y0, 24, 20).data, out = new Set();
    for (let i = 0; i < d.length; i += 4) out.add(hex([d[i], d[i + 1], d[i + 2]]));
    return [...out];
  },
  start() { startFight(); },
  hash() { return f ? fightHash(f) : null; },
  /** Start a clean latency sample (drops queued input too). */
  clearLatency() { latency.length = 0; dropStaleInput(); },
  replayHash(log) { return fightHash(replay({ seed: 1, foe: foeDef.id, log, roundSeconds: OPTIONS.roundSeconds })); },
  get view3d() { return !!ring3d; },
  token() { return f ? { left: f.token, used: f.tokenUsed, streak: f.me.streak, got: f.me.tokens } : null; },
  OPTIONS,
  step(k = 1) { for (let i = 0; i < k; i++) tick(); draw(); hud(); },
  TICK: TICK_MS, ROUND_TICKS,
};
window.__box = api;

// ── Go ──
$("mepic").src = pic(n); $("foepic").src = foe.pic;
$("mename").textContent = PLAYER ? PLAYER : OWN ? `Monke #${n}` : `DEMO · #${n}`; $("foename").textContent = foeDef.name;
addEventListener("resize", layout);
layout();
landscapeButton($("landbtn"), "box");
if (AUTO) startFight(); else titleCard();
requestAnimationFrame(frame);
