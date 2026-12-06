import { generateKeyPairSync, sign, webcrypto } from "crypto";
import { handleWebAuth } from "../src/webAuth";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function b58(bytes: Uint8Array): string {
  let n = BigInt("0x" + Buffer.from(bytes).toString("hex")), out = "";
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b) break; out = "1" + out; }
  return out;
}

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } };
}

describe("web sign-in challenge is stateless", () => {
  const jwt = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
  const wallet = generateKeyPairSync("ed25519");
  const address = b58(Buffer.from(wallet.publicKey.export({ format: "jwk" }).x as string, "base64url"));
  const store = kv();
  const env = { DEVICE_INTEGRITY: store, XMTP_JWT_PRIVATE_KEY: jwt, BOT_HTTP_SECRET: "b", WEB_APP_ORIGINS: "https://onlymonkes.app" } as any;
  const post = (path: string, body: unknown) => handleWebAuth(path, new Request("https://x" + path, {
    method: "POST", headers: { Origin: "https://onlymonkes.app", "Content-Type": "application/json" }, body: JSON.stringify(body),
  }), env, async () => "monke");

  it("challenge writes nothing; login works once", async () => {
    const ch = await post("/api/auth/challenge", { address });
    const { nonce, message } = await ch.json() as { nonce: string; message: string };
    expect(ch.status).toBe(200);
    expect(store.m.size).toBe(0);
    expect(message).toContain(`Nonce: ${nonce}`);
    const signature = sign(null, Buffer.from(message, "utf8"), wallet.privateKey).toString("base64");
    const ok = await post("/api/auth/login", { nonce, signature });
    expect(ok.status).toBe(200);
    expect((await ok.json() as { token?: string }).token).toBeTruthy();
    expect(store.m.size).toBe(1);
    expect((await post("/api/auth/login", { nonce, signature })).status).toBe(401);
  });

  it("refuses a nonce moved to another wallet", async () => {
    const { nonce, message } = await (await post("/api/auth/challenge", { address })).json() as { nonce: string; message: string };
    const other = b58(Buffer.alloc(32, 7));
    const signature = sign(null, Buffer.from(message, "utf8"), wallet.privateKey).toString("base64");
    expect((await post("/api/auth/login", { nonce: nonce.slice(0, 56) + other, signature })).status).toBe(401);
  });
});
