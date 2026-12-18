import { webcrypto } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_env: unknown, token: string) => (token === "good" ? { wallet: "W1", tier: "monke" } : token === "other" ? { wallet: "W2", tier: "monke" } : token === "genesis" ? { wallet: "W3", tier: "genesis" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));

import { __test, handleStunt, moneyFor, runProblem, STUNT_VERSION, MAX_PTS_PER_SEC } from "../src/stunt";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

function kv() {
  const m = new Map<string, string>(); let puts = 0;
  return { m, get puts() { return puts; }, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { puts++; m.set(k, v); } };
}
const run = (over: Record<string, unknown> = {}) => {
  const pts = (over.pts as number) ?? 500, dist = (over.dist as number) ?? 1200;
  return { proof: { kind: "holder", token: "good" }, v: STUNT_VERSION, pts, dist, secs: 120, money: moneyFor(pts), n: 8982, ...over };
};

test("runProblem refuses impossible runs", () => {
  expect(runProblem(run())).toBeNull();
  expect(runProblem(run({ v: 0 }))).toMatch(/version/);
  expect(runProblem(run({ pts: 120 * MAX_PTS_PER_SEC + 1000 }))).toMatch(/points/);
  expect(runProblem(run({ money: 1 }))).toMatch(/money/);
  expect(moneyFor(2000)).toBe(1000);
  expect(runProblem(run({ dist: 99999 }))).toMatch(/far/);
  expect(runProblem(run({ pts: 1.5 }))).toBe("bad run");
});

test("bests: written only when beaten; world tracks the top run", async () => {
  const k = kv(), env = { COMMUNITY_DATA: k } as any;
  let res = await __test.submit(env, run({ pts: 500 }));
  let out = await res.json();
  expect(out.ok).toBe(true);
  expect(out.world.pts).toEqual({ v: 500, n: 8982, name: "Monke #8982" });
  const writes = k.puts;
  res = await __test.submit(env, run({ pts: 100 })); out = await res.json();
  expect(out.improved).toEqual({ pts: false, money: false });
  expect(k.puts).toBe(writes);                         // nothing beaten → no writes
  res = await __test.submit(env, run({ proof: { kind: "holder", token: "other" }, pts: 900, n: 22 })); out = await res.json();
  expect(out.world.pts.v).toBe(900); expect(out.world.pts.name).toBe("Monke #22");
  expect(out.best.pts).toBe(900);
});

test("only Saga Monke holders post", async () => {
  const env = { COMMUNITY_DATA: kv() } as any;
  expect((await __test.submit(env, run({ proof: { kind: "holder", token: "genesis" } }))).status).toBe(403);
  expect((await __test.submit(env, run({ proof: { kind: "holder", token: "nope" } }))).status).toBe(401);
  expect((await __test.submit(env, run({ proof: undefined }))).status).toBe(401);
});

test("GET board is public", async () => {
  const env = { COMMUNITY_DATA: kv() } as any;
  await __test.submit(env, run({ pts: 321 }));
  const res = await handleStunt(new Request("https://x/api/stunt/board"), env, "/api/stunt/board");
  const out = await res.json();
  expect(out.world.pts.v).toBe(321);
  expect(res.headers.get("Cache-Control")).toMatch(/max-age=30/);
});

test("every map has its own bests; boulevard keeps the original keys", async () => {
  const k = kv(), env = { COMMUNITY_DATA: k } as any;
  await __test.submit(env, run({ pts: 400 }));                                   // no map = boulevard
  await __test.submit(env, run({ pts: 700, map: "highway" }));
  await __test.submit(env, run({ pts: 900, map: "christmas" }));
  expect(k.m.has("stunt:world")).toBe(true);
  expect(k.m.has("stunt:world:highway")).toBe(true);
  expect(JSON.parse(k.m.get("stunt:world")!).pts.v).toBe(400);
  expect(JSON.parse(k.m.get("stunt:world:highway")!).pts.v).toBe(700);
  const get = async (q: string) => (await (await handleStunt(new Request(`https://x/api/stunt/board${q}`), env, "/api/stunt/board")).json());
  expect((await get("")).world.pts.v).toBe(400);
  expect((await get("?map=highway")).world.pts.v).toBe(700);
  expect((await get("?map=cyber")).world.pts).toBeNull();
  expect((await handleStunt(new Request("https://x/api/stunt/board?map=nope"), env, "/api/stunt/board")).status).toBe(400);
  expect((await __test.submit(env, run({ map: "nope" }))).status).toBe(400);
});

test("Inferno runs must come from a Storm Kong or Ultra Ape", async () => {
  const env = { COMMUNITY_DATA: kv() } as any;
  expect(runProblem(run({ map: "inferno" }))).toMatch(/Storm Kong/);
  expect(runProblem(run({ map: "inferno", ride: "hopper" }))).toMatch(/Storm Kong/);
  expect(runProblem(run({ map: "inferno", ride: "ultra" }))).toBeNull();
  expect(runProblem(run({ map: "inferno", ride: "infboard" }))).toBeNull();   // Magma Deck, the top skateboard
  expect(runProblem(run({ map: "inferno", ride: "infkick" }))).toBeNull();    // Hellfire Kick, the top scooter
  expect((await __test.submit(env, run({ map: "inferno", ride: "banana" }))).status).toBe(400);
  const out = await (await __test.submit(env, run({ map: "inferno", ride: "storm", pts: 640 }))).json();
  expect(out.map).toBe("inferno"); expect(out.world.pts.v).toBe(640);
});

const guest = (over: Record<string, unknown> = {}) => { const pts = (over.pts as number) ?? 500; return { gid: "abcdef-123456-xyz", name: "Speedy", v: STUNT_VERSION, pts, money: moneyFor(pts), secs: 120, dist: 1200, ...over }; };

test("leaderboards: holders and testers are separate and never expire", async () => {
  const k = kv(), env = { COMMUNITY_DATA: k } as any;
  await __test.submit(env, run({ pts: 800 }));
  let res = await __test.guestSubmit(env, guest({ pts: 600 }));
  expect((await res.json()).rank).toBe(1);
  await __test.guestSubmit(env, guest({ gid: "other-guest-0000001", name: "Zippy", pts: 900 }));
  await __test.guestSubmit(env, guest({ pts: 300 }));                          // worse run: no change for Speedy
  const out = await (await handleStunt(new Request("https://x/api/stunt/leaderboard"), env, "/api/stunt/leaderboard")).json();
  expect(out.holders).toEqual([{ rank: 1, name: "Monke #8982", n: 8982, pts: 800 }]);
  expect(out.testers.map((r: any) => [r.name, r.pts])).toEqual([["Zippy", 900], ["Speedy", 600]]);
  expect(JSON.stringify(out)).not.toMatch(/"id"/);
  for (const key of ["stunt:top", "stunt:toptest"]) expect(k.m.has(key)).toBe(true);
});

test("testers: names are clean, unique, and renameable", async () => {
  const env = { COMMUNITY_DATA: kv() } as any;
  for (const bad of ["a", "x".repeat(17), "Monke #123", "Saga Monke", "<b>hi</b>", "fuck you", "Admin"]) expect((await __test.guestSubmit(env, guest({ name: bad }))).status).toBe(400);
  expect((await __test.guestSubmit(env, guest({ gid: "short" }))).status).toBe(400);
  expect((await __test.guestSubmit(env, guest())).status).toBe(200);
  expect((await __test.guestSubmit(env, guest({ gid: "other-guest-0000001", name: "speedy" }))).status).toBe(409);
  expect((await __test.guestSubmit(env, guest({ name: "Speedy2", pts: 0 }))).status).toBe(200);   // a 0 run renames
  const out = await (await handleStunt(new Request("https://x/api/stunt/leaderboard"), env, "/api/stunt/leaderboard")).json();
  expect(out.testers).toEqual([{ rank: 1, name: "Speedy2", n: null, pts: 500 }]);
});
