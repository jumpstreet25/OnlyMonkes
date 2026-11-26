jest.mock("react-native", () => ({ Linking: { openURL: jest.fn(() => Promise.resolve()) } }));
jest.mock("@/lib/shareLink", () => ({ addShareLink: (t: string) => Promise.resolve(t) }));
import { kartFinishUrl } from "../lib/shareToX";

describe("MonkeKart finish share link", () => {
  test("a good result builds the card page link", () => {
    expect(kartFinishUrl(8982, "2026-11-26", 100734, "g", 2)).toBe("https://onlymonkes.app/monke/8982/kart/2026-11-26/100734/g/2");
    expect(kartFinishUrl(8982, "2026-11-26", 100734, "x", 0)).toBe("https://onlymonkes.app/monke/8982/kart/2026-11-26/100734/x/0");
  });
  test("anything off is refused", () => {
    expect(kartFinishUrl(0, "2026-11-26", 100734, "g", 2)).toBeNull();
    expect(kartFinishUrl(8982, "26-11-2026", 100734, "g", 2)).toBeNull();
    expect(kartFinishUrl(8982, "2026-11-26", 1000, "g", 2)).toBeNull();
    expect(kartFinishUrl(8982, "2026-11-26", 100734.5, "g", 2)).toBeNull();
    expect(kartFinishUrl(8982, "2026-11-26", 100734, "p", 2)).toBeNull();
    expect(kartFinishUrl(8982, "2026-11-26", 100734, "g", 11)).toBeNull();
  });
});
