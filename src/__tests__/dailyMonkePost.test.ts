import { isPaperDate, isPaperPageUrl, paperReaderUrl, parseCover, parsePaperPost } from "../lib/dailyMonkePost";

const POST = "📰 THE DAILY MONKE · Fri Dec 11\nGm monkes. Red day on the charts.\n🛠️ SOLANA: new deploys need SBPFv3.\nInfo only, not advice.\n📖 Read all 12 pages: onlymonkes.app/daily/2026-12-11";

describe("Daily Monke post", () => {
  test("parses the bot's paper post", () => {
    expect(parsePaperPost(POST)).toEqual({
      date: "2026-12-11", pages: 12, dateLine: "Fri Dec 11",
      lines: ["Gm monkes. Red day on the charts.", "🛠️ SOLANA: new deploys need SBPFv3."],
    });
    expect(parsePaperPost(POST.replace("Fri Dec 11", "SHORT EDITION · Wed, Dec 9"))?.dateLine).toBe("SHORT EDITION · Wed, Dec 9");
  });
  test("anything else stays a normal message", () => {
    expect(parsePaperPost("hello")).toBeNull();
    expect(parsePaperPost(POST.replace("📰 THE DAILY MONKE", "THE DAILY MONKE"))).toBeNull();
    expect(parsePaperPost(POST.replace("onlymonkes.app", "onlymonkes.app.evil.io"))).toBeNull();
    expect(parsePaperPost(POST.replace("2026-12-11", "2026-02-31"))).toBeNull();
    expect(parsePaperPost(`${POST}\nextra`)).toBeNull();
    expect(parsePaperPost(POST.replace("12 pages", "99 pages"))).toBeNull();
  });
  test("reader opens only the paper's own pages", () => {
    expect(paperReaderUrl("2026-12-11")).toBe("https://onlymonkes.app/daily/2026-12-11?app=1");
    expect(isPaperPageUrl("https://onlymonkes.app/daily/2026-12-11?app=1#p3")).toBe(true);
    expect(isPaperPageUrl("https://onlymonkes.app/daily?app=1")).toBe(true);
    expect(isPaperPageUrl("https://onlymonkes.app/get")).toBe(false);
    expect(isPaperPageUrl("https://x.com/monkebounce")).toBe(false);
    expect(isPaperPageUrl("http://onlymonkes.app/daily/2026-12-11")).toBe(false);
    expect(isPaperPageUrl("https://onlymonkes.app.evil.io/daily/2026-12-11")).toBe(false);
    expect(isPaperDate("2026-12-11")).toBe(true);
    expect(isPaperDate("2026-13-01")).toBe(false);
  });
  test("cover: our media host only; headline unescaped", () => {
    const html = '<meta property="og:description" content="Mainnet needs SBPFv3 &#38; more"><meta property="og:image" content="https://media.onlymonkes.app/news/2026-12-11-73feb4af.jpg">';
    expect(parseCover(html)).toEqual({ image: "https://media.onlymonkes.app/news/2026-12-11-73feb4af.jpg", headline: "Mainnet needs SBPFv3 & more" });
    expect(parseCover('<meta property="og:image" content="https://evil.example/x.jpg">').image).toBeNull();
    expect(parseCover("")).toEqual({ image: null, headline: null });
  });
});
