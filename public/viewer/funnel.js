// Where players drop off (2026-12-05, owner: games plan phase 1). Each visit sends ONE anonymous
// report to /api/games/funnel (worker-actions/src/gameFunnel.ts) when the page is hidden or closed:
// the steps it reached (opened, started, first kill, died, cleared…) and, for MonkeCaves, which caves
// were started / died in / cleared / quit in, plus who's playing (demo, app, web or tester). No wallet, inbox, monke number or user agent is sent.
// Off on debug pages (play-tests) and anywhere but onlymonkes.app, like perf.js.
import { deviceClass } from "/viewer/perf.js";
const ON = /(^|\.)onlymonkes\.app$/.test(location.hostname) && !new URLSearchParams(location.search).has("debug");

export function funnelMeter(game, mode = "?") {
  const steps = new Set(["open"]), caves = {}, t0 = performance.now();
  let sent = false, live = 0; // live: the cave (or 1 for a race) being played right now, 0 = menus
  const mark = (c, m) => { if (!(caves[c] || "").includes(m)) caves[c] = (caves[c] || "") + m; };
  function send() {
    if (!ON || sent) return;
    sent = true;
    if (live) { steps.add("quit"); if (game === "caves") mark(live, "q"); }
    const body = JSON.stringify({ game, dev: deviceClass(), mode, steps: [...steps], secs: Math.round((performance.now() - t0) / 1000), ...(game === "caves" ? { caves } : {}) });
    try { navigator.sendBeacon("/api/games/funnel", new Blob([body], { type: "application/json" })); } catch { /* never breaks a game */ }
  }
  if (ON) {
    addEventListener("pagehide", send);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") send(); });
  }
  return {
    step(s) { steps.add(s); },
    cave(c, m) { mark(c, m); },
    playing(c) { live = c; },
  };
}
