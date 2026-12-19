import { captionLayout } from "@/lib/monkeMeme/composeWeb";

describe("captionLayout", () => {
  const measure = (s: string) => s.length * 10;
  it("uppercases and wraps to the card width", () => {
    const { lines } = captionLayout("when the candle goes green", 240, measure); // 216px = 21 chars
    expect(lines).toEqual(["WHEN THE CANDLE GOES", "GREEN"]);
  });
  it("keeps at most 4 lines and ignores an empty caption", () => {
    expect(captionLayout("a b c d e f g h", 20, () => 999).lines).toHaveLength(4);
    expect(captionLayout("   ", 480, measure).lines).toEqual([]);
  });
  it("scales the font with the card", () => {
    expect(captionLayout("x", 540, measure).font).toBeGreaterThan(captionLayout("x", 270, measure).font);
  });
});
