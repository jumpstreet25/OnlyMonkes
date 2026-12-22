import router from "../../scripts/web/site-router";

describe("/CaveTester link", () => {
  it.each(["/CaveTester", "/cavetester", "/CAVETESTER/"])("%s sends the visitor to the test APK", async (p) => {
    const r = await router.fetch(new Request(`https://onlymonkes.app${p}`), {} as any);
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toMatch(/^https:\/\/onlymonkes\.app\/download\/t\/[0-9a-f]{32}\/MonkeCaves-[\w.-]+\.apk$/);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
});
