/** Web chat token (src/web/webAuth.ts, 2026-12-06): refreshed on every visit, never a wallet prompt from the XMTP callback. */
const mockStore: Record<string, string> = {};
jest.mock("expo-secure-store", () => ({
  getItemAsync: async (k: string) => mockStore[k] ?? null,
  setItemAsync: async (k: string, v: string) => { mockStore[k] = v; },
  deleteItemAsync: async (k: string) => { delete mockStore[k]; },
}));
const mockWallet = { getSelectedWallet: jest.fn(), connectWallet: jest.fn(), signMessageRaw: jest.fn() };
jest.mock("@/web/walletStandard", () => mockWallet);

import { getXmtpCredential, WEB_SIGN_IN_EXPIRED } from "@/web/webAuth";

const now = () => Math.floor(Date.now() / 1000);
const put = (expiresAt: number) => { mockStore.om_web_xmtp_token = JSON.stringify({ token: "old", expiresAt, wallet: "W", tier: "holder" }); };

describe("web chat sign-in token", () => {
  beforeEach(() => { for (const k of Object.keys(mockStore)) delete mockStore[k]; jest.clearAllMocks(); });

  it("an expired token asks for a fresh login and never opens the wallet", async () => {
    put(now() - 10);
    global.fetch = jest.fn() as any;
    await expect(getXmtpCredential()).rejects.toThrow(WEB_SIGN_IN_EXPIRED);
    expect(mockWallet.getSelectedWallet).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("no saved sign-in at all asks for a login too", async () => {
    await expect(getXmtpCredential()).rejects.toThrow(WEB_SIGN_IN_EXPIRED);
  });

  it("a token a few hours old is refreshed (daily visitors never sign again)", async () => {
    put(now() + 20 * 3600);
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ token: "new", expiresAt: now() + 24 * 3600, tier: "holder" }) })) as any;
    expect((await getXmtpCredential()).value).toBe("Bearer new");
    expect(JSON.parse(mockStore.om_web_xmtp_token).token).toBe("new");
  });

  it("a refresh that fails for a moment keeps the old token", async () => {
    put(now() + 20 * 3600);
    global.fetch = jest.fn(async () => ({ ok: false, status: 503, json: async () => ({ error: "try again" }) })) as any;
    expect((await getXmtpCredential()).value).toBe("Bearer old");
  });
});
