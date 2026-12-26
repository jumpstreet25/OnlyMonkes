jest.mock("@xmtp/react-native-sdk", () => { class C {} return { Client: {}, Group: C, PublicIdentity: C, ReactionCodec: C, ReactionV2Codec: C, ReplyCodec: C, RemoteAttachmentCodec: C }; });
jest.mock("@/lib/constants", () => ({ BOT_INBOX_IDS: ["bot"], TREASURY_BOT_INBOX_IDS: [], REACTIONS: ["👍"] }));
jest.mock("expo-secure-store", () => ({ getItemAsync: jest.fn(), setItemAsync: jest.fn(), deleteItemAsync: jest.fn() }));
jest.mock("@/lib/progressSnapshot", () => ({ collectProgress: jest.fn() }));
jest.mock("@/lib/messageCache", () => ({ getLastReadTimestamp: jest.fn(async () => 0) }));
jest.mock("@/lib/remoteConfig", () => ({ fetchAppConfig: async () => ({ globalGroupId: "main", genesisGroupId: "gen" }) }));
import { isVisibleDmText, listDmThreads, listGroupDmThreads } from "@/lib/xmtp";

test("system messages are not visible, bare or wrapped by the bot", () => {
  for (const t of ['TRADE_CLOSED:{"a":1}', 'MSG:AI Agent #9385:PORTFOLIO_RESPONSE:{}', "AUTOMONKE_STATUS:{}", "BRIDGE_TAG_REQUEST", "QUICK_TRADE_RESULT:{}"]) {
    expect(isVisibleDmText("bot", t, "me")).toBe(false);
  }
  expect(isVisibleDmText("bot", "MSG:AI Agent #9385:gm", "me")).toBe(true);
});

test("the DM list previews and counts only what the chat shows", async () => {
  const msg = (sentNs: number, text: string, senderInboxId = "bot") => ({ id: String(sentNs), senderInboxId, sentNs, content: () => text });
  const dm = { peerInboxId: async () => "bot", sync: async () => {}, messages: async () => [
    msg(3e15, 'TRADE_CLOSED:{"token":"X"}'), msg(2e15, "MSG:AI Agent #9385:Sold X"), msg(1e15, "mine", "me"),
  ] };
  const client = { inboxId: "me", conversations: { sync: async () => {}, listDms: async () => [dm] } };
  const [t] = await listDmThreads(client as any);
  expect(t).toMatchObject({ lastMessage: "Sold X", unreadCount: 1 });
  expect(t.lastMessageAt?.getTime()).toBe(2e9);
});

test("a group DM previews the last real message, not typing or reactions", async () => {
  const msg = (sentNs: number, text: string) => ({ id: String(sentNs), senderInboxId: "you", sentNs, content: () => text });
  const group = { id: "g1", memberInboxIds: async () => ["me", "you"], sync: async () => {},
    messages: async () => [msg(3e15, "TYPING:you:Y"), msg(2e15, "REACT:abc:x"), msg(1e15, "MSG:You:see you there")] };
  const client = { inboxId: "me", conversations: { sync: async () => {}, listGroups: async () => [group, { ...group, id: "gen" }] } };
  const list = await listGroupDmThreads(client as any);
  expect(list.map((t) => [t.groupId, t.lastMessage])).toEqual([["g1", "see you there"]]); // Genesis stays out
});
