const mockWho = jest.fn();
jest.mock("../src/caves", () => ({
  cavesWho: (...a: unknown[]) => mockWho(...a),
  cavesHolderId: async (id: any) => `cv-${id.wallet}`,
  isoWeek: () => "2026-W52",
}));

import { BONUS_BANANAS, evaluate, handleQuests, QUESTS, weekSpan } from "../src/quests";

// Thursday 2026-12-24 12:00 UTC: the week is Mon 12-21 .. Sun 12-27.
const NOW = Date.parse("2026-12-24T12:00:00Z");

function fakeEnv(plays: Record<string, number> = {}) {
  const claims = new Map<string, number>();
  const kv = new Map<string, string>();
  const ledger = new Map<string, number>(); // caves_player.earned (the caves ledger now lives in D1)
  const db = {
    prepare(sql: string) {
      const st: any = { sql, args: [] as unknown[], bind(...a: unknown[]) { st.args = a; return st; } };
      st.first = async () => (sql.includes("FROM caves_player") ? { top_cave: 0, earned: ledger.get(st.args[0]) ?? 0, paid: 0, streak_d: null, streak_n: 0, streak_best: 0 } : null);
      st.run = async () => {
        if (sql.startsWith("INSERT OR IGNORE INTO caves_player")) { if (!ledger.has(st.args[0])) ledger.set(st.args[0], 0); }
        else if (sql.includes("earned = earned +")) ledger.set(st.args[0], (ledger.get(st.args[0]) ?? 0) + st.args[1]);
        return { meta: { changes: 1 } };
      };
      st.all = async () => {
        if (sql.startsWith("SELECT game")) return { results: Object.entries(plays).map(([game, n]) => ({ game, n })) };
        if (sql.startsWith("SELECT quest")) return { results: [...claims.keys()].filter((k) => k.startsWith(`${st.args[0]}|${st.args[1]}|`)).map((k) => ({ quest: k.split("|")[2] })) };
        return { results: [] };
      };
      return st;
    },
    async batch(list: any[]) {
      return list.map((s) => {
        const [holder, week, quest, bananas] = s.args;
        const key = `${holder}|${week}|${quest}`;
        if (claims.has(key)) return { meta: { changes: 0 } };
        claims.set(key, bananas);
        return { meta: { changes: 1 } };
      });
    },
  };
  const COMMUNITY_DATA = { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => { kv.set(k, v); } };
  return { env: { PLAY_DB: db, COMMUNITY_DATA } as any, claims, kv, ledger };
}
const post = (path: string, env: any) => handleQuests(new Request(`https://x${path}`, { method: "POST", body: JSON.stringify({ proof: { kind: "device" } }) }), env, path, NOW);
const body = async (r: Response) => r.json() as Promise<any>;

beforeEach(() => mockWho.mockReset().mockResolvedValue({ wallet: "W1" }));

describe("weekSpan", () => {
  test("Monday to Sunday UTC", () => {
    expect(weekSpan(NOW)).toMatchObject({ start: "2026-12-21", end: "2026-12-27", closes: Date.parse("2026-12-28T00:00:00Z") });
    expect(weekSpan(Date.parse("2026-12-27T23:59:00Z")).start).toBe("2026-12-21");
    expect(weekSpan(Date.parse("2026-12-28T00:00:00Z")).start).toBe("2026-12-28");
  });
});

describe("evaluate", () => {
  test("counts cap at the need; the arena quest takes Stunt or Royale", () => {
    const s = evaluate({ caves: 9, kart: 1, royale: 1 }, new Set());
    expect(s.quests.map((q) => [q.id, q.have, q.done])).toEqual([["caves", 2, true], ["kart", 1, false], ["arena", 1, true]]);
    expect(s.bonus.done).toBe(false);
    expect(evaluate({ caves: 2, kart: 2, stunt: 1 }, new Set()).bonus.done).toBe(true);
  });
});

describe("POST /api/quests/me", () => {
  test("shows progress and what's claimed", async () => {
    const { env } = fakeEnv({ caves: 1, kart: 2 });
    const d = await body(await post("/api/quests/me", env));
    expect(d.week).toBe("2026-W52");
    expect(d.quests.find((q: any) => q.id === "kart")).toMatchObject({ have: 2, done: true, claimed: false });
    expect(d.quests.find((q: any) => q.id === "caves")).toMatchObject({ have: 1, done: false });
    expect(d.bonus.done).toBe(false);
  });
  test("a bad proof is refused; no D1 is a 503", async () => {
    mockWho.mockResolvedValueOnce({ error: "sign in again", status: 401 });
    expect((await post("/api/quests/me", fakeEnv().env)).status).toBe(401);
    expect((await post("/api/quests/me", {} as any)).status).toBe(503);
  });
});

describe("POST /api/quests/claim", () => {
  test("pays each finished quest once, bonus on all three, into the caves ledger", async () => {
    const { env, ledger } = fakeEnv({ caves: 2, kart: 3 });
    const first = await body(await post("/api/quests/claim", env));
    expect(first.bananas).toBe(80);
    expect(ledger.get("cv-W1")).toBe(80);
    expect((await body(await post("/api/quests/claim", env))).bananas).toBe(0);
    expect(ledger.get("cv-W1")).toBe(80);
  });
  test("all three done pays 3 quests plus the bonus, and only once", async () => {
    const { env, ledger, claims } = fakeEnv({ caves: 2, kart: 2, stunt: 1 });
    expect((await body(await post("/api/quests/claim", env))).bananas).toBe(QUESTS.reduce((t, q) => t + q.bananas, 0) + BONUS_BANANAS);
    expect(claims.size).toBe(4);
    expect((await body(await post("/api/quests/claim", env))).bananas).toBe(0);
    expect(ledger.get("cv-W1")).toBe(220);
  });
  test("two claims racing in one week still pay once", async () => {
    const { env, ledger } = fakeEnv({ caves: 2 });
    const [a, b] = await Promise.all([post("/api/quests/claim", env), post("/api/quests/claim", env)]);
    const total = (await body(a)).bananas + (await body(b)).bananas;
    expect(total).toBe(40);
    expect(ledger.get("cv-W1")).toBe(40); // one atomic add in D1: no lost update
  });
  test("testers and the standalone dApp can't claim; nothing is marked", async () => {
    const { env, claims } = fakeEnv({ caves: 2 });
    mockWho.mockResolvedValueOnce({ tester: "t1", name: "T", n: 1 });
    expect((await body(await post("/api/quests/claim", env))).bananas).toBe(0);
    mockWho.mockResolvedValueOnce({ wallet: "W1", access: { full: false, royale: false } });
    expect((await body(await post("/api/quests/claim", env))).bananas).toBe(0);
    expect(claims.size).toBe(0);
  });
  test("nothing finished pays nothing", async () => {
    expect((await body(await post("/api/quests/claim", fakeEnv({ caves: 1 }).env))).bananas).toBe(0);
  });
});
