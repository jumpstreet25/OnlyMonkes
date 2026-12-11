// MonkeCaves status face: the player's own PFP in the HUD corner, alive.
//
// v2 (2026-12-11, owner: "when user takes damage, interactive Avatar takes damage, it grunts, squints,
// and bleeds"). Drawn at S sub-pixels per art pixel, so lids, teeth and blood are finer than the 16×16
// art while the monke itself stays its real pixels.
//  · Five worn stages by health, as before (fine → tired → sweaty → bloodied → beaten).
//  · Every hit: the head snaps away from the blow, the eyes squint (shut on a big hit, mouth open),
//    and a new blood drip runs down from the top of the head and stays. Healing wipes some off.
//  · Alive at rest: blinks, breathes (faster when hurt), glances toward the last attacker, grits its
//    teeth while shooting, grins at pickups, X eyes when dead.
// Eyes and mouth move only on monkes built on the standard template (eyes at (7,9)/(10,9), mouth on
// row 11; the same check as monkeModel.js), so sunglasses, masks and odd 1/1s keep their faces;
// everything else (flinch, blood, sweat, flashes) works on every monke. Only the monke's own pixels
// are marked, never the background. Drawing only: nothing here changes the game.

export const S = 4;
const EYES = [[7, 9], [10, 9]];
const MOUTH_ROW = 11, MOUTH_X = [7, 8, 9, 10];
const BROW_ROW = 8;
const MAX_DRIPS = 12, MAX_SPLATS = 4;
const BLOOD = [150, 10, 22], BLOOD_WET = [205, 24, 34], CAVITY = [42, 16, 22], TEETH = [238, 232, 214];

const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
// Stable per-pixel noise so blood and sweat don't flicker frame to frame.
const hash = (x, y, k) => { let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const mix = (c, to, k) => [c[0] + (to[0] - c[0]) * k, c[1] + (to[1] - c[1]) * k, c[2] + (to[2] - c[2]) * k];

export const faceStage = (hp) => Math.min(4, Math.max(0, Math.floor(((100 - Math.min(100, Math.max(0, hp))) * 5) / 101)));

/** Which parts can move on this monke, and the face's extent (art pixels). */
export function faceShape(px, solid) {
  const eyesOk = EYES.every(([x, y]) => solid[y]?.[x]) && same(px[9]?.[7], px[9]?.[10]) && !same(px[9]?.[7], px[9]?.[8]) && same(px[9]?.[8], px[9]?.[9]);
  const jawOk = MOUTH_X.every((x) => solid[MOUTH_ROW]?.[x]) && same(px[10]?.[8], px[10]?.[9]);
  let top = 16, bot = -1, left = 16, right = -1;
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (solid[y][x]) { top = Math.min(top, y); bot = Math.max(bot, y); left = Math.min(left, x); right = Math.max(right, x); }
  if (bot < 0) { top = 0; bot = 15; left = 0; right = 15; }
  const h = Math.max(1, bot - top + 1);
  const skin = px[8]?.[8] ? px[8][8].slice(0, 3) : [120, 80, 50];
  return { eyesOk, jawOk, skin, top, bot, left, right, h, eyeRow: eyesOk ? 9 : top + Math.round(h * 0.42) };
}

/** The face's moving state. `seed` keeps drip positions different per monke. */
export function createFaceLife(seed = 1) {
  return { seed, n: 0, drips: [], splats: [], squint: 0, hard: false, ouch: 0, grin: 0, grit: 0, blink: 0, blinkAt: 1500, flinchX: 0, flinchY: 0, lastHp: 100, dead: false, t: 0 };
}

/**
 * A hit. side: -1 = came from the left, 1 = right, 0 = ahead / unknown. Head snaps away from it, eyes
 * squint, and blood: one drip (two on a big hit, plus a splat).
 */
export function faceHit(life, shape, amount, side) {
  const big = amount >= 20;
  life.squint = Math.max(life.squint, Math.min(0.7, 0.28 + amount / 70));
  life.hard = life.hard || big;
  if (big) life.ouch = Math.max(life.ouch, 0.45);
  life.flinchX = (side ? -side : (hash(life.n, 1, life.seed) < 0.5 ? -1 : 1)) * (big ? 3.2 : 2);
  life.flinchY = big ? 1.6 : 0.9;
  for (let i = 0; i < (big ? 2 : 1); i++) addDrip(life, shape, amount, side, false);
  if (big) {
    const r1 = hash(life.n, 7, life.seed), r2 = hash(life.n, 8, life.seed);
    life.splats.push({ x: (shape.left + 1 + r1 * Math.max(1, shape.right - shape.left - 1)) * S, y: (shape.top + 1 + r2 * shape.h * 0.4) * S, r: 1.6 + r1 });
    if (life.splats.length > MAX_SPLATS) life.splats.shift();
    life.maskDirty = true;
  }
}

function addDrip(life, shape, amount, side, old) {
  life.n++;
  const r = hash(life.n, 3, life.seed), r2 = hash(life.n, 4, life.seed), r3 = hash(life.n, 5, life.seed);
  // Biased toward the side the hit came from.
  const span = (shape.right - shape.left + 1) * S;
  const f = side < 0 ? r * 0.6 : side > 0 ? 0.4 + r * 0.6 : 0.15 + r * 0.7;
  const x = shape.left * S + Math.floor(f * (span - 1));
  const y = shape.top * S + Math.floor(r2 * shape.h * S * 0.3);
  const target = Math.min(shape.h * S * 0.75, S * (1.6 + amount / 9) + r3 * S * 1.5);
  life.drips.push({ x, y, w: amount >= 20 || r3 > 0.7 ? 2 : 1, len: old ? target : 0.5, target, old });
  life.maskDirty = true;
  if (life.drips.length > MAX_DRIPS) life.drips.shift();
}

/** Healing wipes blood off: a share of drips and splats in proportion to the health gained. */
export function faceHeal(life, amount) {
  const k = Math.min(1, amount / 40);
  life.drips.splice(0, Math.round(life.drips.length * k));
  life.splats.splice(0, Math.round(life.splats.length * k));
  life.maskDirty = true;
}

/**
 * Advance the face. dt in s, now in ms. hp drives stages and baseline wounds (a cave started at low
 * health still looks it); firing ramps the gritted teeth; grin = seconds of grin the game asked for.
 */
export function stepFace(life, shape, dt, now, { hp, firing, grin }) {
  life.t = now;
  if (hp > life.lastHp + 0.5) faceHeal(life, hp - life.lastHp);
  life.lastHp = hp;
  life.dead = hp <= 0;
  const stage = faceStage(hp), base = stage === 3 ? 2 : stage === 4 ? 4 : 0;
  while (life.drips.length < base) addDrip(life, shape, 10, 0, true);
  const decay = (v, r) => Math.max(0, v - dt * r);
  life.squint = decay(life.squint, 1);
  if (life.squint === 0) life.hard = false;
  life.ouch = decay(life.ouch, 1);
  life.grin = Math.max(decay(life.grin, 1), grin || 0);
  life.grit = firing ? Math.min(1, life.grit + dt * 2.5) : decay(life.grit, 3);
  const k = Math.exp(-dt * 12);
  life.flinchX *= k; life.flinchY *= k;
  if (now >= life.blinkAt) { life.blink = 0.13; life.blinkAt = now + 2400 + hash(Math.floor(now), 9, life.seed) * 3200; }
  life.blink = decay(life.blink, 1);
  for (const d of life.drips) if (d.len < d.target) { d.len = Math.min(d.target, d.len + dt * S * (d.len < S ? 9 : 4)); life.maskDirty = true; }
}

/**
 * Blood alpha per sub-pixel (art-anchored 64×64; >1 = the wet head of a running drip). Kept on the
 * life and rebuilt only when blood changed (a hit, a heal, a drip still running).
 */
function bloodMask(life) {
  const W = 16 * S;
  if (life.mask && !life.maskDirty) return life.mask;
  const m = life.mask || (life.mask = new Float32Array(W * W));
  m.fill(0); life.maskDirty = false;
  for (const d of life.drips) {
    const len = Math.floor(d.len), running = !d.old && d.len < d.target;
    for (let j = 0; j < len; j++) {
      const y = d.y + j; if (y < 0 || y >= W) continue;
      // A little sideways wobble as it runs.
      const wob = hash(d.x, y >> 2, life.seed) < 0.18 ? 1 : 0;
      for (let i = 0; i < d.w; i++) {
        const x = d.x + i + wob; if (x < 0 || x >= W) continue;
        m[y * W + x] = Math.max(m[y * W + x], running && j === len - 1 ? 1.01 : 0.85);
      }
    }
  }
  for (const s of life.splats) {
    const r = s.r * S * 0.5;
    for (let y = Math.floor(s.y - r); y <= s.y + r; y++) for (let x = Math.floor(s.x - r); x <= s.x + r; x++) {
      if (x < 0 || y < 0 || x >= W || y >= W) continue;
      const d = Math.hypot(x - s.x, y - s.y) / r;
      if (d <= 1 && hash(x, y, life.seed + 11) > d * 0.6) m[y * W + x] = Math.max(m[y * W + x], 0.8);
    }
  }
  return m;
}

/**
 * Paint the face into an ImageData of (crop.n·S)² pixels.
 * st: { hp, look (-1, 0, 1), hurt (s of red flash left) }.
 */
export function paintFace2(img, px, solid, crop, shape, life, st) {
  const { x: cx, y: cy, n } = crop, W = n * S, out = img.data, AW = 16 * S;
  const stage = faceStage(st.hp), t = life.t, dead = life.dead;
  // Head motion in sub-pixels: glance toward the attacker, the flinch, and breathing.
  const breathe = dead ? 0 : Math.sin(t / (st.hp < 40 ? 230 : 520)) > 0.35 ? 1 : 0;
  const ox = Math.round((st.look || 0) * 2 + life.flinchX), oy = Math.round(breathe + life.flinchY);
  // Eyes: how far the lids come down (0 open … 1 shut).
  const lid = dead ? 1 : Math.max(life.blink > 0 ? 1 : 0, life.ouch > 0 ? 1 : 0, life.squint > 0 ? (life.hard ? 0.75 : 0.5) : 0, stage >= 3 ? 0.25 : 0);
  const lidRows = Math.round(lid * S);
  const angry = !dead && (life.grit > 0.35 || life.hard);
  const mouth = dead || life.ouch > 0 ? "open" : life.grin > 0 ? "grin" : life.grit > 0.35 ? "grit" : null;
  const skin = shape.skin, skinDark = mix(skin, [0, 0, 0], 0.45);
  const sweat = stage >= 2 ? new Set([`${shape.left},${shape.eyeRow + 1}`, `${shape.right},${shape.eyeRow}`, ...(stage >= 3 ? [`${shape.left},${shape.eyeRow + 3}`, `${shape.right},${shape.eyeRow + 2}`] : [])]) : null;
  const sweatSlide = Math.floor(t / 180) % S;
  const blood = bloodMask(life);
  for (let Y = 0; Y < W; Y++) {
    for (let X = 0; X < W; X++) {
      const o = (Y * W + X) * 4;
      const ax = X - ox + cx * S, ay = Y - oy + cy * S;
      const sx = Math.floor(ax / S), sy = Math.floor(ay / S), ux = ((ax % S) + S) % S, uy = ((ay % S) + S) % S;
      const p = sx >= 0 && sx < 16 && sy >= 0 && sy < 16 ? px[sy][sx] : null;
      if (!p || p[3] === 0) { out[o + 3] = 0; continue; }
      let c = [p[0], p[1], p[2]];
      const isMonke = solid[sy][sx];
      if (isMonke) {
        // Tired: duller and darker, heavier shadow across the eyes.
        if (stage >= 1) { const k = 1 - 0.07 * stage, g = (c[0] + c[1] + c[2]) / 3; c = [(c[0] * 0.8 + g * 0.2) * k, (c[1] * 0.8 + g * 0.2) * k, (c[2] * 0.8 + g * 0.2) * k]; }
        if (stage >= 1 && !shape.eyesOk && (sy === shape.eyeRow - 1 || (stage >= 3 && sy === shape.eyeRow))) c = [c[0] * 0.72, c[1] * 0.68, c[2] * 0.72];
        if (shape.eyesOk && sy === 9 && (sx === 7 || sx === 10)) {
          if (dead) c = ux === uy || ux === S - 1 - uy ? [30, 10, 14] : skin;
          // Shut eyes keep a dark lash line (else a blink reads as a blank face); a half lid gets a crease.
          else if (lid >= 1) c = uy === S - 1 ? [26, 16, 14] : skin;
          else if (uy < lidRows) c = uy === lidRows - 1 ? skinDark : skin;
        }
        // Brows pull down and in when gritting or hit hard: two slants, lowest at the middle.
        if (shape.eyesOk && angry && sy === BROW_ROW && sx >= 6 && sx <= 11) {
          const k = sx === 8 || sx === 9 ? 0 : sx === 7 || sx === 10 ? 1 : 2, from = S - 2 - k;
          if (uy >= from && uy <= from + 1) c = mix(c, [20, 12, 10], 0.75);
        }
        if (shape.jawOk && mouth && sy === MOUTH_ROW && MOUTH_X.includes(sx)) {
          if (mouth === "open" && uy >= 1) c = CAVITY;
          else if (mouth !== "open" && uy >= 1 && uy <= 2) c = ux === S - 1 ? [120, 110, 100] : TEETH;
          else if (mouth === "grit" && uy === 3) c = CAVITY;
        }
        if (sweat?.has(`${sx},${sy}`) && uy === sweatSlide && (ux === 1 || ux === 2)) c = [170, 215, 255];
        const b = blood[ay * AW + ax];
        if (b > 0) c = mix(c, b > 1 ? BLOOD_WET : BLOOD, Math.min(1, b));
        if (dead) { const g = (c[0] + c[1] + c[2]) / 3; c = mix(c, [g, g, g], 0.5); }
      }
      // Flashes on top: mostly on the monke, only a tint on the background behind it.
      const fk = isMonke ? 1 : 0.35;
      if (life.ouch > 0) c = mix(c, [255, 40, 40], 0.32 * fk);
      else if (st.hurt > 0) c = mix(c, [255, 60, 60], 0.26 * fk);
      if (life.grin > 0 && isMonke && hash(sx, sy, Math.floor(t / 120)) < 0.06) c = [255, 230, 120];
      out[o] = clamp(c[0]); out[o + 1] = clamp(c[1]); out[o + 2] = clamp(c[2]); out[o + 3] = 255;
    }
  }
  return img;
}
