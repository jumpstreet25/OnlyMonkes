import { liveBag, quotesFromPairs } from "@/lib/trading/livePrices";
import type { ParsedPortfolioPosition } from "@/lib/xmtp";

const SOL = "So11111111111111111111111111111111111111112";
const bag = (o: Partial<ParsedPortfolioPosition> = {}) => ({
  positionId: "p", token: "RINGS", mint: "M", entryPriceUsd: 0.001, currentPriceUsd: 0.002,
  entrySolAmount: 1, currentSolValue: 2, pnlPct: 100, pnlSol: 1, stopPrice: 0, t1Hit: false, t2Hit: false,
  highWaterMark: 0, openedAt: 0, durationMs: 0, ...o,
}) as ParsedPortfolioPosition;

describe("quotesFromPairs", () => {
  it("prefers a SOL pair, then the deepest", () => {
    const q = quotesFromPairs([
      { baseToken: { address: "M" }, quoteToken: { address: "USDC" }, priceUsd: "0.003", priceNative: "0.003", liquidity: { usd: 900000 } },
      { baseToken: { address: "M" }, quoteToken: { address: SOL }, priceUsd: "0.0021", priceNative: "0.00001", liquidity: { usd: 1000 } },
      { baseToken: { address: "N" }, quoteToken: { address: "USDC" }, priceUsd: "1", priceNative: "1", liquidity: { usd: 5 } },
      { baseToken: { address: "N" }, quoteToken: { address: "USDT" }, priceUsd: "1.1", priceNative: "1.1", liquidity: { usd: 50 } },
      { baseToken: { address: "X" }, priceUsd: "0" },
    ]);
    expect(q.M.priceUsd).toBe(0.0021);
    expect(q.M.solUsd).toBeCloseTo(210);
    expect(q.N.priceUsd).toBe(1.1);
    expect(q.X).toBeUndefined();
  });
});

describe("liveBag", () => {
  it("re-prices value and P&L from the move since the snapshot", () => {
    const lv = liveBag(bag(), 0.003)!;
    expect(lv.valueSol).toBeCloseTo(3);
    expect(lv.pnlSol).toBeCloseTo(2);
    expect(lv.pnlPct).toBeCloseTo(200);
    expect(lv.movePct).toBeCloseTo(50);
  });
  it("corrects for SOL moving", () => {
    expect(liveBag(bag(), 0.002, 0.9)!.valueSol).toBeCloseTo(1.8);
  });
  it("ignores unit flips and missing prices", () => {
    expect(liveBag(bag(), 0.2)).toBeNull();
    expect(liveBag(bag(), 0.00002)).toBeNull();
    expect(liveBag(bag(), undefined)).toBeNull();
    expect(liveBag(bag({ currentPriceUsd: 0 }), 0.002)).toBeNull();
  });
});
