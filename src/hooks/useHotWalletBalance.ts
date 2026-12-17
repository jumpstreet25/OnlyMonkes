/**
 * Live SOL balance of the user's AutonoMonke hot wallet (2026-12-17). Shared by the
 * walkthrough, the bot-DM switch and MonkeTrades so an empty wallet is visible
 * everywhere, not only on the walkthrough's Fund step. One cache, so screens agree.
 */
import { useCallback, useEffect, useState } from 'react';
import { getSolBalance } from '@/lib/solana';
export { needsFunding, minTradeSol, fmtSol } from '@/lib/autonoFund';

const cache = new Map<string, { sol: number; at: number }>();
const listeners = new Set<() => void>();

export function cachedHotWalletSol(address: string | undefined): number | null {
  return address ? cache.get(address)?.sol ?? null : null;
}

export async function refreshHotWalletSol(address: string): Promise<number | null> {
  const sol = await getSolBalance(address);
  if (sol !== null) {
    cache.set(address, { sol, at: Date.now() });
    listeners.forEach((l) => l());
  }
  return sol;
}

/** Polls every `pollMs` while `address` is set and `enabled`. null = not read yet / RPC down. */
export function useHotWalletBalance(address: string | undefined, enabled = true, pollMs = 30_000): number | null {
  const [, bump] = useState(0);
  const rerender = useCallback(() => bump((n) => n + 1), []);
  useEffect(() => {
    listeners.add(rerender);
    return () => { listeners.delete(rerender); };
  }, [rerender]);
  useEffect(() => {
    if (!address || !enabled) return;
    let alive = true;
    const read = () => { if (alive) void refreshHotWalletSol(address); };
    const last = cache.get(address)?.at ?? 0;
    if (Date.now() - last > Math.min(pollMs, 10_000)) read();
    const id = setInterval(read, pollMs);
    return () => { alive = false; clearInterval(id); };
  }, [address, enabled, pollMs]);
  return cachedHotWalletSol(address);
}
