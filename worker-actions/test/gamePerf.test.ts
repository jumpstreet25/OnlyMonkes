jest.mock("../src/index", () => ({}));
import { parseReport, handleGamePerf } from "../src/gamePerf";

const good = { game: "caves", dev: "seeker", q: "high", fps: 58.4, p95: 21, slow: 3, secs: 95, hz: 120 };

describe("game perf reports", () => {
  test("a valid report becomes one sample in the right buckets", () => {
    const r = parseReport(good)!;
    expect(r.key).toBe("caves:seeker");
    expect(r.g.n).toBe(1);
    expect(r.g.fps.indexOf(1)).toBe(4); // 58–85
    expect(r.g.p95.indexOf(1)).toBe(1); // 17–25 ms
    expect(r.g.hz).toEqual({ "120": 1 });
    expect(r.g.q).toEqual({ high: 1 });
  });
  test("unknown games, devices, junk numbers and short sessions are refused", () => {
    expect(parseReport({ ...good, game: "doom" })).toBeNull();
    expect(parseReport({ ...good, dev: "Pixel 9 Pro (serial 123)" })).toBeNull();
    expect(parseReport({ ...good, fps: "fast" })).toBeNull();
    expect(parseReport({ ...good, secs: 4 })).toBeNull();
    expect(parseReport(null)).toBeNull();
  });
  test("numbers are clamped, extra fields are dropped", () => {
    const r = parseReport({ ...good, fps: 9999, wallet: "abc", inbox: "def" })!;
    expect(r.g.fpsSum).toBe(240);
    expect(JSON.stringify(r)).not.toMatch(/abc|def/);
  });
  test("POST stores nothing per request and answers 204; oversized bodies 413", async () => {
    const put = jest.fn(), env = { COMMUNITY_DATA: { get: jest.fn(async () => null), put } } as any, ctx = { waitUntil: jest.fn() } as any;
    const res = await handleGamePerf(new Request("https://x/api/games/perf", { method: "POST", body: JSON.stringify(good) }), env, ctx, {});
    expect(res.status).toBe(204);
    expect(put).not.toHaveBeenCalled();
    const big = await handleGamePerf(new Request("https://x/api/games/perf", { method: "POST", body: "x".repeat(2000) }), env, ctx, {});
    expect(big.status).toBe(413);
  });
});
