const mockKept = new Map<string, string>();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (k: string) => mockKept.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => { mockKept.set(k, v); }),
}));
jest.mock("@/lib/royaleProof", () => ({ holderGameProof: jest.fn(async () => ({ kind: "device" })) }));
let mockWallet: string | null = "W1", mockSaved: string | null = null;
jest.mock("@/store/appStore", () => ({ useAppStore: { getState: () => ({ wallet: mockWallet ? { address: mockWallet } : null }) } }));
jest.mock("@/lib/session", () => ({ signedInWallet: jest.fn(async () => mockWallet ?? mockSaved) }));

import { answerPassRequest, gamesPass, testParams } from "@/lib/gamesPass";
import { holderGameProof } from "@/lib/royaleProof";

const soon = () => Math.floor(Date.now() / 1000) + 24 * 3600;
const api = (ok: boolean, body: unknown) => { (globalThis as any).fetch = jest.fn(async () => ({ ok, json: async () => body })); return (globalThis as any).fetch as jest.Mock; };
beforeEach(() => { mockKept.clear(); mockWallet = "W1"; mockSaved = null; });

test("one request a day: the kept pass is used again, but never for another wallet", async () => {
  const f = api(true, { pass: "P1", expiresAt: soon() });
  expect(await Promise.all([gamesPass(), gamesPass()])).toEqual(["P1", "P1"]);
  expect(await gamesPass()).toBe("P1");
  expect(f).toHaveBeenCalledTimes(1);
  expect((holderGameProof as jest.Mock).mock.calls[0][1]).toBe(false); // never a wallet prompt
  mockWallet = "W2"; api(true, { pass: "P2", expiresAt: soon() });
  expect(await gamesPass()).toBe("P2");
});

test("a pass about to end is replaced", async () => {
  mockKept.set("om_games_pass_v1", JSON.stringify({ pass: "OLD", expiresAt: Math.floor(Date.now() / 1000) + 600, wallet: "W1" }));
  api(true, { pass: "NEW", expiresAt: soon() });
  expect(await gamesPass()).toBe("NEW");
});

test("not signed in or refused: a guest, without asking again for every game", async () => {
  mockWallet = null;
  expect(await gamesPass()).toBeNull();
  mockWallet = "W9"; const f = api(false, { error: "no" });
  expect(await gamesPass()).toBeNull(); expect(await gamesPass()).toBeNull();
  expect(f).toHaveBeenCalledTimes(1);
});

test("opened straight from a link: the saved sign-in is used", async () => {
  mockWallet = null; mockSaved = "W5"; api(true, { pass: "P5", expiresAt: soon() });
  expect(await gamesPass()).toBe("P5");
});

test("a guest is told why", async () => {
  const ask = async () => { const post = jest.fn(); answerPassRequest({ event: "pass" }, post); await new Promise((r) => setTimeout(r, 5)); return JSON.parse(post.mock.calls[0][0]); };
  mockWallet = null;
  expect(await ask()).toEqual({ type: "gamesPass", pass: null, why: "signed out" });
  mockWallet = "W6"; api(false, {});
  expect(await ask()).toEqual({ type: "gamesPass", pass: null, why: "sign-in not accepted" });
});

test("answers a game page's question only", async () => {
  api(true, { pass: "P3", expiresAt: soon() });
  const post = jest.fn();
  expect(answerPassRequest({ event: "run" }, post)).toBe(false);
  expect(answerPassRequest(null, post)).toBe(false);
  expect(answerPassRequest({ event: "pass" }, post)).toBe(true);
  await new Promise((r) => setTimeout(r, 5));
  expect(JSON.parse(post.mock.calls[0][0])).toEqual({ type: "gamesPass", pass: "P3", why: null });
});

test("only a well-formed test link is passed on", () => {
  expect(testParams({ monke: "1", k: "abcDEF12_-" })).toBe("&monke=1&k=abcDEF12_-");
  expect(testParams({ era: "2024", k: "abcDEF12_-" })).toBe("&era=2024&k=abcDEF12_-");
  for (const p of [{}, { monke: "3", k: "abcdefgh" }, { monke: "1" }, { era: "2024" }, { era: "24", k: "abcdefgh" }, { monke: "1", k: "a&x=1" }, { monke: ["1"], k: "abcdefgh" }]) expect(testParams(p)).toBe("");
});
