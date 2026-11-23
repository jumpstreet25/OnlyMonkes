/**
 * MonkeKart daily board, weekly cup and bananas (worker-actions/src/racer.ts).
 * The game posts each finished race ({ type: "racer", event: "clear", v, course, ms, laps })
 * and each finished cup ({ event: "cup", v, week, legs }); they go to the worker with a holder
 * proof and the reply (best, rank, top 10, bananas paid, cup prize) goes back to the game.
 * The phone asks for bananas (pay) and adds them; the web never does. Never a wallet prompt.
 * The garage (kart looks for bananas, kartItems.ts) is bought here too.
 */
import { Platform } from "react-native";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { holderGameProof } from "@/lib/royaleProof";
import { addBananas, getBananaBalance, spendBananas } from "@/lib/bananaRewards";
import { addOwnedItem, loadShopState } from "@/lib/bananaShop";
import { KART_ITEMS, isKartItem } from "@/lib/racer/kartItems";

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
export async function racerGarage(extra: { bought?: string; error?: string } = {}) {
  const [shop, balance] = await Promise.all([loadShopState(), getBananaBalance()]);
  return { type: "racerGarage", owned: shop.owned.filter(isKartItem), balance, prices: KART_ITEMS, canBuy: Platform.OS !== "web", ...extra };
}

export async function buyKartItem(item: unknown) {
  if (Platform.OS === "web" || !isKartItem(item)) return racerGarage({ error: "can't buy that here" });
  const shop = await loadShopState();
  if (shop.owned.includes(item)) return racerGarage({ bought: item });
  if (!(await spendBananas(KART_ITEMS[item]))) return racerGarage({ error: "not enough bananas" });
  await addOwnedItem(item);
  useAppStore.getState().setBananaBalance(await getBananaBalance());
  return racerGarage({ bought: item });
}
