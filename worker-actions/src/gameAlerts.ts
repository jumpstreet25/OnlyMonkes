/**
 * "You got beaten" alerts (2026-12-05, owner: phase 1 of the games plan). When a holder's run on
 * the MonkeKart daily board or a MonkeCaves all-time board passes other holders, each passed holder
 * gets one event. The bot (lib/games/beatenPush.ts) reads them and pushes "Monke #2431 beat your
 * time" to the players it can match.
 *
 * Only the boards' own hashed player ids are kept (racer.ts / caves.ts idFor: sha256 of a prefix +
 * wallet), never a wallet: the bot hashes the wallets of its own members the same way to match.
 * Testers' boards never alert. Events live in KV (games:beaten:v1, newest MAX kept, 3 days).
 *
 *   GET /api/games/beaten?since=<ms>   Bearer BOT_HTTP_SECRET   → { events: [...] }
 */
import type { Env } from "./index";

export const isGameAlertsPath = (p: string) => p === "/api/games/beaten";
const KEY = "games:beaten:v1", MAX = 200, TTL_S = 3 * 86400;

export type Beaten = { at: number; game: "racer" | "caves"; where: string; id: string; by: string; n: number | null; rank: number | null; t: number };
type Row = { id: string; t: number };

/** Holders the run at `holder` passed: ahead of it (or it wasn't on the board) before, behind it or
 *  off the board after. Their new rank is in the result (null = pushed off). */
export function passedBy(before: Row[], after: Row[], holder: string): { id: string; rank: number | null }[] {
  const oldAt = before.findIndex((r) => r.id === holder), newAt = after.findIndex((r) => r.id === holder);
  if (newAt < 0) return [];
  return before
    .filter((r, i) => r.id !== holder && (oldAt < 0 || i < oldAt))
    .map((r) => ({ id: r.id, at: after.findIndex((x) => x.id === r.id) }))
    .filter((r) => r.at < 0 || r.at > newAt)
    .map((r) => ({ id: r.id, rank: r.at < 0 ? null : r.at + 1 }));
}

export async function noteBeaten(env: Env, game: Beaten["game"], where: string, passed: { id: string; rank: number | null }[], by: { name: string; n: number | null; t: number }, now = Date.now()): Promise<void> {
  if (!passed.length) return;
  try {
    const cur = (JSON.parse((await env.COMMUNITY_DATA.get(KEY)) ?? "[]") as Beaten[]).filter((e) => now - e.at < TTL_S * 1000);
    for (const p of passed) cur.push({ at: now, game, where, id: p.id, by: by.name, n: by.n, rank: p.rank, t: by.t });
    await env.COMMUNITY_DATA.put(KEY, JSON.stringify(cur.slice(-MAX)), { expirationTtl: TTL_S });
  } catch { /* an alert never fails a run */ }
}

export async function handleGameAlerts(request: Request, env: Env, authed: boolean): Promise<Response> {
  if (request.method !== "GET") return new Response(null, { status: 405 });
  if (!authed) return Response.json({ error: "unauthorized" }, { status: 401 });
  const since = Number(new URL(request.url).searchParams.get("since")) || 0;
  const events = (JSON.parse((await env.COMMUNITY_DATA.get(KEY)) ?? "[]") as Beaten[]).filter((e) => e.at > since);
  return Response.json({ events }, { headers: { "cache-control": "no-store" } });
}
