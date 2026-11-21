const store: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => store[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
    multiSet: jest.fn(async (e: [string, string][]) => { for (const [k, v] of e) store[k] = v; }),
  },
}));
jest.mock("@/lib/mediaCache", () => ({
  cacheImageContent: (_id: string, c: string) => c,
  deleteCachedImage: () => {},
}));

import { appendCachedMessage, loadCachedMessages } from "../lib/messageCache";
import { flushPendingWrites } from "../lib/debouncedStorage";

const msg = (id: string, content: string, sentAt = new Date()) =>
  ({ id, senderAddress: "me", content, sentAt, reactions: {} }) as any;

describe("Main Chat cache", () => {
  test("two saves at the same moment both land (the second used to drop the first)", async () => {
    await Promise.all([
      appendCachedMessage("main_chat", msg("opt-1", "GMonke")),
      appendCachedMessage("main_chat", msg("m-2", "gm from someone")),
    ]);
    expect((await loadCachedMessages("main_chat")).map((m) => m.id).sort()).toEqual(["m-2", "opt-1"]);
    await flushPendingWrites();
    expect(JSON.parse(store["chat_cache_main_chat"] ?? store[Object.keys(store)[0]]).length).toBe(2);
  });

  test("a save right after another sees the not-yet-written one", async () => {
    await appendCachedMessage("main_chat", msg("a", "first"));
    await appendCachedMessage("main_chat", msg("b", "second"));
    const ids = (await loadCachedMessages("main_chat")).map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining(["a", "b"]));
  });
});
