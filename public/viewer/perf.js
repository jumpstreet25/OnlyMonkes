// Frame-time telemetry for the games (2026-11-25). Measures only while actually playing and sends
// ONE small anonymous report per session to /api/games/perf (worker-actions/src/gamePerf.ts):
// average fps, 95th-percentile frame time, long frames (>50 ms), seconds played, screen refresh
// and a coarse device class. No wallet, inbox, monke number or user agent string is sent.
// Off on debug pages (play-tests) and anywhere but onlymonkes.app.
const ON = /(^|\.)onlymonkes\.app$/.test(location.hostname) && !new URLSearchParams(location.search).has("debug");
const SEND_AFTER_S = 180, MIN_S = 20;

export function deviceClass() {
  const ua = navigator.userAgent;
  if (/Seeker/i.test(ua)) return "seeker";
  if (/Saga/i.test(ua)) return "saga";
  if (/Android/i.test(ua)) return "android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  return "desktop";
}

export function perfMeter(game, quality = () => undefined) {
  const hist = new Uint32Array(201); // 1 ms buckets, last = 200 ms+
  const early = [];
  let last = 0, n = 0, secs = 0, slow = 0, sent = false;
  function send() {
    if (!ON || sent || secs < MIN_S || !n) return;
    sent = true;
    let k = 0, p95 = 200; const want = n * 0.95;
    for (let i = 0; i < hist.length; i++) { k += hist[i]; if (k >= want) { p95 = i; break; } }
    const sorted = early.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1] || 0;
    const body = JSON.stringify({ game, dev: deviceClass(), q: quality(), fps: Math.round((n / secs) * 10) / 10, p95, slow, secs: Math.round(secs), hz: med ? Math.round(1000 / med) : 0 });
    try { navigator.sendBeacon("/api/games/perf", new Blob([body], { type: "application/json" })); } catch { /* telemetry never breaks a game */ }
  }
  if (ON) {
    addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") send(); });
  }
  return {
    // Call once per animation frame; `playing` = the race/cave is running (not menus or pause).
    frame(now, playing) {
      const dt = last ? now - last : 0; last = now;
      if (!ON || sent || !playing || dt <= 0 || dt > 500) return; // a >0.5 s gap is a pause or a background tab
      n++; secs += dt / 1000; hist[Math.min(200, Math.round(dt))]++;
      if (dt > 50) slow++;
      if (early.length < 120) early.push(dt);
      if (secs >= SEND_AFTER_S) send();
    },
  };
}
