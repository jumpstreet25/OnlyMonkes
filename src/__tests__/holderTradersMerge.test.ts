import { mergeTraders, type HolderTrader } from "@/lib/holderTraders";

const h = (n: number, medianPnlPct: number, winRate = 0.5, bot = false): HolderTrader => ({ n, closed: 9, winRate, realizedSol: 1, medianPnlPct, medianHoldS: 600, bot });
const c = (rank: number, weeklyGainPct: number, winRatePct = 50) => ({ rank, weeklyGainPct, winRatePct });

describe("mergeTraders", () => {
  test("one list, best % first, ties to the higher win rate, bots last", () => {
    const out = mergeTraders([c(1, 12), c(2, 4, 80)], [h(7, 20), h(8, 4, 0.6), h(9, 90, 0.9, true)]);
    expect(out.map((r) => (r.kind === "community" ? `c${r.t.rank}` : `h${r.h.n}`))).toEqual(["h7", "c1", "c2", "h8", "h9"]);
  });
  test("a community win rate of -1 (too few trades) counts as 0", () => {
    const out = mergeTraders([c(1, 5, -1)], [h(3, 5, 0.1)]);
    expect(out[0].kind).toBe("holder");
  });
});
