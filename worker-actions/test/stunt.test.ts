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
