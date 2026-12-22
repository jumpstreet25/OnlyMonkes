import { handlePlay, playWho, recordPlay, recordRoyale, streakBoard, streakOf } from "../src/play";

type Stmt = { sql: string; args: unknown[] };
function fakeDb(rows: unknown[] = [], fail = false) {
  const batches: Stmt[][] = [];
  const stmt = (sql: string) => ({
    sql, args: [] as unknown[],
    bind(...a: unknown[]) { this.args = a; return this; },
    async all() { return { results: rows }; },
  });
  return {
    batches,
    prepare: stmt,
    async batch(list: Stmt[]) { if (fail) throw new Error("d1 down"); batches.push(list.map((s) => ({ sql: s.sql, args: s.args }))); return []; },
  };
}
const env = (db: unknown) => ({ PLAY_DB: db }) as any;
const NOW = Date.parse("2026-12-22T15:00:00Z");

describe("streakOf", () => {
  test("counts consecutive days ending today or yesterday", () => {
    expect(streakOf(["2026-12-20", "2026-12-21", "2026-12-22"], "2026-12-22")).toEqual({ streak: 3, best: 3 });
    expect(streakOf(["2026-12-20", "2026-12-21"], "2026-12-22")).toEqual({ streak: 2, best: 2 });
  });
  test("a missed day ends the streak but keeps the best", () => {
    expect(streakOf(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-20"], "2026-12-22")).toEqual({ streak: 0, best: 3 });
    expect(streakOf(["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-21", "2026-12-22"], "2026-12-22")).toEqual({ streak: 2, best: 3 });
  });
  test("duplicates, junk dates and empty input", () => {
    expect(streakOf(["2026-12-22", "2026-12-22", "nope"], "2026-12-22")).toEqual({ streak: 1, best: 1 });
    expect(streakOf([], "2026-12-22")).toEqual({ streak: 0, best: 0 });
  });
});

describe("recordPlay", () => {
  test("one batch: the day's tally and the player, wallet only as a hash", async () => {
    const db = fakeDb();
    await recordPlay(env(db), "caves", { wallet: "WalletAddr1111", name: "Ana <b>", n: 252 }, NOW);
    expect(db.batches).toHaveLength(1);
    const [plays, player] = db.batches[0];
    expect(plays.args.slice(1)).toEqual(["caves", "2026-12-22", 50]);
    expect(String(plays.args[0])).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.stringify(db.batches)).not.toContain("WalletAddr1111");
    expect(player.args.slice(1)).toEqual(["", 252, 0, "2026-12-22"]); // typed names are never stored
  });
  test("a tester keeps its own key and is marked", async () => {
    const db = fakeDb();
    await recordPlay(env(db), "kart", { tester: "tk123", name: "T", n: 1 }, NOW);
    expect(db.batches[0][0].args[0]).toBe("tk123");
    expect(db.batches[0][1].args[3]).toBe(1);
  });
  test("never throws: no binding, a D1 error, an unknown game, no player", async () => {
    await expect(recordPlay({} as any, "caves", { wallet: "w" }, NOW)).resolves.toBeUndefined();
    await expect(recordPlay(env(fakeDb([], true)), "caves", { wallet: "w" }, NOW)).resolves.toBeUndefined();
    const db = fakeDb();
    await recordPlay(env(db), "chess" as any, { wallet: "w" }, NOW);
    await recordPlay(env(db), "caves", {}, NOW);
    expect(db.batches).toHaveLength(0);
  });
  test("a bad monke number or name is dropped", async () => {
    const db = fakeDb();
    await recordPlay(env(db), "stunt", { wallet: "w", name: 5, n: 99999 }, NOW);
    expect(db.batches[0][1].args.slice(1, 3)).toEqual(["", null]);
  });
  test("playWho reads a tester seat or a wallet proof", () => {
    expect(playWho({ tester: "t", name: "N", n: 3 }, {})).toEqual({ tester: "t", name: "N", n: 3 });
    expect(playWho({ wallet: "w" }, { name: "A", n: "7" })).toEqual({ wallet: "w", name: "A", n: 7 });
  });
});

describe("streakBoard", () => {
  test("ranks live streaks, drops 1-day players, caps at ten", async () => {
    const rows = [
      ...["2026-12-20", "2026-12-21", "2026-12-22"].map((day) => ({ holder: "a1b2c3", day, monke: 252 })),
      ...["2026-12-21", "2026-12-22"].map((day) => ({ holder: "b2c3d4", day, monke: null })),
      { holder: "c3d4e5", day: "2026-12-22", monke: 1 },
      ...["2026-12-01", "2026-12-02", "2026-12-03"].map((day) => ({ holder: "d4e5f6", day, monke: 2 })),
    ];
    const top = await streakBoard(env(fakeDb(rows)), "", NOW);
    expect(top.map((r) => [r.name, r.streak, r.best])).toEqual([["Monke #252", 3, 3], ["Player b2c3", 2, 2]]); // generated names only
  });
  test("no binding is an empty board", async () => {
    expect(await streakBoard({} as any, "", NOW)).toEqual([]);
  });
});

describe("handlePlay", () => {
  test("GET streaks is public, cached and survives a D1 error", async () => {
    const bad = { prepare: () => { throw new Error("down"); } };
    const res = await handlePlay(new Request("https://x/api/play/streaks"), env(bad), "/api/play/streaks");
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toContain("max-age=300");
    expect(await res.json()).toEqual({ top: [] });
  });
  test("other methods and paths are 404", async () => {
    expect((await handlePlay(new Request("https://x/api/play/streaks", { method: "POST" }), env(fakeDb()), "/api/play/streaks")).status).toBe(404);
  });
});

describe("recordRoyale", () => {
  test("one batch: a royale play and the lifetime tally, kills bounded", async () => {
    const db = fakeDb();
    await recordRoyale(env(db), "WalletAddr1111", { won: true, kills: 9999, deaths: 1 }, NOW);
    const [play, tally] = db.batches[0];
    expect(play.sql).toContain("'royale'");
    expect(tally.args.slice(1)).toEqual([1, 200]);
    expect(JSON.stringify(db.batches)).not.toContain("WalletAddr1111");
    const lost = fakeDb();
    await recordRoyale(env(lost), "w", { won: false, kills: 2, deaths: 3 }, NOW);
    expect(lost.batches[0][1].args.slice(1)).toEqual([0, 2]);
  });
  test("never throws: no binding, D1 down, no wallet", async () => {
    await expect(recordRoyale({} as any, "w", { won: true, kills: 1, deaths: 0 })).resolves.toBeUndefined();
    await expect(recordRoyale(env(fakeDb([], true)), "w", { won: true, kills: 1, deaths: 0 })).resolves.toBeUndefined();
    const db = fakeDb();
    await recordRoyale(env(db), "", { won: true, kills: 1, deaths: 0 });
    expect(db.batches).toHaveLength(0);
  });
});
