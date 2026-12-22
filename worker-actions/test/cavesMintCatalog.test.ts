import { readFileSync } from "fs";
import { join } from "path";
import { CATALOG } from "../src/cavesShop";

// cavesMint.ts pulls in ESM-only Metaplex packages jest can't load, so read its ITEM_NAMES keys from the source.
const src = readFileSync(join(__dirname, "../src/cavesMint.ts"), "utf8");
const block = /ITEM_NAMES: Record<string, string> = \{([\s\S]*?)\n\};/.exec(src)?.[1] ?? "";
const minted = new Set([...block.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]));

describe("every purchase becomes an NFT", () => {
  it("each item the shop can sell is in the mint list (cavesMint.ts ITEM_NAMES)", () => {
    expect(minted.size).toBeGreaterThan(5);
    const sellable = CATALOG.filter((s) => s.priceUsdCents != null && !s.soon).map((s) => s.id);
    expect(sellable.filter((id) => !minted.has(id))).toEqual([]);
  });
});
