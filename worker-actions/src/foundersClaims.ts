/** Founders Pack claim rules (pure; the state lives in CavesLedger). First 25 Saga Monke holders, one claim per wallet and per monke number, team wallets free of the count. */

export const FOUNDERS_SLOTS = 25;

export interface FoundersState { claims: Record<string, { n: number | null; at: number; team: boolean }>; nums: Record<number, string>; count: number }
export type ClaimResult = { ok: true; already: boolean; left: number } | { ok: false; error: string; left: number };
export const emptyFounders = (): FoundersState => ({ claims: {}, nums: {}, count: 0 });
export const slotsLeft = (st: FoundersState) => Math.max(0, FOUNDERS_SLOTS - st.count);

/** Applies one claim to the state (mutates it). Team wallets don't take a slot and don't need a monke. */
export function claimFounders(st: FoundersState, c: { hash: string; n: number | null; team: boolean; at: number }): ClaimResult {
  if (st.claims[c.hash]) return { ok: true, already: true, left: slotsLeft(st) };
  if (!c.team) {
    if (!Number.isInteger(c.n) || (c.n as number) < 1) return { ok: false, error: "pick a monke you hold", left: slotsLeft(st) };
    if (st.nums[c.n as number]) return { ok: false, error: "that monke already claimed a Founders Pack", left: slotsLeft(st) };
    if (st.count >= FOUNDERS_SLOTS) return { ok: false, error: "all 25 Founders Packs are claimed", left: 0 };
    st.count++; st.nums[c.n as number] = c.hash;
  }
  st.claims[c.hash] = { n: c.n, at: c.at, team: c.team };
  return { ok: true, already: false, left: slotsLeft(st) };
}
