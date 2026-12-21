import { clearOwnStickerPending, markOwnStickerPending, shouldApplyStickerReaction } from "@/lib/stickerReactionEcho";

const URL = "https://media.giphy.com/media/abc/giphy.gif";
const content = (t: string) => `STICKER_REACT:${URL}:${t}`;

describe("sticker reaction echo (2026-12-21)", () => {
  test("the echo of my own optimistic sticker is skipped once, then later ones apply", () => {
    markOwnStickerPending(URL, "m1", 1_000);
    expect(shouldApplyStickerReaction({ id: "e1", senderInboxId: "me" }, content("m1"), "me", 2_000)).toBe(false);
    // tapping again later (a real toggle-off from this phone's next send) is not pending any more
    expect(shouldApplyStickerReaction({ id: "e2", senderInboxId: "me" }, content("m1"), "me", 3_000)).toBe(true);
  });

  test("my sticker from another device still applies", () => {
    expect(shouldApplyStickerReaction({ id: "o1", senderInboxId: "me" }, content("m2"), "me", 1_000)).toBe(true);
  });

  test("someone else's sticker always applies, and the same message id never applies twice", () => {
    markOwnStickerPending(URL, "m3", 1_000);
    expect(shouldApplyStickerReaction({ id: "x1", senderInboxId: "ash" }, content("m3"), "me", 1_500)).toBe(true);
    expect(shouldApplyStickerReaction({ id: "x1", senderInboxId: "ash" }, content("m3"), "me", 1_600)).toBe(false);
  });

  test("a stale pending mark (no echo within a minute) does not eat a later sticker", () => {
    markOwnStickerPending(URL, "m4", 1_000);
    expect(shouldApplyStickerReaction({ id: "s1", senderInboxId: "me" }, content("m4"), "me", 1_000 + 61_000)).toBe(true);
  });

  test("a failed send clears its pending mark", () => {
    markOwnStickerPending(URL, "m5", 1_000);
    clearOwnStickerPending(URL, "m5");
    expect(shouldApplyStickerReaction({ id: "f1", senderInboxId: "me" }, content("m5"), "me", 1_500)).toBe(true);
  });
});
