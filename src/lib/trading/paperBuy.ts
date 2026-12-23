/**
 * Paper tab buy buttons (owner 2026-12-23): .03 / .05 / .1 SOL, coloured by whether MonkeBrain would buy this coin.
 * green = it would, yellow = close (within CLOSE_GAP points of its floor), red = it would not.
 * This mirrors only the score floor and two hard vetoes (anti-chase RSI, dead coin); the engine has more gates
 * (repeat-alert cooldown, safety and liquidity caps), so green is "the score would pass", not a promise.
 */
export const PAPER_BUY_SIZES = [0.03, 0.05, 0.1] as const;
export const CLOSE_GAP = 5;
/** MonkeScore floors per book (bot monkeBrain/tune.ts, 2026-09-30). An unknown book uses the strictest. */
export const BOOK_FLOOR: Record<string, number> = { established: 62, meme: 70, newToken: 70 };
const DEFAULT_FLOOR = 70;
/** Anti-chase veto (bot chaseVeto, 2026-10-16): no MonkeBrain fill at 1h RSI 70 or higher. */
export const CHASE_RSI = 70;

export type BuyVerdict = "yes" | "close" | "no";

export function botWouldBuy(p: { monkeScore?: number; book?: string; rsi1h?: number; hermes?: { dead?: boolean } }): BuyVerdict {
  if (p.monkeScore === undefined || !Number.isFinite(p.monkeScore)) return "no";
  if (p.hermes?.dead) return "no";
  if (p.rsi1h !== undefined && p.rsi1h >= CHASE_RSI) return "no";
  const floor = BOOK_FLOOR[p.book ?? ""] ?? DEFAULT_FLOOR;
  if (p.monkeScore >= floor) return "yes";
  return p.monkeScore >= floor - CLOSE_GAP ? "close" : "no";
}
