// Landscape for the games (2026-12-03). The OnlyMonkes app is locked to portrait and its
// binaries have no orientation module, but the app's WebView turns rotation on while a page
// is fullscreen (allowsFullscreenVideo: the activity goes to SCREEN_ORIENTATION_UNSPECIFIED)
// and back to portrait when it leaves. So the ↻ button makes the page fullscreen and asks
// for landscape (phone browsers honour the lock; in the app the phone simply turns, with
// auto-rotate on). The app says it can do this by setting window.__OM_FULLSCREEN = 1; an
// older app build doesn't, and then there is no button. The app gets
// { type: game, event: "fullscreen", on } so its Back button leaves fullscreen first.
//
// Both modes stay a choice and it sticks (2026-12-04, owner): opening a game asks "Portrait or
// Landscape?" (last choice highlighted; the tap on Landscape is what lets the page go fullscreen).
// "Don't ask again" skips the question; then a remembered landscape comes back on the first tap.
// ↻ / ✕ still switch any time, and the last mode used is remembered.
const PREF = "om:landscape", ASK = "om:landscape:ask";
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
const pref = { get: () => ls.get(PREF) === "1", set: (v) => ls.set(PREF, v ? "1" : "0") };
const CSS = `
.landpick { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; background: rgba(4,6,12,0.86); font-family: ui-sans-serif, system-ui, sans-serif; }
.landpick .box { width: min(340px, calc(100vw - 40px)); padding: 22px 18px 14px; border-radius: 18px; background: #101826; border: 1px solid rgba(255,255,255,0.12); text-align: center; color: #fff; }
.landpick h2 { margin: 0 0 16px; font: 800 19px/1.2 ui-sans-serif, system-ui, sans-serif; }
.landpick .opts { display: flex; gap: 12px; }
.landpick button.opt { flex: 1; padding: 16px 8px 12px; border-radius: 14px; border: 2px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.05); color: #fff; font: 700 15px/1.2 ui-sans-serif, system-ui, sans-serif; }
.landpick button.opt.last { border-color: #6CB4EE; background: rgba(108,180,238,0.16); }
.landpick .ph { margin: 0 auto 10px; border: 3px solid currentColor; border-radius: 6px; opacity: 0.9; }
.landpick .ph.p { width: 26px; height: 44px; } .landpick .ph.l { width: 44px; height: 26px; margin-top: 9px; margin-bottom: 19px; }
.landpick .hint { margin-top: 10px; font-size: 12px; color: #9AA6B8; }
.landpick button.skip { margin-top: 10px; background: none; border: 0; color: #9AA6B8; font-size: 12px; text-decoration: underline; padding: 6px; }`;

export function landscapeButton(btn, game) {
  const rn = !!window.ReactNativeWebView;
  const touch = matchMedia("(pointer: coarse)").matches;
  const can = rn ? window.__OM_FULLSCREEN === 1 : touch && document.fullscreenEnabled;
  if (!can || !document.documentElement.requestFullscreen) { btn.hidden = true; return; }
  btn.hidden = false;
  const on = () => !!document.fullscreenElement;
  const tip = document.createElement("div");
  tip.className = "landtip"; tip.hidden = true;
  document.body.appendChild(tip);
  let tipT = 0;
  const say = (text, ms) => { tip.textContent = text; tip.hidden = false; clearTimeout(tipT); tipT = setTimeout(() => { tip.hidden = true; }, ms); };
  const show = () => { btn.textContent = on() ? "✕" : "↻"; btn.setAttribute("aria-label", on() ? "Back to portrait" : "Landscape"); };
  show();
  btn.addEventListener("pointerdown", (e) => e.stopPropagation());
  btn.addEventListener("click", async (e) => {
    e.stopPropagation(); btn.blur();
    try {
      if (on()) { await document.exitFullscreen(); return; }
      await goLandscape();
    } catch { say("Landscape isn't available here", 2500); }
  });
  const goLandscape = async () => {
    await document.documentElement.requestFullscreen({ navigationUI: "hide" });
    await screen.orientation?.lock?.("landscape").catch(() => {});
  };
  let first = null;
  if (ls.get(ASK) !== "0") picker(pref.get(), () => goLandscape().catch(() => say("Landscape isn't available here", 2500)));
  else if (pref.get()) {
    say("Tap to play in landscape · ✕ for portrait", 3500);
    first = (e) => {
      if (btn.contains(e.target)) return; // the ↻ button does its own toggle
      document.removeEventListener("pointerup", first, true);
      if (!on()) goLandscape().catch(() => {});
    };
    document.addEventListener("pointerup", first, true);
  }
  document.addEventListener("fullscreenchange", () => {
    show();
    // Hidden pages (leaving the screen) don't count as choosing portrait.
    if (document.visibilityState === "visible") pref.set(on());
    if (first) { document.removeEventListener("pointerup", first, true); first = null; }
    if (rn) window.ReactNativeWebView.postMessage(JSON.stringify({ type: game, event: "fullscreen", on: on() }));
    if (on()) setTimeout(() => { if (on() && innerHeight > innerWidth) say("Turn your phone sideways (auto-rotate has to be on)", 4000); }, 1200);
    else tip.hidden = true;
  });
}

/** The "Portrait or Landscape?" card shown when a game opens. */
function picker(lastLandscape, landscape) {
  if (!document.getElementById("landpick-css")) {
    const st = document.createElement("style"); st.id = "landpick-css"; st.textContent = CSS; document.head.appendChild(st);
  }
  const el = document.createElement("div");
  el.className = "landpick";
  el.innerHTML = `<div class="box"><h2>How do you want to play?</h2><div class="opts">
    <button class="opt${lastLandscape ? "" : " last"}" data-m="p"><div class="ph p"></div>Portrait</button>
    <button class="opt${lastLandscape ? " last" : ""}" data-m="l"><div class="ph l"></div>Landscape</button></div>
    <div class="hint">Switch any time with ↻ · landscape needs auto-rotate on</div>
    <button class="skip" data-m="skip">Don't ask again</button></div>`;
  // Keep these taps away from the game underneath.
  for (const ev of ["pointerdown", "pointerup", "touchstart", "touchend", "mousedown", "mouseup"]) el.addEventListener(ev, (e) => e.stopPropagation());
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    const m = e.target.closest("button")?.dataset.m;
    if (!m) return;
    if (m === "skip") { ls.set(ASK, "0"); el.querySelector(".skip").textContent = "OK, it won't ask again"; return; }
    el.remove();
    if (m === "l") landscape(); else pref.set(false);
  });
  document.body.appendChild(el);
}
