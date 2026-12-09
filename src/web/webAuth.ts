/**
 * Web sign-in → XMTP access token (worker-actions/src/webAuth.ts).
 *
 * The wallet signs a one-time sign-in message from the actions worker; the
 * worker checks holder status and returns a 24h token the self-hosted XMTP
 * backend accepts. Tokens refresh while still valid; after that the wallet
 * signs again. Token is kept in the encrypted web SecureStore stand-in.
 */

import * as SecureStore from "expo-secure-store";
import { connectWallet, getSelectedWallet, signMessageRaw } from "./walletStandard";
import { loadPass, passSign } from "@/lib/founderPass";

const DEFAULT_WORKER = "https://onlymonkes.app";

/** Actions worker; a local test harness may point it at `wrangler dev`. */
function workerUrl(): string {
  const o = (globalThis as any).__OM_ACTIONS_URL;
  return typeof o === "string" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o) ? o : DEFAULT_WORKER;
}
const TOKEN_KEY = "om_web_xmtp_token";
// Refresh any token older than an hour (tokens last 24 h), so a holder who visits daily never has to sign again.
const REFRESH_WITHIN_S = 23 * 3600;
/** Shown when the token has run out: the wallet can't be opened from inside the XMTP library (no tap), so chat asks for a fresh login. */
export const WEB_SIGN_IN_EXPIRED = "Your chat sign-in has expired. Log in again to open chat.";

export type Stored = { token: string; expiresAt: number; wallet: string; tier: string };

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

async function post(path: string, body: unknown, bearer?: string): Promise<any> {
  const res = await fetch(`${workerUrl()}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data?.error === "string" ? data.error : `sign-in failed (${res.status})`);
    (err as any).status = res.status;
    throw err;
  }
  return data;
}

async function load(): Promise<Stored | null> {
  try {
    const raw = await SecureStore.getItemAsync(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as Stored) : null;
  } catch {
    return null;
  }
}

async function save(s: Stored): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, JSON.stringify(s));
}

/** Store a token obtained elsewhere (phone pairing, src/web/pairing.ts). */
export async function saveWebSignIn(s: Stored): Promise<void> {
  await save(s);
}

export async function clearWebSignIn(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
}

/** Step 1 of sign-in: the one-time message this wallet must sign. */
export async function requestSignInChallenge(walletAddress: string): Promise<{ nonce: string; message: string }> {
  const { nonce, message } = await post("/api/auth/challenge", { address: walletAddress });
  return { nonce, message };
}

/** Step 2: trade the bare 64-byte signature for a holder token, and keep it. */
export async function completeSignIn(walletAddress: string, nonce: string, signature: Uint8Array): Promise<Stored> {
  const r = await post("/api/auth/login", { nonce, signature: toBase64(signature) });
  const stored: Stored = { token: r.token, expiresAt: r.expiresAt, wallet: walletAddress, tier: r.tier };
  await save(stored);
  return stored;
}

let _signIn: Promise<Stored> | null = null;

/** Wallet-signed sign-in through the selected Wallet Standard wallet. Throws a readable error for non-holders. */
export function signInWithWallet(walletAddress: string): Promise<Stored> {
  if (_signIn) return _signIn;
  _signIn = (async () => {
    // Founder Pass (src/lib/founderPass): the key in this browser signs; no wallet extension.
    const { nonce, message } = await requestSignInChallenge(walletAddress);
    const passSig = await passSign(walletAddress, new TextEncoder().encode(message));
    if (passSig) return completeSignIn(walletAddress, nonce, passSig);
    const wallet = await getSelectedWallet();
    const accounts = await connectWallet(wallet, true);
    const account = accounts.find((a) => a.address === walletAddress) ?? accounts[0];
    if (!account || account.address !== walletAddress) throw new Error("Connected wallet does not match this account");
    const sig = await signMessageRaw(wallet, account, new TextEncoder().encode(message));
    return completeSignIn(walletAddress, nonce, sig);
  })();
  _signIn.finally(() => { _signIn = null; }).catch(() => {});
  return _signIn;
}

/**
 * Bearer credential for the XMTP backend: cached token, refreshed when it is
 * close to expiry, or a fresh wallet sign-in once it has expired.
 */
export async function getXmtpCredential(): Promise<{ value: string; expiresAtSeconds: bigint }> {
  const now = Math.floor(Date.now() / 1000);
  let s = await load();
  if (s && s.expiresAt - now < REFRESH_WITHIN_S && s.expiresAt > now + 60) {
    try {
      const r = await post("/api/auth/refresh", {}, s.token);
      s = { ...s, token: r.token, expiresAt: r.expiresAt, tier: r.tier };
      await save(s);
    } catch (e) {
      if ((e as any)?.status === 403) {
        await clearWebSignIn();
        throw e;
      }
    }
  }
  // 2026-12-06: no wallet sign-in from here. This runs inside the XMTP library's credential callback, with
  // no tap, and phone browsers only open the wallet straight after a tap — the attempt failed and chat showed
  // "credential callback failed" with a Retry that failed the same way. The chat screen offers a fresh login.
  // A Founder Pass signs in again by itself (no wallet, no tap needed), so it never sees "expired".
  // Also its first sign-in: the pass login skips the wallet connect that normally gets the token.
  if (!s || s.expiresAt <= now + 60) {
    const pass = await loadPass();
    if (pass && (s?.wallet ?? pass.address) === pass.address) s = await signInWithWallet(pass.address);
  }
  if (!s || s.expiresAt <= now + 60) throw new Error(WEB_SIGN_IN_EXPIRED);
  return { value: `Bearer ${s.token}`, expiresAtSeconds: BigInt(s.expiresAt) };
}
