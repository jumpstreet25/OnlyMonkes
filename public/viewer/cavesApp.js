// MonkeCaves dApp host (2026-12-19). The standalone MonkeCaves app (a WebView shell around onlymonkes.app,
// signed in on /viewer/caves-app/) has no OnlyMonkes app around the game page, so this module plays the
// host the way tester.js does: a finished run / progress request goes to the worker with the player's
// MonkeCaves token ({ kind: "caves", token }) and the reply is posted back to this window with the same
// messages the app host uses ({ type: "cavesRun" | "cavesProgress" }).
//
// Bananas are never paid here (the phone app pays them); boards are the one shared board for everyone.

const KEY = "om:caves:player";

/** The signed-in dApp player { token, wallet, tier } or null (not signed in, or the token ran out). */
export function appPlayer() {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "null");
    if (p?.token && p.wallet && (p.expiresAt || 0) * 1000 > Date.now() + 60_000) return { token: p.token, wallet: p.wallet, tier: p.tier === "monke" ? "monke" : "free" };
  } catch { /* storage blocked or garbled */ }
  return null;
}

/** A public name for the board that never shows a wallet: "Monke #n" for a holder's look, else "Player xxxx". */
export function boardName(p, n) {
  if (p.tier === "monke" && n) return `Monke #${n}`;
  let h = 5381;
  for (let i = 0; i < p.wallet.length; i++) h = ((h * 33) ^ p.wallet.charCodeAt(i)) >>> 0;
  return `Player ${h.toString(36).slice(0, 4)}`;
}

async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { ok: r.ok, status: r.status, d: await r.json().catch(() => null) };
}
const reply = (m) => window.postMessage(JSON.stringify(m), location.origin);

/** The host's part: game message in, worker reply out. ctx = { n, clip } read at call time. */
export function appPost(m, ctx) {
  const p = appPlayer();
  if (!p) { reply({ type: "cavesSignedOut" }); return; }
  const proof = { kind: "caves", token: p.token };
  const send = (path, body, type) => api(path, { proof, ...body }).then(({ ok, d }) => {
    if (ok && d?.ok !== false) reply({ type, ...d });
    else if (d?.locked) reply({ type: "cavesLocked", locked: d.locked, error: d.error });
    else if (ok === false && /sign in again/.test(d?.error || "")) reply({ type: "cavesSignedOut" });
  }).catch(() => {});
  if (m.event === "clear") {
    send("/api/caves/run", {
      v: m.v, cave: m.level, timeMs: m.timeMs, kills: m.kills, secrets: m.secrets, replay: m.replay,
      n: ctx.n || undefined, name: boardName(p, ctx.n), ...(ctx.clip ? { clip: ctx.clip } : {}),
    }, "cavesRun");
  }
  if (m.event === "progress") send("/api/caves/progress", {}, "cavesProgress");
}
