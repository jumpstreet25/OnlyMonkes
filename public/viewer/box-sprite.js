// Monke KO pixel sprites. A fighter is drawn on a small grid at the monke art's own resolution (one
// cell = one pixel of the 16×13 head), then scaled up by a whole number, so head, body, arms and
// gloves share one pixel size. Rules (standard pixel-art practice):
//  - no anti-aliasing: every shape is plotted cell by cell;
//  - each material gets a 4-step hue-shifted ramp (outline, shadow, base, light): shadows lean
//    cool, lights lean warm, light comes from the top left;
//  - selective outline: the silhouette edge takes the darkest step of the part it touches, and a
//    part behind another gets a dark line where the front part covers it;
//  - head art pixels keep their exact colours.
// Pure (no DOM), so Node checks can run it.

const clamp01 = (v) => Math.max(0, Math.min(1, v));
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function toRgb([h, s, l]) {
  h = ((h % 360) + 360) % 360 / 360;
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [Math.round(f(h + 1 / 3) * 255), Math.round(f(h) * 255), Math.round(f(h - 1 / 3) * 255)];
}
function towards(h, target, amt) { let d = ((target - h + 540) % 360) - 180; return h + Math.sign(d) * Math.min(Math.abs(d), amt); }

/** [outline, shadow, base, light] for a base colour. Greys get only a faint shift. */
export function ramp(rgb) {
  let [h, s, l] = toHsl(rgb);
  // Near-black cloth would shade black-on-black: lift it so the light and shadow steps still read.
  if (l < 0.17) { l = 0.17; rgb = toRgb([h, s, l]); }
  const k = Math.min(1, s * 2.5);
  return [
    toRgb([towards(h, 255, 30 * k), clamp01(s * 0.7 + 0.1 * k), Math.min(0.13, l * 0.3)]),
    toRgb([towards(h, 245, 16 * k), clamp01(s + 0.06 * k), l * 0.7]),
    rgb.slice(0, 3),
    toRgb([towards(h, 55, 10 * k), clamp01(s - 0.02), l + (1 - l) * 0.26]),
  ];
}

const EMPTY = -1, ART = -2;

export function createSprite(w, h) {
  const mat = new Int16Array(w * h).fill(EMPTY);
  const part = new Uint16Array(w * h);
  const art = new Uint32Array(w * h);
  const tone = new Int8Array(w * h).fill(-1); // -1 = shade by rule, 0..3 = this ramp step (hand-placed)
  const mats = []; // { r: ramp, band }
  let cur = 0;
  const put = (x, y, m, t = -1) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = y * w + x; mat[i] = m; part[i] = cur; tone[i] = t;
  };
  const S = {
    w, h,
    material(rgb, band = false) { mats.push({ r: ramp(rgb), band }); return mats.length - 1; },
    clear() { mat.fill(EMPTY); part.fill(0); tone.fill(-1); cur = 0; mats.length = 0; },
    /** One cell with a hand-picked ramp step (0 outline, 1 shadow, 2 base, 3 light). */
    dot(x, y, m, t = 2) { put(x, y, m, t); return S; },
    /** Hand-drawn rows: each character looks up [material, step] in legend; "." and " " are empty. */
    pattern(rows, x, y, legend) {
      rows.forEach((row, ry) => [...row].forEach((ch, rx) => { const L = legend[ch]; if (L) put(x + rx, y + ry, L[0], L[1] ?? 2); }));
      return S;
    },
    /** Start a new part: parts drawn later are in front. */
    part() { cur++; return S; },
    rect(x, y, rw, rh, m) {
      const x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + rw), y1 = Math.round(y + rh);
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) put(xx, yy, m);
      return S;
    },
    /** Tapered block (chest, waist): width goes from wTop to wBot down its height; top corners rounded. */
    taper(cx, y, wTop, wBot, th, m) {
      const n = Math.max(1, Math.round(th));
      for (let r = 0; r < n; r++) {
        const wd = Math.round(wTop + ((wBot - wTop) * r) / Math.max(1, n - 1)), cut = r === 0 ? 2 : r === 1 ? 1 : 0;
        const x0 = Math.round(cx - wd / 2) + cut, x1 = Math.round(cx - wd / 2) + wd - cut;
        for (let x = x0; x < x1; x++) put(x, Math.round(y) + r, m);
      }
      return S;
    },
    oval(cx, cy, rx, ry, m) {
      if (rx <= 0 || ry <= 0) return S;
      for (let yy = Math.floor(cy - ry); yy <= Math.ceil(cy + ry); yy++)
        for (let xx = Math.floor(cx - rx); xx <= Math.ceil(cx + rx); xx++) {
          const dx = (xx + 0.5 - cx) / rx, dy = (yy + 0.5 - cy) / ry;
          if (dx * dx + dy * dy <= 1) put(xx, yy, m);
        }
      return S;
    },
    /** Thick line: a square brush stamped cell by cell (no smoothing). */
    line(x0, y0, x1, y1, th, m) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      const r0 = -Math.floor((th - 1) / 2), r1 = r0 + Math.max(1, Math.round(th)) - 1;
      for (let i = 0; i <= n; i++) {
        const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
        for (let a = r0; a <= r1; a++) for (let b = r0; b <= r1; b++) put(x + a, y + b, m);
      }
      return S;
    },
    /** Exact-colour art rows ([r,g,b] or null per cell). */
    art(rows, x, y) {
      x = Math.round(x); y = Math.round(y);
      rows.forEach((row, ry) => row.forEach((c, rx) => {
        if (!c) return;
        const X = x + rx, Y = y + ry;
        if (X < 0 || Y < 0 || X >= w || Y >= h) return;
        const i = Y * w + X; mat[i] = ART; part[i] = cur; art[i] = (c[0] << 16) | (c[1] << 8) | c[2];
      }));
      return S;
    },
    /** Shade + outline into RGBA bytes (length w*h*4). white = hit flash (outline stays). */
    render(out, { white = false, flat = false, line = null } = {}) {
      out.fill(0);
      const same = (i, x, y) => x >= 0 && y >= 0 && x < w && y < h && mat[y * w + x] !== EMPTY && part[y * w + x] === part[i];
      const front = (i, x, y) => x >= 0 && y >= 0 && x < w && y < h && mat[y * w + x] !== EMPTY && part[y * w + x] > part[i];
      const set = (i, c) => { out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = 255; };
      const ARTLINE = [20, 12, 28];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x, m = mat[i];
        if (m === EMPTY) {
          // silhouette outline: darkest step of a neighbouring part (art: a fixed deep tone)
          let best = null;
          for (const [dx, dy] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
            const X = x + dx, Y = y + dy;
            if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
            const n = mat[Y * w + X];
            if (n === EMPTY) continue;
            const c = n === ART ? ARTLINE : mats[n].r[0];
            if (!best || c[0] + c[1] + c[2] < best[0] + best[1] + best[2]) best = c;
          }
          if (best) set(i, line || best);
          continue;
        }
        if (m === ART) {
          if (white) { set(i, [255, 255, 255]); continue; }
          const v = art[i]; set(i, [(v >> 16) & 255, (v >> 8) & 255, v & 255]);
          continue;
        }
        const r = mats[m].r;
        let c;
        if (tone[i] >= 0) c = r[tone[i]];
        else if (flat) c = mats[m].band && !same(i, x + 1, y) ? r[1] : r[2];
        else if (front(i, x, y - 1) || front(i, x - 1, y) || front(i, x + 1, y) || front(i, x, y + 1)) c = r[0];
        else if (!same(i, x + 1, y) || !same(i, x, y + 1)) c = r[1];
        else if (!same(i, x - 1, y) || !same(i, x, y - 1)) c = r[3];
        else if (mats[m].band && (!same(i, x + 2, y) || !same(i, x, y + 2))) c = r[1];
        else c = r[2];
        if (white && c !== r[0]) c = [255, 255, 255];
        set(i, c);
      }
      return out;
    },
  };
  return S;
}

/** Two-bone arm (shoulder → glove) with fixed segment lengths; returns elbow and the reachable glove point. */
export function reach(sx, sy, gx, gy, a, b, bend) {
  let dx = gx - sx, dy = gy - sy, d = Math.hypot(dx, dy) || 0.001;
  const max = (a + b) * 0.98;
  if (d > max) { gx = sx + (dx / d) * max; gy = sy + (dy / d) * max; dx = gx - sx; dy = gy - sy; d = max; }
  const cos = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const ang = Math.atan2(dy, dx) + bend * Math.acos(cos);
  return { ex: sx + Math.cos(ang) * a, ey: sy + Math.sin(ang) * a, gx, gy };
}
