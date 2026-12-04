jest.mock("@/lib/trading/feed", () => ({ tradingBearer: jest.fn(), isFeedError: () => false }));
import { buildAnnounceProps } from "@/lib/adminVideo";

const base = { title: "  MonkeKart   night ", subtitle: "", points: [{ head: "", sub: "x" }, { head: "Lights", sub: "" }, { head: "Rivals", sub: "Four karts" }, { head: "", sub: "" }], cta: "", monke: "8982", accent: "blue" as const };

describe("buildAnnounceProps", () => {
  test("drops empty rows and blanks, trims text", () => {
    expect(buildAnnounceProps(base)).toEqual({ title: "MonkeKart night", points: [{ head: "Lights" }, { head: "Rivals", sub: "Four karts" }], monke: 8982, accent: "blue" });
  });
  test("needs a title and a point", () => {
    expect(buildAnnounceProps({ ...base, title: " " })).toEqual({ error: "Add a title." });
    expect(buildAnnounceProps({ ...base, points: [{ head: "", sub: "a" }] })).toEqual({ error: "Add at least one point." });
  });
  test("bad monke numbers are left out", () => {
    expect("monke" in (buildAnnounceProps({ ...base, monke: "0" }) as object)).toBe(false);
    expect("monke" in (buildAnnounceProps({ ...base, monke: "" }) as object)).toBe(false);
  });
});
