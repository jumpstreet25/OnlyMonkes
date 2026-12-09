/** AES-256-GCM for scan-to-link boxes (native: @noble/ciphers; the web build uses cipher.web.ts / WebCrypto). Box = nonce(12) | ciphertext+tag. */
import { gcm } from "@noble/ciphers/aes";

export async function seal(key: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = gcm(key, nonce).encrypt(plaintext);
  const out = new Uint8Array(12 + ct.length);
  out.set(nonce, 0);
  out.set(ct, 12);
  return out;
}

export async function open(key: Uint8Array, box: Uint8Array): Promise<Uint8Array> {
  if (box.length < 12 + 16) throw new Error("box too short");
  return gcm(key, box.subarray(0, 12)).decrypt(box.subarray(12));
}
