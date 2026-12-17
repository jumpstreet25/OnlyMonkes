/** Small pure helpers for funding the AutonoMonke hot wallet (2026-12-17). */

/** Same cap as fundHotWallet in solana.ts. */
export const MAX_FUND_SOL = 10;

/** Kept for fees on top of one buy. */
export const FEE_RESERVE_SOL = 0.01;
export const DEFAULT_PER_TRADE_SOL = 0.1;

/** SOL the hot wallet needs before the bot can make one buy (same rule as the bot's minTradeSol). */
export function minTradeSol(perTradeSOL: number | undefined): number {
  return (perTradeSOL && perTradeSOL > 0 ? perTradeSOL : DEFAULT_PER_TRADE_SOL) + FEE_RESERVE_SOL;
}

/** 2026-12-17: was "under 0.01 SOL"; WickedMonke then sent exactly 0.01 and still couldn't trade. */
export function needsFunding(sol: number | null, perTradeSOL: number | undefined): boolean {
  return sol !== null && sol < minTradeSol(perTradeSOL) - 1e-9;
}

export function parseFundAmount(raw: string): number | null {
  const n = Number(raw.replace(',', '.').trim());
  if (!raw.trim() || !Number.isFinite(n) || n <= 0 || n > MAX_FUND_SOL) return null;
  return Math.round(n * 1e4) / 1e4;
}

export function fmtSol(sol: number): string {
  return sol === 0 ? '0' : sol < 0.001 ? '<0.001' : sol.toFixed(3);
}
