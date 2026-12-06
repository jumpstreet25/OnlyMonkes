import { handleGameAlerts, noteBeaten, passedBy } from "../src/gameAlerts";
import { parseFunnel } from "../src/gameFunnel";
import { publicLimitName } from "../src/publicLimits";

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v) };
}
const row = (id: string, t: number) => ({ id, t });

describe("passedBy", () => {
  test("a new entry passing two holders", () => {
    const before = [row("a", 10), row("b", 20), row("c", 30)];
    const after = [row("a", 10), row("me", 15), row("b", 20), row("c", 30)];
    expect(passedBy(before, after, "me")).toEqual([{ id: "b", rank: 3 }, { id: "c", rank: 4 }]);
  });
  test("improving past one holder only alerts that one", () => {
    const before = [row("a", 10), row("b", 20), row("me", 30), row("c", 40)];
    const after = [row("a", 10), row("me", 15), row("b", 20), row("c", 40)];
    expect(passedBy(before, after, "me")).toEqual([{ id: "b", rank: 3 }]);
  });
  test("pushed off the board: rank null; not passing anyone: nothing", () => {
    expect(passedBy([row("a", 10), row("b", 20)], [row("me", 5), row("a", 10)], "me")).toEqual([{ id: "a", rank: 2 }, { id: "b", rank: null }]);
    expect(passedBy([row("a", 10)], [row("a", 10), row("me", 12)], "me")).toEqual([]);
  });
});

describe("beaten events", () => {
  test("stored with hashed ids only, read back by the bot since a time", async () => {
    const env: any = { COMMUNITY_DATA: kv() };
    await noteBeaten(env, "racer", "2026-12-05", [{ id: "h1", rank: 2 }], { name: "Monke #2431", n: 2431, t: 61000 }, 1000);
    await noteBeaten(env, "caves", "3", [{ id: "h2", rank: null }], { name: "x", n: null, t: 9 }, 2000);
    const stored = env.COMMUNITY_DATA.m.get("games:beaten:v1");
    expect(stored).not.toMatch(/wallet/);
    const res = await handleGameAlerts(new Request("https://x/api/games/beaten?since=1500"), env, true);
    expect((await res.json()).events.map((e: any) => e.id)).toEqual(["h2"]);
    expect((await handleGameAlerts(new Request("https://x/api/games/beaten"), env, false)).status).toBe(401);
  });
});

describe("funnel reports", () => {
  test("keeps only known steps and caves", () => {
    const r = parseFunnel({ game: "caves", dev: "seeker", steps: ["open", "start", "kill", "hack"], secs: 95, caves: { "1": "sdsc", "11": "s", x: "c" } })!;
    expect(r.key).toBe("caves:seeker:?");
    expect(parseFunnel({ game: "caves", dev: "seeker", mode: "demo", steps: ["daily"] })!.key).toBe("caves:seeker:demo");
    expect(r.g.steps).toEqual({ open: 1, start: 1, kill: 1 });
    expect(r.g.caves).toEqual({ "1": { start: 1, death: 1, clear: 1 } });
    expect(r.g.secs[3]).toBe(1);
    expect(parseFunnel({ game: "racer", dev: "pc", steps: [] })).toBeNull();
    expect(parseFunnel({ game: "racer", dev: "ios", steps: ["open", "finish"] })!.g.steps).toEqual({ open: 1, finish: 1 });
  });
  test("is rate limited like the perf reports", () => {
    expect(publicLimitName("/api/games/funnel")).toBe("gamefunnel");
  });
});
