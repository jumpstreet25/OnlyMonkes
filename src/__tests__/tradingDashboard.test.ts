jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock("@/store/appStore", () => ({ useAppStore: { getState: () => ({ wallet: null }) } }));
jest.mock("@/lib/deviceAttest", () => ({}));
jest.mock("@/lib/deviceReverify", () => ({}));
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot-inbox"] }));

import { entryNote, filterSignals, fmtAge, fmtAgoShort, fmtPct, fmtSol, fmtUsd, isOpen, railPos, sortSignals, tokenLogoUrl, whyParts, type Signal } from "@/lib/trading/feed";
import { parseBuySize } from "@/lib/trading/prefs";
import { botCommand } from "@/lib/trading/botActions";

const MINT = "So11111111111111111111111111111111111111112";
const sig = (o: Partial<Signal> = {}): Signal => ({
  id: "x", kind: "brain", symbol: "MONKE", mint: MINT, ts: 1000, book: "meme", score: 70,
  entry: 1, t1: 1.1, t2: 1.3, stop: 0.9, status: "live", ...o,
});

describe("trading feed helpers", () => {
  test("railPos maps stop→T2 to 0..1 and clamps", () => {
    expect(railPos(0.9, sig())).toBe(0);
    expect(railPos(1.3, sig())).toBe(1);
    expect(railPos(1.1, sig())).toBeCloseTo(0.5);
    expect(railPos(5, sig())).toBe(1);
    expect(railPos(0.1, sig())).toBe(0);
  });

  test("isOpen: live and unresolved T1 only", () => {
    expect(isOpen(sig())).toBe(true);
    expect(isOpen(sig({ status: "t1" }))).toBe(true);
    expect(isOpen(sig({ status: "t1", resolvedTs: 5 }))).toBe(false);
    expect(isOpen(sig({ status: "stop", resolvedTs: 5 }))).toBe(false);
  });

  test("filter + sort: open first, newest first", () => {
    const list = [
      sig({ id: "a", ts: 1, status: "stop", resolvedTs: 2 }),
      sig({ id: "b", ts: 2, kind: "bounce", book: undefined }),
      sig({ id: "c", ts: 3, book: "established" }),
      sig({ id: "d", ts: 4, status: "expired", resolvedTs: 5 }),
    ];
    expect(sortSignals(list).map((s) => s.id)).toEqual(["c", "b", "d", "a"]);
    expect(filterSignals(list, "bounce").map((s) => s.id)).toEqual(["b"]);
    expect(filterSignals(list, "established").map((s) => s.id)).toEqual(["c"]);
    expect(filterSignals(list, "open").map((s) => s.id)).toEqual(["b", "c"]);
  });

  test("formatting", () => {
    expect(fmtSol(0.00001234)).toBe("0.0₄1234");
    expect(fmtSol(0.0123)).toBe("0.01230");
    expect(fmtSol(2.5)).toBe("2.500");
    expect(fmtSol(undefined)).toBe("—");
    expect(fmtUsd(1_250_000)).toBe("$1.3M");
    expect(fmtUsd(180_000)).toBe("$180k");
    expect(fmtPct(3.21)).toBe("+3.2%");
    expect(fmtPct(-10, 0)).toBe("-10%");
    expect(fmtPct(null)).toBe("—");
    expect(fmtAge(0, 90 * 60_000)).toBe("2h");
    expect(fmtAge(0, 5 * 60_000)).toBe("5m");
  });
});

describe("presets + bot commands", () => {
  test("parseBuySize accepts sane SOL amounts only", () => {
    expect(parseBuySize("0.1")).toBe(0.1);
    expect(parseBuySize("0,25")).toBe(0.25);
    expect(parseBuySize("0")).toBeNull();
    expect(parseBuySize("6")).toBeNull();
    expect(parseBuySize("abc")).toBeNull();
  });

  test("commands use the mint, never a ticker", () => {
    expect(botCommand.buy(MINT, 0.1)).toBe(`/buy ${MINT} 0.1`);
    expect(botCommand.sell(MINT, 50)).toBe(`/sell ${MINT} 50`);
    expect(botCommand.targets(MINT)).toBe(`/targets ${MINT}`);
  });
});

describe("screen v2 helpers (2026-12-03)", () => {
  test("entryNote: under / at / over / chasing, only on open cards", () => {
    const base = { entry: 1, t1: 1.3, t2: 1.6, stop: 0.9 };
    expect(entryNote(sig({ ...base, last: 0.95 }))?.kind).toBe("under");
    expect(entryNote(sig({ ...base, last: 1.01 }))?.kind).toBe("near");
    expect(entryNote(sig({ ...base, last: 1.05 }))?.kind).toBe("over");
    expect(entryNote(sig({ ...base, last: 1.09 }))?.kind).toBe("chasing");
    expect(entryNote(sig({ ...base, entry: 1, t1: 1.08, last: 1.05 }))?.kind).toBe("chasing"); // past half-way to a close T1
    expect(entryNote(sig({ ...base, last: 1.2, status: "t2", resolvedTs: 5 }))).toBeNull();
    expect(entryNote(sig({ ...base, last: undefined }))).toBeNull();
  });

  test("whyParts: generic reasons only, max 3", () => {
    expect(whyParts(sig({ aligned: 3, rsi1h: 35.4, liqUsd: 200_000, mcapUsd: 1_000_000 })).map((w) => w.key)).toEqual(["aligned", "rsiLow", "deepLiq"]);
    expect(whyParts(sig({ kind: "bounce", aligned: 1, rsi1h: 70 })).map((w) => w.key)).toEqual(["bounce", "rsiHot"]);
    expect(whyParts(sig({}))).toEqual([]);
  });

  test("fmtAgoShort and logo url", () => {
    expect(fmtAgoShort(0, 12_000)).toBe("12s");
    expect(fmtAgoShort(0, 5 * 60_000)).toBe("5m");
    expect(tokenLogoUrl("abc")).toBe("https://dd.dexscreener.com/ds-data/tokens/solana/abc.png");
  });
});

describe('tracked wallets + charts (2026-12-29)', () => {
  const feedLib = require('@/lib/trading/feed') as typeof import('@/lib/trading/feed');
  const candles = require('@/lib/trading/candles') as typeof import('@/lib/trading/candles');
  const W = { coins: 1, closed: 1, wins: 1, winRate: 1, pnlSol: 1, unsoldCoins: 0, unsoldCostSol: 0, sinceTs: 1, lastBuyTs: 1 };
  const P = (id: string, open: boolean, ts: number, walletLabels?: string[], kind: 'copy' | 'shadow' = 'copy') => ({ id, kind, symbol: 'X', mint: 'm', ts, open, walletLabels });

  test('a wallet finds its trades with or without the ★, live ones first', () => {
    const paper = [P('old', false, 9, ['#4★']), P('live', true, 1, ['#31', '#4']), P('ta', true, 5, undefined, 'shadow')];
    expect(feedLib.walletTrades(paper, '#4').map((p) => p.id)).toEqual(['live', 'old']);
    expect(feedLib.walletTrades(paper, null).map((p) => p.id)).toEqual(['live', 'old']);
    expect(feedLib.walletTrades(paper, '#3')).toEqual([]);
    expect(feedLib.walletFor([{ label: '#4★', ...W }], { walletLabels: ['#4'] })?.label).toBe('#4★');
  });

  test('several paper books combine by trade count', () => {
    const r = feedLib.combineRecords([
      { kind: 'copy', set: 'A', closed: 3, wins: 3, winRate: 1, avgPct: 10 }, { kind: 'copy', set: 'B', closed: 1, wins: 0, winRate: 0, avgPct: -30 },
      { kind: 'shadow', closed: 0, wins: 0, winRate: null, avgPct: null },
    ]);
    expect(r).toEqual({ closed: 4, winRate: 0.75, avgPct: 0 });
    expect(feedLib.combineRecords([])).toEqual({ closed: 0, winRate: null, avgPct: null });
  });

  test('the chart uses the deepest SOL pool of this exact mint', () => {
    const sol = 'So11111111111111111111111111111111111111112';
    const pair = (pairAddress: string, base: string, quote: string, usd: number) => ({ pairAddress, baseToken: { address: base }, quoteToken: { address: quote }, liquidity: { usd } });
    const pairs = [pair('usdc', 'M', 'USDC', 900), pair('small', 'M', sol, 10), pair('big', 'M', sol, 50), pair('other', 'N', sol, 9999)];
    expect(candles.poolFromPairs(pairs, 'M')).toEqual({ address: 'big', sol: true });
    expect(candles.poolFromPairs(pairs.slice(0, 1), 'M')).toEqual({ address: 'usdc', sol: false });
    expect(candles.poolFromPairs(null, 'M')).toBeNull();
  });

  test('candles come out oldest first, broken rows dropped, never invented', () => {
    const json = { data: { attributes: { ohlcv_list: [[20, 2, 3, 1, 2, 5], [10, 1, 2, 1, 2, 5], [5, 0, 0, 0, 0, 0], 'x'] } } };
    expect(candles.parseCandles(json).map((c) => c.t)).toEqual([10_000, 20_000]);
    expect(candles.parseCandles({})).toEqual([]);
  });

  test('a far target is left off instead of flattening the candles', () => {
    const c = [{ t: 1, o: 10, h: 12, l: 9, c: 11 }, { t: 2, o: 11, h: 13, l: 10, c: 12 }];
    const r = candles.chartRange(c, [{ price: 12.5, color: '', label: 'Entry' }, { price: 100, color: '', label: 'T2' }]);
    expect(r.shown.map((l) => l.label)).toEqual(['Entry']);
    expect(r.hi).toBeLessThan(14);
    expect(candles.frameForAge(0, 3 * 3600_000)).toBe('5m');
    expect(candles.frameForAge(0, 100 * 3600_000)).toBe('4h');
  });
});
