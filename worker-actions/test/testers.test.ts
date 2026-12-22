import { webcrypto, createHash } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({
  holderClaimsFromToken: jest.fn(async (_env: unknown, token: string) => (token === "good" ? { wallet: "7tLrUKmkcBRVmwXtiRo8cTj6Mw2TGhFxyeNmKaU9mqZx", tier: "monke" } : null)),
}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn(async () => ({ error: "bad proof", status: 401 })) }));
jest.mock("../src/referrals", () => ({ cleanName: (s: unknown) => String(s ?? "").replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 16) }));
jest.mock("../src/shareCard", () => ({ monkeImageForNumber: (n: number) => (Number.isInteger(n) && n >= 1 && n <= 9999 ? "x" : null) }));

import { handleTesters, testerFromProof, TESTER_SEATS } from "../src/testers";
import { __test as caves, CAVES_VERSION, handleCaves } from "../src/caves";
import { __test as racer, RACER_VERSION, handleRacer } from "../src/racer";
import { publicLimitName } from "../src/publicLimits";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } };
}
const NOW = Date.UTC(2026, 11, 3, 15);
const KEY = "OMT-ABCD-EFGH-JKLM";
const env = (over: Record<string, unknown> = {}) => ({
  COMMUNITY_DATA: kv(), CAVES_BOARD: "on", RACER_BOARD: "on",
  TESTER_KEYS: JSON.stringify([
    { id: "group", label: "Test group", hash: sha(KEY), exp: "2027-01-02T00:00:00Z" },
    { id: "old", label: "Old", hash: sha("OMT-OLD"), exp: "2026-11-01T00:00:00Z" },
    { id: "off", label: "Off", hash: sha("OMT-OFF"), exp: "2027-01-02T00:00:00Z", off: true },
  ]),
  ...over,
}) as any;
let ipN = 0;
const nextIp = () => `203.0.113.${++ipN % 250}`;
const post = (path: string, body: unknown, ip?: string) => new Request(`https://onlymonkes.app${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(ip ? { "CF-Connecting-IP": ip } : {}) }, body: JSON.stringify(body) });
const redeem = async (e: any, key = KEY, name = "Jo", ip = nextIp()) => handleTesters(post("/api/testers/redeem", { key, name }, ip), e, "/api/testers/redeem", NOW);
const left = async (e: any, key = KEY) => handleTesters(post("/api/testers/left", { key }), e, "/api/testers/left", NOW);
const body = async (r: Response) => r.json() as Promise<any>;

describe("tester keys", () => {
  test("a key takes a seat and returns a personal token; the token identifies the seat", async () => {
    const e = env();
    const r = await redeem(e, " omt-abcd-efgh-jklm ");
    expect(r.status).toBe(200);
    const d = await body(r);
    expect(d.token).toMatch(/^[0-9a-f]{64}$/);
    expect(d).toMatchObject({ name: "Jo", label: "Test group", exp: "2027-01-02T00:00:00Z" });
    expect(Number.isInteger(d.n)).toBe(true);
    // only the token's hash is stored
    expect([...e.COMMUNITY_DATA.m.keys()].some((k: string) => k.includes(d.token))).toBe(false);
    const me = await handleTesters(post("/api/testers/me", { token: d.token }), e, "/api/testers/me", NOW);
    expect(await body(me)).toMatchObject({ name: "Jo", n: d.n, label: "Test group" });
    const t = await testerFromProof(e, { kind: "tester", token: d.token }, NOW);
    expect("tester" in t && t.tester).toMatch(/^t[0-9a-f]{39}$/);
  });
  test(`${TESTER_SEATS} seats per key, then refused`, async () => {
    const e = env();
    for (let i = 0; i < TESTER_SEATS; i++) expect((await redeem(e)).status).toBe(200);
    const r = await redeem(e);
    expect(r.status).toBe(409);
    expect((await body(r)).error).toMatch(/seats/);
  });
  test("one seat per IP per key: the same IP gets its seat back, not a new one", async () => {
    const e = env();
    const a = await body(await redeem(e, KEY, "Jo", "198.51.100.7"));
    const b = await body(await redeem(e, KEY, "Other", "198.51.100.7"));
    expect(b.token).not.toBe(a.token);
    expect(b).toMatchObject({ name: "Jo", n: a.n });
    const ta = await testerFromProof(e, { kind: "tester", token: a.token }, NOW);
    const tb = await testerFromProof(e, { kind: "tester", token: b.token }, NOW);
    expect("tester" in tb && tb.tester).toBe("tester" in ta && ta.tester);
    expect(JSON.parse(e.COMMUNITY_DATA.m.get("tester:seats:group")).length).toBe(1);
    // no raw IP in KV
    expect([...e.COMMUNITY_DATA.m.keys()].some((k: string) => k.includes("198.51.100.7"))).toBe(false);
    // a full key still hands an existing seat back to its IP
    const f = env({ TESTER_KEYS: JSON.stringify([{ id: "group", label: "G", hash: sha(KEY), exp: "2027-01-02T00:00:00Z", seats: 1 }]) });
    await redeem(f, KEY, "Jo", "198.51.100.8");
    expect((await redeem(f, KEY, "Jo", "198.51.100.9")).status).toBe(409);
    expect((await redeem(f, KEY, "Jo", "198.51.100.8")).status).toBe(200);
  });
  test("seats left: per-key count, read-only, bad keys refused", async () => {
    const e = env({ TESTER_KEYS: JSON.stringify([{ id: "x", label: "X", hash: sha(KEY), exp: "2027-01-02T00:00:00Z", seats: 20 }]) });
    expect(await body(await left(e))).toEqual({ left: 20, seats: 20 });
    await redeem(e); await redeem(e);
    const before = e.COMMUNITY_DATA.m.size;
    expect(await body(await left(e))).toEqual({ left: 18, seats: 20 });
    expect(e.COMMUNITY_DATA.m.size).toBe(before);
    expect((await left(e, "OMT-NOPE")).status).toBe(403);
    expect(publicLimitName("/api/testers/left")).toBe("testers");
  });
  test("wrong, ended and switched-off keys are refused", async () => {
    const e = env();
    expect((await redeem(e, "OMT-NOPE")).status).toBe(403);
    expect((await body(await redeem(e, "OMT-OLD"))).error).toMatch(/ended/);
    expect((await body(await redeem(e, "OMT-OFF"))).error).toMatch(/ended/);
    expect((await redeem(env({ TESTER_KEYS: undefined }))).status).toBe(403);
  });
  test("switching a key off (or it ending) stops seats already taken", async () => {
    const e = env();
    const { token } = await body(await redeem(e));
    e.TESTER_KEYS = JSON.stringify([{ id: "group", label: "Test group", hash: sha(KEY), exp: "2027-01-02T00:00:00Z", off: true }]);
    expect(await testerFromProof(e, { kind: "tester", token }, NOW)).toMatchObject({ status: 403 });
    e.TESTER_KEYS = JSON.stringify([{ id: "group", label: "Test group", hash: sha(KEY), exp: "2026-12-01T00:00:00Z" }]);
    expect(await testerFromProof(e, { kind: "tester", token }, NOW)).toMatchObject({ status: 403 });
    expect(await testerFromProof(e, { kind: "tester", token: "f".repeat(64) }, NOW)).toMatchObject({ status: 401 });
  });
  test("redeem and seat check are rate-limited per IP", () => {
    expect(publicLimitName("/api/testers/redeem")).toBe("testers");
    expect(publicLimitName("/api/testers/me")).toBe("testers");
  });
});

describe("tester boards", () => {
  test("caves: tester clears go to the tester board only, save progress, never bananas", async () => {
    const e = env();
    const { token, n } = await body(await redeem(e, KEY, "Jo"));
    const r = await caves.submit(e, { proof: { kind: "tester", token }, v: CAVES_VERSION, cave: 3, timeMs: 70_000, n: 8982, name: "Fake" }, NOW);
    const d = await body(r);
    expect(d).toMatchObject({ ok: true, rank: 1, max: 3, tester: true });
    expect(d.bananas).toBeUndefined();
    expect(d.top[0]).toMatchObject({ name: `Monke #${n}`, n, t: 70_000 }); // the seat's look (its Monke number), never the typed name (dApp Store rule, #541)
    const keys = [...e.COMMUNITY_DATA.m.keys()] as string[];
    expect(keys.some((k) => k.startsWith("caves:ttop:all:c3v16"))).toBe(true);
    expect(keys.some((k) => k.startsWith("caves:top:"))).toBe(false);
    expect(keys.some((k) => k.startsWith("caves:earned:"))).toBe(false);
    const holders = await body(await handleCaves(new Request("https://x/api/caves/board"), e, "/api/caves/board"));
    expect(holders.caves[3]).toEqual([]);
    const testers = await body(await handleCaves(new Request("https://x/api/caves/board?board=testers"), e, "/api/caves/board"));
    expect(testers.board).toBe("testers");
    expect(testers.caves[3][0].name).toBe(`Monke #${n}`);
    const prog = await body(await caves.progress(e, { proof: { kind: "tester", token } }, NOW));
    expect(prog.max).toBe(3);
    expect(await body(await caves.collect(e, { proof: { kind: "tester", token } }, NOW))).toEqual({ bananas: 0 });
  });
  test("racer: tester races go to the tester board, never paid", async () => {
    const e = env();
    const { token } = await body(await redeem(e));
    const ms = 90_000, laps = [30_000, 30_000, 30_000];
    const day = new Date(NOW).toISOString().slice(0, 10);
    const d = await body(await racer.submit(e, { proof: { kind: "tester", token }, v: RACER_VERSION, course: day, ms, laps, pay: true }, NOW));
    expect(d).toMatchObject({ ok: true, rank: 1, paid: 0, prize: null });
    const keys = [...e.COMMUNITY_DATA.m.keys()] as string[];
    expect(keys.some((k) => k.startsWith("racer:ttop:"))).toBe(true);
    expect(keys.some((k) => k.startsWith("racer:top:") || k.startsWith("racer:paid:"))).toBe(false);
    const holders = await body(await handleRacer(new Request(`https://x/api/racer/board?day=${day}`), e, "/api/racer/board"));
    expect(holders.top).toEqual([]);
    const testers = await body(await handleRacer(new Request(`https://x/api/racer/board?day=${day}&board=testers`), e, "/api/racer/board"));
    expect(testers.top[0].name).toBe("Jo");
  });
  test("a holder proof never lands on the tester board", async () => {
    const e = env();
    await caves.submit(e, { proof: { kind: "holder", token: "good" }, v: CAVES_VERSION, cave: 1, timeMs: 50_000, n: 8982 }, NOW);
    const testers = await body(await handleCaves(new Request("https://x/api/caves/board?board=testers"), e, "/api/caves/board"));
    expect(testers.caves[1]).toEqual([]);
  });
});
