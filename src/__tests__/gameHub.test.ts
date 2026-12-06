import { dailyNumber } from "@/components/GameHubCard";

jest.mock("@/lib/constants", () => ({ FONTS: {}, THEME: {} }));
jest.mock("@/store/appStore", () => ({ useAppStore: () => ({}) }));
jest.mock("@/lib/cavesRun", () => ({ fetchCavesProgress: async () => null }));
jest.mock("@/lib/monkeMeme/monkeNumbers", () => ({ parseMonkeNumber: () => null }));

test("Daily Cave numbers match the game (#1 = 2026-12-05)", () => {
  expect(dailyNumber("2026-12-05")).toBe(1);
  expect(dailyNumber("2026-12-31")).toBe(27);
  expect(dailyNumber("2027-03-01")).toBe(87);
});
