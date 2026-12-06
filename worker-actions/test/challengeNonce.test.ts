import { webcrypto } from "crypto";
import { checkNonce, isStatelessNonce, mintNonce, useNonceOnce } from "../src/challengeNonce";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
}

describe("stateless challenge nonces", () => {
  const T = 1_765_000_000_000;

  it("checks without storage, only for its secret, purpose and bind", async () => {
    const { nonce, exp } = await mintNonce("s", "siws", 300, "W", T);
    expect(isStatelessNonce(nonce)).toBe(true);
    expect(exp).toBe(Math.floor(T / 1000) + 300);
    expect(await checkNonce("s", "siws", nonce, "W", T + 1000)).toBe(exp);
    expect(await checkNonce("x", "siws", nonce, "W", T)).toBeNull();
    expect(await checkNonce("s", "device", nonce, "W", T)).toBeNull();
    expect(await checkNonce("s", "siws", nonce, "other", T)).toBeNull();
  });

  it("expires and rejects tampering", async () => {
    const { nonce } = await mintNonce("s", "device", 120, "", T);
    expect(await checkNonce("s", "device", nonce, "", T + 121_000)).toBeNull();
    const longer = (parseInt(nonce.slice(0, 8), 16) + 3600).toString(16).padStart(8, "0") + nonce.slice(8);
    expect(await checkNonce("s", "device", longer, "", T)).toBeNull();
    expect(await checkNonce("s", "device", "ab".repeat(24), "", T)).toBeNull();
  });

  it("is single use: one write on use, none on mint", async () => {
    const store = kv();
    const { nonce, exp } = await mintNonce("s", "device", 120, "", T);
    expect(store.m.size).toBe(0);
    expect(await useNonceOnce(store, "u:", nonce, exp, T)).toBe(true);
    expect(await useNonceOnce(store, "u:", nonce, exp, T)).toBe(false);
    expect(store.m.size).toBe(1);
  });
});
