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
function rowsCanvas(rows, white = false) {
  const c = document.createElement("canvas");
  c.width = 16; c.height = rows.length;
  const x = c.getContext("2d");
  rows.forEach((r, y) => r.forEach((col, i) => { if (col) { x.fillStyle = white ? "#fff" : hex(col); x.fillRect(i, y, 1, 1); } }));
  return c;
}
function frontRows(g) { return g.px.slice(0, 13).map((r, y) => r.map((c, x) => (g.solid[y][x] ? c.slice(0, 3) : null))); }
const me = { looks: null, head: null, headW: null, loaded: false };
const foe = { looks: null, head: null, headW: null, loaded: false };
function setMe(g, loaded) { me.looks = looksFromGrid(g.px, g.solid); me.head = rowsCanvas(me.looks.back); me.headW = rowsCanvas(me.looks.back, true); me.loaded = loaded; }
function setFoe(g, loaded) { foe.looks = looksFromGrid(g.px, g.solid); const rows = frontRows(g); foe.head = rowsCanvas(rows); foe.headW = rowsCanvas(rows, true); foe.loaded = loaded; }
setMe(standInGrid([110, 92, 98], [70, 70, 90]), false);
setFoe(standInGrid([150, 110, 70], [40, 40, 40]), false);
gridFor(n).then((g) => setMe(g, true)).catch(() => {});
gridFor(foeN).then((g) => setFoe(g, true)).catch(() => {});

// ── Canvas + layout ──
const view = $("view");
const ctx = view.getContext("2d");
let W = 180, H = 320, land = false, S = null;
const SCENES = {
  // Portrait: the ring is the top ~60% of the screen and the control deck sits under it, so
  // thumbs never cover the opponent's tells. Landscape: the ring fills the height.
  p: { W: 180, H: 200, foeX: 90, foeY: 28, playerX: 90, playerY: 118, ropes: [70, 82, 94], floor: 96 },
  l: { W: 320, H: 180, foeX: 160, foeY: 12, playerX: 160, playerY: 104, ropes: [54, 66, 78], floor: 80 },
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
const fx = { shake: 0, shakeMag: 0, flashMe: 0, flashFoe: 0, red: 0, sparks: [], strike: 0, strikeSide: "L", shell: 0, frame: 0 };
const big = $("big"), say = $("say");
function pop(text, sub = "") { big.innerHTML = text + (sub ? `<small>${sub}</small>` : ""); big.classList.remove("pop"); void big.offsetWidth; big.classList.add("pop"); }
let sayT = 0;
function callout(text, cls = "", ms = 900) { say.textContent = text; say.className = "on " + cls; clearTimeout(sayT); sayT = setTimeout(() => { say.className = ""; }, ms); }

function startFight() {
  f = createFight({ seed: 1, foe: foeDef.id });
  pageState = "fight";
  dropStaleInput();
  $("msg").hidden = true;
  fx.sparks.length = 0; fx.shake = 0; fx.strike = 0; fx.shell = 0;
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
        if (e.perfect) { tone(1250, 0.12, "triangle", 0.07); callout("PERFECT!", "good", 700); buzz(12); }
        break;
      case "hit":
        if (e.who === "foe") {
          thud(e.k === "upper" ? 0.45 : e.counter ? 0.32 : 0.22, e.k === "upper" ? 90 : 150, e.k === "upper" ? 0.25 : 0.14);
          buzz(e.k === "upper" ? [30, 20, 40] : e.k === "hook" ? 20 : 10);
          fx.flashFoe = 3; addSpark("foe");
          if (e.k === "upper" || e.counter) shake(e.k === "upper" ? 4 : 2, e.k === "upper" ? 9 : 5);
          if (e.counter && e.k !== "upper") callout("COUNTER!", "good", 600);
        } else {
          thud(0.4, 110, 0.2, 600); buzz(25); fx.flashMe = 3; fx.red = 5; fx.strike = 8; fx.strikeSide = f.foe.atk?.side || "L";
          shake(3, 7);
        }
        break;
      case "block": thud(0.1, 300, 0.06, 2000); if (e.who === "me") buzz(8); break;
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
const C = {
  bgTop: "#1a1030", bgBot: "#0d0b14", mat: "#1f4d3a", matLine: "#2c6a50", apron: "#13281f",
  ropes: ["#FFD23F", "#E91671", "#6CB4EE"], post: "#d9d9e6", glove: "#FFD23F", gloveDark: "#8a6a00",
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
function rect(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
function glove(x, y, scale, col, dark, white = false, outline = false) {
  const w = Math.round(14 * scale), h = Math.round(12 * scale);
  const gx = Math.round(x - w / 2), gy = Math.round(y - h / 2);
  if (outline) rect(gx - 1, gy - 1, w + 2, h + 2, "#fff");
  rect(gx, gy + 1, w, h - 2, white ? "#fff" : col);
  rect(gx + 1, gy, w - 2, h, white ? "#fff" : col);
  if (!white) { rect(gx + 1, gy + h - 3, w - 2, 2, dark); rect(gx + 2, gy + 2, Math.max(1, Math.round(w / 4)), 2, "rgba(255,255,255,0.45)"); }
}
function line(x0, y0, x1, y1, wdt, col) {
  ctx.strokeStyle = col; ctx.lineWidth = wdt; ctx.lineCap = "square";
  ctx.beginPath(); ctx.moveTo(Math.round(x0), Math.round(y0)); ctx.lineTo(Math.round(x1), Math.round(y1)); ctx.stroke();
}
const ease = (t) => t * t * (3 - 2 * t);
function evadeAmount(t) { if (t <= 4) return ease(t / 4); if (t >= EVADE.dur - 6) return ease(Math.max(0, (EVADE.dur - t) / 6)); return 1; }

function drawRing() {
  const g = ctx.createLinearGradient(0, 0, 0, S.floor);
  g.addColorStop(0, C.bgTop); g.addColorStop(1, C.bgBot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (crowdFor !== `${W}x${H}`) { buildCrowd(); crowdFor = `${W}x${H}`; }
  const bob = Math.floor(fx.frame / 8);
  for (const p of crowd) { const up = (bob + p.p) % 4 === 0 ? 1 : 0; rect(p.x, p.y - up, 3, 3, p.c); }
  rect(0, S.floor, W, H - S.floor, C.mat);
  for (let y = S.floor + 8; y < H; y += 14) rect(0, y, W, 1, C.matLine);
  rect(6, S.ropes[0] - 10, 4, S.floor - S.ropes[0] + 14, C.post);
  rect(W - 10, S.ropes[0] - 10, 4, S.floor - S.ropes[0] + 14, C.post);
  S.ropes.forEach((y, i) => rect(8, y, W - 16, 2, C.ropes[i]));
}

function drawFoe() {
  const F = f?.foe, L = foe.looks;
  const t = fx.frame;
  let ox = 0, oy = Math.sin(t / 10) > 0 ? 0 : 1;
  const torsoTop = S.foeY + 36;
  let gl = { x: S.foeX - 20, y: torsoTop - 4, s: 1, o: false }, gr = { x: S.foeX + 20, y: torsoTop - 4, s: 1, o: false };
  let headDx = 0, headDy = 0, white = fx.flashFoe > 0, down = false, dizzy = false;
  const act = F ? (f.phase === "foedown" || (f.phase === "done" && f.result?.win) ? "down" : F.act) : "guard";
  if (act === "tell") {
    const { k, side, tell } = F.atk;
    const p = F.t / tell, sgn = side === "L" ? -1 : 1, g = side === "L" ? gl : gr;
    const throwT = Math.max(0, F.t - (tell - 6)) / 6;
    if (k === "jab") { g.y -= 5; ox = sgn * 2; }
    if (k === "hook") { g.x += sgn * 20; g.y -= 6; ox = sgn * 3; }
    if (k === "upper") { g.y += 24; g.x += sgn * 4; oy += 6; }
    if (p < 0.6 && Math.floor(F.t / 4) % 2 === 0) g.o = true;
    if (F.t % 6 < 3 && p < 0.8) g.x += 1;
    if (throwT > 0) { g.x += (S.playerX + sgn * 8 - g.x) * ease(throwT); g.y += (S.playerY + 16 - g.y) * ease(throwT); g.s = 1 + 1.1 * throwT; }
  } else if (act === "open") { gl.y += 22; gr.y += 22; gl.x -= 4; gr.x += 4; headDy = 2; dizzy = true; }
  else if (act === "taunt") { gl.x -= 26; gr.x += 26; gl.y += 4; gr.y += 4; headDx = Math.sin(t / 5) > 0 ? 3 : -3; }
  else if (act === "hurt") { headDy = -3; headDx = (F.t % 4 < 2) ? 2 : -2; }
  else if (act === "down") { down = true; }
  if (fx.shell > 0 && act === "guard") { gl.x = S.foeX - 8; gr.x = S.foeX + 8; gl.y = S.foeY + 26; gr.y = S.foeY + 26; }
  if (fx.strike > 0) { const g = fx.strikeSide === "L" ? gl : gr; g.x = S.playerX + (fx.strikeSide === "L" ? -8 : 8); g.y = S.playerY + 16; g.s = 2.1; }

  const x0 = S.foeX + ox;
  const y0 = down ? S.foeY + 44 : S.foeY + oy;
  const cloth = hex(L.cloth), clothD = hex(L.clothDark), fur = hex(L.fur);
  if (down) {
    rect(x0 - 34, y0 + 40, 68, 14, white ? "#fff" : cloth);
    rect(x0 + 30, y0 + 40, 18, 14, foeDef.shorts);
    ctx.drawImage(white ? foe.headW : foe.head, x0 - 62, y0 + 26, 48, 39);
    glove(x0 - 20, y0 + 56, 1, foeDef.gloves, "#5a1010");
    glove(x0 + 6, y0 + 58, 1, foeDef.gloves, "#5a1010");
    return;
  }
  // legs, shorts, torso
  rect(x0 - 16, y0 + 100, 12, 34, fur); rect(x0 + 4, y0 + 100, 12, 34, fur);
  rect(x0 - 22, y0 + 84, 44, 20, white ? "#fff" : foeDef.shorts);
  rect(x0 - 22, y0 + 84, 44, 3, "#ffffff55");
  rect(x0 - 24, y0 + 36, 48, 50, white ? "#fff" : cloth);
  rect(x0 - 24, y0 + 36, 6, 50, white ? "#fff" : clothD); rect(x0 + 18, y0 + 36, 6, 50, white ? "#fff" : clothD);
  // arms (shoulder → glove)
  for (const [g, sx] of [[gl, x0 - 22], [gr, x0 + 22]]) line(sx, y0 + 42, g.x + ox, g.y + oy, 7, white ? "#fff" : fur);
  // head (the monke's own art)
  ctx.drawImage(white ? foe.headW : foe.head, Math.round(x0 - 24 + headDx), Math.round(y0 + headDy), 48, 39);
  if (dizzy) for (let i = 0; i < 3; i++) { const a = t / 6 + (i * Math.PI * 2) / 3; rect(x0 + Math.cos(a) * 16, y0 - 4 + Math.sin(a) * 4, 2, 2, "#FFD23F"); }
  // gloves (in front)
  for (const g of [gl, gr]) glove(g.x + ox, g.y + oy, g.s, foeDef.gloves, "#5a1010", white, g.o);
}

function drawMe() {
  const M = f?.me, L = me.looks, t = fx.frame;
  let dx = 0, dy = (Math.floor(t / 30) % 2) ? 1 : 0;
  if (M && (M.act === "dodge" || M.act === "duck")) {
    const k = evadeAmount(M.t);
    if (M.act === "dodge") dx = (M.side === "L" ? -42 : 42) * k; else dy += 26 * k;
  }
  if (M && M.act === "hurt" && M.t < 8) dx += (M.t % 4 < 2 ? 3 : -3);
  if (f && (f.phase === "foedown" || (f.phase === "done" && f.result?.win))) dx += 52; // step aside for the count
  if (f && (f.phase === "mydown" || (f.phase === "done" && f.result && !f.result.win && f.result.how !== "DEC" && f.result.how !== "DRAW"))) dy += 60;
  const white = fx.flashMe > 0;
  const x = S.playerX + dx, hy = S.playerY + dy;
  const cloth = hex(L.cloth), clothD = hex(L.clothDark), fur = hex(L.fur);
  const tired = !!M?.tired;
  // Gloves rest raised beside the head; punches travel to the opponent's head.
  let gl = { x: x - 34, y: hy + 34 + (tired ? 12 : 0), s: 1.5 }, gr = { x: x + 34, y: hy + 34 + (tired ? 12 : 0), s: 1.5 };
  let front = false;
  if (M?.act === "block") { gl = { x: x - 12, y: hy + 18, s: 1.55 }; gr = { x: x + 12, y: hy + 18, s: 1.55 }; front = true; }
  if (M?.act === "punch") {
    const P = PUNCH[M.k], g = M.side === "L" ? gl : gr, sgn = M.side === "L" ? -1 : 1;
    const tx = M.k === "hook" ? S.foeX + sgn * 6 : S.foeX + sgn * 10, ty = S.foeY + (M.k === "upper" ? 34 : 24);
    let p;
    if (M.t < P.s) p = -0.15 * (M.t / P.s); else if (M.t < P.s + P.a) p = 1; else p = 1 - (M.t - P.s - P.a) / P.r;
    const k = Math.max(0, p);
    const mx = M.k === "hook" ? g.x + sgn * 24 : g.x;
    g.x = (1 - k) * (1 - k) * g.x + 2 * (1 - k) * k * mx + k * k * tx;
    g.y = M.k === "upper" ? g.y + 20 * (1 - k) - (g.y - ty) * k : g.y + (ty - g.y) * k;
    if (p < 0) g.y -= p * 24;
    g.s = 1.5 - 0.6 * k;
    front = true;
  }
  // torso + arms
  rect(x - 30, hy + 36, 60, H - hy, white ? "#fff" : cloth);
  rect(x - 30, hy + 36, 7, H - hy, white ? "#fff" : clothD); rect(x + 23, hy + 36, 7, H - hy, white ? "#fff" : clothD);
  rect(x - 6, hy + 33, 12, 6, white ? "#fff" : fur);
  line(x - 26, hy + 46, gl.x, gl.y + 6, 9, white ? "#fff" : fur);
  line(x + 26, hy + 46, gr.x, gr.y + 6, 9, white ? "#fff" : fur);
  if (!front) { glove(gl.x, gl.y, gl.s, C.glove, C.gloveDark, white); glove(gr.x, gr.y, gr.s, C.glove, C.gloveDark, white); }
  ctx.drawImage(white ? me.headW : me.head, Math.round(x - 24), Math.round(hy), 48, 39);
  if (tired && Math.floor(t / 10) % 2) { rect(x + 18, hy + 3, 2, 4, "#9fd8ff"); rect(x - 20, hy + 9, 2, 4, "#9fd8ff"); }
  if (front) { glove(gl.x, gl.y, gl.s, C.glove, C.gloveDark, white); glove(gr.x, gr.y, gr.s, C.glove, C.gloveDark, white); }
}

function draw() {
  fx.frame++;
  ctx.save();
  if (fx.shake > 0) { fx.shake--; const m = fx.shakeMag; ctx.translate((fx.frame % 2 ? m : -m) * (fx.shake / 8), (fx.frame % 3 - 1) * m * 0.5); }
  drawRing();
  drawFoe();
  for (const s of fx.sparks) {
    const sx = s.who === "foe" ? S.foeX : S.playerX, sy = s.who === "foe" ? S.foeY + 22 : S.playerY + 12, r = 9 - s.t;
    for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) rect(sx + ax * r, sy + ay * r, 2, 2, s.t > 3 ? "#fff" : "#FFD23F");
    s.t--;
  }
  fx.sparks = fx.sparks.filter((s) => s.t > 0);
  drawMe();
  ctx.restore();
  if (fx.red > 0) { ctx.fillStyle = `rgba(255,40,60,${0.05 * fx.red})`; ctx.fillRect(0, 0, W, H); fx.red--; }
  if (fx.flashMe > 0) fx.flashMe--; if (fx.flashFoe > 0) fx.flashFoe--; if (fx.strike > 0) fx.strike--; if (fx.shell > 0) fx.shell--;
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
    const x0 = Math.max(0, S.playerX - 24), y0 = S.playerY;
    const d = ctx.getImageData(x0, y0, 48, 39).data, out = new Set();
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
