/** Pure write-throttle rules for the treasury KV caches (2026-12-22, KV free tier = 1,000 writes/day). */

/** A snapshot cached in the last 5 minutes is not rewritten: the bot's threshold poll, the status
 *  route and the hourly warm all read live, and each used to cost two KV writes. The status route
 *  serves anything under 10 minutes old, so a 5-minute gap changes nothing a user sees. */
export const SNAPSHOT_MIN_WRITE_GAP_MS = 5 * 60_000;

export function shouldWriteSnapshot(prevCachedAtMs: number | null | undefined, now: number): boolean {
  const age = typeof prevCachedAtMs === "number" && prevCachedAtMs > 0 ? now - prevCachedAtMs : Infinity;
  return !(age >= 0 && age < SNAPSHOT_MIN_WRITE_GAP_MS);
}

/** The last-known-good SKR price is written only when there is none yet or it moved 1% or more. */
export function shouldRememberPrice(prev: number, next: number): boolean {
  if (!(next > 0)) return false;
  if (!(prev > 0)) return true;
  return Math.abs(next - prev) / prev >= 0.01;
}
