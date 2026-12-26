import { nftTreasuryValue } from "../src/treasuryValue";

describe("nftTreasuryValue", () => {
  it("adds each vault monke at the floor to the token total", () => {
    const v = nftTreasuryValue(6, 60, 480, { floorSol: 0.76, listSol: 0.71, source: "tensor", at: 1 });
    expect(v.valueUsd).toBeCloseTo(273.6, 1);
    expect(v.lowestListingUsd).toBeCloseTo(255.6, 1);
    expect(v.totalWithNftsUsd).toBeCloseTo(753.6, 1);
    expect(v.floorUsd).toBeCloseTo(45.6, 1);
  });
  it("falls back to tokens only when there is no floor or price", () => {
    expect(nftTreasuryValue(6, 60, 480, null).totalWithNftsUsd).toBe(480);
    expect(nftTreasuryValue(6, null, 480, { floorSol: 0.76, source: "tensor", at: 1 }).valueUsd).toBeNull();
    expect(nftTreasuryValue(0, 60, 480, { floorSol: 0.76, source: "tensor", at: 1 }).totalWithNftsUsd).toBe(480);
  });
});
