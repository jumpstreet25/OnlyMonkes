import { cavesBeaten, isCaveLegend } from "@/lib/caveChips";

describe("cave chips", () => {
  test("beaten caves are clamped to the 10 that exist", () => {
    expect(cavesBeaten(0)).toBe(0);
    expect(cavesBeaten(7)).toBe(7);
    expect(cavesBeaten(99)).toBe(10);
    expect(cavesBeaten(-3)).toBe(0);
    expect(cavesBeaten("9")).toBe(0);
    expect(cavesBeaten(null)).toBe(0);
    expect(cavesBeaten(2.5)).toBe(0);
  });
  test("Legendary only once cave 10 is beaten", () => {
    expect(isCaveLegend(9)).toBe(false);
    expect(isCaveLegend(10)).toBe(true);
    expect(isCaveLegend(undefined)).toBe(false);
  });
});
