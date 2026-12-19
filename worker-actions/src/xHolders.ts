/**
 * Holders on X (owner, 2026-11-05): holders link their X handle, everyone can
 * follow every verified holder with one tap (X's free intent links — a person
 * taps each follow, nothing is automated and no X API is used).
 *
 * Proving the handle: the app asks for a code, the holder posts it from that
 * account, pastes the post link, and we read the post through X's public
 * oEmbed endpoint (publish.twitter.com — no key). oEmbed returns the real
 * author whatever handle the pasted URL shows, so the link can't be faked.
 *
 * Identity without a wallet prompt, same as referrals: phone = Device
 * Integrity hardware-key proof, web = holder sign-in token. Wallets are kept
 * only as hashes. An entry stays listed while the phone/web re-confirms it at
 * least every LIST_DAYS days (the app calls /refresh in the background), so a
 * holder who sold drops off without us storing wallets to re-check.
 *
 *   POST /api/x/code     { proof, handle }        → { code, text }
 *   POST /api/x/verify   { proof, postUrl, mint? } → { ok, holder }
 *   POST /api/x/refresh  { proof, mint? }          → { ok, holder } | { linked: false }
 *   POST /api/x/unlink   { proof }                 → { ok }
 *   GET  /api/x/holders                            → { holders }
 *
 * KV (COMMUNITY_DATA): xh:code:<id> { h, c } (1h) · xh:w:<id> Entry · xh:h:<handle> → id · xh:index Entry[]
 */
import type { Env } from "./index";
import { holderClaimsFromToken } from "./webAuth";
import { walletFromDeviceProof } from "./livekitAuth";
import { sha256Hex } from "./cryptoVerify";
import { monkeImageForNumber } from "./shareCard";

export const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_TTL_S = 3600;
const LIST_DAYS = 30;
const MAX_ENTRIES = 10_000;
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export interface Entry {
  /** id: hash of the wallet (never shown). */
  i: string;
  /** X handle as the post's author spells it. */
  h: string;
  /** Saga Monke number, or null (Genesis-only holder / unknown). */
  n: number | null;
  /** Genesis Token holder without a Saga Monke. */
  g: boolean;
  /** Linked at (ms). */
  t: number;
  /** Last re-confirmed (ms). */
  s: number;
}

export interface PublicHolder {
  handle: string;
  monke: number | null;
  image: string | null;
  genesis: boolean;
  linkedAt: number;
}

export function xProofMessage(action: string, nonce: string): string {
  return `OnlyMonkes X Link\naction:${action}\nnonce:${nonce}`;
}

export function isXHoldersPath(path: string): boolean {
  return path.startsWith("/api/x/");
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*", ...extra },
  });
}

const enc = new TextEncoder();
const idFor = async (wallet: string) => (await sha256Hex(enc.encode(`om-x:${wallet}`))).slice(0, 40);

/** "https://x.com/name/status/123?s=20" → "123". Accepts x.com, twitter.com, mobile.* and /i/web/status. */
export function statusIdFromUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (!/^(www\.|mobile\.)?(x|twitter)\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/\/status(?:es)?\/(\d{5,25})(?:\/|$)/);
  return m ? m[1] : null;
}

/** Author handle + plain text of a public post via oEmbed, or null. */
export async function readPost(statusId: string): Promise<{ handle: string; text: string } | null> {
  const target = `https://twitter.com/i/status/${statusId}`;
  try {
    const res = await fetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(target)}&omit_script=1&dnt=true`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return parseOembed(await res.json());
  } catch {
    return null;
  }
}

export function parseOembed(d: unknown): { handle: string; text: string } | null {
  const o = d as { author_url?: unknown; html?: unknown };
  if (typeof o?.author_url !== "string" || typeof o?.html !== "string") return null;
  const m = o.author_url.match(/^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/?$/);
  if (!m) return null;
  const p = o.html.match(/<p[^>]*>([\s\S]*?)<\/p>/);
  const text = (p ? p[1] : "").replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
  return { handle: m[1], text };
}

async function who(env: Env, proof: any, action: string): Promise<{ wallet: string; tier: string } | { error: string; status: number }> {
  if (proof?.kind === "holder") {
    const c = await holderClaimsFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    return c ? { wallet: c.wallet, tier: c.tier ?? "" } : { error: "sign in again", status: 401 };
  }
  if (proof?.kind === "device") {
    const r = await walletFromDeviceProof(env, proof, (nonce) => xProofMessage(action, nonce));
    return "error" in r ? r : { wallet: r.wallet, tier: r.tier === "sagaMonke" ? "monke" : r.tier };
  }
  return { error: "proof required", status: 401 };
}

/** Monke number of `mint` if the wallet owns it (MonkeLedger, free service binding). */
async function ownedMonkeNumber(env: Env, wallet: string, mint: unknown): Promise<number | null> {
  if (typeof mint !== "string" || !MINT.test(mint) || !env.MONKELEDGER) return null;
  try {
    const w = await env.MONKELEDGER.fetch(`https://monkeledger.internal/wallet/${wallet}`);
    if (!w.ok) return null;
    const { assets } = (await w.json()) as { assets?: string[] };
    if (!assets?.includes(mint)) return null;
    const meta = await env.MONKELEDGER.fetch(`https://monkeledger.internal/metadata/${mint}`);
    if (!meta.ok) return null;
    const { name } = (await meta.json()) as { name?: string | null };
    const n = parseInt((name ?? "").match(/#\s*(\d{1,5})/)?.[1] ?? "", 10);
    return monkeImageForNumber(n) ? n : null;
  } catch {
    return null;
  }
}

async function readIndex(env: Env): Promise<Entry[]> {
  try {
    const raw = await env.COMMUNITY_DATA.get("xh:index");
    const list = raw ? (JSON.parse(raw) as Entry[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Replace (or drop, when entry is null) this id's row. Read-modify-write: fine at our volume. */
async function writeIndex(env: Env, id: string, entry: Entry | null): Promise<void> {
  const list = (await readIndex(env)).filter((e) => e.i !== id && (!entry || e.h.toLowerCase() !== entry.h.toLowerCase()));
  if (entry) list.push(entry);
  list.sort((a, b) => b.t - a.t);
  await env.COMMUNITY_DATA.put("xh:index", JSON.stringify(list.slice(0, MAX_ENTRIES)));
}

export function toPublic(e: Entry): PublicHolder {
  return { handle: e.h, monke: e.n, image: e.n ? monkeImageForNumber(e.n) : null, genesis: e.g, linkedAt: e.t };
}

export function listed(list: Entry[], now = Date.now()): PublicHolder[] {
  return list.filter((e) => now - e.s < LIST_DAYS * 86400_000).map(toPublic);
}

async function readBody(request: Request): Promise<any> {
  try { return await request.json(); } catch { return null; }
}

const holderOnly = (tier: string) => tier === "monke" || tier === "genesis";

async function code(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const handle = String(body?.handle ?? "").trim().replace(/^@/, "");
  if (!HANDLE.test(handle)) return json({ error: "That isn't an X handle" }, 400);
  const id = await who(env, body?.proof, `code:${handle.toLowerCase()}`);
  if ("error" in id) return json({ error: id.error }, id.status);
  if (!holderOnly(id.tier)) return json({ error: "Holders only", reason: "not_holder" }, 403);
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  const c = `MONKE-${Array.from(bytes, (b) => CODE_ALPHABET[b % 32]).join("")}`;
  await env.COMMUNITY_DATA.put(`xh:code:${await idFor(id.wallet)}`, JSON.stringify({ h: handle, c }), { expirationTtl: CODE_TTL_S });
  return json({ code: c, text: `Verifying my Saga Monke holder profile on @xOnlyMonkes 🍌 ${c}` });
}

async function verify(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const statusId = statusIdFromUrl(body?.postUrl);
  if (!statusId) return json({ error: "Paste the link to your post on X" }, 400);
  const id = await who(env, body?.proof, `verify:${statusId}`);
  if ("error" in id) return json({ error: id.error }, id.status);
  if (!holderOnly(id.tier)) return json({ error: "Holders only", reason: "not_holder" }, 403);
  const wid = await idFor(id.wallet);
  const pending = JSON.parse((await env.COMMUNITY_DATA.get(`xh:code:${wid}`)) ?? "null") as { h: string; c: string } | null;
  if (!pending) return json({ error: "Your code expired. Start again.", reason: "no_code" }, 400);

  const post = await readPost(statusId);
  if (!post) return json({ error: "Couldn't read that post. Is it public? Try again in a minute.", reason: "unreadable" }, 400);
  if (post.handle.toLowerCase() !== pending.h.toLowerCase()) {
    return json({ error: `That post is from @${post.handle}, not @${pending.h}`, reason: "wrong_author" }, 400);
  }
  if (!post.text.toUpperCase().includes(pending.c)) return json({ error: "That post doesn't have your code in it", reason: "no_code_in_post" }, 400);

  // One wallet per handle: a handle re-verified from another wallet moves there.
  const prevOwner = await env.COMMUNITY_DATA.get(`xh:h:${post.handle.toLowerCase()}`);
  if (prevOwner && prevOwner !== wid) await env.COMMUNITY_DATA.delete(`xh:w:${prevOwner}`);
  const old = JSON.parse((await env.COMMUNITY_DATA.get(`xh:w:${wid}`)) ?? "null") as Entry | null;
  if (old && old.h.toLowerCase() !== post.handle.toLowerCase()) await env.COMMUNITY_DATA.delete(`xh:h:${old.h.toLowerCase()}`);

  const n = id.tier === "monke" ? await ownedMonkeNumber(env, id.wallet, body?.mint) : null;
  const now = Date.now();
  const entry: Entry = { i: wid, h: post.handle, n, g: id.tier === "genesis", t: now, s: now };
  await env.COMMUNITY_DATA.put(`xh:w:${wid}`, JSON.stringify(entry));
  await env.COMMUNITY_DATA.put(`xh:h:${post.handle.toLowerCase()}`, wid);
  await env.COMMUNITY_DATA.delete(`xh:code:${wid}`);
  if (prevOwner && prevOwner !== wid) await writeIndex(env, prevOwner, null);
  await writeIndex(env, wid, entry);
  return json({ ok: true, holder: toPublic(entry) });
}

async function refresh(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const id = await who(env, body?.proof, "refresh");
  if ("error" in id) return json({ error: id.error }, id.status);
  const wid = await idFor(id.wallet);
  const entry = JSON.parse((await env.COMMUNITY_DATA.get(`xh:w:${wid}`)) ?? "null") as Entry | null;
  if (!entry) return json({ linked: false });
  if (!holderOnly(id.tier)) {
    await env.COMMUNITY_DATA.delete(`xh:w:${wid}`);
    await env.COMMUNITY_DATA.delete(`xh:h:${entry.h.toLowerCase()}`);
    await writeIndex(env, wid, null);
    return json({ linked: false });
  }
  if (id.tier === "monke" && body?.mint) {
    const n = await ownedMonkeNumber(env, id.wallet, body.mint);
    if (n) entry.n = n;
  }
  entry.g = id.tier === "genesis";
  entry.s = Date.now();
  await env.COMMUNITY_DATA.put(`xh:w:${wid}`, JSON.stringify(entry));
  await writeIndex(env, wid, entry);
  return json({ ok: true, holder: toPublic(entry) });
}

async function unlink(request: Request, env: Env): Promise<Response> {
  const body = await readBody(request);
  const id = await who(env, body?.proof, "unlink");
  if ("error" in id) return json({ error: id.error }, id.status);
  const wid = await idFor(id.wallet);
  const entry = JSON.parse((await env.COMMUNITY_DATA.get(`xh:w:${wid}`)) ?? "null") as Entry | null;
  if (entry) {
    await env.COMMUNITY_DATA.delete(`xh:w:${wid}`);
    await env.COMMUNITY_DATA.delete(`xh:h:${entry.h.toLowerCase()}`);
    await writeIndex(env, wid, null);
  }
  return json({ ok: true });
}

export async function handleXHolders(path: string, request: Request, env: Env): Promise<Response> {
  const m = request.method;
  if (m === "OPTIONS") {
    return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  }
  if (m === "POST") {
    if (path === "/api/x/code") return code(request, env);
    if (path === "/api/x/verify") return verify(request, env);
    if (path === "/api/x/refresh") return refresh(request, env);
    if (path === "/api/x/unlink") return unlink(request, env);
    return json({ error: "not found" }, 404);
  }
  if (path === "/api/x/holders" && (m === "GET" || m === "HEAD")) {
    return json({ holders: listed(await readIndex(env)) }, 200, { "Cache-Control": "public, max-age=120" });
  }
  return json({ error: "not found" }, 404);
}
