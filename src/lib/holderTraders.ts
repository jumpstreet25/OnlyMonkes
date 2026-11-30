/** Pure helpers for the Leaderboard's On-chain tab (components/HolderTradersView.tsx). */

export type HolderTrader = { n: number; closed: number; winRate: number; realizedSol: number; medianPnlPct: number; medianHoldS: number; bot: boolean };

/** Keeps only well-formed rows (the board is public JSON). */
export function cleanTraders(v: unknown): HolderTrader[] {
  if (!Array.isArray(v)) return [];
  const ok = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  return v.filter((r) => r && ok(r.n) && ok(r.closed) && ok(r.winRate) && ok(r.realizedSol) && ok(r.medianPnlPct) && ok(r.medianHoldS))
    .slice(0, 50)
    .map((r) => ({ n: r.n, closed: r.closed, winRate: r.winRate, realizedSol: r.realizedSol, medianPnlPct: r.medianPnlPct, medianHoldS: r.medianHoldS, bot: r.bot === true }));
}

export function fmtHold(s: number): string {
  if (s >= 86_400) return `${(s / 86_400).toFixed(1)}d`;
  if (s >= 3600) return `${(s / 3600).toFixed(1)}h`;
  return `${Math.max(1, Math.round(s / 60))}m`;
}

/** A community trader row as the Leaderboard needs it (structural slice of topTraders.TopTrader). */
export type CommunityLike = { rank: number; winRatePct: number; weeklyGainPct: number };
export type MergedTrader<C extends CommunityLike> =
  | { kind: "community"; pct: number; win: number; t: C }
  | { kind: "holder"; pct: number; win: number; h: HolderTrader };

/**
 * One Traders list (owner 2026-11-30): community traders (avg % per closed trade this week) and
 * on-chain holder traders (median % per closed coin) together, best first, ties to the higher win
 * rate. Bot-like holder wallets go last.
 */
export function mergeTraders<C extends CommunityLike>(community: C[], holders: HolderTrader[]): MergedTrader<C>[] {
  const rows: MergedTrader<C>[] = [
    ...community.map((t) => ({ kind: "community" as const, pct: t.weeklyGainPct, win: t.winRatePct < 0 ? 0 : t.winRatePct / 100, t })),
    ...holders.map((h) => ({ kind: "holder" as const, pct: h.medianPnlPct, win: h.winRate, h })),
  ];
  const botLast = (r: MergedTrader<C>) => (r.kind === "holder" && r.h.bot ? 1 : 0);
  return rows.sort((a, b) => botLast(a) - botLast(b) || b.pct - a.pct || b.win - a.win);
}
