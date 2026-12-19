/** @jest-environment node */
import { DEFAULT_GLOBAL_DAILY_CAP, GLOBAL_COUNTER_TTL_S, IP_COUNTER_TTL_S, globalDailyCap, nextUtcMidnightMs, refundFailedDraw, refundSlot, wasFlagged } from "../src/monkeMemeCaps";

const ttl = new Map<string, number>();
const kvOf = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string, o?: { expirationTtl?: number }) => { m.set(k, v); ttl.set(k, o?.expirationTtl ?? 0); } };
};

describe("MonkeMeme caps", () => {
  it("global cap defaults to 80 and only takes a sane override", () => {
    expect(globalDailyCap(undefined)).toBe(DEFAULT_GLOBAL_DAILY_CAP);
    expect(DEFAULT_GLOBAL_DAILY_CAP).toBe(80);
    expect(globalDailyCap("300")).toBe(300);
    for (const bad of ["", "abc", "0", "-5", "100000", null]) expect(globalDailyCap(bad)).toBe(80);
  });
  it("tells the phone when the counters reset: next 00:00 UTC", () => {
    expect(nextUtcMidnightMs(Date.UTC(2026, 11, 18, 15, 30))).toBe(Date.UTC(2026, 11, 19));
    expect(nextUtcMidnightMs(Date.UTC(2026, 11, 31, 23, 59))).toBe(Date.UTC(2027, 0, 1));
  });
  it("a failed draw gives both slots back", async () => {
    const kv = kvOf({ ip: "3", g: "10" });
    await refundFailedDraw(kv, "ip", "g", "AiError: internal error");
    expect(kv.m.get("ip")).toBe("2");
    expect(kv.m.get("g")).toBe("9");
  });
  it("a flagged output gives the IP slot back but keeps the global one (it cost compute)", async () => {
    expect(wasFlagged("3030: output flagged")).toBe(true);
    const kv = kvOf({ ip: "3", g: "10" });
    await refundFailedDraw(kv, "ip", "g", "AiError: 3030: output flagged");
    expect(kv.m.get("ip")).toBe("2");
    expect(kv.m.get("g")).toBe("10");
  });
  it("the global day counter is kept 35 days (the tally), the per-IP one only 2", async () => {
    const kv = kvOf({ ip: "3", g: "10" });
    await refundFailedDraw(kv, "ip", "g", "AiError: internal error");
    expect(ttl.get("g")).toBe(GLOBAL_COUNTER_TTL_S);
    expect(ttl.get("ip")).toBe(IP_COUNTER_TTL_S);
    expect(GLOBAL_COUNTER_TTL_S).toBeGreaterThanOrEqual(30 * 24 * 3600);
  });
  it("never goes below zero", async () => {
    const kv = kvOf({ ip: "0" });
    await refundSlot(kv, "ip");
    await refundSlot(kv, "missing");
    expect(kv.m.get("ip")).toBe("0");
    expect(kv.m.has("missing")).toBe(false);
  });
});
