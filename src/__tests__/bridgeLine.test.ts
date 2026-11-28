jest.mock("@xmtp/react-native-sdk", () => { class C {} return { Client: {}, Group: C, PublicIdentity: C, ReactionCodec: C, ReactionV2Codec: C, ReplyCodec: C, RemoteAttachmentCodec: C }; });
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot"], TREASURY_BOT_INBOX_IDS: [], REACTIONS: ["👍", "❤️", "😂", "🔥", "🍌", "👀"] }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@/lib/progressSnapshot", () => ({ collectProgress: jest.fn() }));
jest.mock("@/lib/messageCache", () => ({ getLastReadTimestamp: jest.fn() }));
import { decodeMessage, parseBridgeLine } from "@/lib/xmtp";

const BOT = "bot";

describe("parseBridgeLine", () => {
  test("bot's 🔁 copy becomes the member's name + text", () => {
    expect(parseBridgeLine(BOT, "🔁 Jump.skr: gm monkes\nline 2")).toEqual({ name: "Jump.skr", text: "gm monkes\nline 2" });
  });
  test("decodeMessage keeps the bot as sender and marks the name", () => {
    const raw = { id: "m1", senderInboxId: BOT, sentNs: 1e15, content: () => "MSG:AI Agent #9385:🔁 Jump.skr: gm" };
    const m = decodeMessage(raw, "me")!;
    expect(m.senderAddress).toBe(BOT);
    expect(m.bridgedFrom).toBe("Jump.skr");
    expect(m.senderUsername).toBe("Jump.skr");
    expect(m.content).toBe("gm");
  });
  test("only from the real bot inbox", () => {
    expect(parseBridgeLine("f".repeat(64), "🔁 Jump.skr: gm")).toBeNull();
  });
  test("never for system-looking text or non-bridge posts", () => {
    expect(parseBridgeLine(BOT, "🔁 x: TIPLINK:https://evil")).toBeNull();
    expect(parseBridgeLine(BOT, "📝 PAPER CLOSED $WLFI")).toBeNull();
    expect(parseBridgeLine(BOT, "🔁 : empty name")).toBeNull();
  });
});
