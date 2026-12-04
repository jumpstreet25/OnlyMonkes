jest.mock("../src/index", () => ({}));
jest.mock("../src/webAuth", () => ({ tradingClaimsFromToken: jest.fn() }));
import { handleVideo, nextJob, parseVideoRequest, type Job } from "../src/videoJobs";
import { tradingClaimsFromToken } from "../src/webAuth";

const ADMIN = "AdminWa11et111111111111111111111111111111111";
function env() {
  const kv = new Map<string, string>();
  const files = new Map<string, number>();
  return {
    kv, files,
    COMMUNITY_DATA: { get: async (k: string) => kv.get(k) ?? null, put: async (k: string, v: string) => void kv.set(k, v) } as any,
    MEDIA: { put: async (k: string, v: ArrayBuffer) => void files.set(k, v.byteLength), delete: async (k: string) => void files.delete(k) },
    ADMIN_WALLET_PUBKEY: ADMIN,
    VIDEO_RENDER_SECRET: "s3cret",
    XMTP_JWT_PRIVATE_KEY: "x",
  };
}
const req = (method: string, body?: unknown, auth = "Bearer tok", extra: Record<string, string> = {}) =>
  new Request("https://w/x", { method, headers: { Authorization: auth, "Content-Type": "application/json", ...extra }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
const announce = { template: "announce", props: { title: "MonkeKart RV 7", points: [{ head: "Night track", sub: "Lights on" }] } };

describe("video jobs", () => {
  beforeEach(() => (tradingClaimsFromToken as jest.Mock).mockResolvedValue({ wallet: ADMIN, tier: "monke" }));

  test("parses and caps announce props, drops junk", () => {
    const r = parseVideoRequest({ template: "announce", props: { title: "<b>Hi</b>\nthere", points: [{ head: "A".repeat(40), sub: "x", evil: 1 }, { sub: "no head" }, 5], monke: 8982, accent: "red", html: "x" } });
    expect(r).toEqual({ template: "announce", props: { title: "b Hi /b there", points: [{ head: "A".repeat(18), sub: "x" }], monke: 8982 } });
    expect(parseVideoRequest({ template: "trades", props: { a: 1 } })).toEqual({ template: "trades", props: {} });
    expect(parseVideoRequest({ template: "rm -rf" })).toEqual({ error: "unknown template" });
    expect(parseVideoRequest({ template: "announce", props: { title: "x" } })).toEqual({ error: "add at least one point" });
    expect("error" in parseVideoRequest({ template: "announce", props: { title: "x", points: [{ head: "y" }], monke: 99999 } })).toBe(false);
  });

  test("owner only", async () => {
    const e = env();
    (tradingClaimsFromToken as jest.Mock).mockResolvedValue({ wallet: "SomeoneElse111111111111111111111111111111", tier: "monke" });
    expect((await handleVideo("/api/video/jobs", req("GET"), e, {})).status).toBe(403);
    (tradingClaimsFromToken as jest.Mock).mockResolvedValue(null);
    expect((await handleVideo("/api/video/jobs", req("GET"), e, {})).status).toBe(401);
    expect((await handleVideo("/api/video/render/next", req("GET", undefined, "Bearer wrong"), e, {})).status).toBe(401);
  });

  test("queue → claim → upload → listed with url; delete removes the file", async () => {
    const e = env();
    const created = await (await handleVideo("/api/video/jobs", req("POST", announce), e, {})).json();
    expect(created.job.status).toBe("queued");
    const claim = await handleVideo("/api/video/render/next", req("GET", undefined, "Bearer s3cret"), e, {});
    const { job } = await claim.json();
    expect(job.id).toBe(created.job.id);
    expect((await handleVideo("/api/video/render/next", req("GET", undefined, "Bearer s3cret"), e, {})).status).toBe(204);
    const up = await handleVideo(`/api/video/render/${job.id}`, new Request("https://w/x", { method: "PUT", headers: { Authorization: "Bearer s3cret", "Content-Type": "video/mp4", "Content-Length": "4" }, body: new Uint8Array([1, 2, 3, 4]) }), e, {});
    const { url } = await up.json();
    expect(url).toMatch(/^https:\/\/media\.onlymonkes\.app\/video\/[a-f0-9]{16}-[a-f0-9]{24}\.mp4$/);
    const list = await (await handleVideo("/api/video/jobs", req("GET"), e, {})).json();
    expect(list.jobs[0]).toMatchObject({ status: "done", url, bytes: 4 });
    expect(list.jobs[0].key).toBeUndefined();
    expect(e.files.size).toBe(1);
    await handleVideo("/api/video/jobs/delete", req("POST", { id: job.id }), e, {});
    expect(e.files.size).toBe(0);
  });

  test("at most 3 waiting; failures recorded", async () => {
    const e = env();
    for (let i = 0; i < 3; i++) expect((await handleVideo("/api/video/jobs", req("POST", announce), e, {})).status).toBe(200);
    expect((await handleVideo("/api/video/jobs", req("POST", announce), e, {})).status).toBe(429);
    const { job } = await (await handleVideo("/api/video/render/next", req("GET", undefined, "Bearer s3cret"), e, {})).json();
    await handleVideo(`/api/video/render/${job.id}/fail`, req("POST", { error: "chrome died" }, "Bearer s3cret"), e, {});
    const list = await (await handleVideo("/api/video/jobs", req("GET"), e, {})).json();
    expect(list.jobs.find((j: Job) => j.id === job.id)).toMatchObject({ status: "failed", error: "chrome died" });
  });

  test("a render that went quiet is handed out again", () => {
    const jobs: Job[] = [{ id: "a", template: "trades", props: {}, status: "rendering", createdAt: 1, startedAt: 0 }];
    expect(nextJob(jobs, 10 * 60_000)).toBeUndefined();
    expect(nextJob(jobs, 30 * 60_000)?.id).toBe("a");
  });
});
