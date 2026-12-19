import { bagsWidgetSnapshot, paperPage, signalsPage } from "@/lib/bagsWidgetSnapshot";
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

const sig = (o: Record<string, unknown>) => ({ id: "i", kind: "brain", symbol: "AAA", mint: "M", ts: 1, score: 70, entry: 1, t1: 1.1, t2: 1.3, stop: 0.9, status: "live", ...o });
describe("signals and paper pages", () => {
  it("signals: live cards first with % since entry; resolved ones show their result", () => {
    const p = signalsPage({ at: 5, record: { d7: { winRate: 41.6 } }, signals: [
      sig({ symbol: "OLD", ts: 1, status: "stop", resolvedTs: 9, resultPct: -7 }),
      sig({ symbol: "NEW", ts: 2, last: 1.05 }),
      sig({ symbol: "T1C", ts: 3, status: "t1", last: 1.12 }),
    ] } as never)!;
    expect(p.rows.map((r) => r.sym)).toEqual(["$T1C", "$NEW", "$OLD"]);
    expect(p.rows[0]).toEqual({ sym: "$T1C", label: "T1 +12.0%", tone: "up" });
    expect(p.rows[2]).toEqual({ sym: "$OLD", label: "stop -7.0%", tone: "down" });
    expect(p.head).toBe("7d win 42%");
    expect(p.updatedAt).toBe(5);
  });
  it("paper: open first; closed get a win/loss mark; no feed = no page", () => {
    const p = paperPage({ at: 1, paperRecord: [{ kind: "shadow", closed: 5, wins: 2, winRate: 40, avgPct: 1 }], paper: [
      { id: "a", kind: "shadow", symbol: "CLO", mint: "A", ts: 1, open: false, closedAt: 8, resultPct: 6 },
      { id: "b", kind: "copy", symbol: "OPN", mint: "B", ts: 2, open: true, nowPct: -2 },
    ] } as never)!;
    expect(p.rows).toEqual([{ sym: "$OPN", label: "-2.0%", tone: "down" }, { sym: "$CLO", label: "+6.0% ✓", tone: "up" }]);
    expect(p.head).toBe("win 40%");
    expect(paperPage(null)).toBeUndefined();
  });
  it("the snapshot carries both pages, and nothing while locked", () => {
    const feed = { at: 1, signals: [sig({})], paper: [], record: { d7: {} } } as never;
    expect(bagsWidgetSnapshot(null, false, 1, feed).signals?.rows).toHaveLength(1);
    expect(bagsWidgetSnapshot(null, true, 1, feed).signals).toBeUndefined();
  });
});
