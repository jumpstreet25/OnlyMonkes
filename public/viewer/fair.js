// The game's side of the fair-play referee (2026-12-30, scripts/referee, on our own server; no Cloudflare Worker calls).
// It asks for each run ahead of time, and hands the recording back when the run ends. The score on the phone is never
// sent: the referee rides the recording and says what it was. Used only by the private test so far.
const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), BASE = LOCAL ? "" : "https://play.onlymonkes.app";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** A plain-text body, so the browser sends one request and not two. */
async function call(path, body) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 12_000);
  try {
    const r = await fetch(BASE + path, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), signal: stop.signal, cache: "no-store" });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  } catch { return { status: 0 }; } finally { clearTimeout(t); }
}

/**
 * every: he is in every run (private test key only). store: the game's own get/set.
 * pass: asks the app for the holder's games pass; the first ride waits 4 s for it, later rides use it once it is there.
 * atStart: ask when a run begins (begin) and not ahead of time, so the referee's clock starts with the race.
 */
export function referee({ game, gid, k, every = false, store, pass = null, atStart = false }) {
  let next = null, busy = false;
  let token; const asked = pass ? pass().then((t) => { if (typeof t === "string") token = t; }, () => {}) : null;
  const who = { game, gid, k };
  async function ask() {
    if (busy) return; busy = true;
    if (asked && !token) await Promise.race([asked, wait(4000)]);
    const mine = token, d = await call("/fair/deal", { ...who, every, token: mine });
    if (d.status === 200 && d.on && typeof d.deal === "string" && Number.isInteger(d.seed) && (d.nth === null || [1, 2, 3].includes(d.nth))) next = { ...d, token: mine, at: Date.now() };
    busy = false;
  }
  /** Sends one finished run, trying again on a bad connection. Resolves to the referee's verdict, { error } or { offline }. */
  async function deliver(p) {
    let id = null;
    for (let i = 0; i < 4 && !id; i++) {
      if (i) await wait(1500 * i);
      const r = await call("/fair/run", { deal: p.deal, gid, k, token: p.token, rec: p.rec });
      if (r.id) id = r.id;
      else if (r.status >= 400 && r.status < 500 && r.status !== 429) { drop(p); return { error: r.error || "refused" }; }
    }
    if (!id) return { offline: true };
    drop(p);
    for (let i = 0; i < 25; i++) {
      const r = await call("/fair/run?id=" + encodeURIComponent(id));
      if (r.state === "checked") return { pts: r.pts, caught: !!r.caught, ms: r.ms ?? null, holder: !!r.holder };
      if (r.state === "refused") return { error: r.why || "refused" };
      await wait(i < 5 ? 300 : 1500);
    }
    return { offline: true, sent: true };
  }
  // A run that couldn't be sent waits on the phone and goes up the next time the game opens.
  const held = () => { const a = store.get("fair:held", []); return Array.isArray(a) ? a : []; };
  const drop = (p) => store.set("fair:held", held().filter((x) => x.deal !== p.deal));
  const keep = (p) => { const a = [p, ...held().filter((x) => x.deal !== p.deal)]; a.sort((x, y) => (y.caught ? 1 : 0) - (x.caught ? 1 : 0)); store.set("fair:held", a.slice(0, 3)); };
  if (!atStart) ask();
  (async () => { for (const p of held()) { if (Date.now() - p.at > 80 * 60_000) drop(p); else await deliver(p); } })();
  return {
    /** The deal for the run starting now, or null (no answer: a normal run without him). He shows up on the first ride of a two-minute window. */
    take() {
      const d = next; next = null; ask();
      if (!d || Date.now() - d.at > 25 * 60_000) return null;
      if (d.nth !== null && !every) { const used = store.get("fair:slot", null); store.set("fair:slot", d.slot); if (used === d.slot) return { ...d, nth: null }; }
      return d;
    },
    /** atStart: the deal for the run about to begin, or null after 6 s without an answer. */
    async begin() { next = null; await Promise.race([ask(), wait(6000)]); const d = next; next = null; return d; },
    send(deal, rec, caught) {
      const p = { deal: deal.deal, token: deal.token, rec: JSON.parse(JSON.stringify(rec)), caught: !!caught, at: Date.now() };
      keep(p); return deliver(p);
    },
    /** The page is closing: put it aside, it goes up next time. */
    save(deal, rec, caught) { keep({ deal: deal.deal, token: deal.token, rec, caught: !!caught, at: Date.now() }); },
  };
}
