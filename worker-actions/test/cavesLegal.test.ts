import { cavesLegalContent, cavesLegalPage } from "../src/cavesLegal";

describe("MonkeCaves legal pages", () => {
  it("routes only the three public pages", () => {
    expect(cavesLegalPage("/monkecaves/terms")).toBe("terms");
    expect(cavesLegalPage("/monkecaves/privacy/")).toBe("privacy");
    expect(cavesLegalPage("/monkecaves/refunds")).toBe("refunds");
    expect(cavesLegalPage("/monkecaves/other")).toBeNull();
    expect(cavesLegalPage("/terms")).toBeNull();
  });
  it.each(["terms", "privacy", "refunds"] as const)("%s page is complete and links its siblings", (p) => {
    const { title, body } = cavesLegalContent(p, "legal@example.test");
    expect(title).toMatch(/MonkeCaves/);
    expect(body).toContain("mailto:legal@example.test");
    for (const l of ["/monkecaves/terms", "/monkecaves/privacy", "/monkecaves/refunds"]) expect(body).toContain(l);
  });
  it("says what the store policy requires: data deletion, no tokens promoted, cosmetics only, refunds", () => {
    const t = cavesLegalContent("terms", "x").body, pr = cavesLegalContent("privacy", "x").body, r = cavesLegalContent("refunds", "x").body;
    expect(pr).toMatch(/delete your data/i);
    expect(pr).toMatch(/never see or store|do not collect|never see/i);
    expect(t).toMatch(/never change gameplay/i);
    expect(t).toMatch(/does not promote or offer any token/i);
    expect(r).toMatch(/same currency/i);
  });
});
