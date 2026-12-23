import { generateKeyPairSync, sign, webcrypto } from "crypto";
import { handleCavesAuth, cavesPlayerFromToken, parseSiws, monkeNumberFromName } from "../src/cavesAuth";
import { holderClaimsFromToken, issueToken } from "../src/webAuth";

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
const newWallet = () => {
  const k = generateKeyPairSync("ed25519");
  return { k, address: b58(Buffer.from(k.publicKey.export({ format: "jwk" }).x as string, "base64url")) };
};
/** What a wallet writes for our challenge (Sign In With Solana layout). */
function siws(c: any, address: string, domain = c.domain) {
  return [
    `${domain} wants you to sign in with your Solana account:`, address, "", c.statement, "",
    `URI: ${c.uri}`, "Version: 1", "Chain ID: mainnet", `Nonce: ${c.nonce}`, `Issued At: ${c.issuedAt}`, `Expiration Time: ${c.expirationTime}`,
  ].join("\n");
}

describe("MonkeCaves sign-in", () => {
  const jwt = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
  const store = kv();
  const env = { DEVICE_INTEGRITY: store, XMTP_JWT_PRIVATE_KEY: jwt, BOT_HTTP_SECRET: "b", WEB_APP_ORIGINS: "https://onlymonkes.app" } as any;
  let holds: boolean | "uncertain" = false;
  let listFor = "";
  const call = (path: string, body: unknown, headers: Record<string, string> = {}, origin = "https://onlymonkes.app") =>
    handleCavesAuth(path, new Request("https://x" + path, {
      method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
    }), env, async () => holds, async (w) => (w === listFor ? [{ n: 8982, image: "b" }, { n: 1760, image: "a" }] : listFor === "down" ? "uncertain" : []));
  async function signIn(w = newWallet(), edit = (m: string) => m) {
    const c = await (await call("/api/caves/auth/challenge", {})).json();
    const msg = Buffer.from(edit(siws(c, w.address)), "utf8");
    return { w, res: await call("/api/caves/auth/login", { address: w.address, signedMessage: msg.toString("base64"), signature: sign(null, msg, w.k.privateKey).toString("base64") }), msg };
  }

  it("a non-holder signs in as free; the token is MonkeCaves-only", async () => {
    holds = false;
    const { w, res } = await signIn();
    expect(res.status).toBe(200);
    const d = await res.json() as any;
    expect(d).toMatchObject({ tier: "free", wallet: w.address });
    expect(await cavesPlayerFromToken(env, d.token)).toEqual({ wallet: w.address, tier: "free" });
    expect(await holderClaimsFromToken(env, d.token)).toBeNull(); // never an XMTP/holder token
  });

  it("a holder signs in as monke; refresh re-checks", async () => {
    holds = true;
    const { res } = await signIn();
    const d = await res.json() as any;
    expect(d.tier).toBe("monke");
    holds = false; // sold the monke
    const r = await call("/api/caves/auth/refresh", {}, { Authorization: `Bearer ${d.token}` });
    expect(r.status).toBe(200);
    expect((await r.json() as any).tier).toBe("free");
  });

  it("each sign-in works once and writes one marker (and starts the free pass)", async () => {
    holds = false;
    const before = store.m.size;
    const { w, res, msg } = await signIn();
    expect(res.status).toBe(200);
    expect(store.m.size).toBe(before + 2); // the sign-in marker and the wallet's open free-pass start
    const again = await call("/api/caves/auth/login", { address: w.address, signedMessage: msg.toString("base64"), signature: sign(null, msg, w.k.privateKey).toString("base64") });
    expect(again.status).toBe(401);
  });

  it("refuses other sites, other wallets, made-up nonces and bad signatures", async () => {
    expect((await signIn(undefined, (m) => m.replace(/^onlymonkes\.app/, "evil.app"))).res.status).toBe(401);
    expect((await signIn(undefined, (m) => m.replace(/Nonce: [0-9a-f]+/, "Nonce: " + "0".repeat(56)))).res.status).toBe(401);
    const a = newWallet(), b = newWallet();
    const c = await (await call("/api/caves/auth/challenge", {})).json();
    const msg = Buffer.from(siws(c, a.address), "utf8");
    const bad = await call("/api/caves/auth/login", { address: a.address, signedMessage: msg.toString("base64"), signature: sign(null, msg, b.k.privateKey).toString("base64") });
    expect(bad.status).toBe(401);
    expect((await call("/api/caves/auth/challenge", {}, {}, "https://evil.app")).status).toBe(403);
  });

  it("holder check down: login waits, refresh keeps the tier", async () => {
    holds = true;
    const d = await (await signIn()).res.json() as any;
    holds = "uncertain";
    expect((await signIn()).res.status).toBe(503);
    const r = await call("/api/caves/auth/refresh", {}, { Authorization: `Bearer ${d.token}` });
    expect((await r.json() as any).tier).toBe("monke");
  });

  it("lists the signed-in wallet's monkes, lowest number first", async () => {
    holds = true;
    const { w, res } = await signIn();
    const { token } = await res.json() as any;
    listFor = w.address;
    const r = await call("/api/caves/auth/monkes", {}, { Authorization: `Bearer ${token}` });
    expect(await r.json()).toEqual({ monkes: [{ n: 1760, image: "a" }, { n: 8982, image: "b" }] });
    expect((await call("/api/caves/auth/monkes", {})).status).toBe(401);
    listFor = "down";
    expect((await call("/api/caves/auth/monkes", {}, { Authorization: `Bearer ${token}` })).status).toBe(503);
  });

  it("reads monke numbers from names", () => {
    expect(monkeNumberFromName("MONKE #1760")).toBe(1760);
    expect(monkeNumberFromName("Saga Monke # 9999")).toBe(9999);
    expect(monkeNumberFromName("MONKE #0")).toBeNull();
    expect(monkeNumberFromName("MONKE #10014")).toBe(10014);
    expect(monkeNumberFromName("MONKE #10015")).toBeNull();
    expect(monkeNumberFromName(undefined)).toBeNull();
  });

  it("parses the sign-in layout", () => {
    expect(parseSiws("a.b wants you to sign in with your Solana account:\nADDR\n\nNonce: 1")).toEqual({ domain: "a.b", address: "ADDR", fields: { Nonce: "1" } });
    expect(parseSiws("hello")).toBeNull();
  });

  it("the website's login carries over: a website token becomes a MonkeCaves token, nothing else does", async () => {
    const w = newWallet();
    const web = await issueToken(env, w.address, "monke");
    holds = true;
    const r = await call("/api/caves/auth/web", {}, { Authorization: `Bearer ${web.token}` });
    expect(r.status).toBe(200);
    const d = await r.json() as any;
    expect(d).toMatchObject({ tier: "monke", wallet: w.address });
    expect(await cavesPlayerFromToken(env, d.token)).toEqual({ wallet: w.address, tier: "monke" });
    // a MonkeCaves token is not a website token, so it can't be traded back in
    expect((await call("/api/caves/auth/web", {}, { Authorization: `Bearer ${d.token}` })).status).toBe(401);
    expect((await call("/api/caves/auth/web", {}, {})).status).toBe(401);
    holds = "uncertain";
    expect((await call("/api/caves/auth/web", {}, { Authorization: `Bearer ${web.token}` })).status).toBe(503);
    expect((await call("/api/caves/auth/web", {}, { Authorization: `Bearer ${web.token}` }, "https://evil.example")).status).toBe(403);
  });
});
