/**
 * Founder Pass (owner 2026-12-08): full app access with no wallet, for a person the owner names
 * (first: NifteeNFT, Saga Monkes co-founder). The pass is an ed25519 key made on his first device;
 * its public key is a normal Solana address that never holds anything. Every holder check that goes
 * through fetchOwnedMonke treats an active pass address as a holder, so web sign-in, Device
 * Integrity, LiveKit, games and MonkeTrades read-only all work unchanged.
 *
 *   POST /api/pass/create   (bot)  { label }                       → { id, code, expiresAt }
 *   POST /api/pass/redeem          { code, address, signature }    → { ok, label }
 *   GET  /api/pass/check    (bot)  ?address=                       → { active, id?, label? }
 *   GET  /api/pass/list     (bot)                                  → { passes }
 *   POST /api/pass/revoke   (bot)  { id }                          → { ok, address }
 *   POST /api/pass/monke    (bot)  { id, wallet | null }           → { ok }  (owner gives a pass that wallet's Monke)
 *   POST /api/pass/link/start      { mode:"r", pub } | { mode:"s", box, address, signature } → { id }
 *   POST /api/pass/link/complete   { id, box, address, signature } (mode r only)
 *   GET  /api/pass/link/<id>                                       → { box } once, or { pending: true }
 *
 * KV writes are the account's tightest budget (1k/day), so nothing unauthenticated writes: a
 * receiver-shows start only hands out a random id (the box is sealed to the key in the QR, the worker
 * never needs it); the pass-signed complete does the one write. Unknown ids just read as pending.
 *
 * The code is single use (30 days) and only its hash is stored. The redeem must be signed by the new
 * key, so whoever redeems holds it. More devices get the key by scan-to-link: an end-to-end encrypted
 * box the worker relays but can't open (the decryption key is only in the QR). Sending a box needs a
 * signature from an active pass key. No private key ever reaches the worker.
 */
import { base58ToBytes, base64ToBytes, sha256Hex, verifyEd25519 } from "./cryptoVerify";
import { bearerOk } from "./botAuth";

type KV = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
};

export interface PassEnv {
  DEVICE_INTEGRITY: KV;
  BOT_HTTP_SECRET: string;
}

export interface PassRecord {
  id: string;
  label: string;
  address: string;
  createdAt: number;
  redeemedAt: number;
  revokedAt?: number;
  /** Owner-assigned wallet whose Saga Monke this pass shows (PFP, 3D character); ownership is read live. */
  monkeWallet?: string;
}
type ListEntry = { id: string; label: string; address: string | null; createdAt: number; redeemedAt?: number; revokedAt?: number };

const CODE_TTL_S = 30 * 24 * 3600;
const LINK_TTL_S = 300;
const MAX_PASSES = 50;
const MAX_BOX = 1024;
const LIST_KEY = "pass:list:v1";
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"; // Crockford: no I L O U

const codeKey = (hash: string) => `pass:code:${hash}`;
const addrKey = (address: string) => `pass:addr:${address}`;
const linkKey = (id: string) => `pass:link:${id}`;

function json(body: unknown, status = 200, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...cors } });
}

function randomString(n: number, alphabet = CODE_ALPHABET): string {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => alphabet[x % alphabet.length]).join("");
}

/** "monke-ab12 cd34…" → "AB12CD34…" (16 chars), or null. */
export function normalizeCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.toUpperCase().replace(/^\s*MONKE[-\s]*/, "").replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s : null;
}

export function formatCode(c: string): string {
  return `MONKE-${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}-${c.slice(12, 16)}`;
}

export const passRedeemMessage = (address: string, codeHash: string) =>
  `OnlyMonkes Founder Pass\nRedeem: ${codeHash.slice(0, 16)}\nAddress: ${address}`;
export const passLinkMessage = (what: string) => `OnlyMonkes Founder Pass\nLink: ${what}`;

function validAddress(a: unknown): a is string {
  if (typeof a !== "string" || a.length < 32 || a.length > 44) return false;
  const b = base58ToBytes(a);
  return !!b && b.length === 32;
}

async function signedBy(address: string, message: string, sigB64: unknown): Promise<boolean> {
  if (typeof sigB64 !== "string" || sigB64.length > 120) return false;
  let sig: Uint8Array;
  try { sig = base64ToBytes(sigB64); } catch { return false; }
  const pub = base58ToBytes(address);
  return !!pub && sig.length === 64 && verifyEd25519(pub, new TextEncoder().encode(message), sig);
}

async function readList(kv: KV): Promise<ListEntry[]> {
  try { return JSON.parse((await kv.get(LIST_KEY)) ?? "[]") as ListEntry[]; } catch { return []; }
}

/** The active pass for this address, or null (revoked, never redeemed, not an address). */
export async function activePass(kv: KV, address: string): Promise<PassRecord | null> {
  if (!validAddress(address)) return null;
  try {
    const raw = await kv.get(addrKey(address));
    const rec = raw ? (JSON.parse(raw) as PassRecord) : null;
    return rec && !rec.revokedAt ? rec : null;
  } catch {
    return null;
  }
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const text = await request.text();
    if (text.length > 4096) return null;
    const v = JSON.parse(text);
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

export function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/g, "").trim().slice(0, 40);
  return s.length >= 2 ? s : null;
}

export async function handleFounderPass(path: string, request: Request, env: PassEnv, cors: Record<string, string> = {}): Promise<Response> {
  const kv = env.DEVICE_INTEGRITY;
  const bot = () => bearerOk(request.headers.get("Authorization"), env.BOT_HTTP_SECRET);
  const method = request.method;

  if (path === "/api/pass/create" && method === "POST") {
    if (!bot()) return json({ error: "unauthorized" }, 401, cors);
    const body = await readBody(request);
    const label = cleanLabel(body?.label);
    if (!label) return json({ error: "label must be 2–40 characters" }, 400, cors);
    const list = await readList(kv);
    if (list.length >= MAX_PASSES) return json({ error: "pass limit reached" }, 409, cors);
    const code = randomString(16);
    const id = randomString(6).toLowerCase();
    const now = Date.now();
    await kv.put(codeKey(await sha256Hex(new TextEncoder().encode(code))), JSON.stringify({ id, label, createdAt: now }), { expirationTtl: CODE_TTL_S });
    list.push({ id, label, address: null, createdAt: now });
    await kv.put(LIST_KEY, JSON.stringify(list));
    return json({ id, label, code: formatCode(code), expiresAt: now + CODE_TTL_S * 1000 }, 201, cors);
  }

  if (path === "/api/pass/redeem" && method === "POST") {
    const body = await readBody(request);
    const code = normalizeCode(body?.code);
    const address = body?.address;
    if (!code || !validAddress(address)) return json({ error: "invalid request" }, 400, cors);
    const hash = await sha256Hex(new TextEncoder().encode(code));
    const raw = await kv.get(codeKey(hash));
    if (!raw) return json({ error: "That pass code isn't valid or was already used." }, 404, cors);
    if (!(await signedBy(address, passRedeemMessage(address, hash), body?.signature))) return json({ error: "signature does not match" }, 401, cors);
    if (await kv.get(addrKey(address))) return json({ error: "this key already holds a pass" }, 409, cors);
    const { id, label, createdAt } = JSON.parse(raw) as { id: string; label: string; createdAt: number };
    const now = Date.now();
    await kv.delete(codeKey(hash)); // burn first: a second redeem of the same code finds nothing
    const rec: PassRecord = { id, label, address, createdAt, redeemedAt: now };
    await kv.put(addrKey(address), JSON.stringify(rec));
    const list = await readList(kv);
    const entry = list.find((e) => e.id === id);
    if (entry) Object.assign(entry, { address, redeemedAt: now });
    else list.push({ id, label, address, createdAt, redeemedAt: now });
    await kv.put(LIST_KEY, JSON.stringify(list));
    return json({ ok: true, id, label }, 200, cors);
  }

  if (path === "/api/pass/check" && method === "GET") {
    if (!bot()) return json({ error: "unauthorized" }, 401, cors);
    const address = new URL(request.url).searchParams.get("address") ?? "";
    const rec = await activePass(kv, address);
    return json(rec ? { active: true, id: rec.id, label: rec.label } : { active: false }, 200, cors);
  }

  if (path === "/api/pass/list" && method === "GET") {
    if (!bot()) return json({ error: "unauthorized" }, 401, cors);
    return json({ passes: await readList(kv) }, 200, cors);
  }

  if (path === "/api/pass/revoke" && method === "POST") {
    if (!bot()) return json({ error: "unauthorized" }, 401, cors);
    const body = await readBody(request);
    const id = typeof body?.id === "string" ? body.id.trim().toLowerCase() : "";
    const list = await readList(kv);
    const entry = list.find((e) => e.id === id);
    if (!entry) return json({ error: "no pass with that id" }, 404, cors);
    const now = Date.now();
    entry.revokedAt = now;
    if (entry.address) {
      const raw = await kv.get(addrKey(entry.address));
      if (raw) await kv.put(addrKey(entry.address), JSON.stringify({ ...(JSON.parse(raw) as PassRecord), revokedAt: now }));
    }
    await kv.put(LIST_KEY, JSON.stringify(list));
    return json({ ok: true, id, address: entry.address }, 200, cors);
  }

  if (path === "/api/pass/monke" && method === "POST") {
    if (!bot()) return json({ error: "unauthorized" }, 401, cors);
    const body = await readBody(request);
    const id = typeof body?.id === "string" ? body.id.trim().toLowerCase() : "";
    const wallet = body?.wallet;
    if (wallet !== null && !validAddress(wallet)) return json({ error: "wallet must be a Solana address or null" }, 400, cors);
    const entry = (await readList(kv)).find((e) => e.id === id);
    const raw = entry?.address ? await kv.get(addrKey(entry.address)) : null;
    if (!entry?.address || !raw) return json({ error: "no redeemed pass with that id" }, 404, cors);
    const rec = JSON.parse(raw) as PassRecord;
    if (wallet) rec.monkeWallet = wallet; else delete rec.monkeWallet;
    await kv.put(addrKey(entry.address), JSON.stringify(rec));
    return json({ ok: true, id }, 200, cors);
  }

  if (path === "/api/pass/link/start" && method === "POST") {
    const body = await readBody(request);
    const id = randomString(24, "0123456789abcdefghijklmnopqrstuvwxyz");
    if (body?.mode === "r") {
      if (typeof body.pub !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.pub)) return json({ error: "invalid key" }, 400, cors);
      return json({ id, expiresAt: Date.now() + LINK_TTL_S * 1000 }, 201, cors);
    }
    if (body?.mode === "s") {
      const box = body.box, address = body.address;
      if (typeof box !== "string" || box.length > MAX_BOX || !/^[A-Za-z0-9_-]+$/.test(box) || !validAddress(address)) return json({ error: "invalid request" }, 400, cors);
      if (!(await activePass(kv, address))) return json({ error: "not an active pass" }, 403, cors);
      if (!(await signedBy(address, passLinkMessage((await sha256Hex(new TextEncoder().encode(box))).slice(0, 32)), body.signature))) return json({ error: "signature does not match" }, 401, cors);
      await kv.put(linkKey(id), JSON.stringify({ mode: "s", box }), { expirationTtl: LINK_TTL_S });
      return json({ id, expiresAt: Date.now() + LINK_TTL_S * 1000 }, 201, cors);
    }
    return json({ error: "invalid mode" }, 400, cors);
  }

  if (path === "/api/pass/link/complete" && method === "POST") {
    const body = await readBody(request);
    const id = typeof body?.id === "string" && /^[0-9a-z]{24}$/.test(body.id) ? body.id : "";
    const box = body?.box, address = body?.address;
    if (!id || typeof box !== "string" || box.length > MAX_BOX || !/^[A-Za-z0-9_-]+$/.test(box) || !validAddress(address)) return json({ error: "invalid request" }, 400, cors);
    if (!(await activePass(kv, address))) return json({ error: "not an active pass" }, 403, cors);
    if (!(await signedBy(address, passLinkMessage(id), body?.signature))) return json({ error: "signature does not match" }, 401, cors);
    if (await kv.get(linkKey(id))) return json({ error: "link already used — show a new code" }, 410, cors);
    await kv.put(linkKey(id), JSON.stringify({ mode: "r", box }), { expirationTtl: LINK_TTL_S });
    return json({ ok: true }, 200, cors);
  }

  const m = path.match(/^\/api\/pass\/link\/([0-9a-z]{24})$/);
  if (m && method === "GET") {
    const raw = await kv.get(linkKey(m[1]));
    const slot = raw ? (JSON.parse(raw) as { mode: string; box?: string }) : null;
    if (!slot?.box) return json({ pending: true }, 200, cors); // not sent yet, already read, or expired
    await kv.delete(linkKey(m[1])); // one read only
    return json({ box: slot.box }, 200, cors);
  }

  return json({ error: "not found" }, 404, cors);
}
