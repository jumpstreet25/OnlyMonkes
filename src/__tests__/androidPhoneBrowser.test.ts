jest.mock("@/web/walletStandard", () => ({
  QR_WALLET_NAME: "qr", SEEKER_CONNECT_WALLET_NAME: "seeker",
  isAndroidBrowser: () => /Android/i.test(navigator.userAgent),
  listWallets: () => [], onWalletsChanged: () => () => {}, selectWallet: () => {}, skippedWallets: () => [],
}));
import { isAndroidPhoneBrowser } from "@/hooks/useWalletChoices.web";

function setNav(ua: string, uaData?: { mobile?: boolean }) {
  Object.defineProperty(global, "navigator", { value: { userAgent: ua, userAgentData: uaData }, configurable: true });
}

describe("isAndroidPhoneBrowser (who gets the code / scan logins)", () => {
  it("a Seeker / Android phone's Chrome is a phone", () => {
    setNav("Mozilla/5.0 (Linux; Android 10; K) Chrome/133.0.0.0 Mobile Safari/537.36", { mobile: true });
    expect(isAndroidPhoneBrowser()).toBe(true);
  });
  it("the PSG1 handheld (Chromium says mobile: false) logs in like a computer", () => {
    setNav("Mozilla/5.0 (Linux; Android 10; K) Chrome/133.0.0.0 Safari/537.36", { mobile: false });
    expect(isAndroidPhoneBrowser()).toBe(false);
  });
  it("an Android browser without client hints stays a phone (unchanged behaviour)", () => {
    setNav("Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0");
    expect(isAndroidPhoneBrowser()).toBe(true);
  });
  it("a desktop browser is not an Android phone", () => {
    setNav("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/133.0.0.0 Safari/537.36", { mobile: false });
    expect(isAndroidPhoneBrowser()).toBe(false);
  });
});
