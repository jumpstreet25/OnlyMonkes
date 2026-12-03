// Landscape for the games (2026-12-03). The OnlyMonkes app is locked to portrait and its
// binaries have no orientation module, but the app's WebView turns rotation on while a page
// is fullscreen (allowsFullscreenVideo: the activity goes to SCREEN_ORIENTATION_UNSPECIFIED)
// and back to portrait when it leaves. So the ↻ button makes the page fullscreen and asks
// for landscape (phone browsers honour the lock; in the app the phone simply turns, with
// auto-rotate on). The app says it can do this by setting window.__OM_FULLSCREEN = 1; an
// older app build doesn't, and then there is no button. The app gets
// { type: game, event: "fullscreen", on } so its Back button leaves fullscreen first.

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
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      await screen.orientation?.lock?.("landscape").catch(() => {});
    } catch { say("Landscape isn't available here", 2500); }
  });
  document.addEventListener("fullscreenchange", () => {
    show();
    if (rn) window.ReactNativeWebView.postMessage(JSON.stringify({ type: game, event: "fullscreen", on: on() }));
    if (on()) setTimeout(() => { if (on() && innerHeight > innerWidth) say("Turn your phone sideways (auto-rotate has to be on)", 4000); }, 1200);
    else tip.hidden = true;
  });
}
