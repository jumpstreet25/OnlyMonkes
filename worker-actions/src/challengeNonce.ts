/**
 * Stateless sign-in / device-proof challenges (2026-12-06, KV free tier: 1,000 writes/day).
 *
 * The challenge endpoints are public. They used to store every nonce in KV, so each challenge a
 * client asked for and never used cost a write (3.1 phones retrying the XMTP credential in the
 * background burned ~400 on Dec 5, and anyone could burn the whole day's budget). A nonce is now
 * `<expiry 8 hex><random 16 hex><HMAC 32 hex>`: the worker can check it without storing it. Only a
 * nonce that is actually used writes one "used" marker (until it expires), so it stays single use.
 */
const NONCE_RE = /^([0-9a-f]{8})([0-9a-f]{16})([0-9a-f]{32})$/;

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

async function mac(secret: string, purpose: string, head: string, bind: string): Promise<string> {
  const enc = new TextEncoder();
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`om-challenge-v1|${secret}`));
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${purpose}|${head}|${bind}`))).slice(0, 32);
}

/** A new nonce valid for `ttlS` seconds from `nowMs` (rounded down to the second). */
export async function mintNonce(secret: string, purpose: string, ttlS: number, bind = "", nowMs = Date.now()): Promise<{ nonce: string; exp: number }> {
  const exp = Math.floor(nowMs / 1000) + ttlS;
  const head = exp.toString(16).padStart(8, "0") + hex(crypto.getRandomValues(new Uint8Array(8)));
  return { nonce: head + (await mac(secret, purpose, head, bind)), exp };
}

/** Expiry (unix s) when the nonce is ours, for this purpose/bind, and not expired; else null. */
export async function checkNonce(secret: string, purpose: string, nonce: string, bind = "", nowMs = Date.now()): Promise<number | null> {
  const m = NONCE_RE.exec(nonce);
  if (!m) return null;
  const exp = parseInt(m[1], 16);
  if (!(exp * 1000 > nowMs)) return null;
  const want = await mac(secret, purpose, m[1] + m[2], bind);
  let diff = 0;
  for (let i = 0; i < 32; i++) diff |= want.charCodeAt(i) ^ m[3].charCodeAt(i);
  return diff === 0 ? exp : null;
}

export const isStatelessNonce = (nonce: string) => NONCE_RE.test(nonce);

/** Marks a checked nonce used. false when it was already used. One write, only for a real use. */
export async function useNonceOnce(kv: { get(k: string): Promise<string | null>; put(k: string, v: string, o?: { expirationTtl?: number }): Promise<void> }, prefix: string, nonce: string, exp: number, nowMs = Date.now()): Promise<boolean> {
  const key = `${prefix}${nonce.slice(0, 24)}`;
  if (await kv.get(key)) return false;
  await kv.put(key, "1", { expirationTtl: Math.max(60, exp - Math.floor(nowMs / 1000) + 5) });
  return true;
}
