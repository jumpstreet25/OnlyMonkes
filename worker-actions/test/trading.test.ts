jest.mock("../src/index", () => ({}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn() }));
jest.mock("../src/webAuth", () => ({ issueTradingToken: jest.fn(), tradingClaimsFromToken: jest.fn() }));
import { agentSignals, parseFeed, parseWatch } from "../src/trading";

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

describe("screen v2 fields (2026-12-03)", () => {
  test("spark, status, curve, sets and C labels pass; junk is dropped", () => {
    const sig = { kind: "brain", symbol: "M", mint: MINT, ts: 5, score: 70, entry: 1, t1: 1.1, t2: 1.3, stop: 0.9, status: "live",
      aligned: 3, rsi1h: 55, spark: [1, "x", 1.05, -2, 1.02], why: "free text" };
    const f = parseFeed({
      signals: [sig], record: { d7: win, d30: win, byBook: {}, realFills: { d7: win, d30: win, curve: [0, 2.5, "x", -3] } },
      status: { lastSignalTs: 123.4, watching: 3, mood: 140, wallet: "7tLr" },
      paper: [{ kind: "copy", symbol: "C", mint: MINT, ts: 1, open: true, walletLabels: ["C4", "D1"], set: "C" }, { kind: "copy", symbol: "D", mint: MINT, ts: 2, open: true, set: "Z" }],
      paperRecord: [{ kind: "shadow", closed: 1, wins: 0 }, { kind: "copy", set: "A", closed: 2, wins: 1 }, { kind: "copy", set: "B", closed: 1, wins: 1 }, { kind: "copy", set: "C", closed: 0, wins: 0 }],
    })!;
    expect(f.signals[0].spark).toEqual([1, 1.05, 1.02]);
    expect(f.signals[0]).toMatchObject({ aligned: 3, rsi1h: 55 });
    expect((f.signals[0] as Record<string, unknown>).why).toBeUndefined();
    expect(f.record.realFills!.curve).toEqual([0, 2.5, 0, -3]);
    expect(f.status).toEqual({ lastSignalTs: 123, watching: 3, mood: 100 });
    expect(f.paper![0]).toMatchObject({ walletLabels: ["C4", "D1"], set: "C" });
    expect(f.paper![1].set).toBeUndefined();
    expect(f.paperRecord!.map((r) => r.set ?? "-")).toEqual(["-", "A", "B", "C"]);
  });
});


describe("agent signals (Grok, read-only)", () => {
  const now = 1_800_000_000_000;
  const raw = JSON.stringify({ signals: [
    { ...sig, ts: now - 3_600_000, resultPct: 12.345, spark: [1, 2] },
    { ...sig, symbol: "OLD", ts: now - 49 * 3_600_000 },
    { ...sig, symbol: "NEW", ts: now - 60_000, status: "t1" },
  ] });

  test("last 48h only, newest first, no price levels", () => {
    const out = agentSignals(raw, now);
    expect(out.map((s) => s.symbol)).toEqual(["NEW", "MONKE"]);
    expect(Object.keys(out[1]).sort()).toEqual(["at", "book", "kind", "mint", "peakPct", "resultPct", "score", "status", "symbol"]);
    expect(out[1].resultPct).toBe(12.3);
  });

  test("bad or empty KV value gives an empty list", () => {
    expect(agentSignals(null, now)).toEqual([]);
    expect(agentSignals("not json", now)).toEqual([]);
    expect(agentSignals("{}", now)).toEqual([]);
  });
});

describe("top traders", () => {
  test("keeps anonymous names, counts and the paper record; drops addresses and other labels", () => {
    const full = "7tLrAbCdEfGhJkMnPqRsTuVwXyZ23456789abcdefgh";
    const f = parseFeed({
      signals: [],
      traders: {
        status: { days: 3, wallets: 120, qualified: 2, inD: 2, extra: 1 },
        cards: [
          { name: "Trader A", days: 3, wr: 70.4, pnlUsd: 5000.6, trades: 120, coins: 30, wallet: full, paper: { wins: 3, losses: 1, open: 2, avgPct: 4.2, addr: full } },
          { name: full, days: 1, wr: 70, pnlUsd: 1, trades: 1, coins: 1 },
          { name: "#31", days: 1, wr: 70, pnlUsd: 1, trades: 1, coins: 1 },
          { name: "Trader B", days: 2, wr: 66, pnlUsd: 2500, trades: 80, coins: 14 },
          { name: "<b>Trader C</b>", days: 2, wr: 66, pnlUsd: 2500, trades: 80, coins: 14 },
        ],
      },
    })!;
    expect(f.traders!.status).toEqual({ days: 3, wallets: 120, qualified: 2, inD: 2 });
    expect(f.traders!.cards.map((c) => c.name)).toEqual(["Trader A", "Trader B"]);
    expect(f.traders!.cards[0]).toEqual({ name: "Trader A", days: 3, wr: 70, pnlUsd: 5001, trades: 120, coins: 30, paper: { wins: 3, losses: 1, open: 2, avgPct: 4.2 } });
    expect(f.traders!.cards[1].paper).toBeUndefined();
    expect(JSON.stringify(f)).not.toContain(full);
  });
  test("set D paper cards pass; no traders field, no section", () => {
    expect(parseFeed({ signals: [], paper: [{ id: "x", kind: "copy", set: "D", symbol: "S", mint: "m".repeat(44), ts: 1, open: true, walletLabels: ["D1"] }] })!.paper?.[0]?.set).toBe("D");
    expect(parseFeed({ signals: [] })!.traders).toBeUndefined();
    expect(parseFeed({ signals: [], traders: "x" })!.traders).toBeUndefined();
  });
});

describe("watch cards (Meme / New)", () => {
  const card = { id: "x", mint: MINT, symbol: "PEP$AD", book: "newToken", ts: 1_800_000_000_000, open: true, ageMin: 4000, mcapUsd: 287_577, liqUsd: 91_195, nowX: 1.08, peakX: 1.2 };

  test("keeps only known fields; drops buy links, wallets and unknown books", () => {
    const w = parseWatch({
      cards: [{ ...card, buyUrl: "https://evil", wallet: "abc", t1: 2 }, { ...card, book: "established" }, { ...card, mint: "nope" }],
      record: [{ book: "meme", days: 30, n: 165, ran2x: 14, died: 2, lostTrack: 12, med24: 0.995, extra: 1 }, { book: "pump", n: 1 }],
    })!;
    expect(w.cards).toHaveLength(1);
    expect(Object.keys(w.cards[0]).sort()).toEqual(["ageMin", "book", "id", "liqUsd", "mcapUsd", "mint", "nowX", "open", "peakX", "symbol", "ts"].sort());
    expect(w.cards[0].symbol).toBe("PEPAD");
    expect(w.record).toEqual([{ book: "meme", days: 30, n: 165, ran2x: 14, died: 2, lostTrack: 12, med24: 0.995 }]);
  });

  test("finished cards keep results; caps and clamps apply", () => {
    const w = parseWatch({ cards: [{ ...card, open: false, closedAt: 5, x24: 0.01, x48: -3, dead: true, lostTrack: "yes" }, ...Array(100).fill(card)], record: [] })!;
    expect(w.cards[0]).toMatchObject({ open: false, x24: 0.01, x48: 0, dead: true });
    expect(w.cards[0].lostTrack).toBeUndefined();
    expect(w.cards.length).toBe(80);
  });

  test("rides parseFeed; missing or junk watch is left out", () => {
    expect(parseFeed({ signals: [], watch: { cards: [card], record: [] } })!.watch!.cards).toHaveLength(1);
    expect(parseFeed({ signals: [] })!.watch).toBeUndefined();
    expect(parseFeed({ signals: [], watch: "x" })!.watch).toBeUndefined();
  });
});

describe("tracked wallets (2026-12-29)", () => {
  const MINT_OK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const wallet = { label: "#31", featured: true, coins: 20, closed: 15, wins: 6, winRate: 0.4, pnlSol: 0.07, unsoldCoins: 5, unsoldCostSol: 12.71, medHoldMin: 0.7, sinceTs: 1, lastBuyTs: 2, curve: [0, 1, 0.07], copy: { closed: 23, winRate: 0.3, avgPct: -1.1 }, address: MINT_OK };
  const feed = (over: object) => parseFeed({ at: 1, signals: [], record: {}, ...over })!;

  test("keeps labelled results and drops everything else", () => {
    const w = feed({ wallets: [wallet, { ...wallet, label: "#4★" }, { ...wallet, label: MINT_OK }, { ...wallet, label: "Bob" }] }).wallets!;
    expect(w.map((x) => x.label)).toEqual(["#31", "#4★"]);
    expect(w[0]).toMatchObject({ winRate: 0.4, pnlSol: 0.07, unsoldCostSol: 12.71, copy: { closed: 23, avgPct: -1.1 } });
    expect(JSON.stringify(w)).not.toContain(MINT_OK);
  });

  test("is absent from older bots' feeds", () => { expect("wallets" in feed({})).toBe(false); });

  test("copy cards keep starred labels, how many wallets agree, and the hold speed", () => {
    const p = feed({ paper: [{ kind: "copy", mint: MINT_OK, symbol: "X", ts: 1, open: true, walletLabels: ["#4★", MINT_OK], confluence: 3, walletHold: "fast" }] }).paper![0];
    expect(p).toMatchObject({ walletLabels: ["#4★"], confluence: 3, walletHold: "fast" });
  });
});
