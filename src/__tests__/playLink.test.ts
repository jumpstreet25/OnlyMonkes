import { playRedirect } from "../../scripts/web/site-router";

describe("/play tester invite link", () => {
  it("sends the key in the # part", () => {
    const r = playRedirect("https://onlymonkes.app", " omt-abcd-efgh-jklm ");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toBe("https://onlymonkes.app/viewer/tester#k=OMT-ABCD-EFGH-JKLM");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
  });
  it("no key or a strange value → plain tester page", () => {
    expect(playRedirect("https://onlymonkes.app", undefined).headers.get("Location")).toBe("https://onlymonkes.app/viewer/tester");
    expect(playRedirect("https://onlymonkes.app", "a\r\nSet-Cookie: x").headers.get("Location")).toBe("https://onlymonkes.app/viewer/tester");
  });
});
