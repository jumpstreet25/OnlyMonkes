import { cleanRows, cleanStreaks, cupWeek, dayName, fmtCave, fmtRace, monthDay, raceDay, utcDay, prevRaceDay, weekDays } from "@/lib/gameBoards";

describe("game boards", () => {
  test("times read like each game shows them", () => {
    expect(fmtRace(66083)).toBe("1:06.08");
    expect(fmtRace(9500)).toBe("0:09.50");
    expect(fmtCave(83456)).toBe("1:23.4");
    expect(fmtCave(5000)).toBe("0:05.0");
  });
  test("rows are cleaned and capped", () => {
    const rows = cleanRows([{ name: "x".repeat(40), n: 2431, t: 69250 }, { name: "bad" }, null, { n: "7", t: 70000 }, { name: "a", n: 1, t: 1 }], 2);
    expect(rows).toEqual([{ name: "x".repeat(24), n: 2431, t: 69250 }, { name: "Monke", n: null, t: 70000 }]);
    expect(cleanRows("nope", 5)).toEqual([]);
  });
  test("race day: local date from 3am, held on 2026-11-15 until then", () => {
    expect(raceDay(new Date(2026, 10, 14, 20))).toBe("2026-11-15");
    expect(raceDay(new Date(2026, 10, 16, 2, 59))).toBe("2026-11-15");
    expect(raceDay(new Date(2026, 10, 16, 3, 1))).toBe("2026-11-16");
    expect(raceDay(new Date(2026, 11, 25, 12))).toBe("2026-12-25");
  });
  test("UTC day", () => expect(utcDay(new Date("2026-11-13T23:30:00-05:00"))).toBe("2026-11-14"));
});

describe("prevRaceDay (MonkeKart 48 h)", () => {
  it("steps back one day, across months, never before the first board", () => {
    expect(prevRaceDay("2026-12-01")).toBe("2026-11-30");
    expect(prevRaceDay("2027-01-01")).toBe("2026-12-31");
    expect(prevRaceDay("2026-11-15")).toBeNull();
    expect(prevRaceDay("bad")).toBeNull();
  });
});

describe("week cup (2026-12-05)", () => {
  test("ISO week + Monday–Saturday, like worker racer.ts", () => {
    expect(cupWeek("2026-12-05")).toBe("2026-W49");
    expect(cupWeek("2026-12-06")).toBe("2026-W49"); // Sunday: catch-up day of the same week
    expect(cupWeek("2026-12-07")).toBe("2026-W50");
    expect(cupWeek("2027-01-01")).toBe("2026-W53");
    expect(weekDays("2026-W49")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(dayName("2026-11-30")).toBe("MON");
    expect(monthDay("2026-11-30")).toBe("NOV 30");
  });
  test("cup rows keep a sane tracks-done count", () => {
    expect(cleanRows([{ name: "a", n: 1, t: 5, done: 4 }, { name: "b", n: 2, t: 6, done: 99 }, { name: "c", n: 3, t: 7 }], 10).map((r) => r.done)).toEqual([4, 6, undefined]);
  });
});

describe("cleanStreaks", () => {
  test("keeps real streaks, caps at ten, bounds names", () => {
    const rows = [{ name: "Monke #252", n: 252, streak: 5, best: 7 }, { name: "x".repeat(40), n: "bad", streak: 3 }, { name: "One", n: 1, streak: 1, best: 1 }, null, { streak: "9" }];
    expect(cleanStreaks(rows)).toEqual([{ name: "Monke #252", n: 252, streak: 5, best: 7 }, { name: "x".repeat(24), n: null, streak: 3, best: 3 }]);
    expect(cleanStreaks("nope")).toEqual([]);
    expect(cleanStreaks(Array.from({ length: 30 }, () => ({ name: "a", n: 1, streak: 2, best: 2 })))).toHaveLength(10);
  });
});
