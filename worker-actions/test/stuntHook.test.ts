/** @jest-environment node */
import { handleStuntHook, isMainPush, isStuntHookPath, signBody } from "../src/stuntHook";

const env = (extra: Record<string, string> = {}) => ({ STUNT_WEBHOOK_SECRET: "whsec", STUNT_DISPATCH_TOKEN: "tok", ...extra }) as never;
const push = { ref: "refs/heads/main", repository: { full_name: "jumpstreet25/StuntMonke" } };

async function post(body: unknown, opts: { event?: string; sig?: string | null; secret?: string; fetchFn?: typeof fetch; envExtra?: Record<string, string> } = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  const sig = opts.sig === undefined ? await signBody(opts.secret ?? "whsec", text) : opts.sig;
  const headers: Record<string, string> = { "X-GitHub-Event": opts.event ?? "push" };
  if (sig) headers["X-Hub-Signature-256"] = sig;
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchFn = opts.fetchFn ?? ((async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(null, { status: 204 }); }) as unknown as typeof fetch);
  const res = await handleStuntHook(new Request("https://x/api/stunt/hook", { method: "POST", body: text, headers }), env(opts.envExtra), fetchFn);
  return { res, calls };
}

describe("StuntMonke push hook", () => {
  it("matches only its own path", () => {
    expect(isStuntHookPath("/api/stunt/hook")).toBe(true);
    expect(isStuntHookPath("/api/stunt/guest")).toBe(false);
  });
  it("a signed push to main dispatches stunt-sync once", async () => {
    const { res, calls } = await post(push);
    expect(res.status).toBe(202);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.github.com/repos/jumpstreet25/OnlyMonkes/actions/workflows/stunt-sync.yml/dispatches");
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ ref: "master", inputs: { deploy: "true" } });
  });
  it("refuses a missing or wrong signature and calls nothing", async () => {
    for (const sig of [null, "sha256=00", await signBody("other", JSON.stringify(push))]) {
      const { res, calls } = await post(push, { sig });
      expect(res.status).toBe(401);
      expect(calls).toHaveLength(0);
    }
  });
  it("answers a ping and ignores other branches, repos, events and deletes", async () => {
    expect((await post({}, { event: "ping" })).res.status).toBe(200);
    for (const [event, body] of [
      ["push", { ...push, ref: "refs/heads/feature" }],
      ["push", { ...push, repository: { full_name: "someone/else" } }],
      ["push", { ...push, deleted: true }],
      ["pull_request", push],
    ] as const) {
      const { res, calls } = await post(body, { event });
      expect(res.status).toBe(200);
      expect(calls).toHaveLength(0);
    }
  });
  it("says so when a secret is not set or GitHub refuses", async () => {
    const noSecret = await handleStuntHook(new Request("https://x/api/stunt/hook", { method: "POST", body: "{}" }), { STUNT_DISPATCH_TOKEN: "t" } as never);
    expect(noSecret.status).toBe(503);
    const failing = (async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
    expect((await post(push, { fetchFn: failing })).res.status).toBe(502);
    const noTok = await handleStuntHook(
      new Request("https://x/api/stunt/hook", { method: "POST", body: JSON.stringify(push), headers: { "X-GitHub-Event": "push", "X-Hub-Signature-256": await signBody("whsec", JSON.stringify(push)) } }),
      { STUNT_WEBHOOK_SECRET: "whsec" } as never,
    );
    expect(noTok.status).toBe(503);
  });
  it("only a main push of the StuntMonke repo counts", () => {
    expect(isMainPush("push", push)).toBe(true);
    expect(isMainPush("push", null)).toBe(false);
    expect(isMainPush(null, push)).toBe(false);
  });
  it("GET is refused", async () => {
    const res = await handleStuntHook(new Request("https://x/api/stunt/hook"), env());
    expect(res.status).toBe(405);
  });
});
