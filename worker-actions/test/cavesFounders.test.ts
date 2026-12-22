import { generateKeyPairSync, webcrypto } from "crypto";
import { claimFounders, emptyFounders, FOUNDERS_SLOTS } from "../src/foundersClaims";
import { handleFounders, isTeam } from "../src/cavesFounders";
import { drainQueue, enqueue } from "../src/mintQueue";
import { readEntitlements, walletHash, clipLevel } from "../src/cavesShop";
import { issueToken } from "../src/webAuth";
import { CAVES_AUDIENCE } from "../src/cavesAuth";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

describe("claimFounders", () => {
  const c = (hash: string, n: number | null, team = false) => ({ hash, n, team, at: 1 });
  it("takes the first 25, one per wallet and per monke", () => {
    const st = emptyFounders();
    for (let i = 1; i <= FOUNDERS_SLOTS; i++) expect(claimFounders(st, c("w" + i, i))).toMatchObject({ ok: true, already: false, left: FOUNDERS_SLOTS - i });
    expect(claimFounders(st, c("w51", 51))).toMatchObject({ ok: false, left: 0 });
    expect(claimFounders(st, c("w1", 1))).toMatchObject({ ok: true, already: true });
  });
  it("one claim per monke number, even from another wallet", () => {
    const st = emptyFounders();
    claimFounders(st, c("a", 8982));
    expect(claimFounders(st, c("b", 8982))).toMatchObject({ ok: false, error: expect.stringMatching(/already claimed/) });
    expect(st.count).toBe(1);
  });
  it("needs a monke unless team; team doesn't use a slot, even when full", () => {
    const st = emptyFounders();
    expect(claimFounders(st, c("a", null)).ok).toBe(false);
    for (let i = 1; i <= FOUNDERS_SLOTS; i++) claimFounders(st, c("w" + i, i));
    expect(claimFounders(st, c("team1", null, true))).toMatchObject({ ok: true, already: false, left: 0 });
    expect(st.count).toBe(FOUNDERS_SLOTS);
  });
});

function kv() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => { m.set(k, v); }, delete: async (k: string) => { m.delete(k); } };
}
const jwt = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "der" }).toString("base64");
const store = kv();
const env: any = { DEVICE_INTEGRITY: store, XMTP_JWT_PRIVATE_KEY: jwt, BOT_HTTP_SECRET: "b", WEB_APP_ORIGINS: "https://onlymonkes.app" };
const tok = async (wallet: string, tier: string) => (await issueToken(env, wallet, tier, CAVES_AUDIENCE, "caves:play", 3600)).token;

describe("Founders claim endpoint", () => {
  const state = emptyFounders();
  let held: number[] | "uncertain" = [8982];
  const deps = {
    owned: async () => held,
    ledger: async (path: string, body?: any) => {
      if (path === "/founders/claim") { const r = claimFounders(state, { hash: body.hash, n: body.n, team: body.team, at: 1 }); return { status: r.ok ? 200 : 409, body: r }; }
      return { status: 200, body: { left: FOUNDERS_SLOTS - state.count, claimed: !!state.claims[body.hash] } };
    },
  };
  const call = async (path: string, token: string | null, body?: unknown) => handleFounders(path, new Request("https://x" + path, {
    method: body === undefined ? "GET" : "POST", headers: { Origin: "https://onlymonkes.app", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body),
  }), env, deps);

  it("status is public and shows slots left", async () => {
    expect(await (await call("/api/caves/founders/status", null)).json()).toMatchObject({ left: 25, slots: 25 });
  });
  it("a holder claims once; the pack and the clips are granted; a repeat is harmless", async () => {
    const w = "HolderA", t = await tok(w, "monke");
    const r = await call("/api/caves/founders/claim", t, { n: 8982 });
    expect(r.status).toBe(200);
    const d = await r.json() as any;
    expect(d).toMatchObject({ ok: true, already: false, left: 24, clip: 3 });
    const ent = await readEntitlements(store, w);
    expect(ent.items.founders_pack.mint).toBe("pending");
    expect(ent.items.clip_2.mint).toBe("none");
    expect(clipLevel(ent)).toBe(3);
    expect((await (await call("/api/caves/founders/claim", t, { n: 8982 })).json() as any).already).toBe(true);
    expect(await (await call("/api/caves/founders/status", t)).json()).toMatchObject({ claimed: true, eligible: true });
    expect(await (await call("/api/caves/founders/status", await tok("Free9", "free"))).json()).toMatchObject({ claimed: false, eligible: false });
  });
  it("refuses non-holders, a monke you don't hold, an already-used monke, and an unclear holder check", async () => {
    expect((await call("/api/caves/founders/claim", await tok("Free1", "free"), { n: 1 })).status).toBe(403);
    held = [100, 200];
    const t = await tok("HolderB", "monke");
    expect((await call("/api/caves/founders/claim", t, { n: 999 })).status).toBe(400);
    expect((await call("/api/caves/founders/claim", t, {})).status).toBe(400); // two monkes held: must pick
    held = [8982];
    expect((await call("/api/caves/founders/claim", t, { n: 8982 })).status).toBe(409); // HolderA already used monke 8982
    held = "uncertain";
    expect((await call("/api/caves/founders/claim", t, { n: 1 })).status).toBe(503);
    expect((await call("/api/caves/founders/claim", null, { n: 1 })).status).toBe(401);
  });
  it("team wallets get it without a monke and without using a slot", async () => {
    const w = "TeamWallet1";
    const e2: any = { ...env, FOUNDERS_TEAM_HASHES: `deadbeef, ${await walletHash(w)}` };
    expect(await isTeam(e2, w)).toBe(true);
    expect(await isTeam(e2, "Other")).toBe(false);
    const before = state.count;
    held = [];
    const r = await handleFounders("/api/caves/founders/claim", new Request("https://x", { method: "POST", headers: { Origin: "https://onlymonkes.app", Authorization: `Bearer ${await tok(w, "free")}` }, body: "{}" }), e2, deps);
    expect(r.status).toBe(200);
    expect(state.count).toBe(before);
    expect((await readEntitlements(store, w)).items.founders_pack).toBeTruthy();
  });
});

describe("mint queue", () => {
  const mem = () => {
    const m = new Map<string, any>();
    return { m, get: async (k: string) => m.get(k), put: async (k: string, v: unknown) => { m.set(k, v); }, delete: async (k: string) => m.delete(k), list: async ({ prefix }: { prefix: string }) => new Map([...m].filter(([k]) => k.startsWith(prefix))) };
  };
  it("mints each queued item once, records it, and keeps failures queued", async () => {
    const st = mem(), rec: string[] = [];
    await enqueue(st as any, "h1", { wallet: "W1", sku: "founders_pack" });
    await enqueue(st as any, "h1", { wallet: "W1", sku: "unlock_full" });
    const mint = async (w: string, sku: string) => { if (sku === "unlock_full") throw new Error("rpc down"); return { assetId: "A-" + sku, signature: "sig" }; };
    const record = async (w: string, sku: string, id: string) => { rec.push(`${w}:${sku}:${id}`); };
    expect(await drainQueue(st as any, mint, record)).toEqual({ minted: 1, failed: 1 });
    expect(rec).toEqual(["W1:founders_pack:A-founders_pack"]);
    expect([...st.m.keys()].filter((k) => k.startsWith("q:"))).toEqual(["q:h1:unlock_full"]);
    // next drain: the minter is back
    expect(await drainQueue(st as any, async (w, sku) => ({ assetId: "B-" + sku, signature: "s" }), record)).toEqual({ minted: 1, failed: 0 });
    expect(st.m.has("q:h1:unlock_full")).toBe(false);
  });
  it("never mints an item twice: a minted record wins, and re-queuing a minted item is ignored", async () => {
    const st = mem();
    st.m.set("minted:h2:clip_1", { assetId: "Z", signature: "s" });
    await enqueue(st as any, "h2", { wallet: "W2", sku: "clip_1" });
    expect(st.m.has("q:h2:clip_1")).toBe(false);
    st.m.set("q:h2:clip_1", { wallet: "W2", sku: "clip_1" }); // a crash between record and delete
    let calls = 0; const ids: string[] = [];
    await drainQueue(st as any, async () => { calls++; return { assetId: "NEW", signature: "s" }; }, async (_w, _s, id) => { ids.push(id); });
    expect(calls).toBe(0);
    expect(ids).toEqual(["Z"]);
  });
});
