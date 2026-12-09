/** AES-256-GCM for scan-to-link boxes (WebCrypto; the phone app uses @noble/ciphers with the same box format: nonce(12) | ciphertext+tag). */
async function aesKey(raw: Uint8Array, use: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, false, [use]);
}

export async function seal(key: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, await aesKey(key, "encrypt"), plaintext as BufferSource));
  const out = new Uint8Array(12 + ct.length);
  out.set(nonce, 0);
  out.set(ct, 12);
  return out;
}

export async function open(key: Uint8Array, box: Uint8Array): Promise<Uint8Array> {
  if (box.length < 12 + 16) throw new Error("box too short");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: box.subarray(0, 12) }, await aesKey(key, "decrypt"), box.subarray(12) as BufferSource));
}
