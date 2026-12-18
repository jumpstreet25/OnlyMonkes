/** @jest-environment node */
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import { activePass, cleanLabel, formatCode, handleFounderPass, normalizeCode, passLinkMessage, passRedeemMessage } from "../src/founderPass";
import { sha256Hex } from "../src/cryptoVerify";

function memKV() {
  const m = new Map<string, string>();
  return { m, get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k) };
}
const SECRET = "bot-secret";
function env() { return { DEVICE_INTEGRITY: memKV(), BOT_HTTP_SECRET: SECRET }; }
type E = ReturnType<typeof env>;

function req(path: string, method = "GET", body?: unknown, bot = false): [string, Request] {
  return [path, new Request(`https://onlymonkes.app${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(bot ? { Authorization: `Bearer ${SECRET}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })];
}
async function call(e: E, path: string, method = "GET", body?: unknown, bot = false) {
  const [p, r] = req(path, method, body, bot);
  const res = await handleFounderPass(p.split("?")[0], r, e);
  return { status: res.status, body: (await res.json()) as any };
}
function key() {
  const seed = ed25519.utils.randomPrivateKey();
  const address = bs58.encode(ed25519.getPublicKey(seed));
  const sign = (msg: string) => Buffer.from(ed25519.sign(new TextEncoder().encode(msg), seed)).toString("base64");
  return { address, sign };
}
async function redeemBody(code: string, k = key()) {
  const hash = await sha256Hex(new TextEncoder().encode(normalizeCode(code)!));
  return { k, body: { code, address: k.address, signature: k.sign(passRedeemMessage(k.address, hash)) } };
}
async function issued(e: E) {
  const c = await call(e, "/api/pass/create", "POST", { label: "NifteeNFT" }, true);
  expect(c.status).toBe(201);
  const { k, body } = await redeemBody(c.body.code);
  expect((await call(e, "/api/pass/redeem", "POST", body)).status).toBe(200);
  return { id: c.body.id as string, k };
}

describe("codes and labels", () => {
  it("normalizes what a person types", () => {
    expect(normalizeCode("MONKE-AB12-CD34-EF56-GH78")).toBe("AB12CD34EF56GH78");
    expect(normalizeCode(" monke ab12 cd34 ef56 gh78 ")).toBe("AB12CD34EF56GH78");
    expect(normalizeCode("ab12cd34ef56gh7O")).toBe("AB12CD34EF56GH70"); // O → 0
    expect(normalizeCode("AB12")).toBeNull();
    expect(normalizeCode(42)).toBeNull();
    expect(formatCode("AB12CD34EF56GH78")).toBe("MONKE-AB12-CD34-EF56-GH78");
  });
  it("labels: hidden characters stripped, 2–40", () => {
    expect(cleanLabel("Niftee​NFT")).toBe("NifteeNFT");
    expect(cleanLabel("x")).toBeNull();
    expect(cleanLabel("a".repeat(60))).toHaveLength(40);
  });
});

describe("issue and redeem", () => {
  it("create needs the bot key", async () => {
    expect((await call(env(), "/api/pass/create", "POST", { label: "NifteeNFT" })).status).toBe(401);
  });
  it("a redeemed address is a holder; the code works once", async () => {
    const e = env();
    const c = await call(e, "/api/pass/create", "POST", { label: "NifteeNFT" }, true);
    expect(c.body.code).toMatch(/^MONKE-(?:[0-9A-Z]{4}-){3}[0-9A-Z]{4}$/);
    const { k, body } = await redeemBody(c.body.code);
    const r = await call(e, "/api/pass/redeem", "POST", body);
    expect(r).toEqual({ status: 200, body: { ok: true, id: c.body.id, label: "NifteeNFT" } });
    expect((await activePass(e.DEVICE_INTEGRITY, k.address))?.label).toBe("NifteeNFT");
    expect((await call(e, `/api/pass/check?address=${k.address}`, "GET", undefined, true)).body).toMatchObject({ active: true, label: "NifteeNFT" });
    const again = await redeemBody(c.body.code);
    expect((await call(e, "/api/pass/redeem", "POST", again.body)).status).toBe(404);
    expect([...e.DEVICE_INTEGRITY.m.keys()].some((k2) => k2.startsWith("pass:code:"))).toBe(false);
  });
  it("redeem must be signed by the key it registers", async () => {
    const e = env();
    const c = await call(e, "/api/pass/create", "POST", { label: "NifteeNFT" }, true);
    const { body } = await redeemBody(c.body.code);
    const other = key();
    expect((await call(e, "/api/pass/redeem", "POST", { ...body, address: other.address })).status).toBe(401);
    expect((await call(e, "/api/pass/redeem", "POST", { ...body, code: "MONKE-0000-0000-0000-0000" })).status).toBe(404);
    expect((await call(e, "/api/pass/redeem", "POST", body)).status).toBe(200); // the real one still works
  });
  it("revoke switches the holder check off", async () => {
    const e = env();
    const { id, k } = await issued(e);
    expect((await call(e, "/api/pass/revoke", "POST", { id }, true)).body).toEqual({ ok: true, id, address: k.address });
    expect(await activePass(e.DEVICE_INTEGRITY, k.address)).toBeNull();
    const list = await call(e, "/api/pass/list", "GET", undefined, true);
    expect(list.body.passes[0]).toMatchObject({ id, address: k.address });
    expect(list.body.passes[0].revokedAt).toBeGreaterThan(0);
  });
  it("monke assignment: bot only, valid wallet, stored on the pass, can be cleared", async () => {
    const e = env();
    const { id, k } = await issued(e);
    const wallet = key().address;
    expect((await call(e, "/api/pass/monke", "POST", { id, wallet })).status).toBe(401);
    expect((await call(e, "/api/pass/monke", "POST", { id, wallet: "nope" }, true)).status).toBe(400);
    expect((await call(e, "/api/pass/monke", "POST", { id: "zzzzzz", wallet }, true)).status).toBe(404);
    expect((await call(e, "/api/pass/monke", "POST", { id, wallet }, true)).body).toEqual({ ok: true, id });
    expect((await activePass(e.DEVICE_INTEGRITY, k.address))?.monkeWallet).toBe(wallet);
    await call(e, "/api/pass/monke", "POST", { id, wallet: null }, true);
    expect((await activePass(e.DEVICE_INTEGRITY, k.address))?.monkeWallet).toBeUndefined();
  });
  it("activePass ignores junk", async () => {
    expect(await activePass(memKV(), "not-an-address")).toBeNull();
  });
});

describe("scan-to-link relay", () => {
  const PUB = "A".repeat(43);
  it("receiver-shows: only an active pass can deliver, the box is read once", async () => {
    const e = env();
    const { k } = await issued(e);
    const writes = e.DEVICE_INTEGRITY.m.size;
    const s = await call(e, "/api/pass/link/start", "POST", { mode: "r", pub: PUB });
    expect(s.status).toBe(201);
    expect(e.DEVICE_INTEGRITY.m.size).toBe(writes); // no KV write without a pass signature
    const id = s.body.id as string;
    expect((await call(e, `/api/pass/link/${id}`)).body).toEqual({ pending: true });
    const stranger = key();
    expect((await call(e, "/api/pass/link/complete", "POST", { id, box: "abc", address: stranger.address, signature: stranger.sign(passLinkMessage(id)) })).status).toBe(403);
    expect((await call(e, "/api/pass/link/complete", "POST", { id, box: "abc", address: k.address, signature: stranger.sign(passLinkMessage(id)) })).status).toBe(401);
    expect((await call(e, "/api/pass/link/complete", "POST", { id, box: "sealed_box", address: k.address, signature: k.sign(passLinkMessage(id)) })).status).toBe(200);
    expect((await call(e, "/api/pass/link/complete", "POST", { id, box: "other", address: k.address, signature: k.sign(passLinkMessage(id)) })).status).toBe(410);
    expect((await call(e, `/api/pass/link/${id}`)).body).toEqual({ box: "sealed_box" });
    expect((await call(e, `/api/pass/link/${id}`)).body).toEqual({ pending: true });
  });
  it("sender-shows: start needs the pass key over the box", async () => {
    const e = env();
    const { k } = await issued(e);
    const box = "sealed_box_2";
    const what = (await sha256Hex(new TextEncoder().encode(box))).slice(0, 32);
    expect((await call(e, "/api/pass/link/start", "POST", { mode: "s", box, address: k.address, signature: k.sign(passLinkMessage("x")) })).status).toBe(401);
    const s = await call(e, "/api/pass/link/start", "POST", { mode: "s", box, address: k.address, signature: k.sign(passLinkMessage(what)) });
    expect(s.status).toBe(201);
    expect((await call(e, `/api/pass/link/${s.body.id}`)).body).toEqual({ box });
  });
  it("rejects bad keys and oversized boxes", async () => {
    const e = env();
    expect((await call(e, "/api/pass/link/start", "POST", { mode: "r", pub: "short" })).status).toBe(400);
    const { k } = await issued(e);
    expect((await call(e, "/api/pass/link/start", "POST", { mode: "s", box: "a".repeat(2000), address: k.address, signature: "x" })).status).toBe(400);
  });
});
