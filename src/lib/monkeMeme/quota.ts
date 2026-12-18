/** When MonkeMeme draws come back (2026-12-18). Pure helpers, no React. */

/** A reset time from the worker is only believed when it is in the future and within ~a day and a half. */
export function sanitizeResetAt(raw: unknown, now = Date.now()): number | undefined {
  const n = Number(raw);
  return Number.isFinite(n) && n > now && n < now + 36 * 3600_000 ? n : undefined;
}

/** Next local midnight: when the on-phone daily counter starts over. */
export function nextLocalMidnight(now = Date.now()): number {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
}

/** "9:00 PM" in the phone's own clock and language. */
export function formatResetTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return new Date(ms).toISOString().slice(11, 16) + " UTC";
  }
}
