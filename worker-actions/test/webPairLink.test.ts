import { handleWebPair } from "../src/webPair";

const kv = () => { const m = new Map<string, string>(); return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } }; };
const KEY = "A".repeat(43), KEY2 = "B".repeat(43);
describe("app-shows-code pairing", () => {
  const env = { DEVICE_INTEGRITY: kv(), WEB_APP_ORIGINS: "https://onlymonkes.app" } as any;
  const call = (path: string, body: unknown, origin = "https://onlymonkes.app") =>
    handleWebPair(path, new Request("https://x" + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) }), env).then(async (r) => ({ s: r.status, b: (await r.json()) as any }));

  it("app offers a code, the computer claims it once, the app seals, the computer reads it once", async () => {
    const o = await call("/api/pair/offer", {});
    expect(o.s).toBe(200);
    expect(o.b.shortCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    expect((await call("/api/pair/watch", { id: o.b.id })).b).toEqual({ status: "offered" });
    // the old phone lookup must not hand out an app-made code
    expect((await call("/api/pair/lookup", { shortCode: o.b.shortCode })).s).toBe(404);
    // can't seal before a computer claimed it
    expect((await call("/api/pair/complete", { id: o.b.id, phoneKey: KEY2, iv: "C".repeat(16), data: "D".repeat(40) })).s).toBe(409);
    const c = await call("/api/pair/claim", { shortCode: o.b.shortCode, desktopKey: KEY });
    expect(c).toMatchObject({ s: 200, b: { id: o.b.id } });
    expect((await call("/api/pair/claim", { shortCode: o.b.shortCode, desktopKey: KEY2 })).s).toBe(404); // the code is spent
    expect((await call("/api/pair/watch", { id: o.b.id })).b).toEqual({ status: "claimed", desktopKey: KEY });
    expect((await call("/api/pair/poll", { id: o.b.id })).b).toEqual({ status: "pending" });
    const sealed = { phoneKey: KEY2, iv: "C".repeat(16), data: "D".repeat(40) };
    expect((await call("/api/pair/complete", { id: o.b.id, ...sealed })).s).toBe(200);
    expect((await call("/api/pair/poll", { id: o.b.id })).b).toEqual({ status: "done", bundle: sealed });
    expect((await call("/api/pair/poll", { id: o.b.id })).s).toBe(404); // handed out once
  });

  it("refuses bad codes, bad keys and other origins", async () => {
    expect((await call("/api/pair/claim", { shortCode: "nope", desktopKey: KEY })).s).toBe(400);
    expect((await call("/api/pair/claim", { shortCode: "K7Q4MX2P", desktopKey: "short" })).s).toBe(400);
    expect((await call("/api/pair/claim", { shortCode: "K7Q4MX2P", desktopKey: KEY })).s).toBe(404);
    expect((await call("/api/pair/offer", {}, "https://evil.example")).s).toBe(403);
    expect((await call("/api/pair/watch", { id: "zz" })).s).toBe(404);
  });

  it("a desktop-made code still works as before", async () => {
    const s = await call("/api/pair/start", { desktopKey: KEY });
    expect((await call("/api/pair/lookup", { shortCode: s.b.shortCode })).b).toMatchObject({ id: s.b.id, desktopKey: KEY });
    expect((await call("/api/pair/claim", { shortCode: s.b.shortCode, desktopKey: KEY2 })).s).toBe(409);
  });
});
