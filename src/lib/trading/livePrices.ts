/**
 * My bags live prices (2026-12-05, phase 1 of "keep My bags live"). The bot's /portfolio snapshot
 * stays the truth for what is held (amounts, entry, targets); this only re-prices it between
 * snapshots. While the tab is on screen and the app is in front, the phone asks DexScreener for its
 * own coins every 5 s (free, no key, 30 mints per call, ~300 calls/min per IP) and each row is
 * scaled by how far the coin moved since the snapshot. Never touches the bot or XMTP.
 */
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { ParsedPortfolioPosition } from "@/lib/xmtp";

export const LIVE_POLL_MS = 5_000;
const SOL_MINT = "So11111111111111111111111111111111111111112";

export interface LiveQuote { priceUsd: number; solUsd: number }

/** Pure: the pair a coin's price comes from — a SOL pair if there is one, else the deepest. */
export function quotesFromPairs(pairs: any[]): Record<string, LiveQuote> {
  const best: Record<string, { q: LiveQuote; sol: boolean; liq: number }> = {};
  for (const p of Array.isArray(pairs) ? pairs : []) {
    const mint = p?.baseToken?.address;
    const usd = Number(p?.priceUsd), native = Number(p?.priceNative);
    if (typeof mint !== "string" || !(usd > 0)) continue;
    const sol = p?.quoteToken?.address === SOL_MINT && native > 0;
    const liq = Number(p?.liquidity?.usd) || 0;
    const cur = best[mint];
    if (cur && (cur.sol && !sol || cur.sol === sol && cur.liq >= liq)) continue;
    best[mint] = { q: { priceUsd: usd, solUsd: sol ? usd / native : 0 }, sol, liq };
  }
  const out: Record<string, LiveQuote> = {};
  for (const [m, b] of Object.entries(best)) out[m] = b.q;
  return out;
}

export interface LiveBag { valueSol: number; pnlSol: number; pnlPct: number; movePct: number }

/**
 * Pure: a snapshot row re-priced. `solMove` = SOL/USD at the first live read after this snapshot ÷
 * SOL/USD now (keeps the SOL value honest when SOL itself moves). A move of 50× or more either way
 * is a unit flip (TOKEN/USD vs TOKEN/SOL), not a price, and is ignored (same rule as the bot).
 */
export function liveBag(p: ParsedPortfolioPosition, priceUsd: number | undefined, solMove = 1): LiveBag | null {
  if (!(priceUsd && priceUsd > 0) || !(p.currentPriceUsd > 0)) return null;
  const r = priceUsd / p.currentPriceUsd;
  if (r >= 50 || r <= 1 / 50) return null;
  const valueSol = p.currentSolValue * r * (solMove > 0 ? solMove : 1);
  const delta = valueSol - p.currentSolValue;
  const basis = p.entrySolAmount > 0 ? p.entrySolAmount : null;
  return {
    valueSol,
    pnlSol: p.pnlSol + delta,
    pnlPct: basis ? p.pnlPct + (delta / basis) * 100 : p.pnlPct,
    movePct: (r - 1) * 100,
  };
}

async function fetchQuotes(mints: string[]): Promise<Record<string, LiveQuote>> {
  const out: Record<string, LiveQuote> = {};
  for (let i = 0; i < mints.length; i += 30) {
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${mints.slice(i, i + 30).join(",")}`);
    if (!res.ok) continue;
    Object.assign(out, quotesFromPairs(await res.json()));
  }
  return out;
}

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Live quotes for these mints while `active`, every 5 s, paused while the app is in the background.
 * `snapshotTs` resets the SOL/USD baseline when a new snapshot arrives.
 */
export function useLivePrices(mints: string[], active: boolean, snapshotTs: number | undefined) {
  const [quotes, setQuotes] = useState<Record<string, LiveQuote>>({});
  const [at, setAt] = useState<number | null>(null);
  const baseSolUsd = useRef<number | null>(null);
  const [solMove, setSolMove] = useState(1);
  const key = mints.filter((m) => MINT.test(m)).sort().join(",");

  useEffect(() => { baseSolUsd.current = null; setSolMove(1); }, [snapshotTs]);

  useEffect(() => {
    if (!active || !key) return;
    let stop = false, timer: ReturnType<typeof setTimeout> | null = null;
    const list = key.split(",");
    const tick = async () => {
      if (stop) return;
      if (AppState.currentState === "active") {
        try {
          const q = await fetchQuotes(list);
          if (stop) return;
          if (Object.keys(q).length) {
            const sol = Object.values(q).map((x) => x.solUsd).find((v) => v > 0);
            if (sol) {
              if (baseSolUsd.current == null) baseSolUsd.current = sol;
              setSolMove(baseSolUsd.current / sol);
            }
            setQuotes(q);
            setAt(Date.now());
          }
        } catch { /* offline or rate-limited: keep the last prices, try again next tick */ }
      }
      if (!stop) timer = setTimeout(tick, LIVE_POLL_MS);
    };
    void tick();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active" && !stop) { if (timer) clearTimeout(timer); void tick(); } });
    return () => { stop = true; if (timer) clearTimeout(timer); sub.remove(); };
  }, [active, key]);

  return { quotes, at, solMove };
}
