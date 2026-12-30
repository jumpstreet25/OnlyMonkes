import { webcrypto } from "crypto";

jest.mock("../src/index", () => ({}));
jest.mock("../src/livekitAuth", () => ({ walletFromDeviceProof: jest.fn() }));

import { handleFairPass, isFairPassPath, PASS_TTL_S } from "../src/fairPass";
import { walletFromDeviceProof } from "../src/livekitAuth";
import { publicLimitName } from "../src/publicLimits";
import { holderClaimsFromToken, issueToken, tradingClaimsFromToken } from "../src/webAuth";

if (!globalThis.crypto?.subtle) (globalThis as any).crypto = webcrypto;

let env: any;
beforeAll(async () => {
  const k = (await webcrypto.subtle.generateKey({ name: "Ed25519" } as any, true, ["sign", "verify"])) as any;
  env = { XMTP_JWT_PRIVATE_KEY: Buffer.from(await webcrypto.subtle.exportKey("pkcs8", k.privateKey)).toString("base64") };
});
const ask = async (body: unknown, e = env, method = "POST") => {
  const r = await handleFairPass({ method, json: async () => body } as any, e, {});
  return { status: r.status, ...((await r.json()) as any) };
};
const claims = (t: string) => JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString());

test("a holder's sign-in becomes a games pass that opens nothing else", async () => {
  const { token } = await issueToken(env, "WalletA", "monke");
  const r = await ask({ proof: { kind: "holder", token } });
  expect(r.status).toBe(200);
  expect(claims(r.pass)).toMatchObject({ aud: "om-play", sub: "WalletA", tier: "monke" });
  expect(r.expiresAt - Date.now() / 1000).toBeLessThanOrEqual(PASS_TTL_S);
  expect(await holderClaimsFromToken(env, r.pass)).toBeNull();
  expect(await tradingClaimsFromToken(env, r.pass)).toBeNull();
  // and a pass can't be swapped for a fresh one
  expect((await ask({ proof: { kind: "holder", token: r.pass } })).status).toBe(401);
});

test("a phone's hardware key works, only for a Saga Monke holder", async () => {
  const dev = walletFromDeviceProof as jest.Mock;
  dev.mockResolvedValueOnce({ wallet: "WalletB", tier: "sagaMonke" });
  expect(claims((await ask({ proof: { kind: "device" } })).pass).sub).toBe("WalletB");
  expect(dev.mock.calls[0][2]("N1")).toBe("OnlyMonkes Games\naction:pass\nnonce:N1");
  dev.mockResolvedValueOnce({ wallet: "WalletB", tier: "genesis" });
  expect(await ask({ proof: { kind: "device" } })).toMatchObject({ status: 403, reason: "not_holder" });
  dev.mockResolvedValueOnce({ error: "nonce expired", status: 401 });
  expect((await ask({ proof: { kind: "device" } })).status).toBe(401);
});

test("everyone else is refused", async () => {
  const { token } = await issueToken(env, "WalletC", "genesis");
  expect((await ask({ proof: { kind: "holder", token } })).status).toBe(403);
  for (const b of [null, {}, { proof: 5 }, { proof: { kind: "x" } }]) expect((await ask(b)).status).toBe(400);
  expect((await ask({ proof: { kind: "holder", token: "a.b.c" } })).status).toBe(401);
  expect((await ask({}, env, "GET")).status).toBe(405);
  expect((await ask({}, {})).status).toBe(503);
  expect(isFairPassPath("/api/play/pass") && !isFairPassPath("/api/play/streaks")).toBe(true);
  expect(publicLimitName("/api/play/pass")).toBe("gamespass");
});
