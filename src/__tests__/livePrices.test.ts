import { liveBag, priceVsEntryPct, quotesFromPairs } from "@/lib/trading/livePrices";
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
    expect(q.M.priceSol).toBe(0.00001);
    expect(q.N.priceSol).toBe(0); // no SOL pair
    expect(q.N.priceUsd).toBe(1.1);
    expect(q.X).toBeUndefined();
  });
});

describe("liveBag", () => {
  it("re-prices value and P&L from the move since the snapshot (SOL per token)", () => {
    const lv = liveBag(bag(), 0.003)!;
    expect(lv.valueSol).toBeCloseTo(3);
    expect(lv.pnlSol).toBeCloseTo(2);
    expect(lv.pnlPct).toBeCloseTo(200);
    expect(lv.movePct).toBeCloseTo(50);
  });
  it("works at SOL ≈ $60 (a USD/SOL ratio of 60 used to be thrown out as a unit flip)", () => {
    const dregg = bag({ currentPriceUsd: 1.9e-5, entryPriceUsd: 1.92e-5, currentSolValue: 0.24, entrySolAmount: 0.3, pnlSol: -0.002, pnlPct: -0.9 });
    const lv = liveBag(dregg, 1.9e-5 * 1.1)!; // a SOL-pair price 10% up
    expect(lv.movePct).toBeCloseTo(10);
    expect(lv.valueSol).toBeCloseTo(0.264);
  });
  it("ignores unit flips and missing prices", () => {
    expect(liveBag(bag(), 0.2)).toBeNull();
    expect(liveBag(bag(), 0.00002)).toBeNull();
    expect(liveBag(bag(), undefined)).toBeNull();
    expect(liveBag(bag({ currentPriceUsd: 0 }), 0.002)).toBeNull();
  });
});

describe("priceVsEntryPct", () => {
  it("is the coin's move since the average entry, not the net result", () => {
    // SHELDON 2026-12-19: 87% of the bag sold, coin −26% from entry
    expect(priceVsEntryPct({ entryPriceUsd: 2.64e-7, currentPriceUsd: 1.96e-7 })).toBeCloseTo(-25.8, 0);
  });
  it("adds the live move on top of the snapshot price", () => {
    expect(priceVsEntryPct({ entryPriceUsd: 1, currentPriceUsd: 1 }, 10)).toBeCloseTo(10);
  });
  it("returns null for a missing entry or a unit flip", () => {
    expect(priceVsEntryPct({ entryPriceUsd: 0, currentPriceUsd: 1 })).toBeNull();
    expect(priceVsEntryPct({ entryPriceUsd: 1, currentPriceUsd: 80 })).toBeNull();
  });
});
