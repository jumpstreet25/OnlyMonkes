const store: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async (k: string) => store[k] ?? null),
  setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
}));

import {
  enqueueMessage, flushOfflineQueue, getQueuedMessages, markInFlight, clearInFlight, OUTBOX_MAX_AGE_MS,
} from "../lib/offlineQueue";

const q = (id: string, content = id, ageMs = 0) => ({ id, content, queuedAt: Date.now() - ageMs, retryCount: 0 });
const reply = jest.fn(async () => {});

beforeEach(() => { for (const k of Object.keys(store)) delete store[k]; });

describe("chat outbox", () => {
  test("a sent message leaves the outbox; a failed one stays for the next try", async () => {
    await enqueueMessage(q("opt-1", "GMonke"));
    await enqueueMessage(q("opt-2", "boom"));
    const status: Record<string, string> = {};
    await flushOfflineQueue(
      async (text) => { if (text === "boom") throw new Error("net"); },
      reply,
      (id, s) => { status[id] = s; },
    );
    expect(status).toEqual({ "opt-1": "sent", "opt-2": "pending" });
    const left = await getQueuedMessages();
    expect(left.map((m) => m.id)).toEqual(["opt-2"]);
    expect(left[0].retryCount).toBe(1);
  });

  test("a message the network already has is not sent twice", async () => {
    await enqueueMessage(q("opt-3", "Happy weekend"));
    const send = jest.fn(async () => {});
    await flushOfflineQueue(send, reply, () => {}, async () => true);
    expect(send).not.toHaveBeenCalled();
    expect(await getQueuedMessages()).toEqual([]);
  });

  test("a send still in flight is left alone", async () => {
    await enqueueMessage(q("opt-4"));
    markInFlight("opt-4");
    const send = jest.fn(async () => {});
    await flushOfflineQueue(send, reply, () => {});
    expect(send).not.toHaveBeenCalled();
    expect((await getQueuedMessages()).map((m) => m.id)).toEqual(["opt-4"]);
    clearInFlight("opt-4");
  });

  test("a message older than an hour is given up, not resent", async () => {
    await enqueueMessage(q("opt-5", "GM", OUTBOX_MAX_AGE_MS + 1));
    const send = jest.fn(async () => {});
    const status: Record<string, string> = {};
    await flushOfflineQueue(send, reply, (id, s) => { status[id] = s; });
    expect(send).not.toHaveBeenCalled();
    expect(status["opt-5"]).toBe("failed");
    expect(await getQueuedMessages()).toEqual([]);
  });

  test("a reply goes out as a reply", async () => {
    await enqueueMessage({ ...q("opt-6", "gm back"), replyTo: { id: "m1", content: "GMonke", senderAddress: "bot" } });
    const send = jest.fn(async () => {});
    await flushOfflineQueue(send, reply, () => {});
    expect(reply).toHaveBeenCalledWith({ id: "m1", content: "GMonke", senderAddress: "bot" }, "gm back");
    expect(send).not.toHaveBeenCalled();
  });
});
