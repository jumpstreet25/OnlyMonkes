/**
 * Founder Pass on this device (owner 2026-12-08; worker-actions/src/founderPass.ts).
 *
 * The pass is an ed25519 key. Its public key is a normal Solana address that never holds anything,
 * so the app treats it like a wallet: the same chat identity (xmtpIdentity.ts signs with it instead of
 * a wallet app), and every holder check on the worker counts it as a holder. Only message signing
 * works; transactions are refused (security.ts assertDeviceTrusted) because there is nothing to spend.
 *
 * First device: the owner's one-time code (redeemPassCode). Other devices: scan-to-link. One device
 * shows a QR, the other scans it, and the key moves in a box the worker relays but can't open.
 *   receiver shows  "ompass:r:<id>:<x25519 pub>"  → the sender seals to that key
 *   sender shows    "ompass:s:<id>:<aes key>"     → the box is already on the worker
 * The key is kept in SecureStore only. Never logged, never sent anywhere except inside a sealed box.
 */
import * as SecureStore from "expo-secure-store";
import bs58 from "bs58";
import { ed25519, x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";
import { open, seal } from "./cipher";

const WORKER = "https://onlymonkes.app";
const STORE_KEY = "om_founder_pass_v1";
const LINK_INFO = new TextEncoder().encode("onlymonkes-pass-link-v1");
export const LINK_POLL_MS = 3000;
export const LINK_TTL_MS = 5 * 60 * 1000;

export interface FounderPass {
  address: string;
  label: string;
}
type Stored = FounderPass & { seed: string };

let cached: Stored | null = null;
let loaded = false;

// ─── encoding ────────────────────────────────────────────────────────────────

export function toB64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function fromB64url(s: string): Uint8Array {
  const n = s.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(n + "=".repeat((4 - (n.length % 4)) % 4)), (c) => c.charCodeAt(0));
}
function toB64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export const addressOfSeed = (seed: Uint8Array) => bs58.encode(ed25519.getPublicKey(seed));

// Same text the worker checks (worker-actions/src/founderPass.ts).
export const passRedeemMessage = (address: string, codeHash: string) =>
  `OnlyMonkes Founder Pass\nRedeem: ${codeHash.slice(0, 16)}\nAddress: ${address}`;
export const passLinkMessage = (what: string) => `OnlyMonkes Founder Pass\nLink: ${what}`;
/** Bot join proof: this XMTP inbox holds the pass key (bot xmtpOnlyMonkes.ts handleJoinRequest). */
export const passJoinMessage = (inboxId: string) => `OnlyMonkes Founder Pass\nJoin: ${inboxId}`;

export function normalizeCode(raw: string): string | null {
  const s = raw.toUpperCase().replace(/^\s*MONKE[-\s]*/, "").replace(/[\s-]/g, "").replace(/[IL]/g, "1").replace(/O/g, "0");
  return /^[0-9A-HJKMNP-TV-Z]{16}$/.test(s) ? s : null;
}

// ─── storage ─────────────────────────────────────────────────────────────────

export async function loadPass(): Promise<FounderPass | null> {
  if (!loaded) {
    try {
      const raw = await SecureStore.getItemAsync(STORE_KEY);
      const s = raw ? (JSON.parse(raw) as Stored) : null;
      cached = s && addressOfSeed(fromB64url(s.seed)) === s.address ? s : null;
    } catch {
      cached = null;
    }
    loaded = true;
  }
  return cached ? { address: cached.address, label: cached.label } : null;
}

/** Sync view for guards (security.ts). True once a pass has been loaded or saved this session. */
export function passActiveSync(): boolean {
  return !!cached;
}
export function passAddressSync(): string | null {
  return cached?.address ?? null;
}

async function savePass(seed: Uint8Array, label: string): Promise<FounderPass> {
  const s: Stored = { address: addressOfSeed(seed), label, seed: toB64url(seed) };
  await SecureStore.setItemAsync(STORE_KEY, JSON.stringify(s));
  cached = s;
  loaded = true;
  return { address: s.address, label };
}

/** Only for "remove the pass from this device"; the pass itself stays valid on other devices. */
export async function forgetPass(): Promise<void> {
  await SecureStore.deleteItemAsync(STORE_KEY).catch(() => {});
  cached = null;
  loaded = true;
}

/** Signs with the pass key when `address` is this device's pass; null otherwise (use the wallet). */
export async function passSign(address: string, message: Uint8Array): Promise<Uint8Array | null> {
  await loadPass();
  if (!cached || cached.address !== address) return null;
  return ed25519.sign(message, fromB64url(cached.seed));
}

async function signText(text: string): Promise<string> {
  if (!cached) throw new Error("No Founder Pass on this device");
  return toB64(ed25519.sign(new TextEncoder().encode(text), fromB64url(cached.seed)));
}

// ─── worker ──────────────────────────────────────────────────────────────────

async function call(path: string, body?: unknown): Promise<any> {
  const res = await fetch(`${WORKER}${path}`, body === undefined ? undefined : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(typeof data?.error === "string" ? data.error : `Founder Pass request failed (${res.status})`);
    (err as any).status = res.status;
    throw err;
  }
  return data;
}

/** First device: trade the owner's code for a pass held by a key made right here. */
export async function redeemPassCode(raw: string): Promise<FounderPass> {
  const code = normalizeCode(raw);
  if (!code) throw new Error("That doesn't look like a pass code (MONKE-XXXX-XXXX-XXXX-XXXX).");
  const seed = ed25519.utils.randomPrivateKey();
  const address = addressOfSeed(seed);
  const hash = bytesToHex(sha256(new TextEncoder().encode(code)));
  const signature = toB64(ed25519.sign(new TextEncoder().encode(passRedeemMessage(address, hash)), seed));
  const r = await call("/api/pass/redeem", { code, address, signature });
  return savePass(seed, typeof r.label === "string" ? r.label : "Founder Pass");
}

// ─── scan-to-link ────────────────────────────────────────────────────────────

export type LinkQr = { mode: "r" | "s"; id: string; key: string };

export function parseLinkQr(text: string): LinkQr | null {
  const m = /^ompass:(r|s):([0-9a-z]{24}):([A-Za-z0-9_-]{43})$/.exec(text.trim());
  return m ? { mode: m[1] as "r" | "s", id: m[2], key: m[3] } : null;
}

/** 4 digits both screens show for a receiver-shows link, so the sender can tell it scanned the right one. */
export function linkCheckCode(id: string): string {
  const h = sha256(new TextEncoder().encode(id));
  return String(((h[0] << 16) | (h[1] << 8) | h[2]) % 10000).padStart(4, "0");
}

const plainOf = (s: Stored) => new TextEncoder().encode(JSON.stringify({ v: 1, seed: s.seed, label: s.label }));

async function adopt(plain: Uint8Array): Promise<FounderPass> {
  const j = JSON.parse(new TextDecoder().decode(plain)) as { v?: number; seed?: string; label?: string };
  if (j.v !== 1 || typeof j.seed !== "string") throw new Error("This link isn't a Founder Pass.");
  const seed = fromB64url(j.seed);
  if (seed.length !== 32) throw new Error("This link isn't a Founder Pass.");
  return savePass(seed, typeof j.label === "string" ? j.label.slice(0, 40) : "Founder Pass");
}

function sharedKey(myPriv: Uint8Array, theirPub: Uint8Array, ephPub: Uint8Array, recvPub: Uint8Array): Uint8Array {
  const salt = new Uint8Array(64);
  salt.set(ephPub, 0);
  salt.set(recvPub, 32);
  return hkdf(sha256, x25519.getSharedSecret(myPriv, theirPub), salt, LINK_INFO, 32);
}

/** New device, receiver-shows: make a one-time key, register a slot, show the QR. */
export async function startReceive(): Promise<{ qr: string; id: string; check: string; priv: Uint8Array }> {
  const priv = x25519.utils.randomPrivateKey();
  const pub = toB64url(x25519.getPublicKey(priv));
  const { id } = await call("/api/pass/link/start", { mode: "r", pub });
  return { qr: `ompass:r:${id}:${pub}`, id, check: linkCheckCode(id), priv };
}

/** One poll of a receiver-shows slot: the pass once the other device sent it, else null. */
export async function pollReceive(id: string, priv: Uint8Array): Promise<FounderPass | null> {
  const r = await call(`/api/pass/link/${id}`);
  if (!r.box) return null;
  const box = fromB64url(r.box);
  const ephPub = box.subarray(0, 32);
  const key = sharedKey(priv, ephPub, ephPub, x25519.getPublicKey(priv));
  return adopt(await open(key, box.subarray(32)));
}

/** Device with the pass, scanning a receiver's QR: seal the pass to its key. */
export async function sendToReceiver(qr: LinkQr): Promise<void> {
  await loadPass();
  if (!cached) throw new Error("No Founder Pass on this device");
  if (qr.mode !== "r") throw new Error("Scan the code on the new device's screen.");
  const recvPub = fromB64url(qr.key);
  const eph = x25519.utils.randomPrivateKey();
  const ephPub = x25519.getPublicKey(eph);
  const sealed = await seal(sharedKey(eph, recvPub, ephPub, recvPub), plainOf(cached));
  const box = new Uint8Array(32 + sealed.length);
  box.set(ephPub, 0);
  box.set(sealed, 32);
  await call("/api/pass/link/complete", { id: qr.id, box: toB64url(box), address: cached.address, signature: await signText(passLinkMessage(qr.id)) });
}

/** Device with the pass, sender-shows: seal with a fresh key, upload, show the QR (the key is only in it). */
export async function startSend(): Promise<{ qr: string; id: string }> {
  await loadPass();
  if (!cached) throw new Error("No Founder Pass on this device");
  const key = crypto.getRandomValues(new Uint8Array(32));
  const box = toB64url(await seal(key, plainOf(cached)));
  const what = bytesToHex(sha256(new TextEncoder().encode(box))).slice(0, 32);
  const { id } = await call("/api/pass/link/start", { mode: "s", box, address: cached.address, signature: await signText(passLinkMessage(what)) });
  return { qr: `ompass:s:${id}:${toB64url(key)}`, id };
}

/** New device, scanning a sender's QR. */
export async function receiveFromSender(qr: LinkQr): Promise<FounderPass> {
  if (qr.mode !== "s") throw new Error("Scan this code with the device that already has the pass.");
  const r = await call(`/api/pass/link/${qr.id}`);
  if (!r.box) throw new Error("That code expired — show a new one.");
  return adopt(await open(fromB64url(qr.key), fromB64url(r.box)));
}
