jest.mock("@/lib/royaleProof", () => ({ holderGameProof: jest.fn() }));
jest.mock("@/lib/cavesBananas", () => ({ collectCavesBananas: jest.fn() }));
import { claimable, cleanQuestCard } from "@/lib/weeklyQuests";

const good = {
  week: "2026-W52", closes: 1_800_000_000_000,
  quests: [
    { id: "caves", need: 2, have: 2, done: true, bananas: 40, claimed: false },
    { id: "kart", need: 2, have: 1, done: false, bananas: 40, claimed: false },
    { id: "arena", need: 1, have: 1, done: true, bananas: 40, claimed: true },
  ],
  bonus: { bananas: 100, done: false, claimed: false },
};

describe("weekly quest card data", () => {
  test("a good reply is kept and what is owed adds up", () => {
    const d = cleanQuestCard(good)!;
    expect(d.quests).toHaveLength(3);
    expect(claimable(d)).toBe(40); // caves finished and unclaimed; arena already claimed
  });
  test("the bonus counts once all three are done and it isn't claimed", () => {
    const d = cleanQuestCard({ ...good, quests: good.quests.map((q) => ({ ...q, have: q.need, done: true, claimed: false })), bonus: { bananas: 100, done: true, claimed: false } })!;
    expect(claimable(d)).toBe(40 * 3 + 100);
  });
  test("counts are capped; odd data drops the card", () => {
    expect(cleanQuestCard({ ...good, quests: [{ ...good.quests[0], have: 50 }] })!.quests[0].have).toBe(2);
    expect(cleanQuestCard(null)).toBeNull();
    expect(cleanQuestCard({ ...good, quests: [{ ...good.quests[0], id: "chess" }] })).toBeNull();
    expect(cleanQuestCard({ ...good, quests: [{ ...good.quests[0], bananas: 99999 }] })).toBeNull();
    expect(cleanQuestCard({ ...good, quests: [] })).toBeNull();
    expect(cleanQuestCard({ ...good, bonus: undefined })).toBeNull();
  });
});
