/**
 * Where players drop off (2026-12-05, owner: phase 1 of the games plan). MonkeCaves and MonkeKart
 * (public/viewer/funnel.js on the web-app branch) send ONE anonymous report per visit when the page
 * is hidden or closed: which steps the visit reached, and for MonkeCaves which caves were started,
 * died in, cleared and quit in. No wallet, inbox, monke number, IP or user agent string is stored.
 *
 *   POST /api/games/funnel  { game, dev, mode, steps: [...], secs, caves?: { "3": "s"|"d"|"c"|"q"... } } → 204
 *   (mode: demo | app | web | tester; groups are keyed game:dev:mode, "?" for older pages)
 *   GET  /api/games/funnel  ?day=YYYY-MM-DD (UTC, default today)                                  → { day, groups }
 *
 * Same $0 pattern as gamePerf.ts: summed in memory, written to KV (perf-funnel:<day>, 30 days) at
 * most once per FLUSH_MS per isolate. Rate limited in publicLimits.ts.
 */
import type { Env } from "./index";

export const isGameFunnelPath = (p: string) => p === "/api/games/funnel";

const STEPS: Record<string, string[]> = {
  // opened the page · moved/turned/shot · first kill · died · cleared a cave · ended the visit mid-cave ·
  // Daily Cave start/clear · the demo's ending card, and its two buttons (get the app, get a Saga Monke)
  caves: ["open", "start", "kill", "death", "clear", "quit", "daily", "dailyclear", "demoend", "getapp", "tensor"],
  // opened · started a race · finished one · raced again · won a medal · ended the visit mid-race
  racer: ["open", "start", "finish", "retry", "medal", "quit"],
};
const DEVS = new Set(["seeker", "saga", "android", "ios", "desktop"]);
const MODES = new Set(["demo", "app", "web", "tester"]);
const CAVE_MARKS: Record<string, string> = { s: "start", d: "death", c: "clear", q: "quit" };
const SECS_EDGES = [10, 30, 60, 180, 600, 1800]; // <10 s, 10–30, 30 s–1 min, 1–3, 3–10, 10–30, 30 min+
const FLUSH_MS = 30 * 60 * 1000;
const TTL_S = 30 * 86400;

type Group = { n: number; steps: Record<string, number>; caves: Record<string, Record<string, number>>; secs: number[] };
type Rollup = Record<string, Group>;
const pending = new Map<string, Rollup>();
let lastFlush = 0;
const emptyGroup = (): Group => ({ n: 0, steps: {}, caves: {}, secs: Array(SECS_EDGES.length + 1).fill(0) });
const bucket = (v: number) => { let i = 0; while (i < SECS_EDGES.length && v >= SECS_EDGES[i]) i++; return i; };
const add = (m: Record<string, number>, k: string, v = 1) => { m[k] = (m[k] || 0) + v; };

function merge(into: Rollup, from: Rollup) {
  for (const [k, g] of Object.entries(from)) {
    const t = (into[k] ??= emptyGroup());
    t.n += g.n;
    for (const [s, v] of Object.entries(g.steps)) add(t.steps, s, v);
    for (const [c, m] of Object.entries(g.caves)) for (const [s, v] of Object.entries(m)) add((t.caves[c] ??= {}), s, v);
    g.secs.forEach((v, i) => (t.secs[i] = (t.secs[i] || 0) + v));
  }
}

/** One report → one visit's counts; null when it isn't a valid report. */
export function parseFunnel(body: unknown): { key: string; g: Group } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const steps = typeof b.game === "string" ? STEPS[b.game] : undefined;
  if (!steps || typeof b.dev !== "string" || !DEVS.has(b.dev) || !Array.isArray(b.steps)) return null;
  // Who's playing (2026-12-05): demo visitor, holder in the app or on the web, or a tester seat.
  const mode = typeof b.mode === "string" && MODES.has(b.mode) ? b.mode : "?";
  const secs = typeof b.secs === "number" && Number.isFinite(b.secs) ? Math.max(0, Math.min(86400, b.secs)) : 0;
  const g = emptyGroup();
  g.n = 1; g.secs[bucket(secs)] = 1;
  for (const s of new Set(b.steps)) if (typeof s === "string" && steps.includes(s)) g.steps[s] = 1;
  if (b.game === "caves" && b.caves && typeof b.caves === "object") {
    for (const [c, marks] of Object.entries(b.caves as Record<string, unknown>).slice(0, 12)) {
      if (!/^(10|[1-9])$/.test(c) || typeof marks !== "string") continue;
      for (const m of new Set(marks.slice(0, 8))) if (CAVE_MARKS[m]) add((g.caves[c] ??= {}), CAVE_MARKS[m]);
    }
  }
  return { key: `${b.game}:${b.dev}:${mode}`, g };
}

async function flush(env: Env) {
  lastFlush = Date.now();
  const days = [...pending.entries()];
  pending.clear();
  for (const [day, sums] of days) {
    const key = `perf-funnel:${day}`;
    const cur = ((await env.COMMUNITY_DATA.get(key).then((s) => (s ? JSON.parse(s) : null)).catch(() => null)) as Rollup | null) || {};
    merge(cur, sums);
    await env.COMMUNITY_DATA.put(key, JSON.stringify(cur), { expirationTtl: TTL_S });
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export async function handleGameFunnel(request: Request, env: Env, ctx: ExecutionContext, cors: Record<string, string>): Promise<Response> {
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > 1024) return new Response(null, { status: 413, headers: cors });
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* 400 below */ }
    const r = parseFunnel(body);
    if (!r) return new Response(null, { status: 400, headers: cors });
    const day = today(), sums = pending.get(day) ?? {};
    merge(sums, { [r.key]: r.g });
    pending.set(day, sums);
    const n = [...pending.values()].reduce((a, s) => a + Object.values(s).reduce((x, g) => x + g.n, 0), 0);
    if (Date.now() - lastFlush > FLUSH_MS || n >= 500) ctx.waitUntil(flush(env).catch(() => {}));
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method === "GET") {
    const day = new URL(request.url).searchParams.get("day") || today();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return Response.json({ error: "day=YYYY-MM-DD" }, { status: 400, headers: cors });
    const stored = ((await env.COMMUNITY_DATA.get(`perf-funnel:${day}`).then((s) => (s ? JSON.parse(s) : null)).catch(() => null)) as Rollup | null) || {};
    return Response.json({ day, groups: stored, secsBuckets: SECS_EDGES, note: "visits; sums written at most every 30 min per worker instance" }, { headers: { ...cors, "cache-control": "no-store" } });
  }
  return new Response(null, { status: 405, headers: cors });
}
