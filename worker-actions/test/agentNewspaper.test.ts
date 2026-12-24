/** @jest-environment node */
import {
  BANNED_PHRASES,
  canMove,
  canUpgrade,
  cleanPages,
  etDate,
  handleDailyPage,
  queueIssue,
  readIssue,
  renderDailyPage,
  PAGE_COUNT,
  puzzleImageOk,
  setStatus,
  cleanFinalText,
  sniffJpeg,
  textProblems,
  validateIssue,
  type IssueRecord,
  cleanDesks,
  cleanEvents,
  cleanWire,
  linkOk,
  postWire,
  readWire,
} from "../src/agentNewspaper";

function jpeg(w = 1080, h = 1350, pad = 0): Uint8Array {
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...new Array(14).fill(0)];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 255, w >> 8, w & 255, 0x03, ...new Array(9).fill(0)];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, ...new Array(pad).fill(0), 0xff, 0xd9]);
}
const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");

// Wed Dec 9 2026, 2:30 AM New York.
const NOW = Date.parse("2026-12-09T07:30:00Z");

function good(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    date: "2026-12-09",
    edition: "daily",
    issueNo: 1,
    headline: "Solana sets a date for post-quantum keys",
    mood: { label: "fearful" },
    sections: [
      { id: "front", title: "Front page", items: [{ text: "Core devs target Mar 31, 2027 for post-quantum account protection.", source: "Solana Foundation", confidence: "high" }] },
      { id: "seeker", title: "Seeker desk", items: [{ text: "A new game is live on the dApp Store.", source: "Solana Mobile", confidence: "reported" }] },
      { id: "builders", title: "Builders", items: [{ text: "XMTP React Native SDK 8.0 is out.", source: "GitHub", confidence: "high" }] },
    ],
    chatText: "📰 THE DAILY MONKE · Wed Dec 9\nGMonke, chimps.\n🔐 SOLANA: Post-quantum date set. (Solana Foundation)\n{{NUMBERS}}\n\nInfo only, not advice.",
    xText: "GMonke 🐒📰 The Daily Monke is in Main Chat: Solana's post-quantum date and what builders shipped. onlymonkes.app",
    image: { contentType: "image/jpeg", base64: b64(jpeg()), alt: "Newsprint front page with a calm monke holding a lantern" },
    ...over,
  };
}

function memKv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v) };
}
function memBucket() {
  const m = new Map<string, Uint8Array>();
  return { m, put: async (k: string, v: Uint8Array) => void m.set(k, v), delete: async (k: string) => void m.delete(k) };
}

describe("validateIssue", () => {
  test("a good daily issue passes", () => {
    const r = validateIssue(good(), NOW);
    expect(r.errors).toEqual([]);
    expect(r.issue?.date).toBe("2026-12-09");
  });

  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["URL in chat", { chatText: (good().chatText as string).replace("GMonke", "see https://x.com/a") }, /chatText: contains a link/],
    ["domain in chat", { chatText: (good().chatText as string).replace("GMonke", "see tensor.trade") }, /chatText: contains a domain/],
    ["onlymonkes.app in chat", { chatText: (good().chatText as string).replace("GMonke", "onlymonkes.app") }, /chatText: contains a domain/],
    ["email", { headline: "Write to a@b.co" }, /headline: contains an email/],
    ["address", { headline: "Wallet 7tLrnPvgcR5mLtyUcVwvmhAD1wXbAKgWcLBPWxpwyZ1J" }, /address-like/],
    ["hex id", { headline: "id " + "a".repeat(64) }, /64-hex|address-like/],
    ["hidden char", { headline: "Hello​there" }, /hidden characters/],
    ["too long chat", { chatText: (good().chatText as string) + "x".repeat(900) }, /at most 900/],
    ["missing NUMBERS", { chatText: (good().chatText as string).replace("{{NUMBERS}}\n", "") }, /exactly one \{\{NUMBERS\}\}/],
    ["two NUMBERS", { chatText: (good().chatText as string).replace("{{NUMBERS}}", "{{NUMBERS}}\n{{NUMBERS}}") }, /exactly one/],
    ["inline NUMBERS", { chatText: (good().chatText as string).replace("{{NUMBERS}}", "x {{NUMBERS}}") }, /line of its own/],
    ["no disclaimer", { chatText: (good().chatText as string).replace("Info only, not advice.", "") }, /Info only/],
    ["wrong first line", { chatText: "Daily\n{{NUMBERS}}\nInfo only, not advice." }, /must start with/],
    ["x reply", { xText: "@someone hi" }, /must not start with @/],
    ["bad mood", { mood: { label: "rekt" } }, /mood.label/],
    ["missing source", { sections: [{ id: "front", title: "F", items: [{ text: "a", source: "", confidence: "high" }, { text: "b", source: "s", confidence: "high" }, { text: "c", source: "s", confidence: "high" }] }] }, /source: required/],
    ["2 items", { sections: [{ id: "front", title: "F", items: [{ text: "a", source: "s", confidence: "high" }, { text: "b", source: "s", confidence: "high" }] }] }, /3 to 6 items/],
    ["7 items", { sections: [{ id: "front", title: "F", items: new Array(7).fill({ text: "a", source: "s", confidence: "high" }) }] }, /3 to 6 items/],
    ["reported safety", { sections: [{ id: "safety", title: "S", items: new Array(3).fill({ text: "scam", source: "s", confidence: "reported" }) }] }, /safety items/],
    ["unknown section", { sections: [{ id: "gossip", title: "G", items: [] }] }, /unknown "gossip"/],
    ["weekday as weekend", { edition: "weekend" }, /edition: must be "daily"/],
    ["date too far", { date: "2026-12-12" }, /today or tomorrow/],
    ["not a date", { date: "2026-02-30" }, /not a real/],
    ["png", { image: { contentType: "image/jpeg", base64: b64(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])), alt: "a" } }, /not a JPEG/],
    ["wrong size", { image: { contentType: "image/jpeg", base64: b64(jpeg(1200, 630)), alt: "a" } }, /1080x1350/],
    ["too big", { image: { contentType: "image/jpeg", base64: b64(jpeg(1080, 1350, 900_001)), alt: "a" } }, /at most 900000 bytes/],
    ["bad base64", { image: { contentType: "image/jpeg", base64: "@@@", alt: "a" } }, /not valid base64/],
  ];
  test.each(bad)("rejects: %s", (_name, over, re) => {
    const r = validateIssue(good(over), NOW);
    expect(r.issue).toBeNull();
    expect(r.errors.join("\n")).toMatch(re);
  });

  test("each banned phrase is rejected", () => {
    for (const w of ["will moon", "price target", "buy now", "bullish", "bearish", "100x", "to the moon", "ape in", "nfa", "hurry", "pumping"]) {
      expect(textProblems("t", `Monke says ${w} today`).join()).toMatch(/banned wording/);
    }
    expect(BANNED_PHRASES.length).toBeGreaterThan(15);
  });

  test("onlymonkes.app is allowed in the X draft only", () => {
    expect(validateIssue(good(), NOW).errors).toEqual([]);
    expect(textProblems("x", "read it at onlymonkes.app", true)).toEqual([]);
    expect(textProblems("x", "read it at onlymonkes.app")).not.toEqual([]);
  });

  test("weekend edition: 700 chars passes, 701 fails, WEEKEND required", () => {
    const sat = Date.parse("2026-12-12T07:30:00Z");
    const head = "📰 THE DAILY MONKE · WEEKEND EDITION · Sat Dec 12\n";
    const tail = "\nInfo only, not advice.";
    const pad = (n: number) => head + "x".repeat(n - head.length - tail.length) + tail;
    const wk = (chatText: string) => good({ date: "2026-12-12", edition: "weekend", chatText });
    expect(validateIssue(wk(pad(700)), sat).errors).toEqual([]);
    expect(validateIssue(wk(pad(701)), sat).errors.join()).toMatch(/at most 700/);
    expect(validateIssue(wk("📰 THE DAILY MONKE · Sat\nInfo only, not advice."), sat).errors.join()).toMatch(/WEEKEND/);
  });
});

describe("dates in New York", () => {
  test("midnight and the clock changes", () => {
    expect(etDate(Date.parse("2026-12-09T04:59:00Z"))).toBe("2026-12-08");
    expect(etDate(Date.parse("2026-12-09T05:00:00Z"))).toBe("2026-12-09");
    // 2026-11-01: EDT → EST at 2 AM local.
    expect(etDate(Date.parse("2026-11-01T03:59:00Z"))).toBe("2026-10-31");
    expect(etDate(Date.parse("2026-11-01T04:00:00Z"))).toBe("2026-11-01");
    // 2027-03-14: EST → EDT.
    expect(etDate(Date.parse("2027-03-14T04:59:00Z"))).toBe("2027-03-13");
    expect(etDate(Date.parse("2027-03-14T05:00:00Z"))).toBe("2027-03-14");
  });
  test("tomorrow is accepted, yesterday is not", () => {
    expect(validateIssue(good({ date: "2026-12-10" }), NOW).errors).toEqual([]);
    expect(validateIssue(good({ date: "2026-12-08" }), NOW).errors.join()).toMatch(/today or tomorrow/);
  });
});

describe("sniffJpeg", () => {
  test("reads the SOF size; rejects truncated", () => {
    expect(sniffJpeg(jpeg())).toEqual({ width: 1080, height: 1350 });
    expect(sniffJpeg(jpeg().slice(0, 12))).toBeNull();
  });
});

describe("queue and status", () => {
  test("queue → posted; Grok can't re-queue after posting; pages stored cleaned", async () => {
    const kv = memKv(), media = memBucket();
    const q = await queueIssue(kv, media, good(), NOW);
    expect(q.status).toBe(201);
    expect(String(q.body.imageUrl)).toMatch(/^https:\/\/media\.onlymonkes\.app\/news\/2026-12-09-[0-9a-f]{16}\.jpg$/);
    expect(media.m.size).toBe(1);

    const again = await queueIssue(kv, media, good({ headline: "A better headline" }), NOW);
    expect(again.status).toBe(201);
    expect(media.m.size).toBe(1); // the replaced image is deleted

    const p = await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "🐒 SALE: Monke #12 sold\nhttps://evil.example x" }, NOW);
    expect(p.status).toBe(200);
    expect(p.posted?.pages).toContain("Monke #12");
    expect(p.posted?.pages).not.toContain("evil");
    expect((await readIssue(kv, "2026-12-09"))?.postedAt).toBeTruthy();

    expect((await queueIssue(kv, media, good(), NOW)).status).toBe(409);
    expect((await setStatus(kv, { date: "2026-12-09", status: "skipped" }, NOW)).status).toBe(409);
  });

  test("posted with the checked edition: page text replaced only when it is clean", async () => {
    const kv = memKv(), media = memBucket();
    await queueIssue(kv, media, good(), NOW);
    const text = "📰 THE DAILY MONKE · Wed Dec 9\nChecked front page.\n🔢 5,955 holders · floor 0.61 SOL\nInfo only, not advice.";
    const p = await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "x", finalText: text, finalHeadline: "Checked headline" }, NOW);
    expect(p.posted?.chatText).toBe(text);
    expect(p.posted?.edited).toBe(true);
    expect(p.posted?.headline).toBe("Checked headline");
    expect(renderDailyPage(p.posted!, [])).toContain("checked against public sources");

    const kv2 = memKv();
    await queueIssue(kv2, media, good(), NOW);
    const bad = await setStatus(kv2, { date: "2026-12-09", status: "posted", finalText: text + "\nsee evil.com" }, NOW);
    expect(bad.posted?.edited).toBeUndefined();
    expect(bad.posted?.chatText).toBe(good().chatText);
    expect(cleanFinalText("📰 THE DAILY MONKE\n{{NUMBERS}}\nInfo only, not advice.", false)).toBeNull();
  });

  test("late upgrade: only a short posted paper may be replaced, once, by a checked edition (2026-12-24)", async () => {
    expect(canUpgrade({ status: "posted", kind: "short" }, "posted", { upgrade: true, kind: "checked" })).toBe(true);
    expect(canUpgrade({ status: "posted", kind: "checked" }, "posted", { upgrade: true, kind: "checked" })).toBe(false);
    expect(canUpgrade({ status: "posted", kind: "short" }, "posted", { kind: "checked" })).toBe(false);
    expect(canUpgrade({ status: "posted", kind: "short" }, "posted", { upgrade: true, kind: "short" })).toBe(false);
    expect(canUpgrade({ status: "skipped", kind: "short" }, "posted", { upgrade: true, kind: "checked" })).toBe(false);
    const kv = memKv();
    const short = "📰 THE DAILY MONKE · SHORT EDITION · Wed, Dec 9\nNo news desk today, monkes.\nInfo only, not advice.";
    expect((await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "x", kind: "short", headline: "Short edition", finalText: short }, NOW)).status).toBe(200);
    const text = "📰 THE DAILY MONKE · Wed Dec 9\nChecked front page.\nInfo only, not advice.";
    expect((await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "x", kind: "checked", finalHeadline: "Late headline", finalText: text }, NOW)).status).toBe(409);
    const up = await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "x", kind: "checked", upgrade: true, finalText: text, finalHeadline: "Late headline" }, NOW);
    expect(up.status).toBe(200);
    expect(up.posted?.kind).toBe("checked");
    expect(up.posted?.chatText).toBe(text);
    expect((await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "x", kind: "checked", upgrade: true, finalText: text }, NOW)).status).toBe(409);
  });

  test("status rules", async () => {
    expect(canMove("pending", "posted")).toBe(true);
    expect(canMove("failed", "pending")).toBe(true);
    expect(canMove("posted", "failed")).toBe(false);
    expect(canMove("skipped", "posted")).toBe(false);
    const kv = memKv();
    expect((await setStatus(kv, { date: "2026-12-09", status: "pending" }, NOW)).status).toBe(400);
    expect((await setStatus(kv, { date: "2026-12-09", status: "posted" }, NOW)).status).toBe(404);
  });

  test("cleanPages strips hidden characters, links and private ids", () => {
    expect(cleanPages("a​b https://x.y/z")).toBe("ab");
    expect(cleanPages(42)).toBeNull();
  });
});

describe("public page", () => {
  const rec = (status: IssueRecord["status"]): IssueRecord => ({
    date: "2026-12-09", edition: "daily", issueNo: 1, headline: "Head <b>", mood: { label: "calm" }, sections: [],
    chatText: "📰 THE DAILY MONKE · Wed Dec 9\nLine <script>\n{{NUMBERS}}\nInfo only, not advice.", xText: "x", imageAlt: "alt",
    imageKey: "news/2026-12-09-abc.jpg", receivedAt: "", status, postedAt: null, note: null, pages: "🎮 SPORTS: none",
  });
  test("renders escaped, with OG image and app links", () => {
    const html = renderDailyPage(rec("posted"), ["2026-12-09", "2026-12-08"]);
    expect(html).toContain("og:image\" content=\"https://media.onlymonkes.app/news/2026-12-09-abc.jpg");
    expect(html).toContain("Line &#60;script&#62;");
    expect(html).not.toContain("{{NUMBERS}}");
    expect(html).toContain('href="/open/chat"');
    expect(html).toContain("/daily/2026-12-08");
  });
  test("always 12 pages, one per desk, empty desks marked quiet, page-turn controls", () => {
    const r = { ...rec("posted"), desks: [{ id: "games" as const, items: [{ text: "Kart cup <live>", source: "OnlyMonkes", url: null }] }] };
    const html = renderDailyPage(r, []);
    expect(PAGE_COUNT).toBe(12);
    expect(html.match(/<section class="page/g)!.length).toBe(12);
    expect(html).toContain('id="p12"');
    expect(html).toContain("Kart cup &#60;live&#62;");
    expect(html.match(/Quiet on this desk today/g)!.length).toBe(9);
    expect(html).toContain('data-go="7"');
    expect(html).toContain("Page 1 of 12");
    expect(html).toContain("rotateY(");
    expect(html).toContain("/^#p(\\d+)$/");
  });
  test("puzzle picture: bot uploads only; in-app view drops the get-the-app buttons", () => {
    expect(puzzleImageOk("https://res.cloudinary.com/demo/image/upload/v1/daily-monke-puzzle-2026-12-11.jpg")).toBe(true);
    expect(puzzleImageOk("https://media.onlymonkes.app/news/x.png")).toBe(true);
    expect(puzzleImageOk("https://res.cloudinary.com/demo/raw/upload/x.jpg")).toBe(false);
    expect(puzzleImageOk("https://evil.example/x.jpg")).toBe(false);
    expect(puzzleImageOk("http://res.cloudinary.com/demo/image/upload/x.jpg")).toBe(false);
    expect(puzzleImageOk("https://res.cloudinary.com/demo/image/upload/x.jpg?a=1")).toBe(false);
    const r = { ...rec("posted"), puzzleImage: "https://res.cloudinary.com/demo/image/upload/p.jpg" };
    const web = renderDailyPage(r, ["2026-12-09", "2026-12-08"]);
    expect(web).toContain('class="puzzle" src="https://res.cloudinary.com/demo/image/upload/p.jpg"');
    expect(web).toContain('href="/get"');
    const app = renderDailyPage(r, ["2026-12-09", "2026-12-08"], { app: true });
    expect(app).not.toContain('href="/get"');
    expect(app).not.toContain('href="/open/chat"');
    expect(app).toContain('href="/daily/2026-12-08?app=1"');
    expect(renderDailyPage({ ...r, puzzleImage: "https://evil.example/p.jpg" }, [])).not.toContain("evil");
  });
  test("setStatus keeps only an allowed puzzle picture", async () => {
    const kv = memKv();
    kv.m.set("agent:newspaper:v1:2026-12-09", JSON.stringify(rec("pending")));
    const ok = await setStatus(kv, { date: "2026-12-09", status: "posted", pages: "🐒 MONKE PAGES", puzzleImage: "https://res.cloudinary.com/demo/image/upload/p.jpg" }, NOW);
    expect(ok.posted?.puzzleImage).toBe("https://res.cloudinary.com/demo/image/upload/p.jpg");
    const kv2 = memKv();
    kv2.m.set("agent:newspaper:v1:2026-12-09", JSON.stringify(rec("pending")));
    expect((await setStatus(kv2, { date: "2026-12-09", status: "posted", pages: "x", puzzleImage: "https://evil.example/p.jpg" }, NOW)).posted?.puzzleImage).toBeNull();
  });
  test("only posted issues are public", async () => {
    const kv = memKv();
    kv.m.set("agent:newspaper:v1:2026-12-09", JSON.stringify(rec("pending")));
    kv.m.set("agent:newspaper:index:v1", JSON.stringify(["2026-12-09"]));
    expect(await (await handleDailyPage(kv, "/daily/2026-12-09")).text()).toContain("No paper here yet");
    kv.m.set("agent:newspaper:v1:2026-12-09", JSON.stringify(rec("posted")));
    expect(await (await handleDailyPage(kv, "/daily")).text()).toContain("THE DAILY MONKE");
  });
});

describe("full paper (2026-12-09)", () => {
  test("bot can publish a paper with no Grok issue; desks, events and links cleaned", async () => {
    const kv = memKv();
    const text = "📰 THE DAILY MONKE · Wed Dec 9\nMorning.\n🔢 5,955 holders\nInfo only, not advice.";
    const p = await setStatus(kv, {
      date: "2026-12-09", status: "posted", pages: "🐒 MONKE PAGES", kind: "checked", finalText: text, finalHeadline: "Big day",
      desks: [
        { id: "games", items: [{ text: "Bounce rotated its loot box pool.", source: "Bounce on X", url: "https://x.com/monkebounce/status/1" }] },
        { id: "mobile", items: [
          { text: "Seeker update rolls out.", source: "Solana Mobile", url: "https://solanamobile.com/blog/x" },
          { text: "Claim at evil.io now", source: "x", url: "" },
          { text: "Fine item, bad link.", source: "Somebody", url: "https://evil.example/phish" },
        ] },
        { id: "nope", items: [{ text: "unknown desk", source: "x", url: "" }] },
      ],
      events: [
        { name: "Saga Monkes meetup", when: "2026-12-20", where: "Online", source: "Luma", url: "https://lu.ma/monkes" },
        { name: "Old thing", when: "2026-11-01", where: "Online", source: "x", url: "" },
      ],
      feedLines: ["🛠 New releases: agave v4.5.0", "see scam.com"],
    }, NOW);
    expect(p.status).toBe(200);
    const r = p.posted!;
    expect(r.issueNo).toBe(1);
    expect(r.edited).toBe(true);
    expect(r.desks!.map((d) => d.id)).toEqual(["mobile", "games"]); // print order, unknown desk dropped
    expect(r.desks![0].items.map((i) => i.url)).toEqual(["https://solanamobile.com/blog/x", null]);
    expect(r.events!.map((e) => e.name)).toEqual(["Saga Monkes meetup"]);
    expect(r.feedLines).toEqual(["🛠 New releases: agave v4.5.0"]);
    expect(JSON.parse(kv.m.get("agent:newspaper:index:v1")!)).toEqual(["2026-12-09"]);
    const html = renderDailyPage(r, []);
    expect(html).toContain('href="https://x.com/monkebounce/status/1" rel="nofollow noopener noreferrer"');
    expect(html).toContain("On the calendar");
    expect(html).not.toContain("evil");
    expect(await (await handleDailyPage(kv, "/daily")).text()).toContain("Big day");
  });

  test("a short edition is not labelled as checked; a bad text creates nothing", async () => {
    const kv = memKv();
    const p = await setStatus(kv, { date: "2026-12-09", status: "posted", kind: "short", headline: "Short edition", finalText: "📰 THE DAILY MONKE · SHORT EDITION · Wed, Dec 9\nNo news desk today.\nInfo only, not advice." }, NOW);
    expect(p.posted?.edited).toBeUndefined();
    expect(renderDailyPage(p.posted!, [])).toContain("Short edition:");
    const kv2 = memKv();
    expect((await setStatus(kv2, { date: "2026-12-09", status: "posted", headline: "x", finalText: "📰 THE DAILY MONKE\nbuy now\nInfo only, not advice." }, NOW)).status).toBe(404);
  });

  test("Grok's wire: allowed desks and links only, dupes skipped, posts capped", async () => {
    expect(linkOk("https://sagamonkes.com/x")).toBe(true);
    expect(linkOk("https://sagamonkes.com.evil.io/x")).toBe(false);
    expect(linkOk("http://x.com/a")).toBe(false);
    const { items, rejected } = cleanWire({ items: [
      { desk: "sagamonkes", text: "Saga Monkes teased wave 04.", source: "@sagamonkes", url: "https://x.com/sagamonkes/status/9", postedAt: "2026-12-09T01:00:00Z" },
      { desk: "games", text: "Bounce is going to pump", source: "x" },
      { desk: "weather", text: "rain", source: "x" },
      { desk: "events", text: "Meetup Dec 20", source: "Luma", url: "https://phish.example" },
    ] });
    expect(items.map((i) => i.desk)).toEqual(["sagamonkes"]);
    expect(rejected.length).toBe(3);
    const kv = memKv();
    const body = { items: [{ desk: "mobile", text: "Seeker news.", source: "Solana Mobile" }] };
    expect((await postWire(kv, body, NOW)).body.added).toBe(1);
    expect((await postWire(kv, body, NOW)).body.added).toBe(0);
    expect((await readWire(kv, "2026-12-09")).length).toBe(1);
    for (let i = 0; i < 10; i++) await postWire(kv, { items: [{ desk: "mobile", text: `n${i}`, source: "s" }] }, NOW);
    expect((await postWire(kv, { items: [{ desk: "mobile", text: "late", source: "s" }] }, NOW)).status).toBe(429);
    expect(cleanEvents([{ name: "a", when: "2026-02-30", where: "b", source: "c" }], "2026-12-09")).toEqual([]);
    expect(cleanDesks("x")).toEqual([]);
  });
});
