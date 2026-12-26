import { ageShort, isWatchBook, watchFor, xPct, type WatchCard, type WatchFeed } from "@/lib/trading/watch";
import en from "@/locales/en.json";
import es from "@/locales/es.json";

const MINT = "So11111111111111111111111111111111111111112";
const card = (over: Partial<WatchCard>): WatchCard => ({ id: Math.random().toString(), mint: MINT, symbol: "X", book: "meme", ts: 1, open: true, ...over });

describe("watch cards (Meme / New)", () => {
  test("only meme and newToken filters show watch cards", () => {
    expect(isWatchBook("meme")).toBe(true);
    expect(isWatchBook("newToken")).toBe(true);
    expect(isWatchBook("bounce")).toBe(false);
    expect(isWatchBook("all")).toBe(false);
  });

  test("splits one book into watching (newest first) and finished (latest close first) with its record", () => {
    const feed: WatchFeed = {
      cards: [
        card({ id: "a", ts: 10 }), card({ id: "b", ts: 30 }), card({ id: "n", book: "newToken", ts: 50 }),
        card({ id: "d1", open: false, closedAt: 5 }), card({ id: "d2", open: false, closedAt: 9 }),
      ],
      record: [{ book: "meme", days: 30, n: 165, ran2x: 14, died: 2, lostTrack: 12, med24: 0.995 }],
    };
    const m = watchFor(feed, "meme");
    expect(m.live.map((c) => c.id)).toEqual(["b", "a"]);
    expect(m.done.map((c) => c.id)).toEqual(["d2", "d1"]);
    expect(m.record?.n).toBe(165);
    const n = watchFor(feed, "newToken");
    expect(n.live.map((c) => c.id)).toEqual(["n"]);
    expect(n.record).toBeNull();
  });

  test("an older bot (no watch section) gives empty lists", () => {
    expect(watchFor(undefined, "meme")).toEqual({ live: [], done: [], record: null });
  });

  test("multiples read as % moves; ages are short", () => {
    expect(xPct(1.25)).toBeCloseTo(25);
    expect(xPct(0.37)).toBeCloseTo(-63);
    expect(xPct(undefined)).toBeUndefined();
    expect(ageShort(30)).toBe("30m");
    expect(ageShort(300)).toBe("5h");
    expect(ageShort(14_400)).toBe("10d");
    expect(ageShort(undefined)).toBe("?");
  });

  test("English and Spanish have the same watch strings", () => {
    const keys = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
    const enKeys = keys((en as any).trading.watch).sort();
    expect(enKeys.length).toBeGreaterThan(10);
    expect(keys((es as any).trading.watch).sort()).toEqual(enKeys);
  });
});
