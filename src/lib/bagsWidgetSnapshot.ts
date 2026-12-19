/** Pure snapshot for the My Bags widget (kept free of stores so it tests without the app runtime). */
import { priceVsEntryPct } from "@/lib/trading/livePrices";
import type { ParsedPortfolioResponse } from "@/lib/xmtp";

const MAX_BAGS = 8;

export interface BagsWidgetSnapshot {
  locked: boolean;
  updatedAt: number;
  avgPct?: number;
  bags: { sym: string; mint: string; pct: number; px: number; w: number; live: boolean }[];
}

/** Pure: the widget's snapshot. Biggest bags first; `avgPct` is weighted by what each bag still costs. */
export function bagsWidgetSnapshot(resp: ParsedPortfolioResponse | null, locked: boolean, now = Date.now()): BagsWidgetSnapshot {
  if (locked || !resp) return { locked, updatedAt: now, bags: [] };
  const rows = resp.positions
    .map((p) => {
      const pct = priceVsEntryPct(p);
      const w = Math.max(0, p.remainingCostBasisSol ?? p.entrySolAmount ?? 0);
      return pct == null ? null : { sym: p.token.slice(0, 12), mint: p.mint, pct, px: p.currentPriceUsd, w, live: true };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.w - a.w)
    .slice(0, MAX_BAGS);
  const wSum = rows.reduce((s, r) => s + r.w, 0);
  const avgPct = wSum > 0 ? rows.reduce((s, r) => s + r.w * r.pct, 0) / wSum : undefined;
  return { locked, updatedAt: resp.ts || now, ...(avgPct !== undefined ? { avgPct } : {}), bags: rows };
}
