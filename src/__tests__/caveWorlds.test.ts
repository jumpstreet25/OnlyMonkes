import { CAVE_WORLDS, caveWorldFor } from "@/lib/caveWorlds";

describe("cave card worlds", () => {
  test("every cave 1-10 has a world; none yet means no background", () => {
    for (let c = 1; c <= 10; c++) expect(CAVE_WORLDS[c]?.colors).toHaveLength(3);
    expect(caveWorldFor(0)).toBeNull();
    expect(caveWorldFor(undefined)).toBeNull();
    expect(caveWorldFor("3")).toBeNull();
  });
  test("the last cave beaten picks the world, capped at 10", () => {
    expect(caveWorldFor(7)?.world.name).toBe("Notification Center");
    expect(caveWorldFor(10)?.world.name).toBe("Big Tech HQ");
    expect(caveWorldFor(40)?.cave).toBe(10);
  });
});
