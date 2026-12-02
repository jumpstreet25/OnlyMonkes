jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn(() => Promise.resolve()) }));
jest.mock("@/store/appStore", () => ({ useAppStore: { getState: () => ({ wallet: null }) } }));
jest.mock("@/lib/deviceAttest", () => ({}));
jest.mock("@/lib/deviceReverify", () => ({}));
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot-inbox"] }));

import { filterSignals, fmtAge, fmtPct, fmtSol, fmtUsd, isOpen, railPos, sortSignals, type Signal } from "@/lib/trading/feed";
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
