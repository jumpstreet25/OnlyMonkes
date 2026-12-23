import { generateKeyPairSync, webcrypto } from "crypto";
import { handleCavesShop, amountFor, priceCents, CURRENCY_ORDER, checkPayment, accessFor, clipLevel, looksFor, readEntitlements, walletHash, TREASURY, CATALOG, type ParsedTx } from "../src/cavesShop";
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
const BUYER = W();
const SIG = "5".repeat(88);
const NONE = { finishes: [], tracers: false, guns: [], flash: false, sparks: false, kills: false, cross: false, hud: false };

const tokenFor = async (wallet: string, tier: string) => (await issueToken(env, wallet, tier, CAVES_AUDIENCE, "caves:play", 3600)).token;
let tx: ParsedTx | null = null;
let buildFail = false;
const deps = { buildTx: async (p: any) => (buildFail ? null : Buffer.from(JSON.stringify(p)).toString("base64")), usdPrice: async (c: "sol" | "skr") => (c === "sol" ? 150 : 0.025), getTx: async () => tx };
const call = async (path: string, token: string | null, body?: unknown, method = body === undefined ? "GET" : "POST", extra: object = {}) =>
  handleCavesShop(path, new Request("https://x" + path, {
    method, headers: { Origin: "https://onlymonkes.app", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, { ...deps, ...extra } as any);

const payTx = (nonce: string, amount: number, over: Partial<{ memo: string; signer: boolean; to: string; err: unknown }> = {}): ParsedTx => ({
  meta: { err: over.err ?? null, preBalances: [5e9, 1e9], postBalances: [5e9 - amount, 1e9 + amount] },
  transaction: { message: { accountKeys: [{ pubkey: BUYER, signer: over.signer ?? true }, { pubkey: over.to ?? TREASURY }], instructions: [{ program: "spl-memo", parsed: over.memo ?? nonce }] } },
});

describe("amountFor", () => {
  it("rounds up and handles each currency", () => {
    expect(amountFor(300, "usdc", 1)).toBe(3_000_000);
    expect(amountFor(300, "sol", 150)).toBe(20_000_000);
    expect(amountFor(99, "skr", 0.03)).toBe(33_000_000);
    expect(amountFor(100, "sol", 3)).toBe(333_333_334);
  });
  it("refuses bad input", () => {
    expect(amountFor(0, "usdc", 1)).toBeNull();
    expect(amountFor(300, "sol", NaN)).toBeNull();
    expect(amountFor(300, "sol", 0)).toBeNull();
  });
});

describe("catalog", () => {
  it("has the owner's prices, cosmetics $2.99", () => {
    const p = (id: string) => CATALOG.find((s) => s.id === id)?.priceUsdCents;
    expect([p("unlock_full"), p("unlock_royale"), p("clip_1"), p("clip_2"), p("clip_3")]).toEqual([300, 300, 99, 199, 299]);
    expect(["finish_chrome", "finish_gold", "finish_holo", "finish_neon", "finish_camo", "tracer_pack"].map(p)).toEqual([299, 299, 299, 299, 299, 299]);
  });
});

describe("checkPayment", () => {
  const base = { wallet: BUYER, nonce: "n".repeat(56), currency: "sol" as const, amount: 20_000_000 };
  it("accepts a good SOL payment", () => expect(checkPayment(payTx(base.nonce, 20_000_000), base)).toBeNull());
  it("accepts a bigger payment", () => expect(checkPayment(payTx(base.nonce, 25_000_000), base)).toBeNull());
  it("rejects short, wrong memo, unsigned, failed, wrong recipient", () => {
    expect(checkPayment(payTx(base.nonce, 19_999_999), base)).toMatch(/less/);
    expect(checkPayment(payTx(base.nonce, 20_000_000, { memo: "other" }), base)).toMatch(/memo/);
    expect(checkPayment(payTx(base.nonce, 20_000_000, { signer: false, to: TREASURY }), { ...base, wallet: "someoneElse" })).toMatch(/signed/);
    expect(checkPayment(payTx(base.nonce, 20_000_000, { err: { InstructionError: 1 } }), base)).toMatch(/failed/);
    expect(checkPayment(payTx(base.nonce, 20_000_000, { to: "NotTheTreasury" }), base)).toMatch(/treasury/);
    expect(checkPayment(null, base)).toMatch(/not found/);
  });
  it("reads token balance deltas for USDC, and ignores another mint", () => {
    const mk = (mint: string): ParsedTx => ({
      meta: { err: null, preTokenBalances: [{ owner: TREASURY, mint, uiTokenAmount: { amount: "10" } }], postTokenBalances: [{ owner: TREASURY, mint, uiTokenAmount: { amount: String(10 + 3_000_000) } }] },
      transaction: { message: { accountKeys: [{ pubkey: BUYER, signer: true }], instructions: [{ program: "spl-memo", parsed: base.nonce }] } },
    });
    const usdc = { ...base, currency: "usdc" as const, amount: 3_000_000 };
    expect(checkPayment(mk("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), usdc)).toBeNull();
    expect(checkPayment(mk("SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3"), usdc)).toMatch(/less/);
  });
});

describe("shop flow", () => {
  it("rejects missing or other-audience tokens", async () => {
    expect((await call("/api/caves/shop/me", null)).status).toBe(401);
    const other = (await issueToken(env, BUYER, "monke", "someone-else", "x", 3600)).token;
    expect((await call("/api/caves/shop/me", other)).status).toBe(401);
  });

  it("non-holder: quote, pay, confirm grants the unlock once; a replay is refused", async () => {
    const token = await tokenFor(BUYER, "free");
    const me0 = await (await call("/api/caves/shop/me", token)).json() as any;
    expect(me0.access).toEqual({ full: false, royale: false });

    const q = await (await call("/api/caves/shop/quote", token, { sku: "unlock_full", currency: "sol" })).json() as any;
    expect(q).toMatchObject({ amount: 20_000_000, treasury: TREASURY, decimals: 9, mint: null });
    expect(q.memo).toMatch(/^[0-9a-f]{56}$/);
    expect(JSON.parse(Buffer.from(q.transaction, "base64").toString())).toEqual({ wallet: BUYER, currency: "sol", amount: 20_000_000, memo: q.memo });
    const writes = store.m.size;

    tx = payTx(q.memo, q.amount);
    const c = await call("/api/caves/shop/confirm", token, { sku: "unlock_full", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG });
    expect(c.status).toBe(200);
    expect((await c.json() as any).access).toEqual({ full: true, royale: false });
    expect(store.m.size).toBe(writes + 2); // nonce-used marker + the entitlement
    expect((await readEntitlements(store, BUYER)).items.unlock_full.mint).toBe("pending");
    expect([...store.m.keys()].some((k) => k.includes(BUYER))).toBe(false); // wallet only as a hash

    const replay = await call("/api/caves/shop/confirm", token, { sku: "unlock_full", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG });
    expect(replay.status).toBe(409);
    expect((await call("/api/caves/shop/quote", token, { sku: "unlock_full", currency: "sol" })).status).toBe(409);
  });

  it("a quote cannot be used for another item, amount or wallet", async () => {
    const token = await tokenFor(W(), "free");
    const q = await (await call("/api/caves/shop/quote", token, { sku: "clip_1", currency: "usdc" })).json() as any;
    expect(q.amount).toBe(990_000);
    tx = payTx(q.memo, q.amount);
    const go = (over: object, tk = token) => call("/api/caves/shop/confirm", tk, { sku: "clip_1", currency: "usdc", amount: q.amount, nonce: q.memo, signature: SIG, ...over });
    expect((await go({ sku: "clip_3" })).status).toBe(410);
    expect((await go({ amount: 1 })).status).toBe(410);
    expect((await go({}, await tokenFor(W(), "free"))).status).toBe(410);
  });

  it("an unconfirmed transaction can be retried", async () => {
    const rw = W();
    const token = await tokenFor(rw, "free");
    const q = await (await call("/api/caves/shop/quote", token, { sku: "unlock_royale", currency: "sol" })).json() as any;
    tx = null;
    const body = { sku: "unlock_royale", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG };
    expect((await call("/api/caves/shop/confirm", token, body)).status).toBe(202);
    const t = payTx(q.memo, q.amount); t.transaction!.message!.accountKeys![0] = { pubkey: rw, signer: true };
    tx = t;
    expect((await call("/api/caves/shop/confirm", token, body)).status).toBe(200);
  });

  it("holders get the unlocks free and can't buy them; clips are still sold to them", async () => {
    const token = await tokenFor(W(), "monke");
    expect((await (await call("/api/caves/shop/me", token)).json() as any).access).toEqual({ full: true, royale: true });
    expect((await call("/api/caves/shop/quote", token, { sku: "unlock_full", currency: "sol" })).status).toBe(409);
    expect((await call("/api/caves/shop/quote", token, { sku: "clip_2", currency: "skr" })).status).toBe(200);
  });

  it("finishes and tracers are on sale; unknown items are refused", async () => {
    const token = await tokenFor(W(), "free");
    expect((await call("/api/caves/shop/quote", token, { sku: "finish_gold", currency: "usdc" })).status).toBe(200);
    expect((await call("/api/caves/shop/quote", token, { sku: "tracer_pack", currency: "usdc" })).status).toBe(200);
    expect((await (await call("/api/caves/shop/me", token)).json() as any).looks).toEqual(NONE);
    expect((await call("/api/caves/shop/quote", token, { sku: "nope", currency: "sol" })).status).toBe(400);
    expect((await call("/api/caves/shop/quote", token, { sku: "clip_1", currency: "btc" })).status).toBe(400);
  });

  it("looksFor: a finish unlocks itself, the tracer pack unlocks colours, the Founders Pack unlocks everything", () => {
    const at = { at: 1, sig: "s", currency: "usdc" as const, amount: 1, mint: "none" };
    expect(looksFor({ v: 1, items: {} })).toEqual(NONE);
    expect(looksFor({ v: 1, items: { finish_gold: at, tracer_pack: at } })).toEqual({ ...NONE, finishes: ["gold"], tracers: true });
    expect(looksFor({ v: 1, items: { founders_pack: at } })).toEqual({ ...NONE, finishes: ["chrome", "gold", "holo", "neon", "camo"], tracers: true });
  });

  it("looksFor: gun shapes and the packs unlock one thing each", () => {
    const at = { at: 1, sig: "s", currency: "usdc" as const, amount: 1, mint: "pending" };
    expect(looksFor({ v: 1, items: { gun_blade: at, gun_pistol: at, flash_pack: at, spark_pack: at, kill_pack: at, cross_pack: at, hud_pack: at } }))
      .toEqual({ ...NONE, guns: ["pistol", "blade"], flash: true, sparks: true, kills: true, cross: true, hud: true });
  });

  it("the new looks are sold to holders at the same price as everyone else", async () => {
    const ids = ["gun_pistol", "gun_rifle", "gun_cannon", "gun_staff", "gun_tube", "gun_blade", "flash_pack", "spark_pack", "kill_pack", "cross_pack", "hud_pack", "bundle_jungle", "bundle_neon"];
    const free = await tokenFor(W(), "free"), holder = await tokenFor(W(), "monke");
    for (const id of ids) {
      expect(CATALOG.find((s) => s.id === id)?.holderFree).toBeFalsy();
      const a = await call("/api/caves/shop/quote", free, { sku: id, currency: "usdc" }), b = await call("/api/caves/shop/quote", holder, { sku: id, currency: "usdc" });
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(((await b.json()) as any).amount).toBe(((await a.json()) as any).amount);
    }
  });

  it("SKR is listed first and costs 10% less; SOL and USDC keep the full price", async () => {
    expect(CURRENCY_ORDER[0]).toBe("skr");
    expect([priceCents(300, "skr"), priceCents(300, "usdc"), priceCents(300, "sol"), priceCents(1, "skr")]).toEqual([270, 300, 300, 1]);
    const rw = W(), token = await tokenFor(rw, "monke");
    const q = await (await call("/api/caves/shop/quote", token, { sku: "gun_staff", currency: "skr" })).json() as any;
    expect(q.amount).toBe(amountFor(priceCents(299, "skr"), "skr", 0.025));
    expect(q.discountPct).toBe(10);
    expect(q.treasury).toBe(TREASURY);
  });

  it("a bought gun look is one pending NFT and shows up in looks", async () => {
    const rw = W(), token = await tokenFor(rw, "monke"), queued: string[] = [];
    const q = await (await call("/api/caves/shop/quote", token, { sku: "gun_staff", currency: "sol" })).json() as any;
    expect(q.amount).toBe(amountFor(299, "sol", 150));
    const t = payTx(q.memo, q.amount); t.transaction!.message!.accountKeys![0] = { pubkey: rw, signer: true }; tx = t;
    const c = await call("/api/caves/shop/confirm", token, { sku: "gun_staff", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, undefined, { afterGrant: async (_w: string, sku: string) => { queued.push(sku); } });
    expect(c.status).toBe(200);
    const body = await c.json() as any;
    expect(body.looks.guns).toEqual(["staff"]);
    expect(queued).toEqual(["gun_staff"]);
    expect((await readEntitlements(store, rw)).items.gun_staff.mint).toBe("pending");
  });

  it("a set is one NFT and unlocks its parts; owned parts stay as they were; a fully owned set is refused", async () => {
    const rw = W(), token = await tokenFor(rw, "free"), queued: string[] = [];
    const q = await (await call("/api/caves/shop/quote", token, { sku: "bundle_jungle", currency: "sol" })).json() as any;
    expect(q.amount).toBe(amountFor(499, "sol", 150));
    const t = payTx(q.memo, q.amount); t.transaction!.message!.accountKeys![0] = { pubkey: rw, signer: true }; tx = t;
    const c = await call("/api/caves/shop/confirm", token, { sku: "bundle_jungle", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG }, undefined, { afterGrant: async (_w: string, sku: string) => { queued.push(sku); } });
    expect(c.status).toBe(200);
    const ent = await readEntitlements(store, rw);
    expect(queued).toEqual(["bundle_jungle"]);
    expect(ent.items.bundle_jungle.mint).toBe("pending");
    for (const p of ["finish_camo", "tracer_pack", "flash_pack"]) expect(ent.items[p].mint).toBe("none");
    expect(looksFor(ent)).toMatchObject({ finishes: ["camo"], tracers: true, flash: true });
    expect((await call("/api/caves/shop/quote", token, { sku: "bundle_jungle", currency: "sol" })).status).toBe(409);
  });

  it("a set bought after one of its parts keeps that part's own record", async () => {
    const rw = W(), token = await tokenFor(rw, "free");
    const own = { at: 5, sig: "mine", currency: "sol" as const, amount: 2_990_000, mint: "minted-asset" };
    await store.put("caves:ent:" + (await walletHash(rw)), JSON.stringify({ v: 1, items: { finish_neon: own } }));
    const q = await (await call("/api/caves/shop/quote", token, { sku: "bundle_neon", currency: "sol" })).json() as any;
    const t = payTx(q.memo, q.amount); t.transaction!.message!.accountKeys![0] = { pubkey: rw, signer: true }; tx = t;
    expect((await call("/api/caves/shop/confirm", token, { sku: "bundle_neon", currency: "sol", amount: q.amount, nonce: q.memo, signature: SIG })).status).toBe(200);
    const ent = await readEntitlements(store, rw);
    expect(ent.items.finish_neon).toEqual(own);
    expect(ent.items.hud_pack.mint).toBe("none");
  });

  it("reports a busy network when the transaction can't be built", async () => {
    const token = await tokenFor(W(), "free");
    buildFail = true;
    expect((await call("/api/caves/shop/quote", token, { sku: "clip_1", currency: "usdc" })).status).toBe(503);
    buildFail = false;
  });

  it("serves the page's own GET (no Origin header) but never a POST without one", async () => {
    const token = await tokenFor(W(), "free");
    const me = await handleCavesShop("/api/caves/shop/me", new Request("https://x", { headers: { Authorization: `Bearer ${token}` } }), env, deps);
    expect(me.status).toBe(200);
    expect(me.headers.get("Access-Control-Allow-Origin")).toBeNull();
    expect((await handleCavesShop("/api/caves/shop/me", new Request("https://x"), env, deps)).status).toBe(401);
    const post = await handleCavesShop("/api/caves/shop/quote", new Request("https://x", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: "{}" }), env, deps);
    expect(post.status).toBe(403);
  });

  it("refuses a foreign origin and reports a missing price", async () => {
    const r = await handleCavesShop("/api/caves/shop/me", new Request("https://x", { headers: { Origin: "https://evil.example" } }), env, deps);
    expect(r.status).toBe(403);
    const token = await tokenFor(W(), "free");
    const res = await handleCavesShop("/api/caves/shop/quote", new Request("https://x", { method: "POST", headers: { Origin: "https://onlymonkes.app", Authorization: `Bearer ${token}` }, body: JSON.stringify({ sku: "clip_1", currency: "sol" }) }), env, { ...deps, usdPrice: async () => null });
    expect(res.status).toBe(503);
  });
});

describe("accessFor", () => {
  it("tier or purchase", () => {
    expect(accessFor("free", { v: 1, items: {} })).toEqual({ full: false, royale: false });
    expect(accessFor("monke", { v: 1, items: {} })).toEqual({ full: true, royale: true });
    expect(accessFor("free", { v: 1, items: { unlock_royale: { at: 1, sig: "s", currency: "sol", amount: 1, mint: "pending" } } })).toEqual({ full: false, royale: true });
  });
});

describe("clipLevel", () => {
  const own = (...ids: string[]) => ({ v: 1 as const, items: Object.fromEntries(ids.map((i) => [i, { at: 1, sig: "s", currency: "sol" as const, amount: 1, mint: "pending" }])) });
  it("the best tier owned counts", () => {
    expect(clipLevel(own())).toBe(0);
    expect(clipLevel(own("clip_1"))).toBe(1);
    expect(clipLevel(own("clip_1", "clip_3"))).toBe(3);
    expect(clipLevel(own("unlock_full"))).toBe(0);
  });
});
