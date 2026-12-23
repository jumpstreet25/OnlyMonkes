/**
 * MonkeCaves "delete my data" (2026-12-23, dApp Store publisher policy: a way to delete what we hold).
 *
 *   POST /api/caves/data/delete   Bearer caves token, { confirm: "DELETE", purchases?: true }  → { ok, removed }
 *
 * Removes everything stored under the signed-in player's caves id: progress, bananas, streak, daily and weekly
 * records (D1 and the old KV keys), board times and replays (weekly, all-time and Daily Cave, the top lists are
 * rewritten without them) and the slow-down markers. The shop record (items bought, kept so a paid unlock still
 * works) goes only when the player asks for it with `purchases: true`. Not touched: the test-pass seat (a hash
 * that only holds the seat), soulbound items already minted (on chain, nobody can delete them), and payments.
 */
import { cavesPlayerFromToken } from "./cavesAuth";
import { allowedOrigin, type WebAuthEnv } from "./webAuth";
import { walletHash } from "./cavesShop";
import { sha256Hex } from "./cryptoVerify";

type KV = { get(k: string): Promise<string | null>; put(k: string, v: string): Promise<void>; delete(k: string): Promise<void>; list(o: { prefix: string; cursor?: string }): Promise<{ keys: { name: string }[]; list_complete: boolean; cursor?: string }> };
export interface DeleteEnv extends WebAuthEnv { COMMUNITY_DATA: KV; PLAY_DB?: D1Database; DEVICE_INTEGRITY: any; WEB_RPC_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> } }

export const isCavesDeletePath = (p: string) => p === "/api/caves/data/delete";
const MAX_PAGES = 40;

export async function cavesHolderId(wallet: string): Promise<string> {
  return (await sha256Hex(new TextEncoder().encode(`om-caves:${wallet}`))).slice(0, 40);
}

/** Board keys that end in this holder id: caves:wk:<period>:<slot>:<id> and caves:rp:… (top list at caves:top:<period>:<slot>), caves:daily:e:v<n>:<day>:<id> (top at caves:daily:top:v<n>:<day>). */
async function boardKeys(kv: KV, holder: string): Promise<string[]> {
  const found: string[] = [];
  for (const prefix of ["caves:wk:", "caves:rp:", "caves:daily:e:"]) {
    let cursor: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await kv.list({ prefix, cursor });
      for (const k of page.keys) if (k.name.endsWith(`:${holder}`)) found.push(k.name);
      if (page.list_complete || !page.cursor) break;
      cursor = page.cursor;
    }
  }
  return found;
}

const topOf = (key: string, holder: string): string | null => {
  const base = key.slice(0, -(holder.length + 1));
  if (key.startsWith("caves:wk:")) return base.replace("caves:wk:", "caves:top:");
  if (key.startsWith("caves:daily:e:")) return base.replace("caves:daily:e:", "caves:daily:top:");
  return null;
};

export async function deleteCavesData(env: DeleteEnv, wallet: string, purchases: boolean): Promise<{ removed: number }> {
  const holder = await cavesHolderId(wallet), kv = env.COMMUNITY_DATA;
  let removed = 0;

  const d = env.PLAY_DB;
  if (d) {
    const r = await d.batch([
      d.prepare("DELETE FROM caves_player WHERE holder = ?1").bind(holder),
      d.prepare("DELETE FROM caves_day WHERE holder = ?1").bind(holder),
      d.prepare("DELETE FROM caves_weekly WHERE holder = ?1").bind(holder),
      d.prepare("DELETE FROM caves_marks WHERE k IN (?1, ?2)").bind(`last:${holder}`, `collect:${holder}`),
    ]);
    removed += r.reduce((n, x) => n + (x.meta?.changes ?? 0), 0);
  }

  const legacy = [`caves:prog:${holder}`, `caves:earned:${holder}`, `caves:paid:${holder}`, `caves:streak:${holder}`];
  for (const k of legacy) if (await kv.get(k) != null) { await kv.delete(k); removed++; }

  const keys = await boardKeys(kv, holder);
  const tops = new Set<string>();
  for (const k of keys) { const t = topOf(k, holder); if (t) tops.add(t); await kv.delete(k); removed++; }
  for (const t of tops) {
    const raw = await kv.get(t);
    if (!raw) continue;
    try {
      const rows = (JSON.parse(raw) as { id?: string }[]).filter((r) => r.id !== holder);
      await kv.put(t, JSON.stringify(rows));
    } catch { /* an unreadable list is left as it is */ }
  }

  if (purchases) {
    const ek = "caves:ent:" + (await walletHash(wallet));
    if (await env.DEVICE_INTEGRITY.get(ek) != null) { await env.DEVICE_INTEGRITY.delete(ek); removed++; }
  }
  return { removed };
}

const reply = (body: unknown, status: number, origin: string | null) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin } : {}) },
});

export async function handleCavesDelete(request: Request, env: DeleteEnv, nowMs = Date.now()): Promise<Response> {
  const origin = allowedOrigin(request.headers.get("Origin"), env);
  if (!origin) return reply({ error: "origin not allowed" }, 403, null);
  if (request.method !== "POST") return reply({ error: "POST only" }, 405, origin);
  if (env.WEB_RPC_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.WEB_RPC_LIMITER.limit({ key: `caves-delete:${ip}` })).success) return reply({ error: "rate limited" }, 429, origin);
  }
  const auth = request.headers.get("Authorization") ?? "";
  const player = await cavesPlayerFromToken(env, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "", Math.floor(nowMs / 1000));
  if (!player) return reply({ error: "sign in again" }, 401, origin);
  const text = await request.text();
  let body: any;
  try { body = text.length <= 1024 ? JSON.parse(text) : null; } catch { body = null; }
  if (body?.confirm !== "DELETE") return reply({ error: "send confirm: DELETE" }, 400, origin);
  try {
    const r = await deleteCavesData(env, player.wallet, body.purchases === true);
    return reply({ ok: true, removed: r.removed, purchases: body.purchases === true }, 200, origin);
  } catch { return reply({ error: "could not delete right now, try again" }, 503, origin); }
}
