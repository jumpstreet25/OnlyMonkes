jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: async () => null, setItem: async () => {} }));
import { decideReport, reportKey } from "@/lib/reportLimit";

describe("reportLimit", () => {
  it("reports once per window per key", () => {
    let m: Record<string, number> = {};
    const a = decideReport(m, "k", 3600_000, 1_000); expect(a.report).toBe(true); m = a.next;
    expect(decideReport(m, "k", 3600_000, 1_000 + 60_000).report).toBe(false);
    expect(decideReport(m, "other", 3600_000, 2_000).report).toBe(true);
    expect(decideReport(m, "k", 3600_000, 1_000 + 3600_000).report).toBe(true);
  });
  it("a clock that went backwards does not mute forever", () => {
    expect(decideReport({ k: 10_000 }, "k", 3600_000, 5_000).report).toBe(true);
  });
  it("keeps at most 50 keys, dropping the oldest", () => {
    let m: Record<string, number> = {};
    for (let i = 0; i < 60; i++) m = decideReport(m, `k${i}`, 1000, i).next;
    expect(Object.keys(m)).toHaveLength(50);
    expect(m.k0).toBeUndefined(); expect(m.k59).toBe(59);
  });
  it("groups messages that differ only in numbers", () => {
    expect(reportKey("x", "next try in 15s")).toBe(reportKey("x", "next try in 300s"));
  });
});
