/**
 * Phone → desktop login pairing for the OnlyMonkes web app ("scan with your
 * Seeker"). Solana Mobile's remote wallet QR isn't supported by any
 * production wallet yet, so the phone opens our own /pair page in its own
 * browser (where Seeker Connect works), signs there, and hands the desktop
 * an encrypted bundle through this relay.
 *
 *   POST /api/pair/start     { desktopKey }            → { id, shortCode }
 *   POST /api/pair/lookup    { shortCode }             → { id, desktopKey }
 *   POST /api/pair/complete  { id, phoneKey, iv, data } → { ok }
 *   POST /api/pair/poll      { id }                    → { status, bundle? }
 *
 * The other way round (2026-12-23, no camera): the signed-in app asks for a code and the computer types it.
 *   POST /api/pair/offer     {}                        → { id, shortCode }       (the app)
 *   POST /api/pair/claim     { shortCode, desktopKey } → { id }                  (the computer; once per code)
 *   POST /api/pair/watch     { id }                    → { status, desktopKey? } (the app waits for a claim)
 * The app then seals the bundle to that desktop key with /complete and the computer reads it with /poll, exactly as above.
 *
 * The QR carries the id + desktop key. Phones whose camera or wallet scanner
 * won't open a website link type the short code instead (lookup). The
 * 4-digit code both screens show is derived from the desktop key the phone
 * actually received, so a swapped key would show a different number.
 *
 * The bundle (wallet, access token, chat-identity signature) is encrypted on
 * the phone to the desktop's one-time X25519 key; this worker only ever holds
 * ciphertext, and hands it out once. Entries live 5 minutes.
 */

type KV = {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
};
type RateLimiter = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };

export interface WebPairEnv {
  DEVICE_INTEGRITY: KV;
  WEB_APP_ORIGINS?: string;
  WEB_RPC_LIMITER?: RateLimiter;
}

const PREFIX = "pair:";
const CODE_PREFIX = "pairc:";
// Crockford base32: no I, L, O, U — easy to read and type. 8 chars ≈ 2^40.
const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SHORT_CODE = /^[0-9A-HJKMNP-TV-Z]{8}$/;
const TTL_S = 300;
const KEY_B64URL = /^[A-Za-z0-9_-]{43}$/; // 32-byte X25519 public key
const ID = /^[0-9a-f]{32}$/;
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

type Entry = { desktopKey?: string; status: "offered" | "pending" | "done"; phoneKey?: string; iv?: string; data?: string };

function allowedOrigin(origin: string | null, env: WebPairEnv): string | null {
  if (!origin) return null;
  if (LOCAL_ORIGIN.test(origin)) return origin;
  const list = (env.WEB_APP_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
}

function reply(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin" };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 16384) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function handleWebPair(path: string, request: Request, env: WebPairEnv): Promise<Response> {
  const origin = allowedOrigin(request.headers.get("Origin"), env);
  if (!origin) return reply({ error: "origin not allowed" }, 403, null);
  if (request.method !== "POST") return reply({ error: "POST only" }, 405, origin);
  if (env.WEB_RPC_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.WEB_RPC_LIMITER.limit({ key: `pair:${ip}` })).success) return reply({ error: "rate limited" }, 429, origin);
  }
  const body = await readJson(request);
  if (!body) return reply({ error: "invalid request" }, 400, origin);

  if (path === "/api/pair/start") {
    const desktopKey = typeof body.desktopKey === "string" && KEY_B64URL.test(body.desktopKey) ? body.desktopKey : "";
    if (!desktopKey) return reply({ error: "invalid key" }, 400, origin);
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const entry: Entry = { desktopKey, status: "pending" };
    const shortCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_ALPHABET[b & 31]).join("");
    await env.DEVICE_INTEGRITY.put(PREFIX + id, JSON.stringify(entry), { expirationTtl: TTL_S });
    await env.DEVICE_INTEGRITY.put(CODE_PREFIX + shortCode, id, { expirationTtl: TTL_S });
    return reply({ id, shortCode, expiresIn: TTL_S }, 200, origin);
  }

  if (path === "/api/pair/offer") {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    const shortCode = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => CODE_ALPHABET[b & 31]).join("");
    await env.DEVICE_INTEGRITY.put(PREFIX + id, JSON.stringify({ status: "offered" } satisfies Entry), { expirationTtl: TTL_S });
    await env.DEVICE_INTEGRITY.put(CODE_PREFIX + shortCode, id, { expirationTtl: TTL_S });
    return reply({ id, shortCode, expiresIn: TTL_S }, 200, origin);
  }

  if (path === "/api/pair/claim") {
    const shortCode = typeof body.shortCode === "string" ? body.shortCode : "";
    const desktopKey = typeof body.desktopKey === "string" && KEY_B64URL.test(body.desktopKey) ? body.desktopKey : "";
    if (!SHORT_CODE.test(shortCode) || !desktopKey) return reply({ error: "invalid code" }, 400, origin);
    const codeId = await env.DEVICE_INTEGRITY.get(CODE_PREFIX + shortCode);
    const raw = codeId ? await env.DEVICE_INTEGRITY.get(PREFIX + codeId) : null;
    if (!codeId || !raw) return reply({ error: "code not found or expired. Check it, or make a new one in the app" }, 404, origin);
    const entry = JSON.parse(raw) as Entry;
    if (entry.status !== "offered") return reply({ error: "this code was already used" }, 409, origin);
    await env.DEVICE_INTEGRITY.delete(CODE_PREFIX + shortCode);
    await env.DEVICE_INTEGRITY.put(PREFIX + codeId, JSON.stringify({ status: "pending", desktopKey } satisfies Entry), { expirationTtl: TTL_S });
    return reply({ id: codeId }, 200, origin);
  }

  if (path === "/api/pair/watch") {
    const wid = typeof body.id === "string" && ID.test(body.id) ? body.id : "";
    const wraw = wid ? await env.DEVICE_INTEGRITY.get(PREFIX + wid) : null;
    if (!wraw) return reply({ error: "pairing expired" }, 404, origin);
    const w = JSON.parse(wraw) as Entry;
    if (w.status === "pending" && w.desktopKey) return reply({ status: "claimed", desktopKey: w.desktopKey }, 200, origin);
    return reply({ status: w.status }, 200, origin);
  }

  if (path === "/api/pair/lookup") {
    const shortCode = typeof body.shortCode === "string" ? body.shortCode : "";
    if (!SHORT_CODE.test(shortCode)) return reply({ error: "invalid code" }, 400, origin);
    const codeId = await env.DEVICE_INTEGRITY.get(CODE_PREFIX + shortCode);
    const raw = codeId ? await env.DEVICE_INTEGRITY.get(PREFIX + codeId) : null;
    if (!codeId || !raw) return reply({ error: "code not found or expired — check it, or show a new one on your computer" }, 404, origin);
    const entry = JSON.parse(raw) as Entry;
    if (entry.status === "offered" || !entry.desktopKey) return reply({ error: "code not found or expired — check it, or show a new one on your computer" }, 404, origin);
    if (entry.status !== "pending") return reply({ error: "this code was already used" }, 409, origin);
    return reply({ id: codeId, desktopKey: entry.desktopKey }, 200, origin);
  }

  const id = typeof body.id === "string" && ID.test(body.id) ? body.id : "";
  if (!id) return reply({ error: "invalid id" }, 400, origin);
  const raw = await env.DEVICE_INTEGRITY.get(PREFIX + id);
  if (!raw) return reply({ error: "pairing expired" }, 404, origin);
  const entry = JSON.parse(raw) as Entry;

  if (path === "/api/pair/complete") {
    if (entry.status !== "pending" || !entry.desktopKey) return reply({ error: "already paired" }, 409, origin);
    const phoneKey = typeof body.phoneKey === "string" && KEY_B64URL.test(body.phoneKey) ? body.phoneKey : "";
    const iv = typeof body.iv === "string" && /^[A-Za-z0-9_-]{16}$/.test(body.iv) ? body.iv : "";
    const data = typeof body.data === "string" && /^[A-Za-z0-9_-]{16,12000}$/.test(body.data) ? body.data : "";
    if (!phoneKey || !iv || !data) return reply({ error: "invalid bundle" }, 400, origin);
    const done: Entry = { ...entry, status: "done", phoneKey, iv, data };
    await env.DEVICE_INTEGRITY.put(PREFIX + id, JSON.stringify(done), { expirationTtl: TTL_S });
    return reply({ ok: true }, 200, origin);
  }

  if (path === "/api/pair/poll") {
    if (entry.status !== "done") return reply({ status: "pending" }, 200, origin);
    await env.DEVICE_INTEGRITY.delete(PREFIX + id);
    return reply({ status: "done", bundle: { phoneKey: entry.phoneKey, iv: entry.iv, data: entry.data } }, 200, origin);
  }

  return reply({ error: "not found" }, 404, origin);
}
