/** Pure snapshot for the My Bags widget (kept free of stores so it tests without the app runtime). */
import { priceVsEntryPct } from "@/lib/trading/livePrices";
import type { ParsedPortfolioResponse } from "@/lib/xmtp";
import type { Feed, PaperCard, Signal } from "@/lib/trading/feed";

const MAX_BAGS = 8;

/** One row of a widget page: left text, right pill text, pill colour. */
export interface WidgetRow { sym: string; label: string; tone: "up" | "down" | "flat" }
/** Signals / Paper pages: rows, a header pill and when the feed was read. */
export interface WidgetPage { updatedAt: number; head?: string; rows: WidgetRow[] }

export interface BagsWidgetSnapshot {
  signals?: WidgetPage;
  paper?: WidgetPage;
  locked: boolean;
  updatedAt: number;
  avgPct?: number;
  bags: { sym: string; mint: string; pct: number; px: number; w: number; live: boolean }[];
}

const stripUndef = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Pure: the widget's snapshot. Biggest bags first; `avgPct` is weighted by what each bag still costs. */
export function bagsWidgetSnapshot(resp: ParsedPortfolioResponse | null, locked: boolean, now = Date.now(), feed?: Feed | null): BagsWidgetSnapshot {
  if (locked) return { locked, updatedAt: now, bags: [] };
  const pages = { signals: signalsPage(feed, now), paper: paperPage(feed, now) };
  if (!resp) return { locked, updatedAt: now, bags: [], ...stripUndef(pages) };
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
  return { locked, updatedAt: resp.ts || now, ...(avgPct !== undefined ? { avgPct } : {}), bags: rows, ...stripUndef(pages) };
}

const MAX_ROWS = 5;
const tone = (p: number | undefined | null): WidgetRow["tone"] => (p == null || Math.abs(p) < 0.05 ? "flat" : p > 0 ? "up" : "down");
const pc = (p: number | undefined | null): string => (p == null || !Number.isFinite(p) ? "—" : `${p > 0 ? "+" : ""}${p.toFixed(1)}%`);
const TAG: Record<string, string> = { live: "", t1: "T1 ", t2: "T2 ", stop: "stop ", expired: "exp " };

/** Pure: the Signals page — live cards first (newest), then the latest resolved ones; % since the card's entry. */
export function signalsPage(feed: Feed | null | undefined, now = Date.now()): WidgetPage | undefined {
  if (!feed || !Array.isArray(feed.signals)) return undefined;
  const open = (s: Signal) => s.resolvedTs === undefined && (s.status === "live" || s.status === "t1");
  const rows = [...feed.signals]
    .sort((a, b) => Number(open(b)) - Number(open(a)) || b.ts - a.ts)
    .slice(0, MAX_ROWS)
    .map((s): WidgetRow => {
      const pct = open(s) ? (s.last && s.entry > 0 ? ((s.last - s.entry) / s.entry) * 100 : undefined) : s.resultPct;
      return { sym: "$" + s.symbol.slice(0, 10), label: `${TAG[s.status] ?? ""}${pc(pct)}`, tone: tone(pct) };
    });
  const wr = feed.record?.d7?.winRate;
  return { updatedAt: feed.at || now, head: wr != null ? `7d win ${Math.round(wr)}%` : undefined, rows };
}

/** Pure: the Paper page — open paper trades first, then the latest closed; research only, never a buy. */
export function paperPage(feed: Feed | null | undefined, now = Date.now()): WidgetPage | undefined {
  if (!feed || !Array.isArray(feed.paper)) return undefined;
  const rows = [...feed.paper]
    .sort((a: PaperCard, b: PaperCard) => Number(b.open) - Number(a.open) || (b.closedAt ?? b.ts) - (a.closedAt ?? a.ts))
    .slice(0, MAX_ROWS)
    .map((c): WidgetRow => {
      const pct = c.open ? c.nowPct : c.resultPct;
      const mark = c.open ? "" : pct == null ? "" : pct > 0 ? " ✓" : " ✗";
      return { sym: "$" + c.symbol.slice(0, 10), label: pc(pct) + mark, tone: tone(pct) };
    });
  const rec = feed.paperRecord?.find((r) => r.kind === "shadow") ?? feed.paperRecord?.[0];
  const head = rec?.winRate != null ? `win ${Math.round(rec.winRate)}%` : undefined;
  return { updatedAt: feed.at || now, head, rows };
}
