import { webcrypto } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_e: unknown, t: string) => (t === "good" ? { wallet: HOLDER, tier: "monke" } : null)),
  allowedOrigin: () => "https://onlymonkes.app",
}));
jest.mock("../src/cavesAuth", () => ({
  cavesPlayerFromToken: jest.fn(async (_e: unknown, t: string) => (t === "free" ? { wallet: OTHER, tier: "free" } : t === "monke" ? { wallet: HOLDER, tier: "monke" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));
jest.mock("../src/shareCard", () => ({ monkeImageForNumber: (n: number) => (Number.isInteger(n) && n >= 1 && n <= 9999 ? "x" : null) }));

import { __test, baseCave, CAVES_VERSION, CLEAR_BANANAS, DAILY_BANANAS, HARD_BANANAS, HARD_FIRST_BANANAS, handleCaves, hardBoard, board, isHard, MIN_MS, replayFor, runProblem } from "../src/caves";
import { CATALOG, handleCavesShop } from "../src/cavesShop";
import { deleteCavesData } from "../src/cavesDelete";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;
const HOLDER = "7tLrUKmkcBRVmwXtiRo8cTj6Mw2TGhFxyeNmKaU9mqZx";
const OTHER = "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o";
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); },
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
}
const env = (): any => ({ CAVES_BOARD: "on", COMMUNITY_DATA: kv(), DEVICE_INTEGRITY: kv(), XMTP_JWT_PRIVATE_KEY: "x" });
const T = Date.UTC(2026, 11, 30, 15), MIN = 60_000, DAY = 86_400_000;
const run = (cave: number, over: Record<string, unknown> = {}) => ({ proof: { kind: "holder", token: "good" }, v: CAVES_VERSION, cave, timeMs: 300_000, n: 8982, ...over });
const replay = (cave: number, hard: boolean, ms = 300_000) => JSON.stringify({ f: 1, v: CAVES_VERSION, cave, ...(hard ? { hard: 1 } : {}), ms, ticks: 20_000, data: "AAAA", sums: "AAAA" });
const go = async (e: any, body: any, at: number) => { const r = await __test.submit(e, body, at); return { status: r.status, d: (await r.json()) as any }; };

test("cave 101-110 is a Hard clear of caves 1-10, with the same limits", () => {
  expect([isHard(103), baseCave(103), isHard(3), isHard(100), isHard(20261230)]).toEqual([true, 3, false, false, false]);
  expect(runProblem(run(103))).toBeNull();
  expect(runProblem(run(100))).toBe("unknown cave");
  expect(runProblem(run(111))).toBe("unknown cave");
  expect(runProblem(run(110, { timeMs: MIN_MS[10] - 1 }))).toBe("faster than possible");
});
test("a v16 run still counts on every normal board, never as Hard", () => {
  for (let c = 1; c <= 10; c++) expect(runProblem(run(c, { v: 16 }))).toBeNull();
  expect(runProblem(run(101, { v: 16 }))).toBe("old game version");
  expect(runProblem(run(1, { v: 15 }))).toBe("old game version");
});
test("a replay only fits the mode it was played in", () => {
  expect(replayFor(run(103, { replay: replay(3, true) }))).not.toBeNull();
  expect(replayFor(run(103, { replay: replay(3, false) }))).toBeNull();
  expect(replayFor(run(3, { replay: replay(3, true) }))).toBeNull();
  expect(replayFor(run(3, { replay: replay(3, false) }))).not.toBeNull();
});
test("the Hard board is its own: normal times, places and replays are untouched", async () => {
  const e = env();
  await go(e, run(3, { timeMs: 280_000, replay: replay(3, false, 280_000) }), T);
  const h = await go(e, run(103, { replay: replay(3, true) }), T + MIN);
  expect(h.d).toMatchObject({ ok: true, rank: 1, improved: true, best: 300_000, hard: [3], max: 3 });
  expect((await hardBoard(e))[3]).toEqual([{ name: "Monke #8982", n: 8982, t: 300_000, rp: true }]);
  expect((await hardBoard(e))[4]).toEqual([]);
  expect((await board(e))[3]).toEqual([{ name: "Monke #8982", n: 8982, t: 280_000, rp: true }]);
  const get = (q: string) => handleCaves(new Request(`https://x/api/caves/${q}`), e, `/api/caves/${q.split("?")[0]}`);
  expect(((await (await get("board?mode=hard")).json()) as any)).toMatchObject({ mode: "hard", week: "all", caves: { 3: [{ t: 300_000 }] } });
  expect(((await (await get("replay?week=all&cave=3&rank=1&mode=hard")).json()) as any).hard).toBe(1);
  expect(((await (await get("replay?week=all&cave=3&rank=1")).json()) as any).hard).toBeUndefined();
  expect((await get("replay?week=all&cave=11&rank=1&mode=hard")).status).toBe(400);
});
test("bananas: double pay inside the daily cap, and a one-time bonus outside it", async () => {
  const e = env();
  const a = await go(e, run(101), T);
  expect(a.d).toMatchObject({ bananas: HARD_BANANAS(1) + HARD_FIRST_BANANAS, bonus: HARD_FIRST_BANANAS, today: 2 * CLEAR_BANANAS(1) });
  const again = await go(e, run(101), T + MIN);
  expect(again.d).toMatchObject({ bananas: 0, bonus: 0 });
  // Normal of the same cave still pays its own clear, then the shared cap bites but the bonus doesn't care.
  expect((await go(e, run(1), T + 2 * MIN)).d.bananas).toBe(CLEAR_BANANAS(1));
  const capped = await go(e, run(110), T + 3 * MIN);
  expect(capped.d).toMatchObject({ bananas: DAILY_BANANAS - 75 + HARD_FIRST_BANANAS, bonus: HARD_FIRST_BANANAS, today: DAILY_BANANAS });
  const next = await go(e, run(101), T + DAY);
  expect(next.d).toMatchObject({ bananas: HARD_BANANAS(1), bonus: 0 });
  const paid = (await (await __test.collect(e, { proof: { kind: "holder", token: "good" } }, T + DAY)).json()) as any;
  expect(paid.bananas).toBe(DAILY_BANANAS + 2 * HARD_FIRST_BANANAS + HARD_BANANAS(1));
});
test("a checkpoint run counts as beaten and pays, but posts no time", async () => {
  const e = env();
  expect((await go(e, run(102, { replay: "checkpoint" }), T)).d).toMatchObject({ hard: [2], rank: null, best: 0, bonus: HARD_FIRST_BANANAS });
  expect((await hardBoard(e))[2]).toEqual([]);
});
test("free players: Hard on caves 1-5 only", async () => {
  const e = env(), proof = { kind: "caves", token: "free" };
  expect((await go(e, run(106, { proof }), T)).status).toBe(403);
  expect((await go(e, run(105, { proof }), T)).status).toBe(200);
});
test("all ten on Hard earns the Crown finish, in the game and the shop; it is never for sale", async () => {
  const e = env(), proof = { kind: "caves", token: "monke" };
  const looks = async () => ((await (await __test.progress(e, { proof }, T)).json()) as any);
  const shop = async () => ((await (await handleCavesShop("/api/caves/shop/me", new Request("https://x/api/caves/shop/me", { headers: { Authorization: "Bearer monke" } }), e, {} as any, T)).json()) as any);
  for (let c = 1; c <= 9; c++) await go(e, run(100 + c, { proof }), T + c * MIN);
  expect(await looks()).toMatchObject({ hard: [1, 2, 3, 4, 5, 6, 7, 8, 9] });
  expect((await looks()).looks.finishes).not.toContain("crown");
  expect(await shop()).toMatchObject({ hard: { beaten: 9, of: 10 } });
  await go(e, run(110, { proof }), T + 10 * MIN);
  expect((await looks()).looks.finishes).toContain("crown");
  expect((await shop()).looks.finishes).toContain("crown");
  expect(CATALOG.some((s) => s.id.includes("crown"))).toBe(false);
});
test("deleting my data removes Hard clears, times and replays", async () => {
  const e = env();
  await go(e, run(103, { replay: replay(3, true) }), T);
  await deleteCavesData(e, HOLDER, false);
  expect((await hardBoard(e))[3]).toEqual([]);
  expect([...e.COMMUNITY_DATA.m.keys()].filter((k: string) => /hard|h3v17:/.test(k))).toEqual([]);
});
