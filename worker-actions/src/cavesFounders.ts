/**
 * MonkeCaves Founders Pack (2026-12-19).
 *
 *   GET  /api/caves/founders/status  [Bearer caves token] → { left, slots, claimed? }
 *   POST /api/caves/founders/claim   Bearer caves token, { n } → { ok, left, access, clip }
 *
 * Free to the first 25 Saga Monke holders to sign in to the MonkeCaves app and claim (one claim per wallet
 * and per monke number, the holder status re-checked live). The owner's team wallets (hashed allowlist in the
 * FOUNDERS_TEAM_HASHES secret, never public) get the pack without using one of the 25. OnlyTreasury pays the
 * network fee for every Founders mint (the claimer pays nothing).
 *
 * The pack is one soulbound cNFT ("founders_pack", which stands for the Founder gun, finishes, tracers and the
 * golden Monkegun badge as the game learns to equip them) plus Banana Clips I-III as access. Counting and
 * uniqueness live in CavesLedger so two simultaneous claims can't both take the last slot.
 */

import { allowedOrigin, type WebAuthEnv } from "./webAuth";
import { cavesPlayerFromToken } from "./cavesAuth";
import { accessFor, clipLevel, grantItems, walletHash, type Owned } from "./cavesShop";

/** Granted with the pack as access only (they are not separate NFTs). */
export const PACK_CLIPS = ["clip_1", "clip_2", "clip_3"];

type KV = WebAuthEnv["DEVICE_INTEGRITY"];
export interface FoundersEnv extends WebAuthEnv { DEVICE_INTEGRITY: KV; FOUNDERS_TEAM_HASHES?: string }
export interface FoundersDeps {
  /** Saga Monke numbers this wallet holds right now, or "uncertain". */
  owned(wallet: string): Promise<number[] | "uncertain">;
  /** Calls the ledger Durable Object. */
  ledger(path: string, body?: unknown): Promise<{ status: number; body: any }>;
}

export const isFoundersPath = (p: string) => p === "/api/caves/founders/status" || p === "/api/caves/founders/claim";

const reply = (body: unknown, status: number, origin: string | null) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin } : {}) },
});

export const isTeam = async (env: { FOUNDERS_TEAM_HASHES?: string }, wallet: string) =>
  (env.FOUNDERS_TEAM_HASHES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean).includes(await walletHash(wallet));

export async function handleFounders(path: string, request: Request, env: FoundersEnv, deps: FoundersDeps, nowMs = Date.now()): Promise<Response> {
  const isStatus = path === "/api/caves/founders/status";
  const hdr = request.headers.get("Origin");
  const origin = allowedOrigin(hdr, env) ?? (isStatus && !hdr && request.method === "GET" ? "" : null);
  if (origin === null) return reply({ error: "origin not allowed" }, 403, null);
  if (!env.XMTP_JWT_PRIVATE_KEY) return reply({ error: "not configured" }, 503, origin);
  if (request.method !== (isStatus ? "GET" : "POST")) return reply({ error: isStatus ? "GET only" : "POST only" }, 405, origin);
  if (env.WEB_RPC_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.WEB_RPC_LIMITER.limit({ key: `caves-founders:${ip}` })).success) return reply({ error: "rate limited" }, 429, origin);
  }
  const auth = request.headers.get("Authorization") ?? "";
  const player = auth ? await cavesPlayerFromToken(env, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "", Math.floor(nowMs / 1000)) : null;

  if (isStatus) {
    const hash = player ? await walletHash(player.wallet) : "";
    const r = await deps.ledger("/founders/status", { hash });
    const eligible = player ? player.tier === "monke" || (await isTeam(env, player.wallet)) : false;
    return reply({ left: r.body?.left ?? null, slots: 25, ...(player ? { claimed: !!r.body?.claimed, eligible } : {}) }, 200, origin);
  }

  if (!player) return reply({ error: "sign in again" }, 401, origin);
  let body: any = null;
  try { const t = await request.text(); body = t.length <= 1024 ? JSON.parse(t) : null; } catch { /* below */ }
  const team = await isTeam(env, player.wallet);
  let n: number | null = null;
  if (!team) {
    if (player.tier !== "monke") return reply({ error: "the Founders Pack is for Saga Monke holders" }, 403, origin);
    const held = await deps.owned(player.wallet);
    if (held === "uncertain") return reply({ error: "could not check your wallet, try again shortly" }, 503, origin);
    if (!held.length) return reply({ error: "the Founders Pack is for Saga Monke holders" }, 403, origin);
    n = Number.isInteger(body?.n) ? body.n : held.length === 1 ? held[0] : null;
    if (n == null || !held.includes(n)) return reply({ error: "pick a monke you hold" }, 400, origin);
  }
  const hash = await walletHash(player.wallet);
  const r = await deps.ledger("/founders/claim", { hash, n, team });
  if (!r.body?.ok) return reply({ error: r.body?.error || "could not claim", left: r.body?.left ?? 0 }, r.status === 409 ? 409 : 502, origin);

  const at = Math.floor(nowMs / 1000);
  const grants: Record<string, Owned> = { founders_pack: { at, sig: "founders", currency: "sol", amount: 0, mint: "pending" } };
  for (const c of PACK_CLIPS) grants[c] = { at, sig: "founders", currency: "sol", amount: 0, mint: "none" };
  const ent = await grantItems(env.DEVICE_INTEGRITY, player.wallet, grants);
  if (ent.items.founders_pack?.mint === "pending") await deps.ledger("/queue", { wallet: player.wallet, hash, sku: "founders_pack" }).catch(() => {});
  return reply({ ok: true, already: !!r.body.already, left: r.body.left, access: accessFor(player.tier, ent), clip: clipLevel(ent) }, 200, origin);
}
