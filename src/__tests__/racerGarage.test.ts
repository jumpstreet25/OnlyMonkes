import AsyncStorage from "@react-native-async-storage/async-storage";

jest.mock("@/lib/royaleProof", () => ({ holderGameProof: jest.fn() }));
const mockPay = jest.fn(async () => "sig");
jest.mock("@/lib/solana", () => ({ sendShopPaymentMulti: (...a: unknown[]) => (mockPay as any)(...a) }));
jest.mock("@/lib/constants", () => ({ DEV_ADMIN_WALLET: "dev-wallet", SKR_DISCOUNT_PCT: 0.1 }));
jest.mock("@/store/appStore", () => {
  const state = { setBananaBalance: jest.fn(), verifiedNft: null, allNfts: [] };
  return { useAppStore: { getState: () => state } };
});

import { addBananas, getBananaBalance } from "@/lib/bananaRewards";
import { loadShopState, mergeOwnedItems } from "@/lib/bananaShop";
import { buyKartItem, buyKartSet, kartItemBuyable, racerGarage } from "@/lib/racer/run";
import { KART_ITEMS, KART_SETS, KART_USD, kartSetQuote } from "@/lib/racer/kartItems";

describe("MonkeKart garage", () => {
  beforeEach(() => { mockPay.mockClear(); return AsyncStorage.clear(); });

  it("charges bananas + $2 once, and refuses unknown items or a short balance", async () => {
    await addBananas(200);
    let g = await buyKartItem("kart_wheels_gold", "SKR");
    expect(mockPay).toHaveBeenCalledWith(KART_USD, "SKR");
    expect(g).toMatchObject({ type: "racerGarage", bought: "kart_wheels_gold", owned: ["kart_wheels_gold"], balance: 200 - KART_ITEMS.kart_wheels_gold, usd: 2 });
    g = await buyKartItem("kart_wheels_gold", "SOL");
    expect(mockPay).toHaveBeenCalledTimes(1);
    expect(await getBananaBalance()).toBe(50);
    expect((await buyKartItem("kart_trail_rainbow", "USDC")).error).toBe("not enough bananas");
    expect((await buyKartItem("bubble_x", "USDC")).error).toBeTruthy();
    expect(mockPay).toHaveBeenCalledTimes(1);
    expect(await getBananaBalance()).toBe(50);
    expect((await racerGarage()).owned).toEqual(["kart_wheels_gold"]);
  });

  it("a declined or failed payment gives the bananas back and doesn't unlock the look", async () => {
    await addBananas(100);
    mockPay.mockRejectedValueOnce(new Error("User cancelled"));
    expect((await buyKartItem("kart_horn_honk", "SOL")).error).toBe("payment cancelled");
    mockPay.mockRejectedValueOnce(new Error("insufficient SOL"));
    expect((await buyKartItem("kart_horn_honk", "SOL")).error).toMatch(/payment failed/);
    expect(await getBananaBalance()).toBe(100);
    expect((await racerGarage()).owned).not.toContain("kart_horn_honk");
    expect(await kartItemBuyable("kart_horn_honk")).toBeNull();
  });

  it("kart looks sync between phones like shop items; made-up ids don't", async () => {
    await mergeOwnedItems(["kart_horn_air", "kart_free_speed"]);
    const owned = (await loadShopState()).owned;
    expect(owned).toContain("kart_horn_air");
    expect(owned).not.toContain("kart_free_speed");
  });

  it("every set piece is a real look and sets price the missing pieces at 20% off", () => {
    for (const set of KART_SETS) for (const id of set.pieces) expect(KART_ITEMS[id]).toBeGreaterThan(0);
    const gold = kartSetQuote("gold", [])!;
    const full = KART_SETS.find((x) => x.id === "gold")!.pieces.reduce((n, id) => n + KART_ITEMS[id], 0);
    expect(gold).toMatchObject({ bananas: Math.round(full * 0.8), usd: 6.4, missing: expect.arrayContaining(["kart_gear_crown"]) });
    expect(kartSetQuote("gold", ["kart_wheels_gold", "kart_flame_gold"])).toMatchObject({ usd: 3.2 });
    expect(kartSetQuote("gold", ["kart_wheels_gold", "kart_flame_gold", "kart_gear_crown"])).toBeNull();
    expect(kartSetQuote("nope", [])).toBeNull();
  });

  it("buys a set's missing pieces in one payment and refunds on failure", async () => {
    await mergeOwnedItems(["kart_wheels_gold"]);
    const q = kartSetQuote("gold", ["kart_wheels_gold"])!;
    await addBananas(q.bananas + 10);
    mockPay.mockRejectedValueOnce(new Error("User declined"));
    expect((await buyKartSet("gold", "SKR")).error).toBe("payment cancelled");
    expect(await getBananaBalance()).toBe(q.bananas + 10);
    const g = await buyKartSet("gold", "SKR");
    expect(mockPay).toHaveBeenLastCalledWith(q.usd, "SKR");
    expect(g).toMatchObject({ boughtSet: "gold", balance: 10 });
    expect(g.owned).toEqual(expect.arrayContaining(["kart_flame_gold", "kart_gear_crown", "kart_finish_fireworks"]));
    expect((await buyKartSet("gold", "SKR")).error).toBeTruthy();
    expect(mockPay).toHaveBeenCalledTimes(2);
  });
});
