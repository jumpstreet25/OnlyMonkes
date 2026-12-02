jest.mock("@react-native-async-storage/async-storage", () => ({ getItem: jest.fn(), setItem: jest.fn(() => Promise.resolve()) }));
import { reconcileOpens } from "@/store/tradesStore";

const open = (mint: string, openedAt: number) => ({ id: mint, token: mint, mint, openedAt } as any);
const snap = (mints: string[], ts: number) => ({ positions: mints.map((mint) => ({ mint })), ts } as any);

describe("reconcileOpens", () => {
  test("drops ghost bags the bot no longer holds", () => {
    const opens = [open("NOS", 100), open("ANTFUN", 200), open("ORE", 300)];
    expect(reconcileOpens(opens, snap(["ORE"], 1000)).map((o) => o.mint)).toEqual(["ORE"]);
  });
  test("keeps a buy that landed after the snapshot", () => {
    expect(reconcileOpens([open("NEW", 2000)], snap([], 1000)).map((o) => o.mint)).toEqual(["NEW"]);
  });
});
