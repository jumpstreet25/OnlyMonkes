import { deleteCavesData, cavesHolderId } from "../src/cavesDelete";
import { walletHash } from "../src/cavesShop";

const mk = () => {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); },
    list: async ({ prefix }: { prefix: string }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) };
};

describe("MonkeCaves delete my data", () => {
  it("removes progress, boards, replays and the player's rows in the top lists; leaves others and purchases", async () => {
    const kv = mk(), ent = mk(), me = await cavesHolderId("me"), you = await cavesHolderId("you");
    kv.m.set(`caves:prog:${me}`, "{}"); kv.m.set(`caves:earned:${me}`, "50"); kv.m.set(`caves:prog:${you}`, "{}");
    kv.m.set(`caves:wk:all:c1v16:${me}`, "{}"); kv.m.set(`caves:wk:all:c1v16:${you}`, "{}");
    kv.m.set(`caves:rp:all:c1v16:${me}`, "r"); kv.m.set(`caves:daily:e:v1:2026-12-23:${me}`, "{}");
    kv.m.set("caves:top:all:c1v16", JSON.stringify([{ id: me, t: 1 }, { id: you, t: 2 }]));
    kv.m.set("caves:daily:top:v1:2026-12-23", JSON.stringify([{ id: me, t: 1 }]));
    const key = "caves:ent:" + (await walletHash("me")); ent.m.set(key, "{}");
    const env: any = { COMMUNITY_DATA: kv, DEVICE_INTEGRITY: ent };
    const r = await deleteCavesData(env, "me", false);
    expect(r.removed).toBeGreaterThan(4);
    expect([...kv.m.keys()].filter((k) => k.endsWith(me))).toEqual([]);
    expect(kv.m.has(`caves:prog:${you}`) && kv.m.has(`caves:wk:all:c1v16:${you}`)).toBe(true);
    expect(JSON.parse(kv.m.get("caves:top:all:c1v16")!)).toEqual([{ id: you, t: 2 }]);
    expect(JSON.parse(kv.m.get("caves:daily:top:v1:2026-12-23")!)).toEqual([]);
    expect(ent.m.has(key)).toBe(true);
    await deleteCavesData(env, "me", true);
    expect(ent.m.has(key)).toBe(false);
  });
  it("D1 rows go in one batch", async () => {
    const sql: string[] = [];
    const d: any = { prepare: (q: string) => ({ bind: () => { sql.push(q); return q; } }), batch: async (s: string[]) => s.map(() => ({ meta: { changes: 1 } })) };
    const r = await deleteCavesData({ COMMUNITY_DATA: mk(), DEVICE_INTEGRITY: mk(), PLAY_DB: d } as any, "me", false);
    expect(r.removed).toBe(4);
    expect(sql.every((q) => q.startsWith("DELETE FROM caves_"))).toBe(true);
  });
});
