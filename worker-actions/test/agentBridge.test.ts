/** @jest-environment node */
import { createHmac } from "crypto";
import { botHealthEvent, probeBot, relayEvent, scrubPrivate, signRelayBody, signalEvent, upgradeEvent, type SignalToken } from "../src/agentBridge";

const tok = (symbol: string, composite: number): SignalToken => ({ symbol, composite, regime: "trend", alignedTFs: 3 });

describe("signalEvent", () => {
  it("is null with no earlier snapshot or an empty one", () => {
    expect(signalEvent(null, [tok("AAA", 90)])).toBeNull();
    expect(signalEvent([tok("AAA", 90)], [])).toBeNull();
  });
  it("reports a symbol that newly crossed high conviction, not one that was already there", () => {
    const e = signalEvent([tok("OLD", 80), tok("NEW", 40)], [tok("OLD", 82), tok("NEW", 75)])!;
    expect(e.type).toBe("signal_event");
    expect(e.priority).toBeFalsy();
    expect((e.data.newHighConviction as Array<{ symbol: string }>).map((x) => x.symbol)).toEqual(["NEW"]);
  });
  it("reports sharp shifts and nothing when quiet", () => {
    const e = signalEvent([tok("A", 10)], [tok("A", 45)])!;
    expect(e.data.sharpShifts).toEqual([{ symbol: "A", from: 10, to: 45 }]);
    expect(signalEvent([tok("A", 10)], [tok("A", 15)])).toBeNull();
  });
  it("carries no mint or price, and survives scrubbing", () => {
    const e = signalEvent([tok("A", 10)], [tok("B", 90)])!;
    const out = JSON.stringify(scrubPrivate(e.data));
    expect(out).not.toMatch(/mint|price|liquidity/);
    expect(out).toContain("B");
  });
});

describe("upgradeEvent", () => {
  it("keeps only names, capped", () => {
    const e = upgradeEvent("app_config_published", Array.from({ length: 40 }, (_, i) => `k${i}`));
    expect(e.type).toBe("upgrade_event");
    expect((e.data.changed as string[]).length).toBe(30);
  });
});

describe("scrubPrivate", () => {
  it("drops private keys and redacts addresses and inbox ids", () => {
    const out = scrubPrivate({ wallet: "x", note: "BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o and " + "a".repeat(64), ok: 1 }) as Record<string, unknown>;
    expect(out.wallet).toBeUndefined();
    expect(out.note).toBe("[redacted] and [redacted]");
    expect(out.ok).toBe(1);
  });
});

describe("relayEvent", () => {
  it("does nothing, and never throws, without a URL or key", async () => {
    const spy = jest.spyOn(globalThis, "fetch");
    expect(await relayEvent({}, upgradeEvent("x", []))).toBe(false);
    expect(await relayEvent({ GROK_RELAY_URL: "https://example.com" }, upgradeEvent("x", []))).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
  it("posts the scrubbed contract when configured", async () => {
    const spy = jest.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok", { status: 200 }));
    const ok = await relayEvent({ GROK_RELAY_URL: "https://relay.example/x", GROK_RELAY_KEY: "k" }, upgradeEvent("rollout", ["a"]));
    expect(ok).toBe(true);
    const init = spy.mock.calls[0][1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ source: "onlymonkes-actions", type: "upgrade_event", priority: false });
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBeUndefined();
    const m = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(h["X-OnlyMonkes-Signature"])!;
    expect(m).not.toBeNull();
    expect(m[2]).toBe(createHmac("sha256", "k").update(`${m[1]}.${init.body as string}`).digest("hex"));
    spy.mockRestore();
  });
});

describe("signRelayBody", () => {
  it("matches an independent HMAC of `${t}.${body}`", async () => {
    const body = '{"a":1}';
    const sig = await signRelayBody("secret", body, 1_700_000_123_456);
    expect(sig).toBe(`t=1700000123,v1=${createHmac("sha256", "secret").update(`1700000123.${body}`).digest("hex")}`);
  });
});

describe("probeBot", () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });
  const answers = (...a: Array<number | "timeout">) => {
    const f = jest.fn(async () => {
      const x = a.shift()!;
      if (x === "timeout") throw Object.assign(new Error("t"), { name: "TimeoutError" });
      return { status: x } as Response;
    });
    global.fetch = f as unknown as typeof fetch;
    return f;
  };
  it("asks once when the bot answers", async () => {
    const f = answers(401);
    expect((await probeBot("https://bot.example", [0, 0])).up).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("one slow answer or a restart is not down", async () => {
    answers("timeout", 502, 401);
    expect((await probeBot("https://bot.example", [0, 0])).up).toBe(true);
  });
  it("is down only when every look fails", async () => {
    const f = answers("timeout", "timeout", 530);
    expect(await probeBot("https://bot.example", [0, 0])).toEqual({ up: false, detail: "HTTP 530" });
    expect(f).toHaveBeenCalledTimes(3);
  });
  it("tells the agents the gap is not the downtime", () => {
    expect(String(botHealthEvent(true, "401", "2026-12-31T03:00:00Z").data.note)).toMatch(/once an hour/);
  });
});
