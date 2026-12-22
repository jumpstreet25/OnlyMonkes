import { kvKeyShape, withKvWriteLog } from "../src/kvLog";
import { shouldRememberPrice, shouldWriteSnapshot, SNAPSHOT_MIN_WRITE_GAP_MS } from "../src/kvThrottle";

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } };
}

describe("kvKeyShape", () => {
  it("keeps words, hides ids, wallets, dates and hashes", () => {
    expect(kvKeyShape("treasury:snapshot")).toBe("treasury:snapshot");
    expect(kvKeyShape("devices:7tLrAbCdEfGhIjKlMnOpQrStUvWxYz123456789")).toBe("devices:*");
    expect(kvKeyShape("racer:top:v6:2026-12-22")).toBe("racer:top:*");
    expect(kvKeyShape("tester:tok:" + "a".repeat(64))).toBe("tester:tok:*");
    expect(kvKeyShape("nonce:abc123")).toBe("nonce:*");
  });
});

describe("withKvWriteLog", () => {
  it("logs puts and deletes by shape and still performs them; reads are untouched", async () => {
    const lines: string[] = [];
    const store = kv();
    const env = withKvWriteLog({ FRAME_ALERTS: store, SECRET: "x", N: 3 }, (l) => lines.push(l));
    await env.FRAME_ALERTS.put("wallet:7tLrAbCdEfGhIjKlMnOpQrStUvWxYz123456789", "1");
    await env.FRAME_ALERTS.delete("wallet:7tLrAbCdEfGhIjKlMnOpQrStUvWxYz123456789");
    expect(await env.FRAME_ALERTS.get("wallet:other")).toBeNull();
    expect(lines).toEqual(["[kv-write] FRAME_ALERTS put wallet:*", "[kv-write] FRAME_ALERTS delete wallet:*"]);
    expect(env.SECRET).toBe("x");
    expect(env.N).toBe(3);
    expect(env.FRAME_ALERTS).toBe(env.FRAME_ALERTS);
  });
  it("a failing logger never blocks the write", async () => {
    const store = kv();
    const env = withKvWriteLog({ KV: store }, () => { throw new Error("boom"); });
    await env.KV.put("a", "b");
    expect(store.m.get("a")).toBe("b");
  });
});

describe("treasury write throttles", () => {
  it("rewrites a snapshot only after 5 minutes", () => {
    const now = 1_765_000_000_000;
    expect(shouldWriteSnapshot(null, now)).toBe(true);
    expect(shouldWriteSnapshot(now - 60_000, now)).toBe(false);
    expect(shouldWriteSnapshot(now - SNAPSHOT_MIN_WRITE_GAP_MS, now)).toBe(true);
    expect(shouldWriteSnapshot(now + 60_000, now)).toBe(true); // clock skew: don't stay stuck
  });
  it("stores the fallback price only when new or moved 1%", () => {
    expect(shouldRememberPrice(0, 0.02)).toBe(true);
    expect(shouldRememberPrice(NaN, 0.02)).toBe(true);
    expect(shouldRememberPrice(0.02, 0.02004)).toBe(false);
    expect(shouldRememberPrice(0.02, 0.0203)).toBe(true);
    expect(shouldRememberPrice(0.02, 0)).toBe(false);
  });
});
