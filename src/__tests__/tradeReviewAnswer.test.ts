import { handleReviewTap, parseReviewTap, type ReviewDeps } from "@/lib/tradeReviewAnswer";

const data = (id: string) => ({ type: "trade_review", reviewId: id, title: "x", categoryId: "trade_review" });
const tap = (id: string, actionIdentifier = "review_yes") => ({ actionIdentifier, notification: { request: { identifier: `review-${id}`, content: { data: data(id) } } } });
const deps = (send = jest.fn(async () => undefined)) => ({ send, dismiss: jest.fn(async () => undefined), failed: jest.fn(async () => undefined) }) as unknown as jest.Mocked<ReviewDeps>;

describe("trade review buttons", () => {
  it("reads Yes and No with the review's id", () => {
    expect(parseReviewTap(tap("1798000000-65iH8k"))).toEqual({ id: "1798000000-65iH8k", yes: true, notificationId: "review-1798000000-65iH8k" });
    expect(parseReviewTap(tap("1798000000-65iH8k", "review_no"))?.yes).toBe(false);
    expect(parseReviewTap({ actionIdentifier: "review_yes", notification: { request: { content: { dataString: JSON.stringify(data("abcd1")) } } } })?.id).toBe("abcd1");
  });
  it("ignores plain taps, the push itself, other buttons and odd ids", () => {
    for (const p of [null, undefined, data("abcd1"), { data: data("abcd1") }, tap("abcd1", "reply"), tap("abcd1", "expo.modules.notifications.actions.DEFAULT"), tap("a b; /sell"), { actionIdentifier: "review_yes" }]) expect(parseReviewTap(p)).toBeNull();
  });
  it("sends one answer even when the tap arrives twice", async () => {
    const d = deps();
    expect(await Promise.all([handleReviewTap(tap("once1"), d), handleReviewTap(tap("once1"), d)])).toEqual([true, true]);
    expect(d.send.mock.calls).toEqual([["YES review once1"]]);
    expect(d.dismiss).toHaveBeenCalledWith("review-once1");
  });
  it("keeps the buttons and says so when sending fails, then allows a retry", async () => {
    const d = deps(jest.fn(async () => { throw new Error("offline"); }));
    await handleReviewTap(tap("retry1", "review_no"), d);
    expect(d.failed).toHaveBeenCalledTimes(1);
    expect(d.dismiss).not.toHaveBeenCalled();
    const ok = deps();
    await handleReviewTap(tap("retry1", "review_no"), ok);
    expect(ok.send.mock.calls).toEqual([["NO review retry1"]]);
  });
  it("leaves other pushes alone", async () => {
    const d = deps();
    expect(await handleReviewTap({ topic: "t", sequence_id: "1" }, d)).toBe(false);
    expect(d.send).not.toHaveBeenCalled();
  });
});
