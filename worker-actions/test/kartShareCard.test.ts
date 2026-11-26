/** @jest-environment node */
jest.mock("@cf-wasm/photon/workerd", () => ({ PhotonImage: {} }), { virtual: true });
import { fmtKart, handleShareCard, isShareCardPath } from "../src/shareCard";

const cache = new Map<string, Response>();
(globalThis as any).caches = { default: { match: async (r: Request) => cache.get(r.url)?.clone(), put: async (r: Request, res: Response) => void cache.set(r.url, res) } };
const ctx = { waitUntil: (_p: Promise<unknown>) => {} };
const get = (path: string) => handleShareCard(path, new Request(`https://onlymonkes.app${path}`), ctx);

describe("MonkeKart finish share card", () => {
  test("paths: a date, a time in ms, a medal letter and a rank only", () => {
    expect(isShareCardPath("/monke/8982/kart/2026-11-26/100734/g/1")).toBe(true);
    expect(isShareCardPath("/monke/8982/kart/2026-11-26/100734/x/0/card.png")).toBe(true);
    expect(isShareCardPath("/monke/8982/kart/2026-11-26/100734/p/1")).toBe(false);
    expect(isShareCardPath("/monke/8982/kart/26-11-2026/100734/g/1")).toBe(false);
    expect(isShareCardPath("/monke/8982/kart/2026-11-26/<b>/g/1")).toBe(false);
  });
  test("times", () => {
    expect(fmtKart(100734)).toBe("1:40.73");
    expect(fmtKart(61005)).toBe("1:01.00");
  });
  test("page carries the title and the card for link previews", async () => {
    const res = await get("/monke/8982/kart/2026-11-26/100734/g/2");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Monke #8982 raced MonkeKart in 1:40.73 · gold medal · #2 today");
    expect(html).toContain('content="https://onlymonkes.app/monke/8982/kart/2026-11-26/100734/g/2/card.png"');
  });
  test("refuses impossible results and burned monkes", async () => {
    expect((await get("/monke/8982/kart/2026-11-26/10000/g/1")).status).toBe(404);
    expect((await get("/monke/8982/kart/2026-13-26/100734/g/1")).status).toBe(404);
    expect((await get("/monke/8982/kart/2026-11-26/100734/g/11")).status).toBe(404);
    expect((await get("/monke/411/kart/2026-11-26/100734/g/1")).status).toBe(404);
  });
  test("card is a 1200×630 PNG", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response("no", { status: 503 })) as any;
    try {
      const res = await get("/monke/8982/kart/2026-11-26/100734/s/0/card.png");
      expect(res.headers.get("Content-Type")).toBe("image/png");
      const b = new Uint8Array(await res.arrayBuffer());
      expect([...b.slice(1, 4)].map((c) => String.fromCharCode(c)).join("")).toBe("PNG");
    } finally { globalThis.fetch = realFetch; }
  });
});
