import { dmPushRoute } from "@/lib/dmPushRoute";

const ID = "AB".repeat(32);

describe("tapping a DM push", () => {
  it("opens the chat for both ways the bot sends it", () => {
    expect(dmPushRoute({ type: "dm", sender: "Monke", from: ID })).toBe(`/dm/${ID.toLowerCase()}`);
    expect(dmPushRoute({ type: "dm", sender: "Monke", senderInbox: ID })).toBe(`/dm/${ID.toLowerCase()}`);
  });
  it("skips a `from` that isn't an inbox id", () => {
    expect(dmPushRoute({ type: "dm", from: "1234567890", senderInbox: ID })).toBe(`/dm/${ID.toLowerCase()}`);
  });
  it("opens the Messages list when there is no valid id", () => {
    for (const d of [{}, { sender: "Monke" }, { senderInbox: "../treasury" }, { senderInbox: `${ID}/x` }, { from: 5 }]) expect(dmPushRoute(d)).toBe("/dms");
  });
});
