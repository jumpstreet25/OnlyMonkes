/**
 * MonkeKart daily board, weekly cup and bananas (worker-actions/src/racer.ts).
 * The game posts each finished race ({ type: "racer", event: "clear", v, course, ms, laps })
 * and each finished cup ({ event: "cup", v, week, legs }); they go to the worker with a holder
 * proof and the reply (best, rank, top 10, bananas paid, cup prize) goes back to the game.
 * The phone asks for bananas (pay) and adds them; the web never does. Never a wallet prompt.
 * The garage (kart looks: bananas + KART_USD in SOL/USDC/SKR, kartItems.ts) is bought here too.
 */
import { Platform } from "react-native";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { holderGameProof } from "@/lib/royaleProof";
import { addBananas, getBananaBalance, spendBananas } from "@/lib/bananaRewards";
import { addOwnedItem, loadShopState } from "@/lib/bananaShop";
import { KART_ITEMS, KART_SETS, KART_SET_OFF, KART_USD, isKartItem, kartSetQuote } from "@/lib/racer/kartItems";
import { sendShopPaymentMulti, type ShopCurrency } from "@/lib/solana";
import { DEV_ADMIN_WALLET, SKR_DISCOUNT_PCT } from "@/lib/constants";

const WORKER_BASE = "https://onlymonkes.app";

type Prize = { week: string; rank: number; bananas: number } | null;
export type RacerRunReply = { ok: true; day: string; best: number; improved: boolean; rank: number | null; top: { name: string; n: number | null; t: number }[]; paid: number; prize?: Prize };
export type RacerCupReply = Omit<RacerRunReply, "day"> & { week: string };
/** Cup prizes the worker can pay (CUP_PRIZES in racer.ts). */
const CUP_PRIZES = [300, 150, 75];

export const isDailyTrack = (c: unknown): c is string => typeof c === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c);

const myMonke = () => {
  const { verifiedNft, allNfts } = useAppStore.getState();
  return parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null;
};

async function post<T extends { ok?: boolean; top?: unknown; paid?: unknown; prize?: Prize }>(path: string, action: string, body: Record<string, unknown>): Promise<T | null> {
  const proof = await holderGameProof((nonce) => `OnlyMonkes Racer\naction:${action}\nnonce:${nonce}`, false);
  const pay = Platform.OS !== "web";
  const res = await fetch(`${WORKER_BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ proof, ...body, n: myMonke(), pay }),
  });
  const out = (await res.json().catch(() => null)) as T | null;
  // 404 "not released" (board off, or not a tester) and refused races show nothing.
  if (!res.ok || !out?.ok || !Array.isArray(out.top)) return null;
  const paid = pay && typeof out.paid === "number" && out.paid > 0 && out.paid <= 100 ? out.paid : 0;
  const p = out.prize;
  const prize = pay && p && CUP_PRIZES.includes(p.bananas) && Number.isInteger(p.rank) && typeof p.week === "string" ? { week: p.week.slice(0, 8), rank: p.rank, bananas: p.bananas } : null;
  if (paid + (prize?.bananas ?? 0) > 0) useAppStore.getState().setBananaBalance(await addBananas(paid + (prize?.bananas ?? 0)));
  return { ...out, paid, prize };
}

export async function submitRacerRun(run: Record<string, unknown>): Promise<RacerRunReply | null> {
  const course = run.course, ms = Math.round(Number(run.ms));
  if (!isDailyTrack(course) || !Number.isFinite(ms)) return null;
  try {
    return await post<RacerRunReply>("/api/racer/run", `run:${course}:${ms}`, { v: run.v, course, ms, laps: run.laps });
  } catch {
    return null;
  }
}

export async function submitRacerCup(run: Record<string, unknown>): Promise<RacerCupReply | null> {
  const week = run.week, legs = run.legs;
  if (typeof week !== "string" || !/^\d{4}-W\d{2}$/.test(week) || !Array.isArray(legs) || legs.length !== 3) return null;
  const clean = legs.map((l: any) => ({ course: String(l?.course ?? ""), ms: Math.round(Number(l?.ms)), laps: Array.isArray(l?.laps) ? l.laps.slice(0, 3).map(Number) : [] }));
  if (!clean.every((l) => Number.isFinite(l.ms))) return null;
  const total = clean.reduce((a, l) => a + l.ms, 0);
  try {
    return await post<RacerCupReply>("/api/racer/cup", `cup:${week}:${total}`, { v: run.v, week, legs: clean });
  } catch {
    return null;
  }
}

/** What the game's garage shows: owned kart looks, balance, prices; buying only on the phone. */
export async function racerGarage(extra: { bought?: string; boughtSet?: string; error?: string } = {}) {
  const [shop, balance] = await Promise.all([loadShopState(), getBananaBalance()]);
  const owned = shop.owned.filter(isKartItem);
  const sets = KART_SETS.map((s) => {
    const q = kartSetQuote(s.id, owned);
    return { id: s.id, name: s.name, pieces: s.pieces, bananas: q?.bananas ?? 0, usd: q?.usd ?? 0 };
  });
  return { type: "racerGarage", owned, balance, prices: KART_ITEMS, usd: KART_USD, skrOff: SKR_DISCOUNT_PCT, sets, setOff: KART_SET_OFF, canBuy: Platform.OS !== "web", ...extra };
}

/** The set's price for the missing pieces, or why it can't be bought (checked before the picker opens). */
export async function kartSetBuyable(setId: unknown): Promise<{ quote: NonNullable<ReturnType<typeof kartSetQuote>> } | { problem: string }> {
  if (Platform.OS === "web") return { problem: "can't buy that here" };
  const quote = kartSetQuote(setId, (await loadShopState()).owned);
  if (!quote) return { problem: "buy the last piece on its own" };
  if ((await getBananaBalance()) < quote.bananas) return { problem: "not enough bananas" };
  return { quote };
}

/** One payment for every missing piece of a set; same refund rule as a single look. */
export async function buyKartSet(setId: unknown, currency: ShopCurrency) {
  const r = await kartSetBuyable(setId);
  if ("problem" in r) return racerGarage({ error: r.problem });
  const { quote } = r;
  const dev = useAppStore.getState().wallet?.address === DEV_ADMIN_WALLET;
  if (!dev) {
    if (!(await spendBananas(quote.bananas))) return racerGarage({ error: "not enough bananas" });
    try {
      await sendShopPaymentMulti(quote.usd, currency);
    } catch (e) {
      await addBananas(quote.bananas);
      useAppStore.getState().setBananaBalance(await getBananaBalance());
      const msg = String((e as Error)?.message ?? e);
      return racerGarage({ error: /cancel|declin|reject/i.test(msg) ? "payment cancelled" : `payment failed: ${msg.slice(0, 80)}` });
    }
  }
  for (const id of quote.missing) await addOwnedItem(id);
  useAppStore.getState().setBananaBalance(await getBananaBalance());
  return racerGarage({ boughtSet: quote.id });
}

/** Can this look be bought here, and is it still missing? (Checked before the currency picker opens.) */
export async function kartItemBuyable(item: unknown): Promise<string | null> {
  if (Platform.OS === "web" || !isKartItem(item)) return "can't buy that here";
  const shop = await loadShopState();
  if (shop.owned.includes(item)) return "already yours";
  if ((await getBananaBalance()) < KART_ITEMS[item]) return "not enough bananas";
  return null;
}

/** Bananas first, then the wallet payment; a failed or declined payment gives the bananas back. */
export async function buyKartItem(item: unknown, currency: ShopCurrency) {
  const problem = await kartItemBuyable(item);
  if (problem === "already yours") return racerGarage({ bought: item as string });
  if (problem) return racerGarage({ error: problem });
  const id = item as string, cost = KART_ITEMS[id];
  const dev = useAppStore.getState().wallet?.address === DEV_ADMIN_WALLET;
  if (!dev) {
    if (!(await spendBananas(cost))) return racerGarage({ error: "not enough bananas" });
    try {
      await sendShopPaymentMulti(KART_USD, currency);
    } catch (e) {
      await addBananas(cost);
      useAppStore.getState().setBananaBalance(await getBananaBalance());
      const msg = String((e as Error)?.message ?? e);
      return racerGarage({ error: /cancel|declin|reject/i.test(msg) ? "payment cancelled" : `payment failed: ${msg.slice(0, 80)}` });
    }
  }
  await addOwnedItem(id);
  useAppStore.getState().setBananaBalance(await getBananaBalance());
  return racerGarage({ bought: id });
}
