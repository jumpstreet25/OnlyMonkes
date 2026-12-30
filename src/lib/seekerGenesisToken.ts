/**
 * seekerGenesisToken.ts — ownership check for the Seeker Genesis Token (SGT).
 *
 * Two callers, two trust levels:
 *  - Data Oracle consent copy (original use): informational only, NOT a hard gate —
 *    SGTs are transferable Token-2022 NFTs, so holding one only proves the connected
 *    wallet holds a token that was minted to *some* genuine Seeker at some point, not
 *    that THIS specific device is that Seeker.
 *  - genesisTokenVerification.ts's Genesis Chat gate (added 2026-08-20): SGT is
 *    soulbound to the Seeker (not sold on markets). The gate checks that THIS
 *    connected wallet currently holds it. Periodic re-check is for wallet-switch
 *    / stale session flags, not for a resale path.
 *
 * SGT mint authority confirmed against docs.solanamobile.com/marketing/engaging-seeker-users
 * (2026-08-20): GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4.
 */

import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { HELIUS_RPC_URL } from "./constants";

const SGT_MINT_AUTHORITY = "GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4";
const CACHE_TTL_MS = 6 * 3600 * 1000;

let _cache: { wallet: string; hasSgt: boolean; checkedAt: number } | null = null;

/**
 * The wallet's Token-2022 mints. Agave 5.0 (mainnet ~2027-01-25) removes getTokenAccountsByOwner; when it
 * fails, the wallet's group-member NFTs come from the indexer instead. Either way the caller checks the
 * mint authority on chain, so a look-alike never passes.
 */
async function token2022Mints(connection: Connection, wallet: string): Promise<string[]> {
  try {
    const resp = await connection.getParsedTokenAccountsByOwner(new PublicKey(wallet), { programId: TOKEN_2022_PROGRAM_ID });
    return resp.value
      .map((a) => a.account.data.parsed?.info?.mint as string | undefined)
      .filter((m): m is string => !!m);
  } catch {
    const res = await fetch(HELIUS_RPC_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: "sgt", method: "getAssetsByOwner", params: { ownerAddress: wallet, page: 1, limit: 1000, displayOptions: { showFungible: false } } }),
    });
    const items = (await res.json())?.result?.items;
    if (!Array.isArray(items)) throw new Error("no asset list");
    return items.filter((a: any) => typeof a?.id === "string" && !a.burnt && a.mint_extensions?.token_group_member).map((a: any) => a.id);
  }
}

export async function hasSeekerGenesisToken(walletAddress: string): Promise<boolean> {
  if (_cache && _cache.wallet === walletAddress && Date.now() - _cache.checkedAt < CACHE_TTL_MS) {
    return _cache.hasSgt;
  }
  try {
    const connection = new Connection(HELIUS_RPC_URL, "confirmed");
    const mints = await token2022Mints(connection, walletAddress);
    if (mints.length === 0) {
      _cache = { wallet: walletAddress, hasSgt: false, checkedAt: Date.now() };
      return false;
    }

    const mintInfos = await connection.getMultipleParsedAccounts(mints.slice(0, 100).map((m) => new PublicKey(m)));
    const hasSgt = mintInfos.value.some((info) => {
      const parsed = (info?.data as { parsed?: { info?: { mintAuthority?: string } } } | undefined)?.parsed;
      return parsed?.info?.mintAuthority === SGT_MINT_AUTHORITY;
    });

    _cache = { wallet: walletAddress, hasSgt, checkedAt: Date.now() };
    return hasSgt;
  } catch {
    // Informational only — fail closed to "unknown/false", never throw into a gating path.
    return false;
  }
}
