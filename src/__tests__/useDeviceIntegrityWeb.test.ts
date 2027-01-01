/** A browser has no hardware key: the check must not run or report an error there (Sentry ONLYMONKES-1Y). */
const mockIssue = jest.fn();
const mockRecord = jest.fn();
const mockPlatform = { OS: "web" };
jest.mock("react", () => ({ useCallback: (f: unknown) => f }));
jest.mock("react-native", () => ({ get Platform() { return mockPlatform; } }));
jest.mock("@/store/appStore", () => ({ useAppStore: (pick: (s: unknown) => unknown) => pick({ wallet: { address: "TestWallet" } }) }));
jest.mock("@/hooks/useMobileWallet", () => ({ useMobileWallet: () => ({ signMessage: jest.fn() }) }));
jest.mock("@/lib/deviceIntegrity", () => ({ issueDeviceIntegrityAttestation: (...a: unknown[]) => mockIssue(...a) }));
jest.mock("@/lib/deviceReverify", () => ({ recordDeviceIntegrity: (...a: unknown[]) => mockRecord(...a) }));

import { useDeviceIntegrity } from "@/hooks/useDeviceIntegrity";

beforeEach(() => { mockIssue.mockReset().mockResolvedValue({ status: "clean" }); mockRecord.mockReset(); });

it("does nothing on the website, and never blocks chat", async () => {
  mockPlatform.OS = "web";
  const r = await useDeviceIntegrity().checkDeviceIntegrity();
  expect(r.status).toBe("unverified");
  expect(mockIssue).not.toHaveBeenCalled();
  expect(mockRecord).not.toHaveBeenCalled();
});

it("still checks and records on an Android phone", async () => {
  mockPlatform.OS = "android";
  expect((await useDeviceIntegrity().checkDeviceIntegrity()).status).toBe("clean");
  expect(mockIssue).toHaveBeenCalledTimes(1);
  expect(mockRecord).toHaveBeenCalledTimes(1);
});
