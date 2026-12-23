/**
 * Log in on a computer with a code from this app (no camera). The signed-in phone asks the worker for a
 * code (/api/pair/offer), the computer types it on onlymonkes.app (/api/pair/claim), and the phone seals
 * { wallet, holder token, chat-identity signature } to the computer's one-time X25519 key. The worker only
 * relays ciphertext. Same crypto and bundle shape as the web's src/web/pairing.ts; keys never leave the phone.
 */
import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha2";
import { Buffer } from "buffer";
import { useAppStore } from "@/store/appStore";
import { holderSession } from "@/lib/livekitProof";
import { xmtpIdentityMessageBytes } from "@/lib/xmtpIdentity";
import { signBytesWithMwa } from "@/hooks/useMobileWallet";

const WORKER = "https://onlymonkes.app";
const INFO = new TextEncoder().encode("onlymonkes-pair-v1");
const POLL_MS = 2000;
const TTL_MS = 5 * 60 * 1000;

export type PairBundle = { wallet: string; token: string; expiresAt: number; tier: string; identity: string };

const toB64url = (b: Uint8Array) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => new Uint8Array(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"));

async function post(path: string, body: unknown, auth?: string): Promise<any> {
  const res = await fetch(`${WORKER}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: WORKER, ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof data?.error === "string" ? data.error : `request failed (${res.status})`);
  return data;
}

/** The 4-digit number both screens show, from the computer's public key (matches src/web/pairing.ts pairCode). */
export function matchNumber(desktopKey: string): string {
  const h = sha256(fromB64url(desktopKey));
  return String(((h[0] << 16) | (h[1] << 8) | h[2]) % 10000).padStart(4, "0");
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

/** Encrypt the bundle to the computer's key (same as web sealBundle). */
export async function sealBundle(desktopKey: string, id: string, bundle: PairBundle): Promise<{ phoneKey: string; iv: string; data: string }> {
  const priv = x25519.utils.randomPrivateKey();
  const raw = hkdf(sha256, x25519.getSharedSecret(priv, fromB64url(desktopKey)), new TextEncoder().encode(id), INFO, 32);
  const key = await crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: new TextEncoder().encode(id) },
    key,
    new TextEncoder().encode(JSON.stringify(bundle)),
  ));
  return { phoneKey: toB64url(x25519.getPublicKey(priv)), iv: toB64url(iv), data: toB64url(data) };
}

export type PairOffer = { id: string; shortCode: string };

export async function makeOffer(): Promise<PairOffer> {
  const r = await post("/api/pair/offer", {});
  return { id: r.id, shortCode: r.shortCode };
}

/** Waits for a computer to type the code. Resolves with its key, or null on cancel / timeout. */
export async function waitForClaim(offer: PairOffer, cancelled: () => boolean): Promise<string | null> {
  const deadline = Date.now() + TTL_MS;
  while (!cancelled() && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    if (cancelled()) return null;
    const r = await post("/api/pair/watch", { id: offer.id }).catch(() => null);
    if (r?.status === "claimed" && typeof r.desktopKey === "string") return r.desktopKey;
  }
  return null;
}

/** One wallet prompt (the chat-identity signature); the holder token is the cached sign-in. */
export async function collectBundle(): Promise<PairBundle> {
  const wallet = useAppStore.getState().wallet?.address;
  if (!wallet) throw new Error("Connect your wallet first");
  const s = await holderSession(true);
  // A separate token for the computer, with its tier (the phone's own token stays on the phone).
  const fresh = await post("/api/auth/refresh", {}, s.token);
  if (!fresh.token || !fresh.expiresAt) throw new Error("Couldn't get a sign-in for the computer");
  const sig = await signBytesWithMwa(wallet, xmtpIdentityMessageBytes(wallet, 0));
  return { wallet, token: fresh.token, expiresAt: fresh.expiresAt, tier: String(fresh.tier ?? "monke"), identity: toB64url(sig) };
}

export async function approve(offer: PairOffer, desktopKey: string, bundle: PairBundle): Promise<void> {
  await post("/api/pair/complete", { id: offer.id, ...(await sealBundle(desktopKey, offer.id, bundle)) });
}
