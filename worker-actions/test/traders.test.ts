jest.mock("../src/index", () => ({}));
import { parseBoard } from "../src/traders";

describe("traders board", () => {
  const row = { n: 7, closed: 12, winRate: 0.58, realizedSol: 3.2, medianPnlPct: 14, medianHoldS: 5400, bot: false };
  test("keeps the numbers and drops anything that could identify a wallet", () => {
    const b = parseBoard({ at: 1, days: 30, traders: [{ ...row, wallet: "abc", name: "x", monke: 8982 }] })!;
    expect(b.traders).toEqual([row]);
  });
  test("refuses junk rows and caps the size", () => {
    expect(parseBoard(null)).toBeNull();
    expect(parseBoard({ traders: [{ ...row, n: "seven" }] })!.traders).toEqual([]);
    expect(parseBoard({ traders: Array(80).fill(row) })!.traders.length).toBe(50);
    expect(parseBoard({ traders: [{ ...row, winRate: 5 }] })!.traders[0].winRate).toBe(1);
  });
});
