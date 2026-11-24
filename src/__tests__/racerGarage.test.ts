import AsyncStorage from "@react-native-async-storage/async-storage";

jest.mock("@/lib/royaleProof", () => ({ holderGameProof: jest.fn() }));
jest.mock("@/store/appStore", () => {
  const state = { setBananaBalance: jest.fn(), verifiedNft: null, allNfts: [] };
  return { useAppStore: { getState: () => state } };
});

import { addBananas, getBananaBalance } from "@/lib/bananaRewards";
import { loadShopState, mergeOwnedItems } from "@/lib/bananaShop";
import { buyKartItem, racerGarage } from "@/lib/racer/run";
import { KART_ITEMS } from "@/lib/racer/kartItems";

describe("MonkeKart garage", () => {
  beforeEach(() => AsyncStorage.clear());

  it("buys a kart look with bananas once, and refuses unknown items or a short balance", async () => {
    await addBananas(200);
    let g = await buyKartItem("kart_wheels_gold");
    expect(g).toMatchObject({ type: "racerGarage", bought: "kart_wheels_gold", owned: ["kart_wheels_gold"], balance: 200 - KART_ITEMS.kart_wheels_gold });
    g = await buyKartItem("kart_wheels_gold");
    expect(await getBananaBalance()).toBe(50);
    expect((await buyKartItem("kart_trail_rainbow")).error).toBe("not enough bananas");
    expect((await buyKartItem("bubble_x")).error).toBeTruthy();
    expect(await getBananaBalance()).toBe(50);
    expect((await racerGarage()).owned).toEqual(["kart_wheels_gold"]);
  });

  it("kart looks sync between phones like shop items; made-up ids don't", async () => {
    await mergeOwnedItems(["kart_horn_air", "kart_free_speed"]);
    const owned = (await loadShopState()).owned;
    expect(owned).toContain("kart_horn_air");
    expect(owned).not.toContain("kart_free_speed");
  });
});
