/**
 * MonkeCaves player sign-in (2026-12-13): the standalone MonkeCaves dApp (Solana dApp Store, a WebView
 * shell around onlymonkes.app) signs players in with their own wallet: holders AND non-holders.
 *
 *   POST /api/caves/auth/challenge  {}                                     → { nonce, domain, uri, statement, issuedAt, expirationTime }
 *   POST /api/caves/auth/login      { address, signedMessage, signature }  → { token, expiresAt, tier, wallet }
 *   POST /api/caves/auth/refresh    Authorization: Bearer <caves token>    → { token, expiresAt, tier, wallet }
 *   POST /api/caves/auth/web        Authorization: Bearer <website holder token> → { token, expiresAt, tier, wallet }
 *     (2026-12-23: the OnlyMonkes website's own login carried into the MonkeCaves page, no second wallet prompt)
 *
 * One wallet prompt: the page passes the challenge to the wallet's Sign In With Solana (MWA sign_in),
 * the wallet writes the message, and we check that message (our host, our nonce, this address) and its
 * Ed25519 signature. tier is "monke" (holds a Saga Monke right now) or "free"; a Genesis Token alone is
 * "free" (owner 2026-12-13: only Saga Monke holders get the full game). Tokens have their own audience
 * (never valid as an XMTP or trading token), last 7 days, and refresh re-checks holder status; the game
 * refreshes on every launch, so a sold monke stops counting within a day of play.
 */

import { base58ToBytes, verifyEd25519 } from "./cryptoVerify";
import { checkNonce, mintNonce } from "./challengeNonce";
import { firstUse } from "./cavesState";
import { claimTestSeat } from "./cavesTestPass";
import { allowedOrigin, holderFromToken, issueToken, readOwnToken, type WebAuthEnv } from "./webAuth";

export const CAVES_AUDIENCE = "om-caves";
const SCOPE = "caves:play";
const TOKEN_TTL_S = 7 * 86_400;
/** An expired token may still be refreshed for this long after it ran out (no new wallet prompt). */
const REFRESH_GRACE_S = 23 * 86_400;
const NONCE_TTL_S = 300;
const PURPOSE = "caves-siws";
const STATEMENT = "Sign in to MonkeCaves. This proves you own this wallet; it costs nothing and moves no funds.";

export type CavesTier = "monke" | "free";
/** Supplied by the router: does this wallet hold a Saga Monke right now? */
export type MonkeCheck = (wallet: string) => Promise<boolean | "uncertain">;

/** Supplied by the router: the Saga Monkes this wallet holds right now, or "uncertain" if the index can't say. */
export type MonkeList = (wallet: string) => Promise<{ n: number; image: string }[] | "uncertain">;

export const isCavesAuthPath = (path: string) => path === "/api/caves/auth/challenge" || path === "/api/caves/auth/login" || path === "/api/caves/auth/refresh" || path === "/api/caves/auth/monkes" || path === "/api/caves/auth/web";

/** "MONKE #1760" → 1760 (1–10014, the collection's range), else null. */
export function monkeNumberFromName(name: unknown): number | null {
  const m = typeof name === "string" ? /#\s*(\d{1,5})\b/.exec(name) : null;
  const n = m ? Number(m[1]) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= 10014 ? n : null;
}

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

function fromB64(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || s.length > 4096) return null;
  try {
    const norm = s.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(norm + "=".repeat((4 - (norm.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

/**
 * The parts of a Sign In With Solana message we rely on, or null if it isn't one.
 * Format (wallets build it from our input): "<domain> wants you to sign in with your Solana account:\n<address>\n…\nNonce: <n>\n…"
 */
export function parseSiws(text: string): { domain: string; address: string; fields: Record<string, string> } | null {
  const lines = text.split("\n");
  const head = /^(\S+) wants you to sign in with your Solana account:$/.exec(lines[0] ?? "");
  if (!head || !lines[1]) return null;
  const fields: Record<string, string> = {};
  for (const l of lines.slice(2)) {
    const m = /^([A-Za-z ]+): (.*)$/.exec(l);
    if (m && !(m[1] in fields)) fields[m[1]] = m[2];
  }
  return { domain: head[1], address: lines[1], fields };
}

/**
 * Checks a signed sign-in message for this origin. Returns the wallet, or the reason it's refused.
 * The nonce is checked here but marked used by the caller (one KV write, only after everything passed).
 */
export async function checkSignIn(env: Pick<WebAuthEnv, "XMTP_JWT_PRIVATE_KEY">, origin: string, address: string, signedMessage: Uint8Array, signature: Uint8Array, nowMs = Date.now()): Promise<{ wallet: string; nonce: string; exp: number } | { error: string }> {
  if (signature.length !== 64 || signedMessage.length > 2048) return { error: "invalid request" };
  const pub = address.length >= 32 && address.length <= 44 ? base58ToBytes(address) : null;
  if (!pub || pub.length !== 32) return { error: "invalid address" };
  const text = new TextDecoder().decode(signedMessage);
  if (text.includes("\uFFFD")) return { error: "invalid message" };
  const p = parseSiws(text);
  if (!p) return { error: "not a sign-in message" };
  if (p.domain !== new URL(origin).host) return { error: "signed for another site" };
  if (p.address !== address) return { error: "signed by another wallet" };
  if (p.fields.URI && p.fields.URI !== origin && !p.fields.URI.startsWith(origin + "/")) return { error: "signed for another site" };
  if (p.fields["Chain ID"] && !/^(mainnet|solana:mainnet)$/.test(p.fields["Chain ID"])) return { error: "wrong network" };
  const nonce = p.fields.Nonce ?? "";
  const exp = /^[0-9a-f]{56}$/.test(nonce) ? await checkNonce(env.XMTP_JWT_PRIVATE_KEY ?? "", PURPOSE, nonce, "", nowMs) : null;
  if (exp == null) return { error: "sign-in expired, try again" };
  if (!(await verifyEd25519(pub, signedMessage, signature))) return { error: "signature does not match this wallet" };
  return { wallet: address, nonce, exp };
}

/** Wallet + tier from a live MonkeCaves token, or null. */
export async function cavesPlayerFromToken(env: WebAuthEnv, token: string, nowS = Math.floor(Date.now() / 1000)): Promise<{ wallet: string; tier: CavesTier } | null> {
  if (!env.XMTP_JWT_PRIVATE_KEY || !token || token.length > 2048) return null;
  const c = await readOwnToken(env, token, CAVES_AUDIENCE);
  if (!c || c.exp <= nowS) return null;
  return { wallet: c.sub, tier: c.tier === "monke" ? "monke" : "free" };
}

async function issue(env: WebAuthEnv, wallet: string, holds: boolean) {
  const t = await issueToken(env, wallet, holds ? "monke" : "free", CAVES_AUDIENCE, SCOPE, TOKEN_TTL_S);
  return { ...t, wallet };
}

export async function handleCavesAuth(path: string, request: Request, env: WebAuthEnv, monke: MonkeCheck, list?: MonkeList): Promise<Response> {
  const origin = allowedOrigin(request.headers.get("Origin"), env);
  if (!origin) return reply({ error: "origin not allowed" }, 403, null);
  if (request.method !== "POST") return reply({ error: "POST only" }, 405, origin);
  if (!env.XMTP_JWT_PRIVATE_KEY) return reply({ error: "sign-in not configured" }, 503, origin);
  if (env.WEB_RPC_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.WEB_RPC_LIMITER.limit({ key: `caves-auth:${ip}` })).success) return reply({ error: "rate limited" }, 429, origin);
  }

  if (path === "/api/caves/auth/challenge") {
    const { nonce, exp } = await mintNonce(env.XMTP_JWT_PRIVATE_KEY, PURPOSE, NONCE_TTL_S);
    return reply({
      nonce, domain: new URL(origin).host, uri: origin, statement: STATEMENT, version: "1", chainId: "mainnet",
      issuedAt: new Date((exp - NONCE_TTL_S) * 1000).toISOString(), expirationTime: new Date(exp * 1000).toISOString(),
    }, 200, origin);
  }

  if (path === "/api/caves/auth/login") {
    const text = await request.text();
    if (text.length > 8192) return reply({ error: "invalid request" }, 400, origin);
    let body: any;
    try { body = JSON.parse(text); } catch { return reply({ error: "invalid request" }, 400, origin); }
    const msg = fromB64(body?.signedMessage), sig = fromB64(body?.signature);
    if (!msg || !sig || typeof body?.address !== "string") return reply({ error: "invalid request" }, 400, origin);
    const r = await checkSignIn(env, origin, body.address, msg, sig);
    if ("error" in r) return reply({ error: r.error }, 401, origin);
    const holds = await monke(r.wallet);
    if (holds === "uncertain") return reply({ error: "could not check your wallet, try again shortly" }, 503, origin);
    if (!(await firstUse(env, env.DEVICE_INTEGRITY, PURPOSE + ":used:", r.nonce, r.exp))) return reply({ error: "sign-in expired, try again" }, 401, origin);
    await claimTestSeat(env as any, r.wallet, holds ? "monke" : "free");
    return reply(await issue(env, r.wallet, holds), 200, origin);
  }

  if (path === "/api/caves/auth/refresh") {
    const auth = request.headers.get("Authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const c = token && token.length <= 2048 ? await readOwnToken(env, token, CAVES_AUDIENCE) : null;
    if (!c || c.exp + REFRESH_GRACE_S <= Math.floor(Date.now() / 1000)) return reply({ error: "sign in again" }, 401, origin);
    const holds = await monke(c.sub);
    // Can't check right now: keep what the token says rather than locking a holder out.
    if (holds === "uncertain") return reply(await issue(env, c.sub, c.tier === "monke"), 200, origin);
    await claimTestSeat(env as any, c.sub, holds ? "monke" : "free");
    return reply(await issue(env, c.sub, holds), 200, origin);
  }

  // The website's holder sign-in carried over: the same wallet, no second prompt. Only a live website token counts
  // (never a MonkeCaves token), and holder status is checked again here like on refresh.
  if (path === "/api/caves/auth/web") {
    const auth = request.headers.get("Authorization") ?? "";
    const w = await holderFromToken(env, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
    if (!w) return reply({ error: "sign in again" }, 401, origin);
    const holds = await monke(w.wallet);
    if (holds === "uncertain") return reply({ error: "could not check your wallet, try again shortly" }, 503, origin);
    await claimTestSeat(env as any, w.wallet, holds ? "monke" : "free");
    return reply(await issue(env, w.wallet, holds), 200, origin);
  }

  // The monkes the signed-in wallet holds, for the start screen's picker (the game plays as the one picked).
  if (path === "/api/caves/auth/monkes") {
    const auth = request.headers.get("Authorization") ?? "";
    const p = await cavesPlayerFromToken(env, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
    if (!p) return reply({ error: "sign in again" }, 401, origin);
    if (!list) return reply({ monkes: [] }, 200, origin);
    const monkes = await list(p.wallet);
    if (monkes === "uncertain") return reply({ error: "could not read your monkes, try again shortly" }, 503, origin);
    return reply({ monkes: [...monkes].sort((a, b) => a.n - b.n) }, 200, origin);
  }

  return reply({ error: "not found" }, 404, origin);
}
