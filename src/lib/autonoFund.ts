/** Small pure helpers for funding the AutonoMonke hot wallet (2026-12-17). */

/** Same cap as fundHotWallet in solana.ts. */
export const MAX_FUND_SOL = 10;

/** Under this a wallet can't pay for even one trade plus fees: treat as empty. */
export const EMPTY_HOT_WALLET_SOL = 0.01;

export function parseFundAmount(raw: string): number | null {
  const n = Number(raw.replace(',', '.').trim());
  if (!raw.trim() || !Number.isFinite(n) || n <= 0 || n > MAX_FUND_SOL) return null;
  return Math.round(n * 1e4) / 1e4;
}

export function fmtSol(sol: number): string {
  return sol === 0 ? '0' : sol < 0.001 ? '<0.001' : sol.toFixed(3);
}
