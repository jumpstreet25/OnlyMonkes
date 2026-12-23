// The phone seals for the computer exactly the way the web's openBundle (src/web/pairing.ts) opens it.
import { x25519 } from "@noble/curves/ed25519";
import { hkdf } from "@noble/hashes/hkdf";
import { sha256 } from "@noble/hashes/sha2";
import { Buffer } from "buffer";

jest.mock("@/store/appStore", () => ({ useAppStore: { getState: () => ({}) } }));
jest.mock("@/lib/livekitProof", () => ({ holderSession: jest.fn() }));
jest.mock("@/hooks/useMobileWallet", () => ({ signBytesWithMwa: jest.fn() }));
jest.mock("@/lib/xmtpIdentity", () => ({ xmtpIdentityMessageBytes: jest.fn() }));
import { formatCode, matchNumber, sealBundle } from "../lib/pairOffer";

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => new Uint8Array(Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64"));

it("seals a bundle only the computer's key can open", async () => {
  const priv = x25519.utils.randomPrivateKey();
  const desktopKey = b64u(x25519.getPublicKey(priv));
  const id = "a".repeat(32);
  const bundle = { wallet: "W", token: "T", expiresAt: 123, tier: "monke", identity: "I" };
  const sealed = await sealBundle(desktopKey, id, bundle);
  const raw = hkdf(sha256, x25519.getSharedSecret(priv, unb64u(sealed.phoneKey)), new TextEncoder().encode(id), new TextEncoder().encode("onlymonkes-pair-v1"), 32);
  const key = await crypto.subtle.importKey("raw", raw as BufferSource, { name: "AES-GCM" }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(sealed.iv) as BufferSource, additionalData: new TextEncoder().encode(id) }, key, unb64u(sealed.data) as BufferSource);
  expect(JSON.parse(new TextDecoder().decode(plain))).toEqual(bundle);
  await expect(sealBundle(desktopKey, "b".repeat(32), bundle).then(async (s2) => {
    const k2 = await crypto.subtle.importKey("raw", hkdf(sha256, x25519.getSharedSecret(priv, unb64u(s2.phoneKey)), new TextEncoder().encode(id), new TextEncoder().encode("onlymonkes-pair-v1"), 32) as BufferSource, { name: "AES-GCM" }, false, ["decrypt"]);
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(s2.iv) as BufferSource, additionalData: new TextEncoder().encode(id) }, k2, unb64u(s2.data) as BufferSource);
  })).rejects.toBeTruthy(); // a different pairing id can't be swapped in
});

it("match number is 4 digits and the code is formatted", () => {
  const k = b64u(x25519.getPublicKey(x25519.utils.randomPrivateKey()));
  expect(matchNumber(k)).toMatch(/^\d{4}$/);
  expect(formatCode("K7Q4MX2P")).toBe("K7Q4-MX2P");
});
