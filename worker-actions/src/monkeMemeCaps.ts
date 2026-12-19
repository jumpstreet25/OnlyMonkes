/**
 * MonkeMeme daily caps (2026-12-18). Pure helpers, no imports from index.ts so tests stay light.
 *  - Global cap default 80/day: Workers AI free allocation is ~10,000 neurons/day, ~104+ neurons a
 *    meme, shared with the bot's Cloudflare chat fallback. Once Workers AI is on pay-per-use the
 *    owner raises it by setting MONKEMEME_DAILY_CAP (e.g. 300 ≈ $0.42/day worst case) — no deploy of code.
 *  - A draw that fails gives its slot back: the counters used to move before the model ran, so a
 *    failed or refused draw still used up the day (owner stopped at 3).
 */
export const DEFAULT_GLOBAL_DAILY_CAP = 80;
export const MAX_GLOBAL_DAILY_CAP = 1000;
// 6 -> 15 on 2026-12-19: the owner hit 6 draws on one IP while the whole worker had used 6 of 80 for the day.
export const PER_IP_DAILY_CAP = 15;
/** Per-IP counters hold a hashed address: gone after two days. The global one doubles as the daily tally. */
export const IP_COUNTER_TTL_S = 2 * 24 * 3600;
/** 2026-12-19: the global day counter is kept 35 days so it is a history (net memes a day), at no extra KV write. */
export const GLOBAL_COUNTER_TTL_S = 35 * 24 * 3600;

export function globalDailyCap(raw: unknown): number {
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 && n <= MAX_GLOBAL_DAILY_CAP ? n : DEFAULT_GLOBAL_DAILY_CAP;
}

/** Next 00:00 UTC (when the day counters roll over), epoch ms. */
export function nextUtcMidnightMs(now = Date.now()): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
}

/** Workers AI refused the output (code 3030 "output flagged") or similar: that run still cost compute. */
export function wasFlagged(message: string): boolean {
  return /3030|flagged/i.test(message);
}

type Kv = { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> };

/** Give one slot back (never below 0). */
export async function refundSlot(kv: Kv, key: string, ttl = IP_COUNTER_TTL_S): Promise<void> {
  const used = Number((await kv.get(key)) ?? "0") || 0;
  if (used > 0) await kv.put(key, String(used - 1), { expirationTtl: ttl });
}

/**
 * After a failed draw: the per-IP slot always comes back; the global one too, unless the model ran
 * and flagged its own output (that spent neurons, so it stays counted).
 */
export async function refundFailedDraw(kv: Kv, ipKey: string, globalKey: string, errorMessage: string): Promise<void> {
  await refundSlot(kv, ipKey).catch(() => {});
  if (!wasFlagged(errorMessage)) await refundSlot(kv, globalKey, GLOBAL_COUNTER_TTL_S).catch(() => {});
}
