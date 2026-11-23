import { webcrypto } from "crypto";
import { createHash } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_env: unknown, token: string) => (token === "good" ? { wallet: HOLDER, tier: "monke" } : token === "other" ? { wallet: OTHER, tier: "monke" } : token === "genesis" ? { wallet: OTHER, tier: "genesis" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));
jest.mock("../src/referrals", () => ({ cleanName: (s: unknown) => String(s ?? "").replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 16) }));
jest.mock("../src/shareCard", () => ({ monkeImageForNumber: (n: number) => (Number.isInteger(n) && n >= 1 && n <= 9999 ? "x" : null) }));

import { __test, cupProblem, cupWeek, dayId, handleRacer, runProblem, RACER_VERSION, DAILY_BANANAS, CUP_PRIZES } from "../src/racer";
import { publicLimitName } from "../src/publicLimits";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

const HOLDER = "7tLrUKmkcBRVmwXtiRo8cTj6Mw2TGhFxyeNmKaU9mqZx";
const OTHER = "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
}
const T = Date.UTC(2026, 10, 25, 15);
const run = (over: Record<string, unknown> = {}) => {
  const ms = (over.ms as number) ?? 90_000;
  return { proof: { kind: "holder", token: "good" }, v: RACER_VERSION, course: "2026-11-25", ms, laps: [ms / 3, ms / 3, ms - 2 * (ms / 3)], n: 8982, pay: true, ...over };
};
const leg = (course: string, ms = 90_000) => ({ course, ms, laps: [ms / 3, ms / 3, ms - 2 * (ms / 3)] });
const cup = (over: Record<string, unknown> = {}) => ({ proof: { kind: "holder", token: "good" }, v: RACER_VERSION, week: "2026-W48", legs: [1, 2, 3].map((k) => leg(`2026-W48-${k}`)), n: 8982, pay: true, ...over });
const on = () => ({ COMMUNITY_DATA: kv(), RACER_BOARD: "on" }) as any;
const body = async (r: Response) => r.json() as Promise<any>;

describe("runProblem", () => {
  test("refuses impossible or wrong-day races", () => {
    expect(runProblem(run(), T)).toBeNull();
    expect(runProblem(run({ v: 0 }), T)).toBe("old game version");
    expect(runProblem(run({ course: "demo" }), T)).toBe("only the daily track counts");
    expect(runProblem(run({ course: "2026-11-23" }), T)).toBe("not today's track");
    // before the First Snow hold ends everyone races 2026-11-15 (2026-11-14 was still live somewhere)
    expect(runProblem(run({ course: "2026-11-15" }), Date.UTC(2026, 10, 14, 23))).toBeNull();
    // Mon Nov 16 10:00 UTC: NY/Tokyo race the 16th, Hawaii still the 15th; by 14:00 UTC Kiribati (UTC+14) is on the 17th
    expect(runProblem(run({ course: "2026-11-15" }), Date.UTC(2026, 10, 16, 10))).toBeNull();
    expect(runProblem(run({ course: "2026-11-17" }), Date.UTC(2026, 10, 16, 14))).toBeNull();
    expect(runProblem(run({ course: "2026-11-18" }), Date.UTC(2026, 10, 16, 10))).toBe("not today's track");
    expect(runProblem(run({ course: "2026-11-14" }), Date.UTC(2026, 10, 17, 10))).toBe("not today's track");
    expect(runProblem(run({ ms: 27_000 }), T)).toBe("faster than possible");
    expect(runProblem(run({ laps: [30_000, 30_000] }), T)).toBe("bad laps");
    expect(runProblem(run({ laps: [30_000, 30_000, 31_000] }), T)).toBe("laps don't add up");
  });
  test("default board day: New York date turning at 3am, held on 2026-11-15 until Monday 3am", () => {
    expect(dayId(Date.UTC(2026, 10, 14, 23))).toBe("2026-11-15");
    expect(dayId(Date.UTC(2026, 10, 16, 7, 59))).toBe("2026-11-15");
    expect(dayId(Date.UTC(2026, 10, 16, 8, 1))).toBe("2026-11-16");
    expect(dayId(Date.UTC(2027, 6, 4, 6, 59))).toBe("2027-07-03");
    expect(dayId(Date.UTC(2027, 6, 4, 7, 1))).toBe("2027-07-04");
  });
  test("the hilly figure-8 (2026-11-21) launched the evening of Nov 20", () => {
    expect(dayId(Date.UTC(2026, 10, 21, 2))).toBe("2026-11-21"); // Nov 20, 9pm New York
    expect(dayId(Date.UTC(2026, 10, 20, 9))).toBe("2026-11-21");
    expect(dayId(Date.UTC(2026, 10, 19, 9))).toBe("2026-11-19");
    expect(runProblem(run({ course: "2026-11-21" }), Date.UTC(2026, 10, 21, 2))).toBeNull();
    expect(runProblem(run({ course: "2026-11-20" }), Date.UTC(2026, 10, 21, 2))).toBe("not today's track");
  });
  test("cup week = racer-sim cupWeek (ISO)", () => {
    expect(cupWeek("2026-11-23")).toBe("2026-W48");
    expect(cupWeek("2026-11-29")).toBe("2026-W48");
    expect(cupWeek("2027-01-01")).toBe("2026-W53");
    expect(cupWeek("2027-01-04")).toBe("2027-W01");
  });
  test("cup runs", () => {
    expect(cupProblem(cup(), T)).toBeNull();
    expect(cupProblem(cup({ week: "2026-W47" }), T)).toBe("not this week's cup");
    expect(cupProblem(cup({ legs: cup().legs.slice(0, 2) }), T)).toBe("bad legs");
    const swapped = cup().legs; [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(cupProblem(cup({ legs: swapped }), T)).toBe("wrong cup track");
    expect(cupProblem(cup({ legs: cup().legs.map((l: any, i: number) => (i === 2 ? leg("2026-W48-3", 27_000) : l)) }), T)).toBe("faster than possible");
  });
});

describe("submit", () => {
  test("off: nobody; testers: only listed wallets", async () => {
    expect((await __test.submit({ COMMUNITY_DATA: kv() } as any, run(), T)).status).toBe(404);
    const env: any = { COMMUNITY_DATA: kv(), RACER_BOARD: "testers", RACER_TESTERS: sha(HOLDER) };
    expect((await __test.submit(env, run(), T)).status).toBe(200);
    expect((await __test.submit(env, run({ proof: { kind: "holder", token: "other" } }), T)).status).toBe(404);
  });
  test("no proof, bad proof", async () => {
    expect((await __test.submit(on(), run({ proof: undefined }), T)).status).toBe(401);
    expect((await __test.submit(on(), run({ proof: { kind: "holder", token: "bad" } }), T)).status).toBe(401);
    // a Genesis Token alone never reaches the board
    expect((await __test.submit(on(), run({ proof: { kind: "holder", token: "genesis" } }), T)).status).toBe(403);
    expect((await __test.submitCup(on(), cup({ proof: { kind: "holder", token: "genesis" } }), T)).status).toBe(403);
  });
  test("bananas once per day when asked; best, rank", async () => {
    const env = on();
    let r = await body(await __test.submit(env, run({ pay: false }), T));
    expect(r).toMatchObject({ paid: 0, rank: 1 });
    r = await body(await __test.submit(env, run({ ms: 80_000 }), T + 11_000));
    expect(r).toMatchObject({ paid: DAILY_BANANAS, best: 80_000, improved: true, rank: 1 });
    r = await body(await __test.submit(env, run({ ms: 95_000 }), T + 22_000));
    expect(r).toMatchObject({ paid: 0, best: 80_000, improved: false });
    expect((await __test.submit(env, run(), T + 25_000)).status).toBe(429);
    // a faster holder takes #1
    r = await body(await __test.submit(env, run({ proof: { kind: "holder", token: "other" }, ms: 75_000, n: 1 }), T + 40_000));
    expect(r).toMatchObject({ rank: 1, paid: DAILY_BANANAS });
    expect(r.top.map((x: any) => x.t)).toEqual([75_000, 80_000]);
    expect(JSON.stringify(r)).not.toContain(HOLDER);
    // the board is kept per game version; bananas are not
    expect([...env.COMMUNITY_DATA.m.keys()].filter((k: string) => k.startsWith("racer:top:"))).toEqual([`racer:top:v${RACER_VERSION}:2026-11-25`]);
    expect([...env.COMMUNITY_DATA.m.keys()].some((k: string) => /^racer:paid:2026-11-25:/.test(k))).toBe(true);
    expect([...env.COMMUNITY_DATA.m.keys()].some((k: string) => k.startsWith("racer:ghost"))).toBe(false);
  });
  test("board hidden until on", async () => {
    const req = new Request("https://x/api/racer/board?day=2026-11-25");
    expect((await handleRacer(req, { COMMUNITY_DATA: kv(), RACER_BOARD: "testers" } as any, "/api/racer/board")).status).toBe(404);
    expect((await handleRacer(req, on(), "/api/racer/board")).status).toBe(200);
  });
  test("cup route is rate limited", () => expect(publicLimitName("/api/racer/cup")).toBe("racercup"));
});

describe("weekly cup", () => {
  test("combined time, best per holder, board", async () => {
    const env = on();
    let r = await body(await __test.submitCup(env, cup(), T));
    expect(r).toMatchObject({ ok: true, week: "2026-W48", best: 270_000, improved: true, rank: 1, prize: null });
    r = await body(await __test.submitCup(env, cup(), T + 11_000));
    expect(r).toMatchObject({ best: 270_000, improved: false });
    r = await body(await __test.submitCup(env, cup({ proof: { kind: "holder", token: "other" }, legs: [1, 2, 3].map((k) => leg(`2026-W48-${k}`, 80_000)), n: 1 }), T + 22_000));
    expect(r).toMatchObject({ rank: 1, best: 240_000 });
    const b = await body(await handleRacer(new Request("https://x/api/racer/cup?week=2026-W48"), env, "/api/racer/cup"));
    expect(b.top.map((x: any) => x.t)).toEqual([240_000, 270_000]);
    expect(JSON.stringify(b)).not.toContain(HOLDER);
    expect((await __test.submitCup(env, cup({ proof: undefined }), T + 40_000)).status).toBe(401);
  });
  test("top 3 of a finished week are paid once, on their next phone race", async () => {
    const env = on();
    await __test.submitCup(env, cup({ proof: { kind: "holder", token: "other" }, legs: [1, 2, 3].map((k) => leg(`2026-W48-${k}`, 80_000)) }), T);
    await __test.submitCup(env, cup(), T + 11_000);
    const next = Date.UTC(2026, 11, 3, 15); // Thu of W49
    let r = await body(await __test.submit(env, run({ course: "2026-12-03", pay: false }), next));
    expect(r.prize).toBeNull(); // the web never collects
    r = await body(await __test.submit(env, run({ course: "2026-12-03" }), next + 11_000));
    expect(r.prize).toEqual({ week: "2026-W48", rank: 2, bananas: CUP_PRIZES[1] });
    r = await body(await __test.submit(env, run({ course: "2026-12-03", ms: 85_000 }), next + 22_000));
    expect(r.prize).toBeNull();
    // still inside the week: no prize yet
    expect((await body(await __test.submit(on(), run(), T))).prize).toBeNull();
  });
});
