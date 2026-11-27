const store: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async (k: string) => store[k] ?? null),
  setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
}));

import {
  enqueueMessage, flushOfflineQueue, getQueuedMessages, markInFlight, clearInFlight, OUTBOX_MAX_AGE_MS,
  IN_FLIGHT_CHECK_MS, IN_FLIGHT_RESEND_MS, dmOutboxKey, dequeueMessage,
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

  // 2026-11-27: a first send that hangs after the message already landed ("GMonke" stayed "not sent" 31 min).
  test("a hung send that landed is settled as sent after the check delay, without a resend", async () => {
    const now = Date.now();
    const spy = jest.spyOn(Date, "now");
    try {
      await enqueueMessage(q("opt-h1", "GMonke"));
      spy.mockReturnValue(now); markInFlight("opt-h1");
      const send = jest.fn(async () => {});
      const status: Record<string, string> = {};
      spy.mockReturnValue(now + IN_FLIGHT_CHECK_MS + 1);
      await flushOfflineQueue(send, reply, (id, s) => { status[id] = s; }, async () => true);
      expect(send).not.toHaveBeenCalled();
      expect(status["opt-h1"]).toBe("sent");
      expect(await getQueuedMessages()).toEqual([]);
    } finally { spy.mockRestore(); clearInFlight("opt-h1"); }
  });

  test("a hung send not on the network waits, then is resent after the resend delay", async () => {
    const now = Date.now();
    const spy = jest.spyOn(Date, "now");
    try {
      spy.mockReturnValue(now);
      await enqueueMessage(q("opt-h2", "Happy Friday Monkes"));
      markInFlight("opt-h2");
      const send = jest.fn(async () => {});
      spy.mockReturnValue(now + IN_FLIGHT_CHECK_MS + 1);
      await flushOfflineQueue(send, reply, () => {}, async () => false);
      expect(send).not.toHaveBeenCalled();
      spy.mockReturnValue(now + IN_FLIGHT_RESEND_MS + 1);
      await flushOfflineQueue(send, reply, () => {}, async () => false);
      expect(send).toHaveBeenCalledTimes(1);
      expect(await getQueuedMessages()).toEqual([]);
    } finally { spy.mockRestore(); clearInFlight("opt-h2"); }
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

describe("DM outbox (per-conversation key)", () => {
  test("each DM keeps its own queue, apart from Main Chat", async () => {
    await enqueueMessage(q("opt-main", "GM"));
    await enqueueMessage(q("optimistic-1", "hey monke"), dmOutboxKey("bot"));
    await enqueueMessage(q("optimistic-2", "yo"), dmOutboxKey("friend"));
    expect((await getQueuedMessages()).map((m) => m.id)).toEqual(["opt-main"]);
    expect((await getQueuedMessages(dmOutboxKey("bot"))).map((m) => m.id)).toEqual(["optimistic-1"]);
    const sent: string[] = [];
    await flushOfflineQueue(async (t) => { sent.push(t); }, reply, () => {}, undefined, dmOutboxKey("bot"));
    expect(sent).toEqual(["hey monke"]);
    expect(await getQueuedMessages(dmOutboxKey("bot"))).toEqual([]);
    expect((await getQueuedMessages(dmOutboxKey("friend"))).length).toBe(1);
    expect((await getQueuedMessages()).length).toBe(1);
    await dequeueMessage("optimistic-2", dmOutboxKey("friend"));
    expect(await getQueuedMessages(dmOutboxKey("friend"))).toEqual([]);
  });

  test("two outboxes can flush at the same time", async () => {
    await enqueueMessage(q("optimistic-a", "a"), dmOutboxKey("x"));
    await enqueueMessage(q("optimistic-b", "b"), dmOutboxKey("y"));
    const sent: string[] = [];
    const slow = (t: string) => new Promise<void>((r) => setTimeout(() => { sent.push(t); r(); }, 5));
    await Promise.all([
      flushOfflineQueue(slow, reply, () => {}, undefined, dmOutboxKey("x")),
      flushOfflineQueue(slow, reply, () => {}, undefined, dmOutboxKey("y")),
    ]);
    expect(sent.sort()).toEqual(["a", "b"]);
  });
});
