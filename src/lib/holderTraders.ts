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
