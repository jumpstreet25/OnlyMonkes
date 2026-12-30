import { readFileSync } from "node:fs";
import { join } from "node:path";
import { addEarned, bumpStreak, firstUse, markHard, markWeekly, readHard, rateOk, raiseTop, readDay, readTop, saveDay, StateUnavailable, takeBananas, weeklyCount, weeklyDone } from "../src/cavesState";

// A real SQLite behind the D1 calls, running the real migration file.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require("node:sqlite");
function d1(opts: { fail?: boolean } = {}) {
  const sql = new DatabaseSync(":memory:");
  for (const f of ["0004_caves_state.sql", "0005_caves_hard.sql"]) sql.exec(readFileSync(join(__dirname, "../migrations", f), "utf8"));
  const mk = (q: string) => {
    let args: unknown[] = [];
    const st = {
      bind(...a: unknown[]) { args = a; return st; },
      async run() { if (opts.fail) throw new Error("d1 down"); const r = sql.prepare(q).run(...args); return { meta: { changes: Number(r.changes) } }; },
      async first() { if (opts.fail) throw new Error("d1 down"); return sql.prepare(q).get(...args) ?? null; },
      async all() { return { results: sql.prepare(q).all(...args) }; },
    };
    return st;
  };
  return { prepare: mk, async batch(list: any[]) { if (opts.fail) throw new Error("d1 down"); return Promise.all(list.map((s) => s.run())); /* no gaps between statements: a D1 batch is one transaction */ }, sql };
}
function kv(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init)), puts: string[] = [];
  return { m, puts, async get(k: string) { return m.get(k) ?? null; }, async put(k: string, v: string) { puts.push(k); m.set(k, v); } };
}
const NOW = Date.parse("2026-12-22T15:00:00Z"), H = "a".repeat(40);

describe("HARD clears", () => {
  test("the first clear of a cave pays its bonus once, even for two requests together (D1), and is listed in order", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv() };
    const two = await Promise.all([markHard(env, H, 3, 100, NOW), markHard(env, H, 3, 100, NOW + 1)]);
    expect(two.filter(Boolean)).toHaveLength(1);
    expect(await markHard(env, H, 1, 100, NOW)).toBe(true);
    expect(await markHard(env, H, 3, 100, NOW)).toBe(false);
    expect(await readHard(env, H)).toEqual([1, 3]);
    expect(await takeBananas(env, H)).toBe(200);
    expect(env.COMMUNITY_DATA.puts).toEqual([]);
  });
  test("the same without D1, and a D1 fault fails the clear but only empties the list", async () => {
    const env: any = { COMMUNITY_DATA: kv() };
    expect(await markHard(env, H, 2, 100, NOW)).toBe(true);
    expect(await markHard(env, H, 2, 100, NOW)).toBe(false);
    expect(await takeBananas(env, H)).toBe(100);
    const down: any = { PLAY_DB: d1({ fail: true }), COMMUNITY_DATA: kv() };
    await expect(markHard(down, H, 2, 100, NOW)).rejects.toBeInstanceOf(StateUnavailable);
    expect(await readHard(down, H)).toEqual([]);
  });
});

describe("D1 path", () => {
  test("a run's writes never touch KV", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv() };
    expect(await rateOk(env, "last", H, NOW)).toBe(true);
    expect(await raiseTop(env, H, 3)).toBe(3);
    await saveDay(env, H, "2026-12-22", { caves: [3], total: 45 }, 45);
    expect(await bumpStreak(env, H, "2026-12-22")).toMatchObject({ s: { n: 1 }, bonus: 0 });
    expect(env.COMMUNITY_DATA.puts).toEqual([]);
    expect(await readTop(env, H)).toBe(3);
    expect(await readDay(env, H, "2026-12-22")).toEqual({ caves: [3], total: 45 });
  });

  test("slow-down marker: second call inside 10 s is refused, later is fine", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv() };
    expect(await rateOk(env, "last", H, NOW)).toBe(true);
    expect(await rateOk(env, "last", H, NOW + 5_000)).toBe(false);
    expect(await rateOk(env, "collect", H, NOW + 5_000)).toBe(true); // separate marker
    expect(await rateOk(env, "last", H, NOW + 10_000)).toBe(true);
  });

  test("a new player is copied from their KV keys, once", async () => {
    const store = kv({
      [`caves:prog:${H}`]: JSON.stringify({ max: 6, l: 2 }),
      [`caves:earned:${H}`]: "240", [`caves:paid:${H}`]: "100",
      [`caves:streak:${H}`]: JSON.stringify({ d: "2026-12-21", n: 4, best: 9 }),
    });
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: store };
    expect(await readTop(env, H)).toBe(6);
    expect(await takeBananas(env, H)).toBe(140);
    store.m.set(`caves:earned:${H}`, "9999"); // later KV changes are ignored: D1 owns the player now
    expect(await takeBananas(env, H)).toBe(0);
    const s = await bumpStreak(env, H, "2026-12-22");
    expect(s.s).toEqual({ d: "2026-12-22", n: 5, best: 9 });
  });

  test("an old-layout KV record (no l:2) is capped at cave 4 like before", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv({ [`caves:prog:${H}`]: JSON.stringify({ max: 7 }) }) };
    expect(await readTop(env, H)).toBe(4);
  });

  test("two collects at once pay once", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv() };
    await addEarned(env, H, 80);
    const r = await Promise.all([takeBananas(env, H), takeBananas(env, H), takeBananas(env, H)]);
    expect(r.reduce((a, b) => a + b, 0)).toBe(80);
    await addEarned(env, H, 15);
    expect(await takeBananas(env, H)).toBe(15);
  });

  test("daily record carries across the switch and the cap still applies", async () => {
    const store = kv({ [`caves:day:${H}:2026-12-22`]: JSON.stringify({ caves: [1, 2], total: 70 }) });
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: store };
    expect(await readDay(env, H, "2026-12-22")).toEqual({ caves: [1, 2], total: 70 });
    await saveDay(env, H, "2026-12-22", { caves: [1, 2, 3], total: 100 }, 30);
    expect(await readDay(env, H, "2026-12-22")).toEqual({ caves: [1, 2, 3], total: 100 });
    expect(await readDay(env, H, "2026-12-23")).toEqual({ caves: [], total: 0 });
  });

  test("streak: next day extends, bonus at day 3 is added to earned", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv() };
    await bumpStreak(env, H, "2026-12-20"); await bumpStreak(env, H, "2026-12-21");
    const r = await bumpStreak(env, H, "2026-12-22");
    expect(r.s.n).toBe(3); expect(r.bonus).toBeGreaterThan(0);
    expect(await takeBananas(env, H)).toBe(r.bonus);
    expect((await bumpStreak(env, H, "2026-12-22")).bonus).toBe(0); // same day again
  });

  test("weekly challenge: only the first request wins; KV marks from before still count", async () => {
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: kv({ "caves:wkc:2026-W52:old": "1", "caves:wkc:2026-W52:n": "7" }) };
    expect(await weeklyDone(env, "old", "2026-W52")).toBe(true);
    expect(await weeklyDone(env, H, "2026-W52")).toBe(false);
    const r = await Promise.all([markWeekly(env, H, "2026-W52"), markWeekly(env, H, "2026-W52")]);
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(await weeklyDone(env, H, "2026-W52")).toBe(true);
    expect(await weeklyCount(env, "2026-W52")).toBe(8);
  });

  test("nonce: first use wins, replay refused, a KV marker from before the switch counts", async () => {
    const store = kv({ "p:used:oldnonce": "1" });
    const env: any = { PLAY_DB: d1(), COMMUNITY_DATA: store };
    expect(await firstUse(env, store, "p:used:", "n1".padEnd(30, "x"), 2_000_000_000, NOW)).toBe(true);
    expect(await firstUse(env, store, "p:used:", "n1".padEnd(30, "x"), 2_000_000_000, NOW)).toBe(false);
    expect(await firstUse(env, store, "p:used:", "oldnonce", 2_000_000_000, NOW)).toBe(false);
    expect(store.puts).toEqual([]);
  });

  test("D1 down: bananas fail loudly (no split totals), markers fall back to KV", async () => {
    const store = kv();
    const env: any = { PLAY_DB: d1({ fail: true }), COMMUNITY_DATA: store };
    await expect(takeBananas(env, H)).rejects.toBeInstanceOf(StateUnavailable);
    await expect(addEarned(env, H, 10)).rejects.toBeInstanceOf(StateUnavailable);
    await expect(saveDay(env, H, "2026-12-22", { caves: [1], total: 25 }, 25)).rejects.toBeInstanceOf(StateUnavailable);
    expect(await rateOk(env, "last", H, NOW)).toBe(true);
    expect(await rateOk(env, "last", H, NOW + 1)).toBe(false);
    expect(await firstUse(env, store, "p:used:", "zz".padEnd(30, "x"), 2_000_000_000, NOW)).toBe(true);
    expect(store.puts.length).toBe(2);
  });
});

describe("KV path (no D1 binding) is unchanged", () => {
  test("same results the old code gave", async () => {
    const store = kv();
    const env: any = { COMMUNITY_DATA: store };
    expect(await rateOk(env, "last", H, NOW)).toBe(true);
    expect(await rateOk(env, "last", H, NOW + 3_000)).toBe(false);
    expect(await raiseTop(env, H, 2)).toBe(2);
    expect(JSON.parse(store.m.get(`caves:prog:${H}`)!)).toEqual({ max: 2, l: 2 });
    await saveDay(env, H, "2026-12-22", { caves: [2], total: 35 }, 35);
    expect(store.m.get(`caves:earned:${H}`)).toBe("35");
    expect(await takeBananas(env, H)).toBe(35);
    expect(store.m.get(`caves:paid:${H}`)).toBe("35");
    expect(await markWeekly(env, H, "2026-W52")).toBe(true);
    expect(await weeklyCount(env, "2026-W52")).toBe(1);
  });
});
