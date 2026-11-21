const mockStore: Record<string, string> = {};
jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(async (k: string) => mockStore[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { mockStore[k] = v; }),
  },
}));

import { castVote, getMyVote, sendPendingVotes, type VoteDeps } from "@/lib/poll";

const send = jest.fn();
const forget = jest.fn();
let client: unknown = {};
const deps: VoteDeps = {
  getClient: () => client,
  openDm: async () => ({ send }),
  botInboxId: "bot",
  forgetOpenPoll: forget,
  report: jest.fn(),
};
const pending = () => JSON.parse(mockStore.poll_pending_votes_v1 ?? "[]");

describe("poll votes (2026-11-21: a slow XMTP send left the pop-up spinning)", () => {
  beforeEach(() => { for (const k of Object.keys(mockStore)) delete mockStore[k]; send.mockReset(); client = {}; });

  test("a confirmed send clears the saved vote", async () => {
    send.mockResolvedValue(undefined);
    mockStore.poll_pending_votes_v1 = JSON.stringify([{ pollId: "p2", optionId: "opt-0", at: Date.now(), tries: 0 }]);
    await sendPendingVotes(deps);
    expect(send).toHaveBeenCalledWith("/vote p2 opt-0");
    expect(pending()).toEqual([]);
  });

  test("a failed send keeps the vote for the next reconnect", async () => {
    send.mockRejectedValue(new Error("network"));
    mockStore.poll_pending_votes_v1 = JSON.stringify([{ pollId: "p3", optionId: "opt-1", at: Date.now(), tries: 0 }]);
    await sendPendingVotes(deps);
    expect(pending()).toEqual([expect.objectContaining({ pollId: "p3", tries: 1 })]);
  });
  test("(last: leaves a send hanging) a tap saves the vote and returns without waiting for XMTP", async () => {
    send.mockImplementation(() => new Promise(() => {})); // never finishes
    await castVote("p1", "opt-2", deps);
    expect(await getMyVote("p1")).toBe("opt-2");
    expect(forget).toHaveBeenCalledWith("p1");
    expect(pending().map((v: { pollId: string }) => v.pollId)).toEqual(["p1"]);
  });

});
