import { dailyDayOf, DAILY_CAVE_BANANAS } from "../src/caves";
import { webcrypto } from "crypto";
import { createHash } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_env: unknown, token: string) => (token === "good" ? { wallet: HOLDER, tier: "monke" } : token === "other" ? { wallet: OTHER, tier: "monke" } : token === "genesis" ? { wallet: OTHER, tier: "genesis" } : null)),
}));
jest.mock("../src/cavesAuth", () => ({
  cavesPlayerFromToken: jest.fn(async (_env: unknown, token: string) => (token === "dapp-free" ? { wallet: OTHER, tier: "free" } : token === "dapp-monke" ? { wallet: HOLDER, tier: "monke" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));
jest.mock("../src/referrals", () => ({ cleanName: (s: unknown) => String(s ?? "").replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 16) }));
jest.mock("../src/shareCard", () => ({ monkeImageForNumber: (n: number) => (Number.isInteger(n) && n >= 1 && n <= 9999 ? "x" : null) }));

import { __test, board, handleCaves, isoWeek, runProblem, replayFor, ALL_TIME, CAVES_VERSION, REPLAY_MAX_CHARS } from "../src/caves";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

const HOLDER = "7tLrUKmkcBRVmwXtiRo8cTj6Mw2TGhFxyeNmKaU9mqZx";
const OTHER = "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

function kv() {
  const m = new Map<string, string>();
  return {
    m,
    get: async (k: string) => m.get(k) ?? null,
    put: async (k: string, v: string) => { m.set(k, v); },
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  };
}
const run = (over: Record<string, unknown> = {}) => ({ proof: { kind: "holder", token: "good" }, v: CAVES_VERSION, cave: 1, timeMs: 60_000, n: 8982, name: "Jump.skr", ...over });
const T = Date.UTC(2026, 10, 7, 15);

describe("runProblem", () => {
  test("refuses impossible runs", () => {
    expect(runProblem(run())).toBeNull();
    expect(runProblem(run({ v: 0 }))).toBe("old game version");
    expect(runProblem(run({ cave: 11 }))).toBe("unknown cave");
    expect(runProblem(run({ timeMs: 2_000 }))).toBe("faster than possible");
    expect(runProblem(run({ timeMs: 39_000 }))).toBe("faster than possible");
    expect(runProblem(run({ timeMs: NaN }))).toBe("bad time");
    expect(runProblem(run({ kills: -1 }))).toBe("bad kills");
    expect(runProblem(run({ kills: 201 }))).toBe("bad kills");
  });
  test("v3 rebuilt cave 2: new floor, old v2 runs only for cave 1", () => {
    expect(runProblem(run({ cave: 2, timeMs: 51_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 2, timeMs: 90_000, kills: 66 }))).toBeNull();
    expect(runProblem(run({ v: 2, cave: 2, timeMs: 90_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 2, cave: 1 }))).toBe("old game version"); // v16: fresh boards, no older run counts
    expect(runProblem(run({ v: 2, cave: 3, timeMs: 30_000 }))).toBe("old game version");
  });
  test("v4 adds Data Center as cave 3; v3 runs only for caves 1 and 2", () => {
    expect(runProblem(run({ cave: 3, timeMs: 47_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 3, timeMs: 200_000, kills: 90 }))).toBeNull();
    expect(runProblem(run({ v: 3, cave: 1 }))).toBe("old game version"); // v16: fresh boards
    expect(runProblem(run({ v: 3, cave: 2, timeMs: 90_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 3, cave: 3, timeMs: 30_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 3, cave: 4, timeMs: 30_000 }))).toBe("old game version");
  });
  test("v5 adds Walled Garden as cave 4; Big Tech HQ is cave 5; v4 runs only for caves 1–3", () => {
    expect(runProblem(run({ cave: 4, timeMs: 91_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 4, timeMs: 300_000, kills: 77 }))).toBeNull();
    expect(runProblem(run({ cave: 10, timeMs: 79_000 }))).toBe("faster than possible"); // Big Tech HQ, cave 10 since v11
    expect(runProblem(run({ cave: 10, timeMs: 330_000, kills: 75 }))).toBeNull();
    expect(runProblem(run({ v: 5, cave: 4, timeMs: 300_000 }))).toBe("old game version"); // v16: fresh boards
    expect(runProblem(run({ v: 5, cave: 5, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 4, cave: 3, timeMs: 200_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 4, cave: 4, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 6, cave: 5, timeMs: 300_000 }))).toBe("old game version"); // v9 changed caves 2–5
    expect(runProblem(run({ v: 7, cave: 1, timeMs: 300_000 }))).toBe("old game version"); // v8 changed cave 1
    expect(runProblem(run({ v: 7, cave: 2, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 8, cave: 1, timeMs: 300_000 }))).toBe("old game version"); // v10 changed every cave
    expect(runProblem(run({ v: 9, cave: 2, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 8, cave: 3, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 6, cave: 1, timeMs: 300_000 }))).toBe("old game version");
  });
  test("v11 adds caves 5–9 and moves Big Tech HQ to 10; v10 runs count for caves 1–4 only", () => {
    expect(runProblem(run({ cave: 5, timeMs: 61_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 5, timeMs: 200_000, kills: 77 }))).toBeNull();
    expect(runProblem(run({ cave: 7, timeMs: 53_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 9, timeMs: 300_000, kills: 102 }))).toBeNull();
    expect(runProblem(run({ v: 10, cave: 5, timeMs: 300_000 }))).toBe("old game version"); // that was Big Tech HQ
    expect(runProblem(run({ v: 10, cave: 10, timeMs: 300_000 }))).toBe("old game version");
  });
  test("v12 rebuilds caves 1–2; v11 runs count for caves 3–10 only, v10 for none", () => {
    expect(runProblem(run({ cave: 1, timeMs: 43_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 2, timeMs: 51_000 }))).toBe("faster than possible");
    expect(runProblem(run({ cave: 2, timeMs: 200_000, kills: 59 }))).toBeNull();
    expect(runProblem(run({ v: 11, cave: 1 }))).toBe("old game version");
    expect(runProblem(run({ v: 11, cave: 2, timeMs: 200_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 11, cave: 3, timeMs: 300_000 }))).toBe("old game version"); // v16: fresh boards
    expect(runProblem(run({ v: 11, cave: 10, timeMs: 300_000 }))).toBe("old game version");
    expect(runProblem(run({ v: 10, cave: 1 }))).toBe("old game version");
    expect(runProblem(run({ v: 10, cave: 4, timeMs: 300_000 }))).toBe("old game version");
  });
  test("v16 power-ups start fresh boards: no older run counts, any cave", () => {
    for (const v of [12, 13, 14, 15]) for (const cave of [1, 2, 5, 10]) expect(runProblem(run({ v, cave, timeMs: 300_000, kills: 20 }))).toBe("old game version");
    for (const cave of [1, 2, 5, 10]) expect(runProblem(run({ cave, timeMs: 300_000, kills: 20 }))).toBeNull();
  });
  test("v16 starts every cave on a fresh board; the old times stay stored, unshown", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" }; const m = env.COMMUNITY_DATA.m;
    for (const slot of ["c1", "c2v3", "c1v12", "c3v4", "c4v5", "c5v11", "c5v6", "c7"]) m.set(`caves:top:${ALL_TIME}:${slot}`, JSON.stringify([{ id: "old", t: 400_000, n: 1, name: "old edition", at: 1 }]));
    const b = await board(env);
    for (let cave = 1; cave <= 10; cave++) expect(b[cave]).toEqual([]);
    expect(m.get(`caves:top:${ALL_TIME}:c1v12`)).toContain("old edition");
    expect(await (await __test.submit(env, run({ cave: 10, timeMs: 160_000 }), T)).json()).toMatchObject({ improved: true, rank: 1 });
    expect(m.has(`caves:top:${ALL_TIME}:c10v16`)).toBe(true);
  });
});

describe("isoWeek", () => {
  test("ISO weeks", () => {
    expect(isoWeek(Date.UTC(2026, 10, 7))).toBe("2026-W45");
    expect(isoWeek(Date.UTC(2027, 0, 1))).toBe("2026-W53");
    expect(isoWeek(Date.UTC(2026, 0, 1))).toBe("2026-W01");
  });
});

describe("submit", () => {
  test("off: nobody can post", async () => {
    const env: any = { COMMUNITY_DATA: kv() };
    expect((await __test.submit(env, run(), T)).status).toBe(404);
  });
  test("testers: only listed wallets", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "testers", CAVES_TESTERS: sha(HOLDER) };
    expect((await __test.submit(env, run(), T)).status).toBe(200);
    expect((await __test.submit(env, run({ proof: { kind: "holder", token: "other" } }), T)).status).toBe(404);
  });
  test("needs a proof", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    expect((await __test.submit(env, run({ proof: null }), T)).status).toBe(401);
    expect((await __test.submit(env, run({ proof: { kind: "holder", token: "bad" } }), T)).status).toBe(401);
    expect((await __test.submit(env, run({ proof: { kind: "holder", token: "genesis" } }), T)).status).toBe(403); // Saga Monke holders only
  });
  test("dApp players: caves 1-5 free, 6+ need the unlock or a monke", async () => {
    const dkv = kv();
    const env: any = { COMMUNITY_DATA: kv(), DEVICE_INTEGRITY: dkv, CAVES_BOARD: "on" };
    const free = (over: Record<string, unknown>) => run({ proof: { kind: "caves", token: "dapp-free" }, ...over });
    expect((await __test.submit(env, free({ cave: 5, timeMs: 70_000 }), T)).status).toBe(200);
    const locked = await __test.submit(env, free({ cave: 6, timeMs: 90_000 }), T + 20_000);
    expect(locked.status).toBe(403);
    expect(await locked.json()).toMatchObject({ locked: "full" });
    // bought the full game
    dkv.m.set("caves:ent:" + createHash("sha256").update("om-caves-ent:" + OTHER).digest("hex"), JSON.stringify({ v: 1, items: { unlock_full: { at: 1, sig: "s", currency: "sol", amount: 1, mint: "pending" } } }));
    expect((await __test.submit(env, free({ cave: 6, timeMs: 90_000 }), T + 40_000)).status).toBe(200);
    // a holder in the dApp has the full game without buying
    expect((await __test.submit(env, run({ proof: { kind: "caves", token: "dapp-monke" }, cave: 7, timeMs: 80_000 }), T)).status).toBe(200);
    expect((await __test.submit(env, run({ proof: { kind: "caves", token: "nope" } }), T)).status).toBe(401);
    // clips: claimed level must be owned (the dApp player above owns none)
    expect((await __test.submit(env, free({ cave: 1, timeMs: 60_000, clip: 1 }), T + 60_000)).status).toBe(403);
    expect((await __test.submit(env, run({ cave: 1, timeMs: 60_000, clip: 1 }), T + 60_000)).status).toBe(403); // a phone/web holder has no clips
    expect((await __test.submit(env, free({ cave: 1, timeMs: 60_000, clip: 9 }), T + 60_000)).status).toBe(400);
    dkv.m.set("caves:ent:" + createHash("sha256").update("om-caves-ent:" + OTHER).digest("hex"), JSON.stringify({ v: 1, items: { unlock_full: { at: 1, sig: "s", currency: "sol", amount: 1, mint: "pending" }, clip_2: { at: 1, sig: "s", currency: "sol", amount: 1, mint: "pending" } } }));
    expect((await __test.submit(env, free({ cave: 1, timeMs: 59_000, clip: 2 }), T + 80_000)).status).toBe(200);
    expect((await __test.submit(env, free({ cave: 1, timeMs: 58_000, clip: 3 }), T + 100_000)).status).toBe(403);
  });
  test("keeps the best time, rate-limits, ranks the board", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    expect(await (await __test.submit(env, run(), T)).json()).toMatchObject({ improved: true, best: 60_000, rank: 1 });
    expect((await __test.submit(env, run({ timeMs: 50_000 }), T + 1_000)).status).toBe(429);
    expect(await (await __test.submit(env, run({ timeMs: 70_000 }), T + 20_000)).json()).toMatchObject({ improved: false, best: 60_000 });
    expect(await (await __test.submit(env, run({ timeMs: 50_000 }), T + 40_000)).json()).toMatchObject({ improved: true, best: 50_000, rank: 1 });
    const other = await (await __test.submit(env, run({ proof: { kind: "holder", token: "other" }, timeMs: 55_000, n: 99999, name: "<b>x</b>" }), T)).json();
    expect(other).toMatchObject({ rank: 2, top: [{ name: "Monke #8982", n: 8982, t: 50_000 }, { name: "Player 158d", n: null, t: 55_000 }] });
    // Typed names are never stored or shown (dApp Store UGC rule); a row stored before that with a typed name and no monke shows the plain fallback.
    expect(JSON.stringify([...env.COMMUNITY_DATA.m.values()])).not.toMatch(/Jump\.skr|<b>|bxb/);
    env.COMMUNITY_DATA.m.set(`caves:top:${ALL_TIME}:c4v16`, JSON.stringify([{ id: "old", t: 90_000, n: null, name: "BadWord", at: 1 }]));
    expect((await board(env))[4]).toEqual([{ name: "A Saga Monke holder", n: null, t: 90_000 }]);
    const b = await board(env);
    expect(b[1]).toEqual([{ name: "Monke #8982", n: 8982, t: 50_000 }, { name: "Player 158d", n: null, t: 55_000 }]);
    expect(b[2]).toEqual([]);
    expect([...env.COMMUNITY_DATA.m.keys()].join()).not.toContain(HOLDER);
    expect(JSON.stringify(other)).not.toContain('"id"');
  });
  test("rebuilt cave 2 starts a fresh board: old-map times don't show", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const week = isoWeek(T);
    env.COMMUNITY_DATA.m.set(`caves:top:${week}:c2`, JSON.stringify([{ id: "old", t: 14_000, n: 1, name: "old map", at: T }]));
    expect(await (await __test.submit(env, run({ cave: 2, timeMs: 95_000 }), T)).json()).toMatchObject({ improved: true, rank: 1 });
    expect((await board(env))[2]).toEqual([{ name: "Monke #8982", n: 8982, t: 95_000 }]);
  });
});

describe("all-time board (2026-11-30)", () => {
  test("first touch folds in the stored weekly boards: each holder's best, replay copied", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const now = T + 10 * 86_400_000;
    const clock = jest.spyOn(Date, "now").mockReturnValue(now); // board() seeds from the real clock's last 6 weeks
    try {
    const thisWk = isoWeek(now), lastWk = isoWeek(now - 7 * 86_400_000);
    const m = env.COMMUNITY_DATA.m;
    m.set(`caves:top:${lastWk}:c1v16`, JSON.stringify([{ id: "a", t: 40_000, n: 1, name: "fast", at: 1, rp: true }, { id: "b", t: 70_000, n: 2, name: "slow", at: 2 }]));
    m.set(`caves:top:${thisWk}:c1v16`, JSON.stringify([{ id: "b", t: 65_000, n: 2, name: "slow", at: 3 }, { id: "a", t: 45_000, n: 1, name: "fast", at: 4 }]));
    m.set(`caves:rp:${lastWk}:c1v16:a`, "REPLAY-A");
    expect((await board(env))[1]).toEqual([{ name: "Monke #1", n: 1, t: 40_000, rp: true }, { name: "Monke #2", n: 2, t: 65_000 }]);
    expect(m.get(`caves:rp:${ALL_TIME}:c1v16:a`)).toBe("REPLAY-A");
    // a seeded holder's slower run doesn't overwrite their all-time best
    m.set(`caves:top:${lastWk}:c1v16`, JSON.stringify([])); // seeding runs once
    expect((await board(env))[1][0].t).toBe(40_000);
    } finally { clock.mockRestore(); }
  });
  test("a slower run than your seeded best is not an improvement", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const first = await (await __test.submit(env, run({ timeMs: 50_000 }), T)).json();
    expect(first).toMatchObject({ improved: true, best: 50_000 });
    env.COMMUNITY_DATA.m.delete(`caves:wk:${ALL_TIME}:c1v16:${(first.top as unknown[]).length ? [...env.COMMUNITY_DATA.m.keys()].find((k: string) => k.startsWith(`caves:wk:${ALL_TIME}:c1v16:`))!.split(":").pop() : ""}`);
    expect(await (await __test.submit(env, run({ timeMs: 70_000 }), T + 20_000)).json()).toMatchObject({ improved: false, best: 50_000 });
  });
  test("a run in a later week still counts against the same all-time board", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    await __test.submit(env, run({ timeMs: 50_000 }), T);
    expect(await (await __test.submit(env, run({ timeMs: 60_000 }), T + 30 * 86_400_000)).json()).toMatchObject({ improved: false, best: 50_000, week: ALL_TIME });
  });
});

describe("Daily Cave (2026-12-05)", () => {
  const today = new Date(T).toISOString().slice(0, 10), id = Number(today.replace(/-/g, ""));
  test("the date as a cave id, only near today", () => {
    expect(dailyDayOf(id, T)).toBe(today);
    expect(dailyDayOf(20260230, T)).toBeNull();
    expect(dailyDayOf(id - 100, T)).toBeNull(); // a month off
    expect(dailyDayOf(5, T)).toBeNull();
  });
  test("own board, pays once a day, never touches campaign progress", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const a = await (await __test.submit(env, run({ cave: id, timeMs: 80_000 }), T)).json();
    expect(a).toMatchObject({ ok: true, daily: today, improved: true, rank: 1, bananas: DAILY_CAVE_BANANAS, max: 0 });
    const b = await (await __test.submit(env, run({ cave: id, timeMs: 70_000 }), T + 20_000)).json();
    expect(b).toMatchObject({ improved: true, best: 70_000, bananas: 0 });
    expect(env.COMMUNITY_DATA.m.has(`caves:prog:${"x"}`)).toBe(false);
    expect([...env.COMMUNITY_DATA.m.keys()].some((k: string) => k.startsWith("caves:prog:"))).toBe(false);
    const res = await handleCaves(new Request(`https://x/api/caves/daily?day=${today}`), env, "/api/caves/daily");
    expect((await res.json()).top).toEqual([{ name: "Monke #8982", n: 8982, t: 70_000 }]);
    expect((await __test.submit(env, run({ cave: id, timeMs: 5_000 }), T + 40_000)).status).toBe(400);
  });
});

describe("checkpoint runs (v15, 2026-12-05)", () => {
  test("unlock the next cave and pay, but never post a board time or store a replay", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const r = await (await __test.submit(env, run({ timeMs: 70_000, replay: "checkpoint" }), T)).json();
    expect(r).toMatchObject({ ok: true, improved: false, rank: null, max: 1 });
    expect(r.top).toEqual([]);
    expect([...env.COMMUNITY_DATA.m.keys()].some((k: string) => k.startsWith("caves:rp:"))).toBe(false);
    expect(await (await __test.submit(env, run({ timeMs: 90_000 }), T + 20_000)).json()).toMatchObject({ improved: true, rank: 1, best: 90_000 });
  });
  test("a holder passing another leaves a beaten event (hashed ids only); testers never do", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const m = env.COMMUNITY_DATA.m;
    m.set(`caves:top:${ALL_TIME}:c7v16`, JSON.stringify([{ id: "other", t: 200_000, n: 7, name: "slow", at: 1 }]));
    await __test.submit(env, run({ cave: 7, timeMs: 150_000 }), T);
    const ev = JSON.parse(m.get("games:beaten:v1"));
    expect(ev).toEqual([expect.objectContaining({ game: "caves", where: "7", id: "other", by: "Monke #8982", n: 8982, rank: 2 })]);
  });
});

describe("v11: Big Tech HQ moves to cave 10 (2026-12-02)", () => {
  test("progress saved in the 5-cave layout: a 5 (Big Tech HQ) comes over as 4", async () => {
    const proof = { kind: "holder", token: "good" };
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const id = (await (await __test.submit(env, run({ cave: 1 }), T)).json(), [...env.COMMUNITY_DATA.m.keys()].find((k: string) => k.startsWith("caves:prog:"))!);
    env.COMMUNITY_DATA.m.set(id, JSON.stringify({ max: 5 }));
    expect(await (await __test.progress(env, { proof }, T)).json()).toMatchObject({ max: 4 });
    expect(await (await __test.submit(env, run({ cave: 2, timeMs: 90_000 }), T + 20_000)).json()).toMatchObject({ max: 4 });
    expect(JSON.parse(env.COMMUNITY_DATA.m.get(id))).toEqual({ max: 4, l: 2 });
    expect(await (await __test.submit(env, run({ cave: 6, timeMs: 200_000 }), T + 40_000)).json()).toMatchObject({ max: 6 });
    expect(await (await __test.progress(env, { proof }, T + 41_000)).json()).toMatchObject({ max: 6 });
    env.COMMUNITY_DATA.m.set(id, JSON.stringify({ max: 3 }));
    expect(await (await __test.progress(env, { proof }, T + 42_000)).json()).toMatchObject({ max: 3 });
  });
});

describe("campaign: progress + bananas", () => {
  const proof = { kind: "holder", token: "good" };
  test("a clear saves progress, pays once per cave per day, 100 a day, and the phone collects once", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    expect(await (await __test.progress(env, { proof }, T)).json()).toEqual({ max: 0, today: 0, cap: 100, hard: [] });
    // A cave 3 clear (only reachable through 1 and 2 before progress was saved) unlocks up to 3.
    expect(await (await __test.submit(env, run({ cave: 3, timeMs: 200_000 }), T)).json()).toMatchObject({ max: 3, bananas: 45, today: 45 });
    expect(await (await __test.submit(env, run({ cave: 3, timeMs: 190_000 }), T + 20_000)).json()).toMatchObject({ max: 3, bananas: 0, today: 45 });
    expect(await (await __test.submit(env, run({ cave: 1 }), T + 40_000)).json()).toMatchObject({ max: 3, bananas: 25, today: 70 });
    expect(await (await __test.submit(env, run({ cave: 2, timeMs: 90_000 }), T + 60_000)).json()).toMatchObject({ bananas: 30, today: 100 });
    expect(await (await __test.progress(env, { proof }, T + 61_000)).json()).toEqual({ max: 3, today: 100, cap: 100, hard: [] });
    expect(await (await __test.collect(env, { proof }, T + 70_000)).json()).toEqual({ bananas: 100 });
    expect(await (await __test.collect(env, { proof }, T + 90_000)).json()).toEqual({ bananas: 0 });
    // Next UTC day pays again.
    const next = T + 86_400_000;
    expect(await (await __test.submit(env, run({ cave: 1 }), next)).json()).toMatchObject({ bananas: 25, today: 25 });
    expect(await (await __test.collect(env, { proof }, next + 20_000)).json()).toEqual({ bananas: 25 });
  });
  test("progress and collect need a proof", async () => {
    const env: any = { COMMUNITY_DATA: kv() };
    expect((await __test.progress(env, {}, T)).status).toBe(401);
    expect((await __test.collect(env, { proof: { kind: "holder", token: "bad" } }, T)).status).toBe(401);
  });
});

describe("GET /api/caves/board", () => {
  const get = (env: any) => handleCaves(new Request("https://x/api/caves/board"), env, "/api/caves/board");
  test("hidden while off or testers-only, public when on", async () => {
    expect((await get({ COMMUNITY_DATA: kv() })).status).toBe(404);
    expect((await get({ COMMUNITY_DATA: kv(), CAVES_BOARD: "testers" })).status).toBe(404);
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    await __test.submit(env, run(), Date.now());
    const res = await get(env);
    expect(res.status).toBe(200);
    expect((await res.json()).caves[1]).toEqual([{ name: "Monke #8982", n: 8982, t: 60_000 }]);
  });
});

describe("replays (2026-11-23)", () => {
  const rp = (over: Record<string, unknown> = {}) => JSON.stringify({ f: 1, v: CAVES_VERSION, cave: 1, n: 8982, carry: null, ms: 60_000, ticks: 3_700, data: "AQACAA==", sums: "", ...over });
  test("replayFor keeps only a replay that matches the run", () => {
    expect(replayFor(run({ replay: rp() }))).toBe(rp());
    expect(replayFor(run())).toBeNull();
    expect(replayFor(run({ replay: rp({ ms: 59_000 }) }))).toBeNull(); // other time
    expect(replayFor(run({ replay: rp({ cave: 2 }) }))).toBeNull();
    expect(replayFor(run({ replay: rp({ v: 0 }) }))).toBeNull();
    expect(replayFor(run({ replay: rp({ ticks: 3_000 }) }))).toBeNull(); // 50 s of ticks can't hold a 60 s run
    expect(replayFor(run({ replay: rp({ data: "<script>" }) }))).toBeNull();
    expect(replayFor(run({ replay: "not json" }))).toBeNull();
    expect(replayFor(run({ replay: "x".repeat(REPLAY_MAX_CHARS + 1) }))).toBeNull();
  });
  test("the holder's best keeps its replay; the board marks it; GET serves it", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const out = await (await __test.submit(env, run({ replay: rp() }), T)).json();
    expect(out.top[0]).toMatchObject({ t: 60_000, rp: true });
    const week = "all";
    const get = (q: string) => handleCaves(new Request(`https://onlymonkes.app/api/caves/replay?${q}`), env, "/api/caves/replay");
    const res = await get(`week=${week}&cave=1&rank=1`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(rp());
    expect((await get(`week=${week}&cave=1&rank=2`)).status).toBe(404);
    expect((await get(`week=bad&cave=1&rank=1`)).status).toBe(400);
    expect((await get(`week=${week}&cave=11&rank=1`)).status).toBe(400);
    // a slower run doesn't replace the best's replay
    await __test.submit(env, run({ timeMs: 70_000, replay: rp({ ms: 70_000, ticks: 4_300 }) }), T + 20_000);
    expect(await (await get(`week=${week}&cave=1&rank=1`)).text()).toBe(rp());
  });
  test("a run without a replay still counts, with no ▶", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "on" };
    const out = await (await __test.submit(env, run({ replay: rp({ ms: 1 }) }), T)).json();
    expect(out.top[0].rp).toBeUndefined();
    expect(out.improved).toBe(true);
  });
  test("replays stay hidden until the board is on", async () => {
    const env: any = { COMMUNITY_DATA: kv(), CAVES_BOARD: "testers", CAVES_TESTERS: sha(HOLDER) };
    await __test.submit(env, run({ replay: rp() }), T);
    const res = await handleCaves(new Request(`https://onlymonkes.app/api/caves/replay?week=${isoWeek(T)}&cave=1&rank=1`), env, "/api/caves/replay");
    expect(res.status).toBe(404);
  });
});
