import { claimTestSeat, readSeats, testPassUntil, withTestPass, TEST_PASS_DAYS } from "../src/cavesTestPass";
import { accessFor, clipLevel, looksFor, walletHash } from "../src/cavesShop";

const kv = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-23T00:00:00Z");

describe("MonkeCaves test pass", () => {
  it("first six ordinary wallets take the open seats, the seventh gets none; the two held seats are theirs", async () => {
    const store = kv();
    const nifty = await walletHash("niftyWallet"), krtv = await walletHash("krtvWallet");
    const env = { DEVICE_INTEGRITY: store, TEST_PASS_RESERVED: `${nifty},${krtv}` };
    for (let i = 0; i < 7; i++) await claimTestSeat(env, `w${i}`, "free", T0);
    expect((await readSeats(store)).length).toBe(6);
    expect(await testPassUntil(env, "w5", "free", T0)).toBe(T0 + TEST_PASS_DAYS * DAY);
    expect(await testPassUntil(env, "w6", "free", T0)).toBeNull();
    await claimTestSeat(env, "niftyWallet", "free", T0 + 3 * DAY);
    await claimTestSeat(env, "krtvWallet", "free", T0 + 3 * DAY);
    expect((await readSeats(store)).length).toBe(8);
    expect(await testPassUntil(env, "krtvWallet", "free", T0 + 4 * DAY)).toBe(T0 + 3 * DAY + TEST_PASS_DAYS * DAY);
  });
  it("holders and the other founders never take a seat; claiming twice keeps the first start", async () => {
    const store = kv();
    const rug = await walletHash("rugWallet");
    const env = { DEVICE_INTEGRITY: store, FOUNDERS_TEAM_HASHES: rug };
    await claimTestSeat(env, "holder", "monke", T0);
    await claimTestSeat(env, "rugWallet", "free", T0);
    expect(await readSeats(store)).toEqual([]);
    await claimTestSeat(env, "tester", "free", T0);
    await claimTestSeat(env, "tester", "free", T0 + 5 * DAY);
    expect((await readSeats(store))[0].at).toBe(T0);
  });
  it("the pass ends after 15 days and after the claim window closes no new seat is made", async () => {
    const env = { DEVICE_INTEGRITY: kv() };
    await claimTestSeat(env, "t", "free", T0);
    expect(await testPassUntil(env, "t", "free", T0 + TEST_PASS_DAYS * DAY - 1)).not.toBeNull();
    expect(await testPassUntil(env, "t", "free", T0 + TEST_PASS_DAYS * DAY)).toBeNull();
    await claimTestSeat(env, "late", "free", Date.parse("2027-01-11T00:00:00Z"));
    expect((await readSeats(env.DEVICE_INTEGRITY)).length).toBe(1);
  });
  it("a live pass makes everything the shop sells count as owned, without touching the wallet's own record", () => {
    const own = { v: 1 as const, items: {} };
    const ent = withTestPass(own);
    expect(accessFor("free", ent)).toEqual({ full: true, royale: true });
    expect(clipLevel(ent)).toBe(3);
    const l = looksFor(ent);
    expect(l.finishes.length).toBe(5);
    expect(l.tracers && l.flash && l.sparks && l.kills && l.cross && l.hud).toBe(true);
    expect(l.guns.sort()).toEqual(["blade", "cannon", "pistol", "rifle", "staff", "tube"]);
    expect(Object.keys(own.items)).toEqual([]);
  });
  it("a named pass works for a holder, runs its own days, and is not one of the 8", async () => {
    const store = kv();
    const h = await walletHash("ashWallet");
    const env = { DEVICE_INTEGRITY: store, TEST_PASS_NAMED: `${h}=15` };
    for (let i = 0; i < 6; i++) await claimTestSeat(env, `w${i}`, "free", T0);
    await claimTestSeat(env, "ashWallet", "monke", T0);
    await claimTestSeat(env, "ashWallet", "monke", T0 + 2 * DAY);
    expect((await readSeats(store)).length).toBe(7);
    expect(await testPassUntil(env, "ashWallet", "monke", T0 + DAY)).toBe(T0 + 15 * DAY);
    expect(await testPassUntil(env, "ashWallet", "monke", T0 + 15 * DAY)).toBeNull();
    await claimTestSeat(env, "w6", "free", T0);
    expect((await readSeats(store)).length).toBe(8);
    expect(await testPassUntil(env, "someHolder", "monke", T0)).toBeNull();
  });
  it("a seat store that fails never breaks sign-in", async () => {
    const bad = { get: async () => { throw new Error("kv down"); }, put: async () => { throw new Error("kv down"); } };
    await expect(claimTestSeat({ DEVICE_INTEGRITY: bad }, "x", "free", T0)).resolves.toBeUndefined();
    expect(await testPassUntil({ DEVICE_INTEGRITY: bad }, "x", "free", T0)).toBeNull();
  });
});
