/** Owner rule (2026-12-24): treasury value in USD = every token at USD value + each Saga Monke the wallet holds at the
 *  current Tensor buy-now floor. totalUsd stays tokens-only (the weekly income baseline reads it). Pure. */
export function nftTreasuryValue(
  count: number, solUsdPrice: number | null, tokensUsd: number,
  floor: { floorSol: number; listSol?: number; source: string; at: number } | null,
): { count: number; floorSol: number | null; floorUsd: number | null; valueUsd: number | null; lowestListingUsd: number | null; source: string | null; floorAt: number | null; totalWithNftsUsd: number } {
  const ok = count > 0 && floor && solUsdPrice && solUsdPrice > 0;
  const valueUsd = ok ? count * floor!.floorSol * solUsdPrice! : null;
  const listUsd = ok && floor!.listSol ? count * floor!.listSol * solUsdPrice! : null;
  return {
    count,
    floorSol: floor?.floorSol ?? null,
    floorUsd: ok ? Math.round(floor!.floorSol * solUsdPrice! * 100) / 100 : null,
    valueUsd: valueUsd === null ? null : Math.round(valueUsd * 100) / 100,
    lowestListingUsd: listUsd === null ? null : Math.round(listUsd * 100) / 100,
    source: floor?.source ?? null,
    floorAt: floor?.at ?? null,
    totalWithNftsUsd: Math.round((tokensUsd + (valueUsd ?? 0)) * 100) / 100,
  };
}
