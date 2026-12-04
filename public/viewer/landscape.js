// Landscape for the games (2026-12-03). The OnlyMonkes app is locked to portrait and its
// binaries have no orientation module, but the app's WebView turns rotation on while a page
// is fullscreen (allowsFullscreenVideo: the activity goes to SCREEN_ORIENTATION_UNSPECIFIED)
// and back to portrait when it leaves. So the ↻ button makes the page fullscreen and asks
// for landscape (phone browsers honour the lock; in the app the phone simply turns, with
// auto-rotate on). The app says it can do this by setting window.__OM_FULLSCREEN = 1; an
// older app build doesn't, and then there is no button. The app gets
// { type: game, event: "fullscreen", on } so its Back button leaves fullscreen first.
//
// Both modes stay a choice and it sticks (2026-12-04, owner): leaving the game in landscape
// remembers it, and the next visit's first tap goes straight back to landscape (a page can't go
// fullscreen without a tap). ✕ / Back to portrait forgets it.
const PREF = "om:landscape";
const pref = { get: () => { try { return localStorage.getItem(PREF) === "1"; } catch { return false; } }, set: (v) => { try { localStorage.setItem(PREF, v ? "1" : "0"); } catch {} } };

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
  if (pref.get()) {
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
