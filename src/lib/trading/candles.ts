/**
 * Real candles for one coin, by mint (2026-12-29, owner: "add token charts to My bags"). DexScreener names the coin's
 * deepest pool, GeckoTerminal serves its candles: both free, no key, asked from the user's own device.
 *
 * Never invents a price: when there are no candles the result says so. SOL pools give SOL prices, so the bag's entry and
 * targets can be drawn on the same scale; other pools give USD and the caller must leave those lines out.
 * GeckoTerminal allows about 10 calls a minute per device, so calls run one at a time (a few quick ones, then one every
 * 7 s), answers are kept for a few minutes, and a refusal (429) pauses the queue instead of retrying.
 */
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";

export interface Candle { t: number; o: number; h: number; l: number; c: number }
export type CandleFrame = "5m" | "15m" | "1h" | "4h";
export interface CandleSet { candles: Candle[]; unit: "SOL" | "USD"; at: number }
export type CandleResult = CandleSet | { error: "none" | "busy" };
export const isCandleError = (r: CandleResult): r is { error: "none" | "busy" } => "error" in r;

const SOL_MINT = "So11111111111111111111111111111111111111112";
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const FRAMES: Record<CandleFrame, { path: string; n: number; keepMs: number }> = {
  "5m": { path: "minute?aggregate=5", n: 72, keepMs: 2 * 60_000 },
  "15m": { path: "minute?aggregate=15", n: 72, keepMs: 4 * 60_000 },
  "1h": { path: "hour?aggregate=1", n: 72, keepMs: 10 * 60_000 },
  "4h": { path: "hour?aggregate=4", n: 72, keepMs: 30 * 60_000 },
};
export const CANDLE_FRAMES = Object.keys(FRAMES) as CandleFrame[];
const GAP_MS = 1_200;
const BURST = 5;
const MINUTE_MS = 60_000;
const PAUSE_MS = 45_000;
const POOL_KEEP_MS = 30 * 60_000;

/** The frame that shows a bag's whole life so far without being a handful of candles. */
export function frameForAge(openedAt: number, now = Date.now()): CandleFrame {
  const h = (now - openedAt) / 3600_000;
  return h < 5 ? "5m" : h < 16 ? "15m" : h < 66 ? "1h" : "4h";
}

export interface Pool { address: string; sol: boolean }
/** Pure: the coin's deepest SOL pool, else its deepest pool of any quote. */
export function poolFromPairs(pairs: unknown, mint: string): Pool | null {
  let best: { p: Pool; liq: number } | null = null;
  for (const p of (Array.isArray(pairs) ? pairs : []) as any[]) {
    if (p?.baseToken?.address !== mint || typeof p?.pairAddress !== "string") continue;
    const sol = p?.quoteToken?.address === SOL_MINT, liq = Number(p?.liquidity?.usd) || 0;
    if (best && (best.p.sol && !sol || best.p.sol === sol && best.liq >= liq)) continue;
    best = { p: { address: p.pairAddress, sol }, liq };
  }
  return best?.p ?? null;
}

/** Pure: GeckoTerminal's newest-first rows → candles, oldest first; broken rows dropped. */
export function parseCandles(json: unknown): Candle[] {
  const rows = (json as any)?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r: unknown) => (Array.isArray(r) ? { t: Number(r[0]) * 1000, o: Number(r[1]), h: Number(r[2]), l: Number(r[3]), c: Number(r[4]) } : null))
    .filter((c): c is Candle => !!c && c.t > 0 && [c.o, c.h, c.l, c.c].every((v) => Number.isFinite(v) && v > 0) && c.h >= c.l)
    .sort((a, b) => a.t - b.t);
}

const pools = new Map<string, { at: number; pool: Pool | null }>();
const cache = new Map<string, CandleSet>();
const flying = new Map<string, Promise<CandleResult>>();
let tail: Promise<unknown> = Promise.resolve();
let calls: number[] = [];
let pausedUntil = 0;

async function poolOf(mint: string): Promise<Pool | null> {
  const hit = pools.get(mint);
  if (hit && Date.now() - hit.at < POOL_KEEP_MS) return hit.pool;
  const res = await fetchWithTimeout(`https://api.dexscreener.com/token-pairs/v1/solana/${mint}`, { timeoutMs: 8000 });
  if (!res.ok) throw new Error(`pairs ${res.status}`);
  const pool = poolFromPairs(await res.json(), mint);
  pools.set(mint, { at: Date.now(), pool });
  return pool;
}

async function load(mint: string, frame: CandleFrame): Promise<CandleResult> {
  if (Date.now() < pausedUntil) return { error: "busy" };
  const pool = await poolOf(mint);
  if (!pool) return { error: "none" };
  const now = Date.now();
  calls = calls.filter((c) => now - c < MINUTE_MS);
  const wait = calls.length ? calls[calls.length - 1] + (calls.length < BURST ? GAP_MS : 7_000) - now : 0;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  calls.push(Date.now());
  const f = FRAMES[frame];
  const res = await fetchWithTimeout(
    `https://api.geckoterminal.com/api/v2/networks/solana/pools/${pool.address}/ohlcv/${f.path}&limit=${f.n}&currency=${pool.sol ? "token" : "usd"}&token=base`,
    { timeoutMs: 10000 },
  );
  if (res.status === 429) { pausedUntil = Date.now() + PAUSE_MS; return { error: "busy" }; }
  if (!res.ok) return { error: res.status === 404 ? "none" : "busy" };
  const candles = parseCandles(await res.json());
  if (candles.length < 2) return { error: "none" };
  const set: CandleSet = { candles, unit: pool.sol ? "SOL" : "USD", at: Date.now() };
  cache.set(`${mint}:${frame}`, set);
  return set;
}

/** Candles for a mint. A last good answer is returned while the queue is paused, so a chart never blanks out. */
export function fetchCandles(mint: string, frame: CandleFrame): Promise<CandleResult> {
  if (!MINT.test(mint)) return Promise.resolve({ error: "none" });
  const key = `${mint}:${frame}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < FRAMES[frame].keepMs) return Promise.resolve(hit);
  const running = flying.get(key);
  if (running) return running;
  const job = tail.then(() => load(mint, frame)).catch((): CandleResult => {
      pausedUntil = Date.now() + 10_000; // offline, or a refusal the browser hides behind CORS
      return { error: "busy" };
    })
    .then((r) => (isCandleError(r) && hit ? hit : r))
    .finally(() => flying.delete(key));
  tail = job;
  flying.set(key, job);
  return job;
}

export interface Level { price: number; color: string; label: string }
/** Pure: the price range to draw. Entry and targets widen it only when they're near, so a far target can't flatten the chart. */
export function chartRange(candles: Candle[], levels: Level[]): { lo: number; hi: number; shown: Level[] } {
  let lo = Math.min(...candles.map((c) => c.l)), hi = Math.max(...candles.map((c) => c.h));
  const span = hi - lo || hi * 0.02;
  const shown = levels.filter((l) => l.price > 0 && l.price >= lo - span * 0.6 && l.price <= hi + span * 0.6);
  for (const l of shown) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); }
  const pad = (hi - lo || hi * 0.02) * 0.05;
  return { lo: Math.max(0, lo - pad), hi: hi + pad, shown };
}
