import { webcrypto } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({ holderClaimsFromToken: jest.fn(async (_e: unknown, t: string) => (t === "good" ? { wallet: "W1", tier: "monke" } : null)) }));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn() }));

import { checkDeal, DEAL_TTL_MS, handleStuntDeal, huntOn, networkOf, ODDS, sighting, signDeal, SLOT_MS } from "../src/stuntDeal";
import { publicLimitName } from "../src/publicLimits";
import { isStuntPath } from "../src/stunt";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

const NOW = Date.parse("2027-02-01T20:00:00Z"), GID = "abcdef-123456-xyz";
const env = (over = {}) => ({ XMTP_JWT_PRIVATE_KEY: "test-only", STUNT_HUNT: "2027-02-01T00:00:00Z/2027-02-07T00:00:00Z", ...over }) as any;
const ask = async (body: unknown, now = NOW, ip = "1.2.3.4", e = env()) =>
  (await handleStuntDeal({ json: async () => body, headers: new Headers({ "CF-Connecting-IP": ip }) } as any, e, now)).json() as Promise<any>;

test("off outside the campaign window, and when it is unset or unreadable", async () => {
  expect(await ask({ gid: GID }, NOW, "1.2.3.4", env({ STUNT_HUNT: "" }))).toEqual({ on: false });
  expect(await ask({ gid: GID }, Date.parse("2027-02-07T00:00:00Z"))).toEqual({ on: false });
  expect(huntOn(undefined, NOW)).toBe(false);
  expect(huntOn("soon/later", NOW)).toBe(false);
  expect((await ask({ gid: GID })).on).toBe(true);
  expect(await ask({ gid: GID, k: "wrong" }, NOW, "1.2.3.4", env({ STUNT_HUNT: "" }))).toEqual({ on: false });
});

test("asking again in the same window never changes the answer, and a new page id doesn't help", async () => {
  const at = Math.floor(NOW / SLOT_MS) * SLOT_MS;
  for (let w = 0; w < 30; w++) {
    const t = at + w * SLOT_MS, all = [];
    for (let i = 0; i < 6; i++) all.push((await ask({ gid: `${GID}-${i}` }, t + i * 15_000)).nth);
    expect(new Set(all).size).toBe(1);
  }
});

test("he turns up exactly once in every eight windows, at a time that differs, over ramp 1, 2 or 3", async () => {
  const ramps = new Set<number>(), places = new Set<number>(); let sameAsNeighbour = 0;
  for (let block = 0; block < 200; block++) {
    const at = async (who: string) => { const hits: number[] = []; for (let i = 0; i < ODDS; i++) { const n = await sighting("test-only", who, block * ODDS + i); if (n !== null) { hits.push(i); ramps.add(n); } } return hits; };
    const a = await at("ip:1.2.3.4"), b = await at("ip:5.6.7.8");
    expect(a).toHaveLength(1); places.add(a[0]); if (a[0] === b[0]) sameAsNeighbour++;
  }
  expect([...ramps].sort()).toEqual([1, 2, 3]);
  expect(places.size).toBe(ODDS);
  expect(sameAsNeighbour).toBeLessThan(60); // players don't share a schedule
});

test("a deal is only good for its player, in time, and not faster than real time", async () => {
  const d = await ask({ gid: GID }), me = { player: `g:${GID}`, secs: 60 }, k = "test-only";
  expect(await checkDeal(k, d.deal, me, NOW + 61_000)).toMatchObject({ s: d.seed, n: d.nth });
  expect(await checkDeal(k, d.deal, me, NOW + 30_000)).toEqual({ error: "faster than real time" });
  expect(await checkDeal(k, d.deal, { ...me, player: "g:someone-else-1" }, NOW + 61_000)).toEqual({ error: "another player's run" });
  expect(await checkDeal(k, d.deal, me, NOW + DEAL_TTL_MS + 1)).toEqual({ error: "run too old" });
  const [body, mac] = d.deal.split("."), forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), n: 1 })).toString("base64url");
  expect(await checkDeal(k, `${forged}.${mac}`, me, NOW + 61_000)).toEqual({ error: "bad deal" });
  expect(await checkDeal("other", d.deal, me, NOW + 61_000)).toEqual({ error: "bad deal" });
  for (const bad of [null, "", "x", "a.b", 5, "x".repeat(900)]) expect(await checkDeal(k, bad, me, NOW)).toEqual({ error: "bad deal" });
  expect(await checkDeal(k, d.deal, { ...me, secs: NaN }, NOW + 61_000)).toEqual({ error: "faster than real time" });
});

test("a signed-in holder is the same player on any network", async () => {
  const at = Math.floor(NOW / SLOT_MS) * SLOT_MS;
  for (let w = 0; w < 20; w++) {
    const a = await ask({ gid: GID, token: "good" }, at + w * SLOT_MS, "1.1.1.1"), b = await ask({ gid: `${GID}-2`, token: "good" }, at + w * SLOT_MS, "9.9.9.9");
    expect(a.nth).toBe(b.nth);
  }
  const d = await ask({ gid: GID, token: "good" });
  expect(await checkDeal("test-only", d.deal, { player: "w:W1", secs: 1 }, NOW + 5000)).toMatchObject({ s: d.seed });
});

test("one home network counts once", () => {
  expect(networkOf("2001:db8:0:1:aaaa::1")).toBe(networkOf("2001:0db8:0000:0001:bbbb:cccc:dddd:eeee"));
  expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
  expect(networkOf("2001:db8:0:2::1")).not.toBe(networkOf("2001:db8:0:1::1"));
  expect(networkOf("1.2.3.4")).toBe("1.2.3.4");
});

test("refuses a bad id; the route is wired and rate limited", async () => {
  expect(await ask({ gid: "x" })).toEqual({ error: "bad id" });
  expect(await signDeal("a", { s: 1, n: null, p: "p", t: 1, w: 1 })).toMatch(/^[\w-]+\.[\w-]+$/);
  expect(isStuntPath("/api/stunt/deal")).toBe(true);
  expect(publicLimitName("/api/stunt/deal")).toBe("stuntdeal");
});
