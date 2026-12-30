/**
 * MonkeCaves shop: purchases and entitlements (2026-12-19).
 *
 *   GET  /api/caves/shop/me       Bearer caves token → { tier, access:{full,royale}, owned:[sku], catalog }
 *   POST /api/caves/shop/quote    { sku, currency }  → what to pay, the memo, and the unsigned payment transaction (base64) for the wallet to sign and send
 *   POST /api/caves/shop/confirm  { sku, currency, amount, nonce, signature } → verifies the payment on chain, grants the item
 *
 * Pay-then-confirm. The player pays the treasury from their own wallet (one transfer + one memo carrying the
 * quote's nonce); the worker never holds funds or a key for this step. /confirm reads that transaction from the
 * chain and checks: it succeeded, the buyer signed it, the memo is our nonce for this exact wallet/item/currency/
 * amount, and the treasury's balance went up by at least the amount. The quote is a stateless HMAC nonce (no KV
 * write to quote); only a confirmed purchase writes (nonce-used marker + the entitlement), so KV writes stay at
 * two per sale.
 *
 * Money rules (owner 2026-12-13/18): caves 1-5 free; non-holders pay a one-time $3 for the full game and $3
 * for Royale; Saga Monke holders get both free (live tier check, so a sold monke stops counting). Banana Clips
 * are paid by everyone. Cosmetics are sold to everyone; their prices are not set yet (priceUsdCents null = not for
 * sale). No loot boxes, bananas can never be bought.
 *
 * Entitlements are keyed by sha256(wallet), never the raw wallet. Each record keeps a `mint` marker ("pending")
 * so the soulbound cNFT minter (a later step, needs the tree authority key) can find unminted items.
 */

import { checkNonce, mintNonce } from "./challengeNonce";
import { cavesHolderId, firstUse as nonceFirstUse, readHard } from "./cavesState";
import { allowedOrigin, type WebAuthEnv } from "./webAuth";
import { cavesPlayerFromToken, type CavesTier } from "./cavesAuth";
import { testPassUntil, withTestPass } from "./cavesTestPass";

export type Currency = "sol" | "usdc" | "skr";
export type SkuKind = "unlock" | "finish" | "tracer" | "clip" | "gun" | "flash" | "spark" | "kill" | "cross" | "hud" | "bundle";
export interface Sku { id: string; kind: SkuKind; name: string; priceUsdCents: number | null; /** holders get it free (live tier) */ holderFree?: boolean; /** listed with its price but not sellable yet (the game can't equip it) */ soon?: boolean }

/** The gun shapes a player may wear whatever their monke's own trait gun is. */
export const GUN_LOOKS = ["pistol", "rifle", "cannon", "staff", "tube", "blade"] as const;
/** Sets: one purchase, one NFT, and every part is unlocked (parts a player already owns are kept as they are). */
export const BUNDLES: Record<string, { name: string; priceUsdCents: number; parts: string[] }> = {
  bundle_jungle: { name: "Jungle set", priceUsdCents: 499, parts: ["finish_camo", "tracer_pack", "flash_pack"] },
  bundle_neon: { name: "Neon set", priceUsdCents: 499, parts: ["finish_neon", "spark_pack", "cross_pack", "hud_pack"] },
};

export const CATALOG: Sku[] = [
  { id: "unlock_full", kind: "unlock", name: "Full game (caves 6+)", priceUsdCents: 300, holderFree: true },
  { id: "unlock_royale", kind: "unlock", name: "Jungle Royale", priceUsdCents: 300, holderFree: true },
  { id: "clip_1", kind: "clip", name: "Banana Clip I", priceUsdCents: 99 },
  { id: "clip_2", kind: "clip", name: "Banana Clip II", priceUsdCents: 199 },
  { id: "clip_3", kind: "clip", name: "Banana Clip III", priceUsdCents: 299 },
  // Cosmetics: $2.99 each (owner 2026-12-19). null would mean listed but not purchasable.
  ...["chrome", "gold", "holo", "neon", "camo"].map((f): Sku => ({ id: `finish_${f}`, kind: "finish", name: `${f[0].toUpperCase()}${f.slice(1)} finish`, priceUsdCents: 299 })),
  { id: "tracer_pack", kind: "tracer", name: "Tracer colours", priceUsdCents: 299 },
  // More looks (owner 2026-12-22: sold to everyone, holders pay the same; every one is cosmetic, damage and fire rate never change).
  // Prices are a first guess (guns match the finishes), change them here.
  ...GUN_LOOKS.map((g): Sku => ({ id: `gun_${g}`, kind: "gun", name: `${g[0].toUpperCase()}${g.slice(1)} gun look`, priceUsdCents: 299 })),
  { id: "flash_pack", kind: "flash", name: "Muzzle flash colours", priceUsdCents: 199 },
  { id: "spark_pack", kind: "spark", name: "Impact sparks", priceUsdCents: 199 },
  { id: "kill_pack", kind: "kill", name: "Kill sounds", priceUsdCents: 199 },
  { id: "cross_pack", kind: "cross", name: "Crosshair styles", priceUsdCents: 99 },
  { id: "hud_pack", kind: "hud", name: "HUD frames", priceUsdCents: 99 },
  ...Object.entries(BUNDLES).map(([id, b]): Sku => ({ id, kind: "bundle", name: b.name, priceUsdCents: b.priceUsdCents })),
];
const BY_ID = new Map(CATALOG.map((s) => [s.id, s]));
export const skuById = (id: unknown): Sku | null => (typeof id === "string" ? BY_ID.get(id) ?? null : null);

export const CURRENCIES: Record<Currency, { decimals: number; mint: string | null }> = {
  sol: { decimals: 9, mint: null },
  usdc: { decimals: 6, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" },
  skr: { decimals: 6, mint: "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3" },
};
/** SKR is the main way to pay: listed first, and 10% off the USD price. The money still lands in the treasury wallet. */
export const SKR_DISCOUNT_PCT = 10;
export const CURRENCY_ORDER: Currency[] = ["skr", "usdc", "sol"];
export const priceCents = (cents: number, currency: Currency): number => currency === "skr" ? Math.max(1, Math.round(cents * (100 - SKR_DISCOUNT_PCT) / 100)) : cents;
export const TREASURY = "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o";

const PURPOSE = "caves-shop";
const QUOTE_TTL_S = 15 * 60;
/** Quote includes this much slack so a price tick between quote and payment never fails an honest buyer. */
const MIN_PRICE_USD = 0.01;

/** Atomic units to pay for `cents` USD in this currency. usdPerUnit = USD price of 1 whole SOL/SKR (USDC is 1). Rounds up. */
export function amountFor(cents: number, currency: Currency, usdPerUnit: number): number | null {
  if (!Number.isInteger(cents) || cents <= 0) return null;
  const price = currency === "usdc" ? 1 : usdPerUnit;
  if (!Number.isFinite(price) || price < MIN_PRICE_USD / 1e6) return null;
  const whole = cents / 100 / price;
  const atoms = Math.ceil(whole * 10 ** CURRENCIES[currency].decimals);
  return Number.isSafeInteger(atoms) && atoms > 0 ? atoms : null;
}

const bindFor = (wallet: string, sku: string, currency: string, amount: number) => `${wallet}|${sku}|${currency}|${amount}`;

// ---- entitlements ----

type KV = WebAuthEnv["DEVICE_INTEGRITY"];
export interface Owned { at: number; sig: string; currency: Currency; amount: number; /** "pending" = waiting for its NFT, "none" = access only (never minted), else the asset id */ mint: "pending" | "none" | string }
export interface Entitlements { v: 1; items: Record<string, Owned> }

/** sha256("om-caves-ent:" + wallet) in hex: how every MonkeCaves store (entitlements, ledger, team allowlist) names a wallet. */
export async function walletHash(wallet: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("om-caves-ent:" + wallet)));
  return Array.from(d, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function walletKey(wallet: string): Promise<string> { return "caves:ent:" + (await walletHash(wallet)); }

/** Grants items (idempotent: never overwrites an item already owned). Returns the record. */
export async function grantItems(kv: KV, wallet: string, items: Record<string, Owned>): Promise<Entitlements> {
  const ent = await readEntitlements(kv, wallet);
  let changed = false;
  for (const [sku, o] of Object.entries(items)) if (!(sku in ent.items)) { ent.items[sku] = o; changed = true; }
  if (changed) await kv.put(await walletKey(wallet), JSON.stringify(ent));
  return ent;
}

/** Records the asset id of a minted item (re-reads first so a concurrent purchase isn't overwritten). */
export async function markMinted(kv: KV, wallet: string, sku: string, assetId: string): Promise<void> {
  const ent = await readEntitlements(kv, wallet);
  if (ent.items[sku] && ent.items[sku].mint === "pending") { ent.items[sku].mint = assetId; await kv.put(await walletKey(wallet), JSON.stringify(ent)); }
}
export async function readEntitlements(kv: KV, wallet: string): Promise<Entitlements> {
  try {
    const e = JSON.parse((await kv.get(await walletKey(wallet))) ?? "null") as Entitlements | null;
    if (e && e.v === 1 && e.items && typeof e.items === "object") return e;
  } catch { /* fall through */ }
  return { v: 1, items: {} };
}

/** Banana Clips: the highest clip owned (0-3). Each tier is its own purchase and the best one counts. */
export function clipLevel(ent: Entitlements): number {
  return ent.items.clip_3 ? 3 : ent.items.clip_2 ? 2 : ent.items.clip_1 ? 1 : 0;
}

export const FINISHES = ["chrome", "gold", "holo", "neon", "camo"] as const;
export interface Looks { finishes: string[]; tracers: boolean; guns: string[]; flash: boolean; sparks: boolean; kills: boolean; cross: boolean; hud: boolean }
/** Gun finishes, gun shapes and the colour/sound/crosshair/HUD packs this player may equip. The Founders Pack carries the finishes and tracers. */
export function looksFor(ent: Entitlements): Looks {
  const all = "founders_pack" in ent.items, has = (id: string) => id in ent.items;
  return {
    finishes: FINISHES.filter((f) => all || has(`finish_${f}`)), tracers: all || has("tracer_pack"),
    guns: GUN_LOOKS.filter((g) => has(`gun_${g}`)), flash: has("flash_pack"), sparks: has("spark_pack"), kills: has("kill_pack"), cross: has("cross_pack"), hud: has("hud_pack"),
  };
}

/** The one finish nobody can buy: beat every cave on HARD (2026-12-30). Looks only, like every finish. */
export const HARD_FINISH = "crown", HARD_CAVES = 10;
export const withHard = (looks: Looks, hard: number[]): Looks => (hard.length >= HARD_CAVES ? { ...looks, finishes: [...looks.finishes, HARD_FINISH] } : looks);

/** What this player may use. Holders (live tier) get the unlocks free; everyone else needs the purchase. */
export function accessFor(tier: CavesTier, ent: Entitlements): { full: boolean; royale: boolean } {
  const holder = tier === "monke";
  return { full: holder || "unlock_full" in ent.items, royale: holder || "unlock_royale" in ent.items };
}

// ---- payment check ----

export interface ParsedTx {
  meta?: { err: unknown; preBalances?: number[]; postBalances?: number[]; preTokenBalances?: TokBal[]; postTokenBalances?: TokBal[] } | null;
  transaction?: { message?: { accountKeys?: Array<string | { pubkey: string; signer?: boolean }>; instructions?: Array<{ program?: string; programId?: string; parsed?: unknown }> } };
}
interface TokBal { owner?: string; mint?: string; uiTokenAmount?: { amount?: string } }

/** Null when the payment is good, else why not. Pure: takes the parsed chain transaction. */
export function checkPayment(tx: ParsedTx | null, p: { wallet: string; nonce: string; currency: Currency; amount: number }): string | null {
  if (!tx?.meta || !tx.transaction?.message) return "transaction not found yet";
  if (tx.meta.err) return "that transaction failed on chain";
  const msg = tx.transaction.message;
  const keys = (msg.accountKeys ?? []).map((k) => (typeof k === "string" ? { pubkey: k, signer: false } : k));
  const buyer = keys.find((k) => k.pubkey === p.wallet);
  // Legacy string keys carry no signer flag; the fee payer (index 0) always signs.
  if (!buyer || !(buyer.signer || keys[0]?.pubkey === p.wallet)) return "payment was not signed by your wallet";
  const memo = (msg.instructions ?? []).some((i) => (i.program === "spl-memo" || i.programId === "Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo") && i.parsed === p.nonce);
  if (!memo) return "payment is missing the order memo";
  let received = 0;
  if (p.currency === "sol") {
    const i = keys.findIndex((k) => k.pubkey === TREASURY);
    if (i < 0) return "payment did not go to the treasury";
    received = (tx.meta.postBalances?.[i] ?? 0) - (tx.meta.preBalances?.[i] ?? 0);
  } else {
    const mint = CURRENCIES[p.currency].mint!;
    const sum = (rows?: TokBal[]) => (rows ?? []).filter((r) => r.owner === TREASURY && r.mint === mint).reduce((a, r) => a + Number(r.uiTokenAmount?.amount ?? 0), 0);
    received = sum(tx.meta.postTokenBalances) - sum(tx.meta.preTokenBalances);
  }
  if (!(received >= p.amount)) return "payment was less than the price";
  return null;
}

// ---- http ----

export interface ShopEnv extends WebAuthEnv { DEVICE_INTEGRITY: KV; COMMUNITY_DATA?: any; PLAY_DB?: D1Database }
export interface ShopDeps {
  /** USD per whole SOL / SKR, or null if unknown. */
  usdPrice(currency: "sol" | "skr"): Promise<number | null>;
  /** The unsigned payment transaction (base64) for this quote, or null if the network is busy. */
  buildTx(p: { wallet: string; currency: Currency; amount: number; memo: string }): Promise<string | null>;
  /** Called after a purchase is granted: queue its NFT. Failures are ignored (the item stays pending). */
  afterGrant?(wallet: string, sku: string): Promise<void>;
  /** Parsed chain transaction for a signature (confirmed), or null. */
  getTx(signature: string): Promise<ParsedTx | null>;
}

export const isCavesShopPath = (p: string) => p === "/api/caves/shop/me" || p === "/api/caves/shop/quote" || p === "/api/caves/shop/confirm";

const reply = (body: unknown, status: number, origin: string | null) => new Response(JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin", ...(origin ? { "Access-Control-Allow-Origin": origin } : {}) },
});
const publicCatalog = () => CATALOG.map((s) => ({ id: s.id, kind: s.kind, name: s.name, priceUsdCents: s.priceUsdCents, holderFree: !!s.holderFree, soon: !!s.soon || s.priceUsdCents == null }));

export async function handleCavesShop(path: string, request: Request, env: ShopEnv, deps: ShopDeps, nowMs = Date.now()): Promise<Response> {
  const wantsGet = path === "/api/caves/shop/me";
  // A page's own same-origin GET carries no Origin header (only cross-origin or non-GET requests do); the
  // bearer token is what guards it, so a missing Origin is fine on the GET but a wrong one is not.
  const hdr = request.headers.get("Origin");
  const origin = allowedOrigin(hdr, env) ?? (wantsGet && !hdr && request.method === "GET" ? "" : null);
  if (origin === null) return reply({ error: "origin not allowed" }, 403, null);
  if (!env.XMTP_JWT_PRIVATE_KEY) return reply({ error: "shop not configured" }, 503, origin);
  if (request.method !== (wantsGet ? "GET" : "POST")) return reply({ error: wantsGet ? "GET only" : "POST only" }, 405, origin);
  if (env.WEB_RPC_LIMITER) {
    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (!(await env.WEB_RPC_LIMITER.limit({ key: `caves-shop:${ip}` })).success) return reply({ error: "rate limited" }, 429, origin);
  }
  const auth = request.headers.get("Authorization") ?? "";
  const player = await cavesPlayerFromToken(env, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "", Math.floor(nowMs / 1000));
  if (!player) return reply({ error: "sign in again" }, 401, origin);
  let ent = await readEntitlements(env.DEVICE_INTEGRITY, player.wallet);
  const passUntil = await testPassUntil(env, player.wallet, player.tier, nowMs);
  if (passUntil) ent = withTestPass(ent);

  if (path === "/api/caves/shop/me") {
    const hard = await readHard(env as any, await cavesHolderId(player.wallet));
    return reply({ tier: player.tier, access: accessFor(player.tier, ent), owned: Object.keys(ent.items), clip: clipLevel(ent), looks: withHard(looksFor(ent), hard), hard: { beaten: hard.length, of: HARD_CAVES }, catalog: publicCatalog(), treasury: TREASURY, currencies: CURRENCY_ORDER, skrDiscountPct: SKR_DISCOUNT_PCT, ...(passUntil ? { testPass: { until: passUntil } } : {}) }, 200, origin);
  }

  const text = await request.text();
  let body: any;
  try { body = text.length <= 4096 ? JSON.parse(text) : null; } catch { body = null; }
  const sku = skuById(body?.sku);
  const currency = typeof body?.currency === "string" && body.currency in CURRENCIES ? (body.currency as Currency) : null;
  if (!sku || !currency) return reply({ error: "unknown item or currency" }, 400, origin);
  if (sku.priceUsdCents == null || sku.soon) return reply({ error: "coming soon" }, 409, origin);
  if (sku.id in ent.items) return reply({ error: "you already own this" }, 409, origin);
  if (sku.holderFree && player.tier === "monke") return reply({ error: "free for Saga Monke holders" }, 409, origin);
  if (BUNDLES[sku.id]?.parts.every((p) => p in ent.items)) return reply({ error: "you already own everything in this set" }, 409, origin);

  if (path === "/api/caves/shop/quote") {
    const price = currency === "usdc" ? 1 : await deps.usdPrice(currency);
    const amount = price ? amountFor(priceCents(sku.priceUsdCents, currency), currency, price) : null;
    if (!amount) return reply({ error: "price unavailable, try again shortly" }, 503, origin);
    const { nonce, exp } = await mintNonce(env.XMTP_JWT_PRIVATE_KEY, PURPOSE, QUOTE_TTL_S, bindFor(player.wallet, sku.id, currency, amount), nowMs);
    const transaction = await deps.buildTx({ wallet: player.wallet, currency, amount, memo: nonce });
    if (!transaction) return reply({ error: "network busy, try again shortly" }, 503, origin);
    return reply({ sku: sku.id, currency, amount, decimals: CURRENCIES[currency].decimals, mint: CURRENCIES[currency].mint, treasury: TREASURY, discountPct: currency === "skr" ? SKR_DISCOUNT_PCT : 0, memo: nonce, expiresAt: exp, transaction }, 200, origin);
  }

  // confirm
  const amount = Number(body?.amount), nonce = String(body?.nonce ?? ""), signature = String(body?.signature ?? "");
  if (!Number.isSafeInteger(amount) || amount <= 0 || !/^[1-9A-HJ-NP-Za-km-z]{60,100}$/.test(signature)) return reply({ error: "invalid request" }, 400, origin);
  const exp = await checkNonce(env.XMTP_JWT_PRIVATE_KEY, PURPOSE, nonce, bindFor(player.wallet, sku.id, currency, amount), nowMs);
  if (exp == null) return reply({ error: "quote expired or does not match, get a new one" }, 410, origin);
  const why = checkPayment(await deps.getTx(signature), { wallet: player.wallet, nonce, currency, amount });
  if (why) return reply({ error: why }, why.includes("not found") ? 202 : 402, origin);
  const firstUse = await nonceFirstUse(env, env.DEVICE_INTEGRITY, PURPOSE + ":used:", nonce, exp, nowMs);
  const fresh = await readEntitlements(env.DEVICE_INTEGRITY, player.wallet);
  // A used nonce is only a replay if the item was granted. If the write after the marker failed, the buyer paid and owns
  // nothing: this verified payment (memo, wallet, item and amount all bound to the quote) grants it on retry.
  if (!firstUse && sku.id in fresh.items) return reply({ error: "this payment was already used" }, 409, origin);
  const at = Math.floor(nowMs / 1000);
  // Every purchase is one soulbound NFT (a set is one NFT; its parts are access only so they aren't minted twice).
  fresh.items[sku.id] = { at, sig: signature, currency, amount, mint: "pending" };
  for (const part of BUNDLES[sku.id]?.parts ?? []) if (!(part in fresh.items)) fresh.items[part] = { at, sig: signature, currency, amount: 0, mint: "none" };
  await env.DEVICE_INTEGRITY.put(await walletKey(player.wallet), JSON.stringify(fresh));
  await deps.afterGrant?.(player.wallet, sku.id).catch(() => {});
  return reply({ ok: true, sku: sku.id, owned: Object.keys(fresh.items), clip: clipLevel(fresh), looks: looksFor(fresh), access: accessFor(player.tier, fresh) }, 200, origin);
}
