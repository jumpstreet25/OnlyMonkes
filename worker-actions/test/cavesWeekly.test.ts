import { webcrypto } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_env: unknown, token: string) => (token === "good" ? { wallet: "7tLrUKmkcBRVmwXtiRo8cTj6Mw2TGhFxyeNmKaU9mqZx", tier: "monke" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));
jest.mock("../src/referrals", () => ({ cleanName: (s: unknown) => String(s ?? "").slice(0, 16) }));
jest.mock("../src/shareCard", () => ({ monkeImageForNumber: (n: number) => (Number.isInteger(n) && n >= 1 && n <= 9999 ? "x" : null) }));

import { __test, handleCaves, CAVES_VERSION } from "../src/caves";
import { weeklyFor, meetsWeekly, nextStreak, weekMonday, dayBefore, WEEKLY, WEEKLY_BANANAS, CAVE_FACTS } from "../src/cavesWeekly";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) };
}
const run = (over: Record<string, unknown> = {}) => ({ proof: { kind: "holder", token: "good" }, v: CAVES_VERSION, cave: 1, timeMs: 150_000, n: 8982, name: "Jump", ...over });
const SAT = Date.UTC(2026, 11, 12, 15); // Sat 2026-12-12, in 2026-W50
const dayId = (ms: number) => Number(new Date(ms).toISOString().slice(0, 10).replace(/-/g, ""));

describe("weekly challenge table", () => {
  test("weeks start Monday UTC; W50 is the first entry and the list wraps", () => {
    expect(new Date(weekMonday("2026-W50")).toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(new Date(weekMonday("2027-W01")).toISOString()).toBe("2027-01-04T00:00:00.000Z");
    expect(weeklyFor("2026-W50")).toMatchObject({ cave: 1, kind: "speed", goal: 160_000, text: "Clear Lost Temple in under 2:40", ends: "2026-12-14T00:00:00.000Z" });
    expect(weeklyFor("2026-W51")).toMatchObject({ kind: "secrets", text: "Find all 6 secrets in Lost Temple and clear it" });
    const later = new Date(weekMonday("2026-W50") + WEEKLY.length * 7 * 86_400_000);
    const wk = `${later.getUTCFullYear()}-W${String(Math.ceil(((later.getTime() - weekMonday(`${later.getUTCFullYear()}-W01`)) / 86_400_000 + 1) / 7)).padStart(2, "0")}`;
    expect(weeklyFor(wk)).toMatchObject({ cave: 1, kind: "speed" });
    expect(weeklyFor("nope")).toBeNull();
  });
  test("every entry names a real cave and a reachable goal", () => {
    for (const c of WEEKLY) {
      const f = CAVE_FACTS[c.cave]; expect(f).toBeTruthy();
      if (c.kind === "secrets") expect(c.goal).toBe(f.secrets);
      if (c.kind === "hunter") expect(c.goal).toBeLessThanOrEqual(f.foes);
      if (c.kind === "speed") expect(c.goal).toBe(f.par * 1000);
    }
  });
  test("meetsWeekly checks the goal, the cave, and never a checkpoint run", () => {
    const speed = { cave: 1, kind: "speed" as const, goal: 160_000 };
    expect(meetsWeekly(speed, { cave: 1, timeMs: 150_000 })).toBe(true);
    expect(meetsWeekly(speed, { cave: 1, timeMs: 170_000 })).toBe(false);
    expect(meetsWeekly(speed, { cave: 2, timeMs: 100_000 })).toBe(false);
    expect(meetsWeekly(speed, { cave: 1, timeMs: 100_000, replay: "checkpoint" })).toBe(false);
    const sec = { cave: 1, kind: "secrets" as const, goal: 6 };
    expect(meetsWeekly(sec, { cave: 1, secrets: 6 })).toBe(true);
    expect(meetsWeekly(sec, { cave: 1, secrets: 5 })).toBe(false);
    expect(meetsWeekly(sec, { cave: 1, secrets: 99 })).toBe(false);
    expect(meetsWeekly({ cave: 2, kind: "hunter", goal: 53 }, { cave: 2, kills: 53 })).toBe(true);
    expect(meetsWeekly({ cave: 2, kind: "hunter", goal: 53 }, { cave: 2, kills: 40 })).toBe(false);
    const un = { cave: 1, kind: "untouched" as const, goal: 30 };
    expect(meetsWeekly(un, { cave: 1, replay: JSON.stringify({ f: 1, wk: { h: 20 } }) })).toBe(true);
    expect(meetsWeekly(un, { cave: 1, replay: JSON.stringify({ f: 1, wk: { h: 31 } }) })).toBe(false);
    expect(meetsWeekly(un, { cave: 1, replay: JSON.stringify({ f: 1 }) })).toBe(false);
    expect(meetsWeekly(un, { cave: 1 })).toBe(false);
  });
});

describe("daily streak", () => {
  test("next day adds one, a gap starts over, the same day changes nothing", () => {
    expect(dayBefore("2027-01-01")).toBe("2026-12-31");
    let r = nextStreak(null, "2026-12-10"); expect(r).toMatchObject({ s: { d: "2026-12-10", n: 1, best: 1 }, changed: true, bonus: 0 });
    r = nextStreak(r.s, "2026-12-11"); r = nextStreak(r.s, "2026-12-12"); expect(r).toMatchObject({ s: { n: 3, best: 3 }, bonus: 10 });
    expect(nextStreak(r.s, "2026-12-12")).toMatchObject({ changed: false, bonus: 0 });
    expect(nextStreak(r.s, "2026-12-11")).toMatchObject({ changed: false });
    expect(nextStreak(r.s, "2026-12-14")).toMatchObject({ s: { n: 1, best: 3 }, bonus: 0 });
    expect(nextStreak({ d: "2026-12-11", n: 6, best: 6 }, "2026-12-12").bonus).toBe(25);
    expect(nextStreak({ d: "2026-12-11", n: 59, best: 59 }, "2026-12-12").bonus).toBe(100);
  });
  test("daily clears build the streak and pay the day-3 bonus once", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" }, m = env.COMMUNITY_DATA.m;
    const days = [SAT - 2 * 86_400_000, SAT - 86_400_000, SAT];
    let r: any;
    for (const [i, t] of days.entries()) r = await (await __test.submit(env, run({ cave: dayId(t), timeMs: 60_000 }), t + i)).json();
    expect(r.streak).toEqual({ n: 3, best: 3, bonus: 10 });
    const earned = Number(m.get([...m.keys()].find((k: string) => k.startsWith("caves:earned:"))));
    const again = await (await __test.submit(env, run({ cave: dayId(SAT), timeMs: 50_000 }), SAT + 20_000)).json();
    expect(again.streak).toEqual({ n: 3, best: 3, bonus: 0 });
    expect(Number(m.get([...m.keys()].find((k: string) => k.startsWith("caves:earned:"))))).toBe(earned);
  });
});

describe("weekly challenge on a clear", () => {
  test("first completion pays once and counts; other caves get no weekly field", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" }, m = env.COMMUNITY_DATA.m;
    const miss = await (await __test.submit(env, run({ timeMs: 170_000 }), SAT)).json();
    expect(miss.weekly).toEqual({ week: "2026-W50", done: false });
    const hit = await (await __test.submit(env, run({ timeMs: 150_000 }), SAT + 20_000)).json();
    expect(hit.weekly).toEqual({ week: "2026-W50", done: true, first: true, bananas: WEEKLY_BANANAS });
    const again = await (await __test.submit(env, run({ timeMs: 140_000 }), SAT + 40_000)).json();
    expect(again.weekly).toMatchObject({ done: true, first: false, bananas: 0 });
    const other = await (await __test.submit(env, run({ cave: 2, timeMs: 200_000, kills: 50 }), SAT + 60_000)).json();
    expect(other.weekly).toBeUndefined();
    const res = await handleCaves(new Request("https://x/api/caves/weekly"), env, "/api/caves/weekly");
    expect(m.get("caves:wkc:2026-W50:n")).toBe("1");
    expect((await res.json()).bananas).toBe(WEEKLY_BANANAS);
  });
});
