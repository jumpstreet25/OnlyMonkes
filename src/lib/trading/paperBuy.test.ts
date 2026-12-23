import { botWouldBuy, PAPER_BUY_SIZES } from "./paperBuy";

describe("paper buy colour", () => {
  it("green at or over the book's floor, yellow within 5 points under, red below", () => {
    expect(botWouldBuy({ monkeScore: 62, book: "established" })).toBe("yes");
    expect(botWouldBuy({ monkeScore: 58, book: "established" })).toBe("close");
    expect(botWouldBuy({ monkeScore: 56, book: "established" })).toBe("no");
    expect(botWouldBuy({ monkeScore: 70, book: "meme" })).toBe("yes");
    expect(botWouldBuy({ monkeScore: 66, book: "meme" })).toBe("close");
  });
  it("an unknown book uses the strictest floor", () => {
    expect(botWouldBuy({ monkeScore: 65 })).toBe("close");
    expect(botWouldBuy({ monkeScore: 70 })).toBe("yes");
  });
  it("no score, a dead coin or a chased RSI is always red", () => {
    expect(botWouldBuy({})).toBe("no");
    expect(botWouldBuy({ monkeScore: 90, book: "established", hermes: { dead: true } })).toBe("no");
    expect(botWouldBuy({ monkeScore: 90, book: "established", rsi1h: 72 })).toBe("no");
    expect(botWouldBuy({ monkeScore: 90, book: "established", rsi1h: 69 })).toBe("yes");
  });
  it("offers .03 .05 .1", () => { expect([...PAPER_BUY_SIZES]).toEqual([0.03, 0.05, 0.1]); });
});
