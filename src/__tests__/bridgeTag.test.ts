jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn() }));
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot"] }));
import { tagFromHistory } from "@/lib/bridgeTag";

describe("tagFromHistory", () => {
  test("newest tag from the bot only", () => {
    expect(tagFromHistory([
      { senderInboxId: "me", content: "BRIDGE_TAG_REQUEST" },
      { senderInboxId: "x", content: "BRIDGE_TAG:ffffffffff" },
      { senderInboxId: "bot", content: () => "BRIDGE_TAG:0a1b2c3d4e" },
      { senderInboxId: "bot", content: "BRIDGE_TAG:1111111111" },
    ])).toBe("0a1b2c3d4e");
    expect(tagFromHistory([{ senderInboxId: "bot", content: "BRIDGE_TAG:short" }])).toBeNull();
    expect(tagFromHistory([])).toBeNull();
  });
});
