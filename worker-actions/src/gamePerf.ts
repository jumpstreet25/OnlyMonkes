/**
 * Frame-time reports from the games (2026-11-25). MonkeCaves and MonkeKart (public/viewer/perf.js
 * on the web-app branch) send one report per play session: average fps, 95th-percentile frame
 * time, long frames, seconds played, screen refresh and a coarse device class. No wallet, no
 * inbox, no IP stored — this is only to see how the games run on real Seekers and Sagas.
 *
 *   POST /api/games/perf  { game, dev, q?, fps, p95, slow, secs, hz }   → 204
 *   GET  /api/games/perf  ?day=YYYY-MM-DD (UTC, default today)          → { day, groups: {...} }
 *
 * $0 by design: reports are summed in memory and written to KV (COMMUNITY_DATA, key
 * perf:<day>, kept 30 days) at most once per FLUSH_MS per isolate, so a busy day costs a
 * few dozen KV writes, not one per report. Isolates that end before a flush drop their
 * unsent sums — fine for telemetry. Both routes are rate limited (publicLimits.ts).
 */
import type { Env } from "./index";

export const isGamePerfPath = (p: string) => p === "/api/games/perf";

const GAMES = new Set(["caves", "racer"]);
const DEVS = new Set(["seeker", "saga", "android", "ios", "desktop"]);
const FPS_EDGES = [20, 30, 45, 58, 85, 115]; // buckets: <20, 20–30, 30–45, 45–58, 58–85, 85–115, 115+
const P95_EDGES = [17, 25, 34, 50, 100]; //      ms: ≤17, 17–25, 25–34, 34–50, 50–100, 100+
const FLUSH_MS = 30 * 60 * 1000;
const TTL_S = 30 * 86400;

type Group = { n: number; secs: number; fpsSum: number; slow: number; fps: number[]; p95: number[]; hz: Record<string, number>; q: Record<string, number> };
type Rollup = Record<string, Group>; // "<game>:<dev>"

const pending = new Map<string, Rollup>(); // day → sums not yet written
// 0, not the start time: an instance's first report writes at once. On a quiet day an instance
// ends long before 30 min, and starting the clock at boot dropped every report (2026-11-26).
let lastFlush = 0;

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const bucket = (v: number, edges: number[]) => { let i = 0; while (i < edges.length && v >= edges[i]) i++; return i; };
const emptyGroup = (): Group => ({ n: 0, secs: 0, fpsSum: 0, slow: 0, fps: Array(FPS_EDGES.length + 1).fill(0), p95: Array(P95_EDGES.length + 1).fill(0), hz: {}, q: {} });

function merge(into: Rollup, from: Rollup) {
  for (const [k, g] of Object.entries(from)) {
    const t = (into[k] ??= emptyGroup());
    t.n += g.n; t.secs += g.secs; t.fpsSum += g.fpsSum; t.slow += g.slow;
    g.fps.forEach((v, i) => (t.fps[i] = (t.fps[i] || 0) + v));
    g.p95.forEach((v, i) => (t.p95[i] = (t.p95[i] || 0) + v));
    for (const [h, v] of Object.entries(g.hz)) t.hz[h] = (t.hz[h] || 0) + v;
    for (const [q, v] of Object.entries(g.q)) t.q[q] = (t.q[q] || 0) + v;
  }
}

/** Parses and checks one report; null when it isn't a valid report. */
export function parseReport(body: unknown): { key: string; g: Group } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.game !== "string" || !GAMES.has(b.game) || typeof b.dev !== "string" || !DEVS.has(b.dev)) return null;
  const fps = num(b.fps, 0, 240), p95 = num(b.p95, 0, 2000), slow = num(b.slow, 0, 100000), secs = num(b.secs, 0, 3600), hz = num(b.hz, 0, 240);
  if (fps === null || p95 === null || slow === null || secs === null || secs < 10) return null;
  const g = emptyGroup();
  g.n = 1; g.secs = Math.round(secs); g.fpsSum = fps; g.slow = Math.round(slow);
  g.fps[bucket(fps, FPS_EDGES)]++; g.p95[bucket(p95, P95_EDGES)]++;
  const hzKey = !hz ? "?" : hz < 75 ? "60" : hz < 105 ? "90" : hz < 135 ? "120" : "144+";
  g.hz[hzKey] = 1;
  // MonkeKart: high | low. MonkeCaves (2026-12-11): its sharpness (classic, 1, 1.5, 2, 3) plus "/gl" on
  // the graphics chip renderer and "/half" when the frame pacer drew every other refresh. Anything else is "-".
  const q = typeof b.q === "string" && /^(high|low|classic|1|1\.5|2|3)(\/gl)?(\/half)?$/.test(b.q) ? b.q : "-";
  g.q[q] = 1;
  return { key: `${b.game}:${b.dev}`, g };
}

async function flush(env: Env) {
  lastFlush = Date.now();
  const days = [...pending.entries()];
  pending.clear();
  for (const [day, sums] of days) {
    const key = `perf:${day}`;
    const cur = ((await env.COMMUNITY_DATA.get(key).then((s) => (s ? JSON.parse(s) : null)).catch(() => null)) as Rollup | null) || {};
    merge(cur, sums);
    await env.COMMUNITY_DATA.put(key, JSON.stringify(cur), { expirationTtl: TTL_S });
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export async function handleGamePerf(request: Request, env: Env, ctx: ExecutionContext, cors: Record<string, string>): Promise<Response> {
  if (request.method === "POST") {
    const text = await request.text();
    if (text.length > 1024) return new Response(null, { status: 413, headers: cors });
    let body: unknown = null;
    try { body = JSON.parse(text); } catch { /* bad JSON → 400 below */ }
    const r = parseReport(body);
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
    const stored = ((await env.COMMUNITY_DATA.get(`perf:${day}`).then((s) => (s ? JSON.parse(s) : null)).catch(() => null)) as Rollup | null) || {};
    const groups: Record<string, unknown> = {};
    for (const [k, g] of Object.entries(stored)) groups[k] = { ...g, avgFps: g.n ? Math.round((g.fpsSum / g.n) * 10) / 10 : 0, fpsBuckets: FPS_EDGES, p95Buckets: P95_EDGES };
    return Response.json({ day, groups, note: "sums written at most every 30 min per worker instance" }, { headers: { ...cors, "cache-control": "no-store" } });
  }
  return new Response(null, { status: 405, headers: cors });
}
