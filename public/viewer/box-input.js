/**
 * Monke KO touch controls (M1, 2026-12-12): pointer events in, game actions out. Pure — no DOM,
 * no clock — so scripts/web/check-box.mjs can test it with recorded event sequences.
 *
 * Owner's scheme: taps punch, swipes only defend.
 *   tap left / right half ............ jab with that hand (lower zone) or hook (upper zone)
 *   swipe left / right / down ........ dodge left / right, duck (swipe up is free: get-up mash)
 *   two fingers down together ........ block, held while both stay down
 *   tap the banana ................... Banana Power uppercut
 *
 * A punch fires on touch-down, with no wait. If the same finger then travels far enough to be a
 * swipe within CANCEL_MS, the swipe carries `cancel: <punch id>` and the rules turn the punch
 * into the dodge if it is still winding up. So a jab never waits to find out it wasn't a swipe,
 * and "delay swipers" (rest a finger, then swipe) still get their dodge.
 *
 * Distances are CSS px (≈ density-independent), times are event.timeStamp ms.
 */

export const INPUT_DEFAULTS = {
  swipePx: 24, //     travel that makes a swipe (16 / 24 / 32 in settings)
  swipeMs: 350, //    a swipe must start within this long of the touch
  cancelMs: 200, //   a swipe this soon after the touch may cancel its punch
  axisRatio: 1.4, //  dominant axis must be this much bigger than the other…
  ambiguousMul: 1.5, // …or the travel this many thresholds long (then the bigger axis wins)
  flickV: 0.5, //     px/ms: a fast flick counts from flickMin px
  flickMin: 12,
  blockPairMs: 80, // second finger this soon after the first = block
  dupMs: 50, //       a second punch from the same side this soon is a bounce
};

/**
 * layout: { w, h, split, power } — split: y (CSS px) above which a tap is a hook;
 * power: { x, y, r } the banana button, or null.
 */
export function createRecognizer(options = {}) {
  const opt = { ...INPUT_DEFAULTS, ...options };
  let layout = { w: 400, h: 800, split: 560, power: null };
  const fingers = new Map(); // pointerId → { x0, y0, t0, lx, ly, lt, punch, side, swiped, block, power }
  let out = [];
  let seq = 0;
  let block = null; // { a, b } pointer ids
  const lastPunch = { L: -1e9, R: -1e9 };
  const last = []; // recent actions, for the debug overlay

  const emit = (act) => { out.push(act); last.push(act); if (last.length > 12) last.shift(); return act; };
  const sideOf = (x) => (x < layout.w / 2 ? "L" : "R");
  const inPower = (x, y) => { const p = layout.power; return !!p && (x - p.x) ** 2 + (y - p.y) ** 2 <= p.r * p.r; };

  function classify(f, x, y, t, final) {
    const dx = x - f.x0, dy = y - f.y0;
    const ax = Math.abs(dx), ay = Math.abs(dy);
    const major = Math.max(ax, ay), minor = Math.min(ax, ay);
    const dt = Math.max(1, t - f.t0);
    const T = opt.swipePx;
    const longEnough = major >= T || (major >= opt.flickMin && major / dt >= opt.flickV);
    if (!longEnough) return null;
    if (major < opt.axisRatio * minor && major < opt.ambiguousMul * T && !final) return null; // wait for more travel
    if (major < opt.axisRatio * minor && major < T) return null; // a short diagonal flick: unclear, drop it
    if (ax >= ay) return dx < 0 ? "L" : "R";
    return dy > 0 ? "D" : "U";
  }

  function swipe(f, dir, t) {
    f.swiped = true;
    const cancel = f.punch != null && t - f.t0 <= opt.cancelMs ? f.punch : null;
    if (dir === "L" || dir === "R") return emit({ a: "dodge", side: dir, cancel, t });
    if (dir === "D") return emit({ a: "duck", cancel, t });
    return emit({ a: "up", side: sideOf(f.x0), cancel, t });
  }

  function endBlock(t) {
    if (!block) return;
    for (const id of [block.a, block.b]) { const f = fingers.get(id); if (f) f.block = false; }
    block = null;
    emit({ a: "block", on: false, t });
  }

  return {
    opt,
    setLayout(l) { layout = { ...layout, ...l }; },
    setOption(k, v) { opt[k] = v; },

    down(id, x, y, t) {
      if (inPower(x, y)) { fingers.set(id, { x0: x, y0: y, t0: t, power: true }); emit({ a: "power", t }); return; }
      // Second finger together with the first: block (and take back the first finger's punch).
      if (!block) {
        for (const [oid, o] of fingers) {
          if (o.power || o.swiped || o.block || t - o.t0 > opt.blockPairMs) continue;
          block = { a: oid, b: id };
          o.block = true;
          fingers.set(id, { x0: x, y0: y, t0: t, lx: x, ly: y, lt: t, punch: null, swiped: false, block: true });
          emit({ a: "block", on: true, cancel: o.punch, t });
          o.punch = null;
          return;
        }
      }
      const side = sideOf(x);
      const f = { x0: x, y0: y, t0: t, lx: x, ly: y, lt: t, punch: null, side, swiped: false, block: false };
      fingers.set(id, f);
      if (block) return; // a third finger while blocking does nothing
      if (t - lastPunch[side] < opt.dupMs) return;
      lastPunch[side] = t;
      f.punch = ++seq;
      emit({ a: "punch", k: y < layout.split ? "hook" : "jab", side, id: f.punch, t });
    },

    move(id, x, y, t) {
      const f = fingers.get(id);
      if (!f || f.power || f.swiped || f.block) return;
      f.lx = x; f.ly = y; f.lt = t;
      if (t - f.t0 > opt.swipeMs) return;
      const dir = classify(f, x, y, t, false);
      if (dir) swipe(f, dir, t);
    },

    up(id, x, y, t) {
      const f = fingers.get(id);
      if (!f) return;
      fingers.delete(id);
      if (f.block) { endBlock(t); return; }
      if (f.power || f.swiped) return;
      // Android WebView can space pointermoves ~100 ms apart: check the whole travel at lift too.
      if (t - f.t0 <= opt.swipeMs) {
        const dir = classify(f, x, y, t, true);
        if (dir) swipe(f, dir, t);
      }
    },

    cancel(id, t) {
      const f = fingers.get(id);
      if (!f) return;
      fingers.delete(id);
      if (f.block) endBlock(t);
    },

    /** Every finger lifted at once (app to background, pause). */
    reset(t) { if (block) endBlock(t); fingers.clear(); },

    drain() { const a = out; out = []; return a; },
    recent() { return last.slice(); },
    held() { return fingers.size; },
  };
}
