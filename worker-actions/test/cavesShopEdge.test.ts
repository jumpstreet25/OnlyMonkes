import { generateKeyPairSync, webcrypto } from "crypto";
import { handleCavesShop, checkPayment, readEntitlements, TREASURY, CURRENCIES, type ParsedTx } from "../src/cavesShop";
import { issueToken } from "../src/webAuth";
import { CAVES_AUDIENCE } from "../src/cavesAuth";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } };
}
const jwt = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const store = kv();
const env = { DEVICE_INTEGRITY: store, XMTP_JWT_PRIVATE_KEY: jwt, BOT_HTTP_SECRET: "b", WEB_APP_ORIGINS: "https://onlymonkes.app" } as any;
const W = () => "W" + Math.random().toString(36).slice(2, 10);
const SIG = "5".repeat(88), SIG2 = "6".repeat(88);
let tx: ParsedTx | null = null;
const deps = { buildTx: async () => "tx", usdPrice: async () => 150, getTx: async () => tx };
const T0 = Date.now();
const call = async (path: string, token: string, body: unknown, now: number) =>
  handleCavesShop(path, new Request("https://x" + path, { method: "POST", headers: { Origin: "https://onlymonkes.app", Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), env, deps, now);
const tokenFor = async (w: string) => (await issueToken(env, w, "free", CAVES_AUDIENCE, "caves:play", 36000)).token;
const solTx = (buyer: string, memo: string, amount: number): ParsedTx => ({
  meta: { err: null, preBalances: [5e9, 1e9], postBalances: [5e9 - amount, 1e9 + amount] },
  transaction: { message: { accountKeys: [{ pubkey: buyer, signer: true }, { pubkey: TREASURY }], instructions: [{ program: "spl-memo", parsed: memo }] } },
});

describe("payment edge cases (section 2 audit)", () => {
  it("an expired quote is refused even with a real payment", async () => {
    const w = W(), token = await tokenFor(w);
    const q = await (await call("/api/caves/shop/quote", token, { sku: "unlock_full", currency: "sol" }, T0)).json() as any;
    tx = solTx(w, q.memo, q.amount);
    const late = await call("/api/caves/shop/confirm", token, { sku: "unlock_full", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, q.expiresAt * 1000 + 1000);
    expect(late.status).toBe(410);
    expect((await readEntitlements(store, w)).items.unlock_full).toBeUndefined();
  });

  it("one transaction can't pay for two quotes (memo is per quote), and a nonce is spent once", async () => {
    const w = W(), token = await tokenFor(w);
    const q1 = await (await call("/api/caves/shop/quote", token, { sku: "clip_1", currency: "sol" }, T0)).json() as any;
    const q2 = await (await call("/api/caves/shop/quote", token, { sku: "clip_2", currency: "sol" }, T0)).json() as any;
    tx = solTx(w, q1.memo, q1.amount + q2.amount); // paid enough for both, memo of quote 1
    const ok = await call("/api/caves/shop/confirm", token, { sku: "clip_1", currency: "sol", amount: q1.amount, nonce: q1.memo, signature: SIG }, T0 + 1000);
    expect(ok.status).toBe(200);
    const second = await call("/api/caves/shop/confirm", token, { sku: "clip_2", currency: "sol", amount: q2.amount, nonce: q2.memo, signature: SIG }, T0 + 2000);
    expect(second.status).toBe(402); // memo belongs to quote 1
    const ent = await readEntitlements(store, w);
    expect(Object.keys(ent.items)).toEqual(["clip_1"]);
  });

  it("someone else's payment can't be claimed: tx must be signed by the token's wallet", async () => {
    const victim = W(), thief = W(), token = await tokenFor(thief);
    const q = await (await call("/api/caves/shop/quote", token, { sku: "unlock_full", currency: "sol" }, T0)).json() as any;
    tx = solTx(victim, q.memo, q.amount);
    const r = await call("/api/caves/shop/confirm", token, { sku: "unlock_full", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG2 }, T0 + 1000);
    expect(r.status).toBe(402);
  });

  it("USDC and SKR: a transfer of the wrong token to the treasury doesn't count", () => {
    const w = W();
    const mk = (mint: string): ParsedTx => ({
      meta: { err: null, preTokenBalances: [], postTokenBalances: [{ owner: TREASURY, mint, uiTokenAmount: { amount: "5000000" } }] },
      transaction: { message: { accountKeys: [{ pubkey: w, signer: true }], instructions: [{ program: "spl-memo", parsed: "n1" }] } },
    });
    expect(checkPayment(mk(CURRENCIES.skr.mint!), { wallet: w, nonce: "n1", currency: "usdc", amount: 990_000 })).toMatch(/less than/);
    expect(checkPayment(mk(CURRENCIES.usdc.mint!), { wallet: w, nonce: "n1", currency: "usdc", amount: 990_000 })).toBeNull();
    expect(checkPayment(mk(CURRENCIES.usdc.mint!), { wallet: w, nonce: "n1", currency: "skr", amount: 990_000 })).toMatch(/less than/);
  });

  it("a SOL payment to the treasury that is net zero (sent and returned) fails", () => {
    const w = W();
    const t = solTx(w, "n2", 0);
    expect(checkPayment(t, { wallet: w, nonce: "n2", currency: "sol", amount: 20_000_000 })).toMatch(/less than/);
  });

  it("a payment whose grant write failed is granted on retry, and never twice", async () => {
    const w = W(), token = await tokenFor(w);
    const q = await (await call("/api/caves/shop/quote", token, { sku: "finish_gold", currency: "sol" }, T0)).json() as any;
    tx = solTx(w, q.memo, q.amount);
    const realPut = store.put;
    store.put = async (k: string, v: string) => { if (k.startsWith("caves:ent:")) throw new Error("kv down"); return realPut(k, v); }; // the grant write fails after the nonce marker
    await expect(call("/api/caves/shop/confirm", token, { sku: "finish_gold", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, T0 + 1000)).rejects.toThrow();
    store.put = realPut;
    expect((await readEntitlements(store, w)).items.finish_gold).toBeUndefined();
    const retry = await call("/api/caves/shop/confirm", token, { sku: "finish_gold", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, T0 + 2000);
    expect(retry.status).toBe(200);
    expect(Object.keys((await readEntitlements(store, w)).items)).toEqual(["finish_gold"]);
    const again = await call("/api/caves/shop/confirm", token, { sku: "finish_gold", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, T0 + 3000);
    expect(again.status).toBe(409);
  });
});
