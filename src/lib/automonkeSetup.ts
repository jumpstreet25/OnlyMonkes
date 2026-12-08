/**
 * Pure numbers + payloads for the AutonoMonke walkthrough (AutonoMonkeSetupWizard).
 * Mirrors the bot engine (Monke_Eliza automonke/engine.ts, risk/entryGuard.ts); the bot
 * re-clamps everything it receives, so these only shape what the user sees and sends.
 */
export type BaseCurrency = 'SOL' | 'SKR';

/** engine.ts MAX_OPEN_POSITIONS (per-user override via /autonomonke maxpositions). */
export const MAX_OPEN_TRADES = 3;
/** entryGuard.ts DAILY_LOSS_CAP_SOL default: automated buys stop for the UTC day. */
export const DAILY_LOSS_CAP_SOL = 0.15;
export const PER_TRADE_PRESETS = [0.05, 0.1, 0.25, 0.5];

/**
 * MonkeBrain recommended hot-wallet cap: room for a full book (3 trades) plus a spare
 * trade and fees, never under 1 SOL, rounded up to 0.5. Profits above the cap sweep
 * back to the main wallet, so a cap below the deposit would send the deposit back.
 */
export function recommendedMaxSol(perTradeSOL: number): number {
  const p = Number.isFinite(perTradeSOL) ? Math.min(1, Math.max(0.05, perTradeSOL)) : 0.1;
  return Math.min(10, Math.max(1, Math.ceil(p * (MAX_OPEN_TRADES + 1) * 2) / 2));
}

/**
 * `/autonomonke setup` payload. minConfidence is sent at the bot default only: the
 * engine stopped gating on it 2026-09-15 (flat win rate across every band), so the
 * walkthrough no longer asks for it.
 */
export function setupPayload(p: { mainWallet: string; perTradeSOL: number; maxSOL: number; baseCurrency: BaseCurrency }) {
  const perTradeSOL = Math.round(Math.min(1, Math.max(0.05, p.perTradeSOL)) * 100) / 100;
  const maxSOL = Math.min(10, Math.max(0.5, p.maxSOL, perTradeSOL));
  return { mainWallet: p.mainWallet, maxSOL, perTradeSOL, minConfidence: 55, baseCurrency: p.baseCurrency };
}
