/**
 * Monke KO page (M0/M1, 2026-12-12): fixed 60 Hz rules (box-sim.js) drawn on a small pixel canvas
 * scaled by whole device pixels, touch controls from box-input.js, sounds made in WebAudio,
 * optional vibration. See box.html for the controls and URL flags.
 */
import { imageFor, loadImage, readGrid } from "/viewer/monkeImage.js";
import { solidFromPx } from "/viewer/blockShape.js";
import { landscapeButton } from "/viewer/landscape.js";
import { createRecognizer } from "/viewer/box-input.js";
import { looksFromGrid, palette, hex } from "/viewer/box-looks.js";
import { FOES } from "/viewer/box-foes.js";
import { createFight, input, step, autopilot, replay, fightHash, TICK_MS, PUNCH, EVADE, ROUND_TICKS, POWER_MAX, STAM_MAX } from "/viewer/box-sim.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTO = params.has("auto");
const DEBUG = params.has("debug");
const inApp = !!(window.ReactNativeWebView && window.__ONLYMONKES_APP === 1);

// ── Options (‖ menu) ──
const OPT_KEY = "om:box:opts";
const reducedDefault = matchMedia("(prefers-reduced-motion: reduce)").matches;
const opts = { swipe: 24, vibe: true, sound: true, motion: !reducedDefault, hints: true };
try { Object.assign(opts, JSON.parse(localStorage.getItem(OPT_KEY) || "{}")); } catch { /* fresh */ }
const saveOpts = () => { try { localStorage.setItem(OPT_KEY, JSON.stringify(opts)); } catch { /* private mode */ } };

// ── Your monke ──
let n = parseInt(params.get("n") || "", 10);
const OWN = !!imageFor(n);
if (!OWN) { do n = 1 + Math.floor(Math.random() * 8888); while (!imageFor(n)); }
const foeDef = FOES.rookie;
const foeN = foeDef.n === n ? foeDef.alt : foeDef.n;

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
function frontRows(g) { return g.px.slice(0, 13).map((r, y) => r.map((c, x) => (g.solid[y][x] ? c.slice(0, 3) : null))); }
const me = { looks: null, head: null, headW: null, headD: null, loaded: false };
const foe = { looks: null, head: null, headW: null, headD: null, loaded: false };
// head = the art, headW = white silhouette (hit flash), headD = dark silhouette (outline)
function setMe(g, loaded) { me.looks = looksFromGrid(g.px, g.solid); me.head = rowsCanvas(me.looks.back); me.headW = rowsCanvas(me.looks.back, "#fff"); me.headD = rowsCanvas(me.looks.back, "#0b0710"); me.loaded = loaded; }
function setFoe(g, loaded) { foe.looks = looksFromGrid(g.px, g.solid); const rows = frontRows(g); foe.head = rowsCanvas(rows); foe.headW = rowsCanvas(rows, "#fff"); foe.headD = rowsCanvas(rows, "#0b0710"); foe.loaded = loaded; }
setMe(standInGrid([110, 92, 98], [70, 70, 90]), false);
setFoe(standInGrid([150, 110, 70], [40, 40, 40]), false);
gridFor(n).then((g) => setMe(g, true)).catch(() => {});
gridFor(foeN).then((g) => setFoe(g, true)).catch(() => {});

// ── Canvas + layout ──
const view = $("view");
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
  if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
  const dpr = devicePixelRatio || 1;
  const top = land ? 0 : Math.round(Math.min(104, h * 0.12));
  const maxH = land ? h : h * 0.62;
  const scale = Math.max(1, Math.floor(Math.min((w * dpr) / W, (maxH * dpr) / H)));
  const cw = (W * scale) / dpr, ch = (H * scale) / dpr;
  view.style.width = cw + "px"; view.style.height = ch + "px";
  view.style.left = Math.round((w - cw) / 2) + "px"; view.style.top = (land ? Math.round((h - ch) / 2) : top) + "px";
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
addEventListener("pointerdown", (e) => { if (isUi(e)) return; audio(); lastInputAt = e.timeStamp; rec.down(e.pointerId, e.clientX, e.clientY, e.timeStamp); }, { passive: true });
addEventListener("pointermove", (e) => { if (isUi(e)) return; rec.move(e.pointerId, e.clientX, e.clientY, e.timeStamp); }, { passive: true });
addEventListener("pointerup", (e) => rec.up(e.pointerId, e.clientX, e.clientY, e.timeStamp), { passive: true });
addEventListener("pointercancel", (e) => rec.cancel(e.pointerId, e.timeStamp), { passive: true });
addEventListener("contextmenu", (e) => e.preventDefault());
const keyQueue = [];
const KEYS = {
  KeyA: { a: "dodge", side: "L" }, ArrowLeft: { a: "dodge", side: "L" }, KeyD: { a: "dodge", side: "R" }, ArrowRight: { a: "dodge", side: "R" },
  KeyS: { a: "duck" }, ArrowDown: { a: "duck" }, KeyJ: { a: "punch", k: "jab", side: "L" }, KeyK: { a: "punch", k: "jab", side: "R" },
  KeyU: { a: "punch", k: "hook", side: "L" }, KeyI: { a: "punch", k: "hook", side: "R" }, KeyE: { a: "power" }, ArrowUp: { a: "up" },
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
const TELL_SOUND = { jab: () => tone(660, 0.06), hook: () => { tone(520, 0.06); }, upper: () => { tone(400, 0.06); setTimeout(() => tone(400, 0.06), 90); } };
const buzz = (p) => { if (!opts.vibe || navigator.userActivation?.hasBeenActive === false) return; try { navigator.vibrate?.(p); } catch { /* not allowed */ } };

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
  f = createFight({ seed: 1, foe: foeDef.id });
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
      case "end": setTimeout(showEnd, 1200); break;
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
  for (const a of acts) { input(f, a); if (a.t) pendingLat.push(a.t); }
  if (AUTO) for (const a of autopilot(f)) input(f, a);
  step(f);
  handleEvents(f.events);
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(100, now - lastT); lastT = now;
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
function line(x0, y0, x1, y1, wdt, col) {
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(1, wdt); ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(Math.round(x0), Math.round(y0)); ctx.lineTo(Math.round(x1), Math.round(y1)); ctx.stroke();
}
function glove(x, y, scale, col, dark, white = false, blink = false) {
  const w = Math.max(4, Math.round(14 * scale)), h = Math.max(4, Math.round(12 * scale));
  const gx = Math.round(x - w / 2), gy = Math.round(y - h / 2);
  rect(gx - 1, gy, w + 2, h, blink ? "#fff" : C.out); rect(gx, gy - 1, w, h + 2, blink ? "#fff" : C.out);
  rect(gx, gy + 1, w, h - 2, white ? "#fff" : col);
  rect(gx + 1, gy, w - 2, h, white ? "#fff" : col);
  if (!white) { rect(gx + 1, gy + h - Math.max(2, Math.round(h / 4)), w - 2, Math.max(2, Math.round(h / 4)), dark); rect(gx + 2, gy + 2, Math.max(1, Math.round(w / 4)), Math.max(1, Math.round(h / 6)), "rgba(255,255,255,0.45)"); rect(gx + w - Math.round(w / 3), gy + Math.round(h / 3), 1, Math.round(h / 3), dark); }
}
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

/** Two-bone arm from the shoulder toward the glove; returns where the glove actually ends up. */
function arm(sx, sy, gx, gy, a, b, bend, wdt, col, outline) {
  let dx = gx - sx, dy = gy - sy, d = Math.hypot(dx, dy) || 0.001;
  const max = (a + b) * 0.98;
  if (d > max) { gx = sx + (dx / d) * max; gy = sy + (dy / d) * max; dx = gx - sx; dy = gy - sy; d = max; }
  const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const ang = Math.atan2(dy, dx) + bend * Math.acos(cos);
  const ex = sx + Math.cos(ang) * a, ey = sy + Math.sin(ang) * a;
  if (outline) { line(sx, sy, ex, ey, wdt + 2, C.out); line(ex, ey, gx, gy, wdt + 2, C.out); }
  else { line(sx, sy, ex, ey, wdt, col); line(ex, ey, gx, gy, wdt, col); }
  return { x: gx, y: gy };
}
function outlinedImage(img, dark, x, y, w, h) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(dark, x + ox, y + oy, w, h);
  ctx.drawImage(img, x, y, w, h);
}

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
const FOE_GUARD = { x: 0, y: 0, s: 1, lean: 0, crouch: 0, hdx: 0, hdy: 0, L: { x: -14, y: -48, s: 1 }, R: { x: 14, y: -48, s: 1 } };
function foeWindup(k, side) {
  const sg = side === "L" ? -1 : 1, G = side;
  if (k === "jab") return pose(FOE_GUARD, { lean: sg * 3, s: 0.97, y: -2, [G]: { x: sg * 20, y: -56, s: 1 } });
  if (k === "hook") return pose(FOE_GUARD, { lean: -sg * 6, crouch: 2, [G]: { x: sg * 38, y: -44, s: 1.05 } });
  return pose(FOE_GUARD, { crouch: 9, lean: sg * 2, [G]: { x: sg * 16, y: -6, s: 1 } });
}
function foeStrike(k, side, whiff = false) {
  const sg = side === "L" ? -1 : 1, G = side, w = whiff ? 1.06 : 1;
  if (k === "jab") return pose(FOE_GUARD, { s: 1.3 * w, y: 16 * w, lean: -sg * 2, [G]: { x: sg * 4, y: 0, s: 1.85 } });
  if (k === "hook") return pose(FOE_GUARD, { s: 1.28 * w, y: 14 * w, lean: -sg * 7, [G]: { x: -sg * 8, y: -4, s: 1.85 } });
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
  else if (act === "hurt") { p = lerpPose(FOE_HURT, FOE_GUARD, ease(F.t / F.wait)); p.hdx = F.t < 6 ? (fx.hitSide === "L" ? 4 : -4) : 0; }
  else p = fx.shell > 0 ? pose(FOE_SHELL, {}) : pose(FOE_GUARD, {});
  if (act === "guard" || act === "open") { p.x += Math.sin(t / 45) * 3; p.y += Math.floor(t / 20) % 2; p.L.y += Math.floor(t / 20) % 2 ? 1 : 0; }
  if (fx.recover > 0 && fx.recoverPose) p = lerpPose(p, fx.recoverPose, ease(fx.recover / RECOVER_FRAMES));
  return p;
}

function foeParts(p, white, outline) {
  const L = foe.looks, s = p.s, ax = S.foeX + p.x, ay = S.foeHip + p.y;
  const X = (lx) => ax + lx * s, Y = (ly) => ay + ly * s;
  const fur = white ? "#fff" : hex(L.fur), cloth = white ? "#fff" : hex(L.cloth), clothD = white ? "#fff" : hex(L.clothDark);
  const shorts = white ? "#fff" : foeDef.shorts;
  const o = outline ? 1 : 0, R = (x, y, w, h, c) => rect(x - o, y - o, w + 2 * o, h + 2 * o, outline ? C.out : c);
  const tx = p.lean, ty = p.crouch;
  // legs + shoes
  R(X(-15), Y(14), 11 * s, 26 * s, fur); R(X(4), Y(14), 11 * s, 26 * s, fur);
  R(X(-17), Y(38), 14 * s, 5 * s, outline ? C.out : white ? "#fff" : C.shoe); R(X(3), Y(38), 14 * s, 5 * s, outline ? C.out : white ? "#fff" : C.shoe);
  // shorts
  R(X(-23), Y(0), 46 * s, 16 * s, shorts);
  if (!outline && !white) { rect(X(-23), Y(0), 46 * s, 2 * s, "rgba(255,255,255,0.35)"); rect(X(-1), Y(3), 2 * s, 12 * s, "rgba(0,0,0,0.25)"); }
  // torso (leans and crouches)
  R(X(-22 + tx), Y(-44 + ty), 44 * s, (46 - ty) * s, cloth);
  if (!outline && !white) { rect(X(-22 + tx), Y(-44 + ty), 5 * s, (46 - ty) * s, clothD); rect(X(17 + tx), Y(-44 + ty), 5 * s, (46 - ty) * s, clothD); rect(X(-12 + tx), Y(-38 + ty), 24 * s, 2 * s, "rgba(255,255,255,0.12)"); }
  // head (the monke's own art) sits on the shoulders
  const hx = X(-24 + tx + p.hdx), hy = Y(-82 + ty + p.hdy), hw = 48 * s, hh = 39 * s;
  if (outline) { for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(foe.headD, Math.round(hx + ox), Math.round(hy + oy), Math.round(hw), Math.round(hh)); }
  else ctx.drawImage(white ? foe.headW : foe.head, Math.round(hx), Math.round(hy), Math.round(hw), Math.round(hh));
  // arms (fixed length) — the glove ends where the arm can reach
  const out = {};
  for (const side of ["L", "R"]) {
    const sg = side === "L" ? -1 : 1, g = p[side];
    out[side] = arm(X(sg * 20 + tx), Y(-40 + ty), X(g.x + tx * 0.5), Y(g.y + ty), 22 * s, 22 * s, sg * -1, 8 * s, fur, outline);
  }
  return out;
}

function drawFoe() {
  const F = f?.foe, t = fx.frame;
  const act = F ? (f.phase === "foedown" || (f.phase === "done" && f.result?.win) ? "down" : F.act) : "guard";
  const white = fx.flashFoe > 0;
  if (act === "down") {
    // Flat on the canvas, feet toward you.
    const L = foe.looks, y = S.foeHip + 24, x = S.foeX - 26;
    rect(x - 1, y - 1, 82, 18, C.out);
    rect(x, y, 40, 16, white ? "#fff" : hex(L.cloth)); rect(x + 40, y, 16, 16, white ? "#fff" : foeDef.shorts);
    rect(x + 56, y + 1, 22, 6, white ? "#fff" : hex(L.fur)); rect(x + 56, y + 9, 22, 6, white ? "#fff" : hex(L.fur));
    rect(x + 77, y, 4, 7, C.shoe); rect(x + 77, y + 8, 4, 7, C.shoe);
    outlinedImage(white ? foe.headW : foe.head, foe.headD, x - 34, y - 10, 36, 29);
    glove(x + 10, y - 4, 0.9, foeDef.gloves, "#5a1010"); glove(x + 26, y + 18, 0.9, foeDef.gloves, "#5a1010");
    return;
  }
  const p = foePose(F || { act: "guard" }, act, t);
  foeParts(p, false, true);
  const g = foeParts(p, white, false);
  const blinkSide = act === "tell" && F.t < F.atk.tell * 0.6 && Math.floor(F.t / 4) % 2 === 0 ? F.atk.side : null;
  if (act === "open") {
    const hx = S.foeX + p.x + (p.lean + p.hdx) * p.s, hy = S.foeHip + p.y - 70 * p.s;
    for (let i = 0; i < 3; i++) { const a = t / 6 + (i * Math.PI * 2) / 3, sx = hx + Math.cos(a) * 18, sy = hy + Math.sin(a) * 4; rect(sx - 1, sy, 3, 1, "#FFD23F"); rect(sx, sy - 1, 1, 3, "#FFD23F"); }
    if (Math.floor(t / 12) % 2) rect(hx + 22, hy + 12 + (t % 12) / 3, 2, 3, "#9fd8ff");
  }
  if (act === "taunt" && Math.floor(t / 15) % 2 === 0) {
    const hx = S.foeX + p.x - 34 * p.s, hy = S.foeHip + p.y - 88 * p.s;
    rect(hx, hy, 9, 9, C.out); rect(hx + 1, hy + 1, 7, 7, "#fff"); rect(hx + 4, hy + 2, 1, 3, C.out); rect(hx + 4, hy + 6, 1, 1, C.out);
  }
  // the glove coming at you is drawn last (in front of everything of his)
  const order = p.L.s > p.R.s ? ["R", "L"] : ["L", "R"];
  for (const side of order) glove(g[side].x, g[side].y, p[side].s * p.s, foeDef.gloves, "#5a1010", white, blinkSide === side);
}

// ── Your boxer (from behind, smaller than the opponent so his whole upper body stays in view) ──
const ME_GUARD = { x: 0, y: 0, s: 1, lean: 0, crouch: 0, hdx: 0, hdy: 0, L: { x: -12, y: -31, s: 0.85 }, R: { x: 12, y: -31, s: 0.85 } };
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

function meParts(p, white, outline) {
  const L = me.looks, s = p.s, ax = S.playerX + p.x, ay = S.playerHip + p.y;
  const X = (lx) => ax + lx * s, Y = (ly) => ay + ly * s;
  const fur = white ? "#fff" : hex(L.fur), cloth = white ? "#fff" : hex(L.cloth), clothD = white ? "#fff" : hex(L.clothDark);
  const furD = white ? "#fff" : hex(L.furDark);
  const o = outline ? 1 : 0, R = (x, y, w, h, c) => rect(x - o, y - o, w + 2 * o, h + 2 * o, outline ? C.out : c);
  const tx = p.lean, ty = p.crouch, legH = Math.max(6, 14 - ty * 0.5);
  // legs + shoes, shorts
  R(X(-9), Y(8), 7 * s, legH * s, fur); R(X(2), Y(8), 7 * s, legH * s, fur);
  R(X(-10), Y(7 + legH), 9 * s, 3 * s, outline ? C.out : white ? "#fff" : C.shoe); R(X(1), Y(7 + legH), 9 * s, 3 * s, outline ? C.out : white ? "#fff" : C.shoe);
  R(X(-12), Y(-1), 24 * s, 10 * s, white ? "#fff" : clothD);
  if (!outline && !white) rect(X(-12), Y(-1), 24 * s, 1, "rgba(255,255,255,0.3)");
  // back (shirt), with shoulder blades and spine
  R(X(-12 + tx), Y(-22 + ty), 24 * s, (22 - ty) * s, cloth);
  if (!outline && !white) {
    rect(X(-12 + tx), Y(-22 + ty), 3 * s, (22 - ty) * s, clothD); rect(X(9 + tx), Y(-22 + ty), 3 * s, (22 - ty) * s, clothD);
    rect(X(-0.5 + tx), Y(-18 + ty), 1, 14 * s, clothD);
    rect(X(-8 + tx), Y(-19 + ty), 5 * s, 2, "rgba(255,255,255,0.15)"); rect(X(3 + tx), Y(-19 + ty), 5 * s, 2, "rgba(255,255,255,0.15)");
  }
  R(X(-3 + tx + p.hdx * 0.5), Y(-24 + ty), 6 * s, 4 * s, furD);
  // arms behind the head (the gloves sit beside it)
  const out = {};
  for (const side of ["L", "R"]) {
    const sg = side === "L" ? -1 : 1, g = p[side];
    out[side] = arm(X(sg * 11 + tx), Y(-19 + ty), X(g.x + tx * 0.5), Y(g.y + ty), 20 * s, 20 * s, -sg, 5 * s, fur, outline);
  }
  // back of the head (from your monke's own art)
  const hx = X(-16 + tx + p.hdx), hy = Y(-45 + ty + p.hdy), hw = 32 * s, hh = 26 * s;
  if (outline) { for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(me.headD, Math.round(hx + ox), Math.round(hy + oy), Math.round(hw), Math.round(hh)); }
  else ctx.drawImage(white ? me.headW : me.head, Math.round(hx), Math.round(hy), Math.round(hw), Math.round(hh));
  return out;
}

function drawMe() {
  const M = f?.me;
  const white = fx.flashMe > 0;
  const p = mePose(M, fx.frame);
  meParts(p, false, true);
  const g = meParts(p, white, false);
  if (M?.tired && Math.floor(fx.frame / 10) % 2) { rect(S.playerX + p.x + 12, S.playerHip + p.y - 44, 2, 3, "#9fd8ff"); rect(S.playerX + p.x - 14, S.playerHip + p.y - 40, 2, 3, "#9fd8ff"); }
  for (const side of ["L", "R"]) glove(g[side].x, g[side].y, p[side].s * p.s, C.glove, C.gloveDark, white);
  if (M?.act === "punch") fx.meGlove = g[M.side];
}

function draw() {
  fx.frame++;
  ctx.save();
  if (fx.shake > 0) { fx.shake--; const m = fx.shakeMag; ctx.translate((fx.frame % 2 ? m : -m) * (fx.shake / 8), (fx.frame % 3 - 1) * m * 0.5); }
  drawRing();
  drawFoe();
  drawMe();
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
  ctx.restore();
  if (fx.red > 0) { ctx.fillStyle = `rgba(255,40,60,${0.05 * fx.red})`; ctx.fillRect(0, 0, W, H); fx.red--; }
  if (fx.flashMe > 0) fx.flashMe--; if (fx.flashFoe > 0) fx.flashFoe--; if (fx.shell > 0) fx.shell--; if (fx.recover > 0) fx.recover--;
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
const pic = (num) => imageFor(num) || "";
function titleCard() {
  $("msg").hidden = false;
  $("msg").innerHTML = `<div class="card"><h1>MONKE KO</h1>
    <div class="vs"><img src="${pic(n)}" alt=""><span>VS</span><img src="${pic(foeN)}" alt=""></div>
    <div class="who"><span>Monke #${n}${OWN ? "" : " (stand-in)"}</span><span>${foeDef.name}</span></div>
    <ul><li><b>Tap</b> left / right to jab · higher up to hook</li><li><b>Swipe</b> ← → to dodge · ↓ to duck</li><li><b>Two thumbs</b> at once to block</li><li>Counter openings to fill 🍌, then <b>tap the banana</b> to uppercut</li></ul>
    <button class="go">FIGHT</button>
    ${OWN ? "" : `<div class="note">In the OnlyMonkes app you box as your own Saga Monke.</div>`}</div>`;
  $("msg").querySelector(".go").addEventListener("click", () => { audio(); startFight(); });
}
function showEnd() {
  if (!f?.result) return;
  pageState = "done";
  const r = f.result;
  const head = r.how === "DRAW" ? "DRAW" : r.win ? (r.how === "DEC" ? "YOU WIN" : `${r.how}!`) : r.how === "DEC" ? "DECISION LOSS" : `${r.how}'D`;
  const secs = Math.round(r.ticks / 60);
  $("msg").hidden = false;
  $("msg").innerHTML = `<div class="card"><h1>${head}</h1>
    <div class="vs"><img src="${pic(n)}" alt=""><span>${r.win ? "🏆" : "VS"}</span><img src="${pic(foeN)}" alt=""></div>
    <div class="stats">${r.win ? `You beat ${foeDef.name}` : `${foeDef.name} wins`} · round ${r.round} · ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}<br>
    Perfect dodges ${r.perfects} · counters ${r.counters} · damage ${r.dealt} dealt / ${r.taken} taken</div>
    <button class="go">FIGHT AGAIN</button></div>`;
  $("msg").querySelector(".go").addEventListener("click", () => { audio(); startFight(); });
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: "box", event: "end", win: r.win, how: r.how, ticks: r.ticks }));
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
  replayHash(log) { return fightHash(replay({ seed: 1, foe: foeDef.id, log })); },
  step(k = 1) { for (let i = 0; i < k; i++) tick(); draw(); hud(); },
  TICK: TICK_MS, ROUND_TICKS,
};
window.__box = api;

// ── Go ──
$("mepic").src = pic(n); $("foepic").src = pic(foeN);
$("mename").textContent = `Monke #${n}`; $("foename").textContent = foeDef.name;
addEventListener("resize", layout);
layout();
landscapeButton($("landbtn"), "box");
if (AUTO) startFight(); else titleCard();
requestAnimationFrame(frame);
