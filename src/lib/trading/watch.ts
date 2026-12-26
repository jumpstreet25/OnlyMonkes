/**
 * Meme / New watch cards on the Signals tab (2026-12-26, owner: "add what we are watching and the results
 * (no buy buttons)"). The bot (lib/trading/watchFeed.ts) sends runner-cohort coins inside a gate —
 * $100k–$3M market cap, $40k+ liquidity; under 7 days old = New, 7 days+ = Meme — with multiples measured
 * from when each coin passed it. Research only: these cards never carry a buy action.
 */
export type WatchBook = "meme" | "newToken";

export interface WatchCard {
  id: string;
  mint: string;
  symbol: string;
  book: WatchBook;
  /** When it passed the gate. */
  ts: number;
  open: boolean;
  closedAt?: number;
  ageMin?: number;
  mcapUsd?: number;
  liqUsd?: number;
  buys1h?: number;
  sells1h?: number;
  /** Multiples of the price when it passed the gate. */
  nowX?: number;
  peakX?: number;
  x24?: number;
  x48?: number;
  x7d?: number;
  dead?: boolean;
  /** The bot lost the coin while it still had a pool: not counted as dead. */
  lostTrack?: boolean;
  monkeScore?: number;
}

export interface WatchRecord { book: WatchBook; days: number; n: number; ran2x: number; died: number; lostTrack: number; med24: number | null }
export interface WatchFeed { cards: WatchCard[]; record: WatchRecord[] }

export const isWatchBook = (f: string): f is WatchBook => f === "meme" || f === "newToken";

/** Pure: one book's cards — watching now (newest first), finished (latest first) — and its 30-day record. */
export function watchFor(watch: WatchFeed | undefined, book: WatchBook): { live: WatchCard[]; done: WatchCard[]; record: WatchRecord | null } {
  const cards = (watch?.cards ?? []).filter((c) => c.book === book);
  return {
    live: cards.filter((c) => c.open).sort((a, b) => b.ts - a.ts),
    done: cards.filter((c) => !c.open).sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0)),
    record: watch?.record?.find((r) => r.book === book) ?? null,
  };
}

/** A multiple as a % move (1.25 → +25). */
export const xPct = (x: number | undefined): number | undefined => (x === undefined ? undefined : (x - 1) * 100);

/** "12d" / "5h" / "40m". */
export function ageShort(min: number | undefined): string {
  if (min === undefined) return "?";
  return min < 60 ? `${Math.max(0, Math.round(min))}m` : min < 2880 ? `${Math.round(min / 60)}h` : `${Math.round(min / 1440)}d`;
}
