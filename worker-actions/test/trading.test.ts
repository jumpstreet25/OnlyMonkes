jest.mock("../src/index", () => ({}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn() }));
jest.mock("../src/webAuth", () => ({ issueTradingToken: jest.fn(), tradingClaimsFromToken: jest.fn() }));
import { parseFeed } from "../src/trading";

const MINT = "So11111111111111111111111111111111111111112";
const sig = { kind: "brain", symbol: "MONKE", mint: MINT, ts: 1_800_000_000_000, book: "meme", score: 72, band: "high_quality", entry: 1, t1: 1.1, t2: 1.3, stop: 0.9, status: "live", last: 1.02, peakPct: 2 };
const win = { signals: 10, resolved: 8, wins: 3, winRate: 0.375, avgPct: -1.2, bestPct: 40 };

describe("trading feed", () => {
  test("keeps known fields and drops anything else", () => {
    const f = parseFeed({ at: 5, signals: [{ ...sig, wallet: "abc", inboxId: "x", filledBy: ["y"] }], record: { d7: win, d30: win, byBook: { meme: win, hacked: win } } })!;
    expect(f.signals).toHaveLength(1);
    expect(Object.keys(f.signals[0]).sort()).toEqual(["band", "book", "entry", "id", "kind", "last", "mint", "peakPct", "score", "status", "stop", "symbol", "t1", "t2", "ts"].sort());
    expect(f.record.byBook).toEqual({ meme: win });
    expect(f.record.d7).toEqual(win);
  });

  test("real fills: aggregate windows only, extra keys dropped", () => {
    const f = parseFeed({ signals: [], record: { d7: win, d30: win, byBook: {}, realFills: { d7: { ...win, wallets: ["a"] }, d30: win, sizes: [1] } } })!;
    expect(f.record.realFills).toEqual({ d7: win, d30: win });
    expect(parseFeed({ signals: [], record: { d7: win, d30: win, byBook: {} } })!.record.realFills).toBeUndefined();
  });

  test("refuses junk signals", () => {
    expect(parseFeed(null)).toBeNull();
    const bad = [
      { ...sig, kind: "rug" },
      { ...sig, status: "moon" },
      { ...sig, mint: "not a mint!" },
      { ...sig, entry: -1 },
      { ...sig, t2: "1.3" },
    ];
    expect(parseFeed({ signals: bad })!.signals).toEqual([]);
  });

  test("cleans the symbol and caps sizes", () => {
    const f = parseFeed({ signals: [{ ...sig, symbol: "<b>WIF</b>💥" }, ...Array(200).fill(sig)] })!;
    expect(f.signals[0].symbol).toBe("bWIFb");
    expect(f.signals.length).toBe(150);
    expect(parseFeed({ signals: [], record: { d7: { ...win, winRate: 9 } } })!.record.d7.winRate).toBe(1);
  });
});

describe("paper cards", () => {
  test("keeps known paper fields, drops wallet addresses and junk", () => {
    const f = parseFeed({
      signals: [], record: { d7: win, d30: win, byBook: {} },
      paper: [
        { kind: "copy", symbol: "PHIL<b>", mint: MINT, ts: 5, open: false, resultPct: 5, monkeScore: 61, band: "watchlist",
          walletLabels: ["#3", "B2", "7tLrAbc"], walletAddrs: ["7tLrAbc"], legs: [{ delayS: 10, pct: 5 }, { delayS: 30, pct: null }], buyUrl: "https://x" },
        { kind: "rug", symbol: "X", mint: MINT, ts: 1, open: true },
      ],
      paperRecord: [{ kind: "copy", closed: 3, wins: 1, winRate: 0.333, avgPct: -2 }],
    })!;
    const g = parseFeed({ signals: [], record: { d7: win, d30: win, byBook: {} }, paper: [
      { kind: "copy", symbol: "C", mint: MINT, ts: 1, open: true, scoreNote: "curve", hermes: { buyers: 3, peakX: 2.5, dead: "yes", wallet: "7tLr" } },
    ] })!;
    expect(g.paper![0]).toMatchObject({ scoreNote: "curve", hermes: { buyers: 3, peakX: 2.5 } });
    expect(g.paper![0].hermes).toEqual({ buyers: 3, peakX: 2.5 });
    expect(f.paper).toHaveLength(1);
    expect(f.paper![0]).toEqual({ id: `copy:${MINT}:5`, kind: "copy", symbol: "PHILb", mint: MINT, ts: 5, open: false, resultPct: 5, monkeScore: 61, band: "watchlist", walletLabels: ["#3", "B2"], legs: [{ delayS: 10, pct: 5 }, { delayS: 30, pct: null }] });
    expect(f.paperRecord).toEqual([{ kind: "copy", closed: 3, wins: 1, winRate: 0.333, avgPct: -2 }]);
  });
});
