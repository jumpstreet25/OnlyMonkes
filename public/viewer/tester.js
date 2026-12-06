// Game tester keys (2026-12-03, worker-actions/src/testers.ts). A tester key lets someone without a
// Saga Monke play both games in full in a browser: every cave, the daily kart track and the cup. Their
// times go to the TESTER boards only, and testers never earn bananas.
//
// In the app the host (app/monkecaves.tsx, app/racer.tsx) sends a finished run to the worker with a
// holder proof and hands the reply back to the page. A tester has no host, so testerPost() does that
// job here with the seat's token ({ kind: "tester", token }) and answers with the same messages
// ({ type: "cavesRun" | "cavesProgress" | "racerRun" | "racerCup" }), posted to this window.
//
// The seat token is the tester's personal link (onlymonkes.app/viewer/tester#t=<token>): the # part
// never reaches a server, and opening the link on another device carries the seat over.

const TOKEN = "om:tester", SEAT = "om:tester:seat";
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode */ } };

/** Takes a personal link's #t=<token> into storage (and off the address bar). */
export function adoptLink() {
  const m = /(?:^#|&)t=([0-9a-f]{64})/.exec(location.hash);
  if (!m) return false;
  if (get(TOKEN) !== m[1]) set(SEAT, null);
  set(TOKEN, m[1]);
  history.replaceState(null, "", location.pathname + location.search);
  return true;
}

/** This browser's tester seat: { token, name, n, label, exp } — or null (no key, or the key ended). */
export function testerSeat() {
  const token = get(TOKEN);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  let seat = null;
  try { seat = JSON.parse(get(SEAT) || "null"); } catch { /* re-read below */ }
  if (seat?.exp && Date.parse(seat.exp) <= Date.now()) return null;
  return { token, name: seat?.name || "Tester", n: Number.isInteger(seat?.n) ? seat.n : null, label: seat?.label || "", exp: seat?.exp || "" };
}

export const personalLink = (token) => `${location.origin}/viewer/tester#t=${token}`;
export const forget = () => { set(TOKEN, null); set(SEAT, null); };

async function api(path, body) {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => null);
  return { ok: r.ok, status: r.status, d };
}

/** Takes a seat on a key. Resolves { seat } or { error }. */
export async function redeemKey(key, name) {
  try {
    const { ok, d } = await api("/api/testers/redeem", { key, name });
    if (!ok || !d?.token) return { error: d?.error || "couldn't use that key" };
    set(TOKEN, d.token); set(SEAT, JSON.stringify({ name: d.name, n: d.n, label: d.label, exp: d.exp }));
    return { seat: testerSeat() };
  } catch { return { error: "no connection, try again" }; }
}

/** Seats still free on a key: { left, seats } or null (bad key / offline). */
export async function seatsLeft(key) {
  try {
    const { ok, d } = await api("/api/testers/left", { key });
    return ok && Number.isInteger(d?.left) ? d : null;
  } catch { return null; }
}

/** Re-reads the seat from the worker (name, look, end date). { seat } | { error, gone } — gone: the key ended. */
export async function refreshSeat() {
  const token = get(TOKEN);
  if (!token) return { error: "no tester key", gone: true };
  try {
    const { ok, status, d } = await api("/api/testers/me", { token });
    if (!ok) return { error: d?.error || "tester link not recognised", gone: status === 401 || status === 403 };
    set(SEAT, JSON.stringify({ name: d.name, n: d.n, label: d.label, exp: d.exp }));
    return { seat: testerSeat() };
  } catch { return { error: "no connection" }; }
}

const reply = (m) => window.postMessage(JSON.stringify(m), location.origin);

/** The host's part for a tester page: game message in, worker reply out (same shapes as the app). */
export function testerPost(game, m) {
  const seat = testerSeat();
  if (!seat) return;
  const proof = { kind: "tester", token: seat.token };
  const send = (path, body, type) => api(path, { proof, ...body }).then(({ ok, d }) => { if (ok && d?.ok !== false) reply({ type, ...d }); }).catch(() => {});
  if (game === "caves") {
    if (m.event === "clear") send("/api/caves/run", { v: m.v, cave: m.level, timeMs: m.timeMs, kills: m.kills, secrets: m.secrets, replay: m.replay }, "cavesRun");
    if (m.event === "progress") send("/api/caves/progress", {}, "cavesProgress");
  }
  if (game === "racer") {
    if (m.event === "clear") send("/api/racer/run", { v: m.v, course: m.course, ms: Math.round(m.ms), laps: m.laps }, "racerRun");
    if (m.event === "cup") send("/api/racer/cup", { v: m.v, week: m.week, legs: m.legs }, "racerCup");
  }
}

/** One line for a game's title card. */
export function testerLine(seat) {
  const until = seat.exp ? new Date(seat.exp).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  return `TESTER · ${seat.name}${until ? ` · until ${until}` : ""}`;
}
