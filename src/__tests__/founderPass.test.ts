/** @jest-environment node */
import { ed25519 } from "@noble/curves/ed25519";
import bs58 from "bs58";
import * as native from "@/lib/founderPass/cipher";
import * as web from "@/lib/founderPass/cipher.web";
import * as fp from "@/lib/founderPass";

// A tiny stand-in for the worker relay (worker-actions/src/founderPass.ts has its own tests).
type Slot = { mode: string; pub?: string; box?: string };
const slots = new Map<string, Slot>();
const redeemed: { code: string; address: string; signature: string }[] = [];
let nextId = 0;

function reply(body: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => body } as unknown as Response;
}
(global as any).fetch = jest.fn(async (url: string, init?: RequestInit) => {
  const path = new URL(url).pathname;
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (path === "/api/pass/redeem") { redeemed.push(body); return reply({ ok: true, label: "NifteeNFT" }); }
  if (path === "/api/pass/link/start") {
    const id = String(++nextId).padStart(24, "0");
    slots.set(id, body.mode === "r" ? { mode: "r", pub: body.pub } : { mode: "s", box: body.box });
    return reply({ id }, 201);
  }
  if (path === "/api/pass/link/complete") { slots.get(body.id)!.box = body.box; return reply({ ok: true }); }
  const m = path.match(/^\/api\/pass\/link\/(\w+)$/);
  if (m) {
    const s = slots.get(m[1]);
    if (!s) return reply({ error: "link expired" }, 410);
    if (!s.box) return reply({ pending: true });
    slots.delete(m[1]);
    return reply({ box: s.box });
  }
  return reply({ error: "not found" }, 404);
});

const freshModule = async () => fp;

describe("cipher", () => {
  it("the app and the web open each other's boxes", async () => {
    const key = crypto.getRandomValues(new Uint8Array(32));
    const msg = new TextEncoder().encode("monke");
    expect(new TextDecoder().decode(await web.open(key, await native.seal(key, msg)))).toBe("monke");
    expect(new TextDecoder().decode(await native.open(key, await web.seal(key, msg)))).toBe("monke");
    const box = await native.seal(key, msg);
    box[box.length - 1] ^= 1;
    await expect(native.open(key, box)).rejects.toThrow();
  });
});

describe("founder pass", () => {
  it("normalizes codes like the worker", async () => {
    expect(fp.normalizeCode("monke-ab12-cd34-ef56-gh7o")).toBe("AB12CD34EF56GH70");
    expect(fp.normalizeCode("nope")).toBeNull();
  });

  it("redeem makes a key here, signs for it, and the key then signs as the account", async () => {
    await fp.forgetPass();
    const pass = await fp.redeemPassCode("MONKE-AB12-CD34-EF56-GH78");
    expect(pass.label).toBe("NifteeNFT");
    const sent = redeemed[redeemed.length - 1];
    expect(sent.address).toBe(pass.address);
    expect(sent.code).toBe("AB12CD34EF56GH78");
    const msg = new TextEncoder().encode("hello");
    const sig = await fp.passSign(pass.address, msg);
    expect(ed25519.verify(sig!, msg, bs58.decode(pass.address))).toBe(true);
    expect(await fp.passSign("SomeOtherWallet1111111111111111111111111111", msg)).toBeNull();
    expect(fp.passAddressSync()).toBe(pass.address);
  });

  it("rejects a bad code before calling the worker", async () => {
    await expect(fp.redeemPassCode("hello")).rejects.toThrow(/pass code/);
  });

  it("receiver-shows link moves the same key; the check code matches on both screens", async () => {
    await fp.forgetPass();
    const original = await fp.redeemPassCode("MONKE-AB12-CD34-EF56-GH79");
    // New device: shows the QR.
    const recv = await fp.startReceive();
    const qr = fp.parseLinkQr(recv.qr)!;
    expect(qr.mode).toBe("r");
    expect(fp.linkCheckCode(qr.id)).toBe(recv.check);
    expect(await fp.pollReceive(recv.id, recv.priv)).toBeNull();
    // Old device scans and sends.
    await fp.sendToReceiver(qr);
    await fp.forgetPass(); // simulate the new device's empty store
    const got = await fp.pollReceive(recv.id, recv.priv);
    expect(got).toEqual(original);
    expect((await fp.loadPass())?.address).toBe(original.address);
  });

  it("sender-shows link: the key is only in the QR", async () => {
    await fp.forgetPass();
    const original = await fp.redeemPassCode("MONKE-AB12-CD34-EF56-GH7A");
    const { qr } = await fp.startSend();
    const parsed = fp.parseLinkQr(qr)!;
    expect(parsed.mode).toBe("s");
    await fp.forgetPass();
    const wrong = { ...parsed, key: fp.toB64url(new Uint8Array(32)) };
    await expect(fp.receiveFromSender({ ...parsed })).resolves.toEqual(original);
    await expect(fp.receiveFromSender(wrong)).rejects.toThrow(); // box already read once
  });

  it("refuses a box that doesn't hold a pass", async () => {
    expect((await freshModule()).parseLinkQr("https://evil.example")).toBeNull();
  });
});
