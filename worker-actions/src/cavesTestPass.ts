/**
 * MonkeCaves free pass. 2026-12-23 (owner): OPEN TO EVERYONE who signs in to the dApp, holders included, each for 15 days
 * from their first sign-in, until TEST_CLAIM_UNTIL; one KV key per wallet (caves:tp:<hash>, written once). The 8-seat
 * list below is the older test setup (reserved seats and named passes still work); seats are no longer capped.
 *
 * Earlier text, 2026-12-22: 8 people test the standalone dApp with everything free for 15 days.
 *
 * A seat is taken the first time a non-holder signs in (login or refresh) while seats are open, and runs 15 days
 * from then. Everything the shop sells (full game, Royale, Banana Clip III, every look) is treated as owned while
 * the seat is live; nothing is saved to the wallet's own record, so when the pass ends they simply have what they
 * paid for. Holders never take a seat (they are free anyway). The founders' team wallets (FOUNDERS_TEAM_HASHES)
 * never take a seat either, except the two in TEST_PASS_RESERVED (Nifty, KRTV): those count among the 8 and have
 * their seats held for them, the other 6 go to whoever signs in first. Wallets are only ever stored as hashes.
 *
 * KV (DEVICE_INTEGRITY) key caves:testpass:v1 = { seats: [{ h, at, r? }] } (at most 8 writes ever).
 */
import { CATALOG, walletHash, type Entitlements, type Owned } from "./cavesShop";
import type { CavesTier } from "./cavesAuth";

export const TEST_SEATS = 8;
export const TEST_PASS_DAYS = 15;
/** Seats can be taken until this moment; a taken seat still runs its 15 days. */
export const TEST_CLAIM_UNTIL = Date.parse("2027-01-10T00:00:00Z");
const KEY = "caves:testpass:v1";
const OPEN_KEY = "caves:tp:";
const DAY_MS = 86_400_000;

type KV = { get(k: string): Promise<string | null>; put(k: string, v: string): Promise<void> };
export interface TestPassEnv { DEVICE_INTEGRITY: KV; FOUNDERS_TEAM_HASHES?: string; TEST_PASS_RESERVED?: string; /** "hash=days,hash=days": named passes, any wallet (holders too), outside the 8 */ TEST_PASS_NAMED?: string }
export interface Seat { h: string; at: number; /** a held seat (Nifty / KRTV) */ r?: true; /** a named pass: not one of the 8, runs d days */ x?: true; d?: number }

const list = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);

export async function readSeats(kv: KV): Promise<Seat[]> {
  try {
    const v = JSON.parse((await kv.get(KEY)) ?? "null");
    return Array.isArray(v?.seats) ? v.seats.filter((s: Seat) => s && typeof s.h === "string" && typeof s.at === "number") : [];
  } catch { return []; }
}

/** Takes a seat for this wallet if it may have one. Idempotent; never throws (a failed pass must not block sign-in). */
export async function claimTestSeat(env: TestPassEnv, wallet: string, tier: CavesTier, nowMs = Date.now()): Promise<void> {
  try {
    if (nowMs > TEST_CLAIM_UNTIL) return;
    const h = await walletHash(wallet);
    const named = list(env.TEST_PASS_NAMED).map((e) => e.split("=")).find(([nh]) => nh === h);
    if (named) {
      const d = Math.min(60, Math.max(1, parseInt(named[1] ?? "", 10) || TEST_PASS_DAYS));
      const all = await readSeats(env.DEVICE_INTEGRITY);
      if (!all.some((x) => x.h === h)) await env.DEVICE_INTEGRITY.put(KEY, JSON.stringify({ seats: [...all, { h, at: nowMs, x: true, d }] }));
      return;
    }
    // Open pass (owner 2026-12-23): everyone who signs in, holders too, gets 15 days from their first sign-in.
    if ((await readSeats(env.DEVICE_INTEGRITY)).some((x) => x.h === h)) return;
    const k = OPEN_KEY + h;
    if (await env.DEVICE_INTEGRITY.get(k)) return;
    await env.DEVICE_INTEGRITY.put(k, String(nowMs));
  } catch { /* the pass is a bonus */ }
}

/** The end of this wallet's live pass (ms), or null. */
export async function testPassUntil(env: { DEVICE_INTEGRITY: KV }, wallet: string, tier: CavesTier, nowMs = Date.now()): Promise<number | null> {
  try {
    const h = await walletHash(wallet);
    const s = (await readSeats(env.DEVICE_INTEGRITY)).find((x) => x.h === h);
    let until = s ? s.at + (s.d ?? TEST_PASS_DAYS) * DAY_MS : 0;
    if (!s) { const at = Number(await env.DEVICE_INTEGRITY.get(OPEN_KEY + h)); if (at > 0) until = at + TEST_PASS_DAYS * DAY_MS; }
    return until > nowMs ? until : null;
  } catch { return null; }
}

/** Everything the shop sells, as owned, for the length of a pass. Bundles are left out (their parts are in). */
export function withTestPass(ent: Entitlements): Entitlements {
  const items: Record<string, Owned> = { ...ent.items };
  for (const s of CATALOG) if (s.priceUsdCents != null && !s.soon && s.kind !== "bundle" && !(s.id in items)) items[s.id] = { at: 0, sig: "testpass", currency: "usdc", amount: 0, mint: "none" };
  return { v: 1, items };
}
