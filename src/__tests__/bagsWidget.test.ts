import { bagsWidgetSnapshot } from "@/lib/bagsWidgetSnapshot";
import type { ParsedPortfolioResponse } from "@/lib/xmtp";

const pos = (o: Record<string, unknown>) => ({
  positionId: "p", token: "X", mint: "M", entryPriceUsd: 1, currentPriceUsd: 1, entrySolAmount: 0.1, currentSolValue: 0.1,
  pnlPct: 0, pnlSol: 0, stopPrice: 0, t1Hit: false, t2Hit: false, highWaterMark: 0, openedAt: 0, durationMs: 0, ...o,
});
const resp = (positions: unknown[]) => ({ positions, ts: 1234 }) as unknown as ParsedPortfolioResponse;

describe("bagsWidgetSnapshot", () => {
  it("shows % from the average buy price, not the net result (SHELDON: 87% sold, coin -26%)", () => {
    const s = bagsWidgetSnapshot(resp([pos({ token: "SHELDON", entryPriceUsd: 2.64e-7, currentPriceUsd: 1.96e-7, pnlPct: 2.2 })]), false);
    expect(s.bags[0].pct).toBeCloseTo(-25.8, 0);
  });
  it("sorts biggest bag first and weights the average by remaining cost", () => {
    const s = bagsWidgetSnapshot(resp([
      pos({ token: "A", mint: "A", currentPriceUsd: 1.1, remainingCostBasisSol: 0.1 }),
      pos({ token: "B", mint: "B", currentPriceUsd: 0.9, remainingCostBasisSol: 0.3 }),
    ]), false);
    expect(s.bags.map((b) => b.sym)).toEqual(["B", "A"]);
    expect(s.avgPct).toBeCloseTo(-5, 5);
    expect(s.updatedAt).toBe(1234);
  });
  it("drops unit-flipped or unpriced bags", () => {
    const s = bagsWidgetSnapshot(resp([pos({ currentPriceUsd: 80 }), pos({ currentPriceUsd: 0 })]), false);
    expect(s.bags).toEqual([]);
  });
  it("sends nothing while the app lock is on", () => {
    const s = bagsWidgetSnapshot(resp([pos({})]), true);
    expect(s.locked).toBe(true);
    expect(s.bags).toEqual([]);
  });
});
