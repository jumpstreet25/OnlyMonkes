jest.mock("@xmtp/react-native-sdk", () => { class C {} return { Client: {}, Group: C, PublicIdentity: C, ReactionCodec: C, ReactionV2Codec: C, ReplyCodec: C, RemoteAttachmentCodec: C }; });
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot"], REACTIONS: ["👍", "❤️", "😂", "🔥", "🍌", "👀"] }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@/lib/progressSnapshot", () => ({ collectProgress: jest.fn() }));
jest.mock("@/lib/messageCache", () => ({ getLastReadTimestamp: jest.fn() }));
import { decodeMessage } from "@/lib/xmtp";

const raw = (content: unknown) => ({ id: "m1", senderInboxId: "peer", sentNs: 1_700_000_000_000_000_000, content: () => content });

describe("decodeMessage replies", () => {
  it("decodes the wrapped reply shape", () => {
    const m = decodeMessage(raw({ reply: { reference: "t1", content: { text: "MSG:Rug:gm monkes" } } }), "me");
    expect(m).toMatchObject({ content: "gm monkes", senderUsername: "Rug", replyTo: { id: "t1" } });
  });

  it("decodes the flat reply shape the RN SDK sometimes returns (was dropped)", () => {
    const m = decodeMessage(raw({ reference: "t2", content: { text: "MSG:Rug:wen kart" }, contentType: "xmtp.org/text:1.0" }), "me");
    expect(m).toMatchObject({ content: "wen kart", replyTo: { id: "t2" } });
    expect(decodeMessage(raw({ reference: "t3", content: "MSG:Rug:plain" }), "me")).toMatchObject({ content: "plain" });
  });

  it("still hides reactions and system text", () => {
    expect(decodeMessage(raw({ reaction: { reference: "t", content: "🍌" } }), "me")).toBeNull();
    expect(decodeMessage(raw("PRESENCE:{}"), "me")).toBeNull();
  });
});
