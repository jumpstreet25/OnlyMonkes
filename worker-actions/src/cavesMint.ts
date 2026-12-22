/**
 * MonkeCaves item minter (2026-12-19). Every purchased or claimed item is a soulbound compressed NFT:
 * a Bubblegum V2 leaf in one Core collection that is frozen forever (PermanentFreezeDelegate frozen:true,
 * authority None), so no holder can transfer or sell it. The minting key (secret CAVES_MINT_KEY) is the
 * tree creator and the collection authority and pays the network fee, about 0.0001 SOL per item.
 *
 * Until CAVES_ITEM_TREE, CAVES_ITEM_COLLECTION and CAVES_MINT_KEY are set, minting is off and purchases
 * simply stay "pending" in the buyer's entitlements (access is never held back by the mint).
 *
 * Proven on a local chain with the real mainnet programs (.claude/founders-mint-test) and on mainnet
 * (test collection, transfer rejected with CollectionIsFrozen).
 */

import bs58 from "bs58";
import { createUmi } from "@metaplex-foundation/umi-bundle-defaults";
import { keypairIdentity, publicKey, type Umi, type TransactionBuilder } from "@metaplex-foundation/umi";
import { mplBubblegum, mintV2, fetchTreeConfigFromSeeds, findLeafAssetIdPda } from "@metaplex-foundation/mpl-bubblegum";

export interface MintEnv { CAVES_MINT_KEY?: string; CAVES_ITEM_TREE?: string; CAVES_ITEM_COLLECTION?: string }

/** What an item is called in a wallet. The sku list is the shop catalog plus the Founders Pack. */
export const ITEM_NAMES: Record<string, string> = {
  founders_pack: "MonkeCaves Founders Pack",
  unlock_full: "MonkeCaves Full Game",
  unlock_royale: "MonkeCaves Jungle Royale",
  clip_1: "Banana Clip I",
  clip_2: "Banana Clip II",
  clip_3: "Banana Clip III",
  finish_chrome: "MonkeCaves Chrome Finish",
  finish_gold: "MonkeCaves Gold Finish",
  finish_holo: "MonkeCaves Holo Finish",
  finish_neon: "MonkeCaves Neon Finish",
  finish_camo: "MonkeCaves Camo Finish",
  tracer_pack: "MonkeCaves Tracer Colours",
  gun_pistol: "MonkeCaves Pistol Look",
  gun_rifle: "MonkeCaves Rifle Look",
  gun_cannon: "MonkeCaves Cannon Look",
  gun_staff: "MonkeCaves Staff Look",
  gun_tube: "MonkeCaves Tube Look",
  gun_blade: "MonkeCaves Blade Look",
  flash_pack: "MonkeCaves Muzzle Flash Colours",
  spark_pack: "MonkeCaves Impact Sparks",
  kill_pack: "MonkeCaves Kill Sounds",
  cross_pack: "MonkeCaves Crosshair Styles",
  hud_pack: "MonkeCaves HUD Frames",
  bundle_jungle: "MonkeCaves Jungle Set",
  bundle_neon: "MonkeCaves Neon Set",
};
/** Items that become an NFT. Anything else an entitlement holds (granted clips in a pack) is access only. */
export const MINTABLE = new Set(Object.keys(ITEM_NAMES));
export const itemUri = (sku: string) => `https://media.onlymonkes.app/caves/items/${sku}.json`;

export const mintConfigured = (env: MintEnv) => !!(env.CAVES_MINT_KEY && env.CAVES_ITEM_TREE && env.CAVES_ITEM_COLLECTION);

/** The mint transaction for one item. Pure: no network (the umi RPC is only consulted when sending). */
export function mintBuilder(umi: Umi, p: { owner: string; sku: string; tree: string; collection: string }): TransactionBuilder {
  const name = ITEM_NAMES[p.sku];
  if (!name) throw new Error(`not a mintable item: ${p.sku}`);
  return mintV2(umi, {
    leafOwner: publicKey(p.owner),
    merkleTree: publicKey(p.tree),
    coreCollection: publicKey(p.collection),
    metadata: { name, symbol: "MCAVE", uri: itemUri(p.sku), sellerFeeBasisPoints: 0, collection: publicKey(p.collection), creators: [], primarySaleHappened: false, isMutable: true } as any,
  });
}

/**
 * Mints one item to `owner` and returns its asset id. Callers must run one mint at a time (the leaf index
 * is read from the tree before sending): CavesLedger serialises them.
 */
export async function mintItem(env: MintEnv, rpcUrl: string, owner: string, sku: string): Promise<{ assetId: string; signature: string }> {
  if (!mintConfigured(env)) throw new Error("minter not configured");
  const umi = createUmi(rpcUrl).use(mplBubblegum());
  const key = Uint8Array.from(JSON.parse(env.CAVES_MINT_KEY!) as number[]);
  umi.use(keypairIdentity(umi.eddsa.createKeypairFromSecretKey(key)));
  const tree = env.CAVES_ITEM_TREE!, collection = env.CAVES_ITEM_COLLECTION!;
  const cfg = await fetchTreeConfigFromSeeds(umi, { merkleTree: publicKey(tree) });
  const leafIndex = Number(cfg.numMinted);
  const r = await mintBuilder(umi, { owner, sku, tree, collection }).sendAndConfirm(umi, { confirm: { commitment: "confirmed" } });
  if (r.result.value.err) throw new Error("mint failed on chain");
  const assetId = findLeafAssetIdPda(umi, { merkleTree: publicKey(tree), leafIndex })[0];
  return { assetId: String(assetId), signature: bs58.encode(r.signature) };
}
