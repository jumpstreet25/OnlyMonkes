import { cleanTraders, fmtHold } from "@/lib/holderTraders";

describe("holder traders board", () => {
  const row = { n: 3, closed: 9, winRate: 0.55, realizedSol: 1.2, medianPnlPct: 8, medianHoldS: 7200, bot: false };
  it("keeps only the numbers, never a wallet or name", () => {
    expect(cleanTraders([{ ...row, wallet: "abc", name: "x" }])).toEqual([row]);
    expect(cleanTraders([{ ...row, n: "3" }, null, 5])).toEqual([]);
    expect(cleanTraders("nope")).toEqual([]);
  });
  it("formats hold times", () => {
    expect(fmtHold(30)).toBe("1m");
    expect(fmtHold(5400)).toBe("1.5h");
    expect(fmtHold(172_800)).toBe("2.0d");
  });
});
