import { claimTestSeat, readSeats, testPassUntil, withTestPass, TEST_PASS_DAYS } from "../src/cavesTestPass";
import { accessFor, clipLevel, looksFor, walletHash } from "../src/cavesShop";

const kv = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); } }; };
const DAY = 86_400_000;
const T0 = Date.parse("2026-12-23T00:00:00Z");

describe("MonkeCaves test pass", () => {
  it("everyone who signs in, holders and team wallets too, gets 15 days from their first sign-in", async () => {
    const store = kv();
    const env = { DEVICE_INTEGRITY: store };
    for (let i = 0; i < 20; i++) await claimTestSeat(env, `w${i}`, i % 2 ? "monke" : "free", T0);
    expect(await testPassUntil(env, "w19", "monke", T0 + DAY)).toBe(T0 + TEST_PASS_DAYS * DAY);
    expect(await testPassUntil(env, "w0", "free", T0 + DAY)).toBe(T0 + TEST_PASS_DAYS * DAY);
    await claimTestSeat(env, "w0", "free", T0 + 5 * DAY);
    expect(await testPassUntil(env, "w0", "free", T0 + 6 * DAY)).toBe(T0 + TEST_PASS_DAYS * DAY);
    expect(await testPassUntil(env, "never", "free", T0)).toBeNull();
    expect(await readSeats(store)).toEqual([]);
  });
  it("a reserved or older seat keeps its own start and is not rewritten", async () => {
    const store = kv();
    store.m.set("caves:testpass:v1", JSON.stringify({ seats: [{ h: await walletHash("old"), at: T0 - 10 * DAY, r: true }] }));
    const env = { DEVICE_INTEGRITY: store };
    await claimTestSeat(env, "old", "free", T0);
    expect(await testPassUntil(env, "old", "free", T0)).toBe(T0 + 5 * DAY);
  });
  it("the pass ends after 15 days and after the claim window closes no new seat is made", async () => {
    const env = { DEVICE_INTEGRITY: kv() };
    await claimTestSeat(env, "t", "free", T0);
    expect(await testPassUntil(env, "t", "free", T0 + TEST_PASS_DAYS * DAY - 1)).not.toBeNull();
    expect(await testPassUntil(env, "t", "free", T0 + TEST_PASS_DAYS * DAY)).toBeNull();
    await claimTestSeat(env, "late", "free", Date.parse("2027-01-11T00:00:00Z"));
    expect(await testPassUntil(env, "late", "free", Date.parse("2027-01-11T00:00:00Z"))).toBeNull();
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
  it("a named pass works for a holder, runs its own days, and keeps its own length", async () => {
    const store = kv();
    const h = await walletHash("ashWallet");
    const env = { DEVICE_INTEGRITY: store, TEST_PASS_NAMED: `${h}=15` };
    await claimTestSeat(env, "ashWallet", "monke", T0);
    await claimTestSeat(env, "ashWallet", "monke", T0 + 2 * DAY);
    expect((await readSeats(store)).length).toBe(1);
    expect(await testPassUntil(env, "ashWallet", "monke", T0 + DAY)).toBe(T0 + 15 * DAY);
    expect(await testPassUntil(env, "ashWallet", "monke", T0 + 15 * DAY)).toBeNull();
    expect(await testPassUntil(env, "someHolder", "monke", T0)).toBeNull();
  });
  it("a seat store that fails never breaks sign-in", async () => {
    const bad = { get: async () => { throw new Error("kv down"); }, put: async () => { throw new Error("kv down"); } };
    await expect(claimTestSeat({ DEVICE_INTEGRITY: bad }, "x", "free", T0)).resolves.toBeUndefined();
    expect(await testPassUntil({ DEVICE_INTEGRITY: bad }, "x", "free", T0)).toBeNull();
  });
});
