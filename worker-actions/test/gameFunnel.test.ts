jest.mock("../src/index", () => ({}));
import { parseFunnel } from "../src/gameFunnel";

describe("game funnel steps", () => {
  test("the demo ending and its two buttons count for MonkeCaves; unknown steps are dropped", () => {
    const r = parseFunnel({ game: "caves", dev: "seeker", mode: "demo", steps: ["open", "clear", "demoend", "getapp", "tensor", "nope"], secs: 120 });
    expect(r).not.toBeNull();
    expect(Object.keys(r!.g.steps).sort()).toEqual(["clear", "demoend", "getapp", "open", "tensor"]);
    expect(Object.keys(parseFunnel({ game: "racer", dev: "seeker", mode: "app", steps: ["demoend", "start"], secs: 5 })!.g.steps)).toEqual(["start"]);
  });
});
