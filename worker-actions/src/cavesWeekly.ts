/**
 * MonkeCaves daily streak + weekly challenge (2026-12-12, owner: "daily streaks and weekly challenge").
 *
 * Streak: consecutive days with a Daily Cave clear, by the daily's own date (each player's local day,
 * caves-daily.js). One KV key per holder, written at most once a day (on the first clear of a new
 * day). Days 3, 7, 14 and 30 (then every 30th) pay a bonus on top of the daily banana cap.
 *
 * Weekly challenge: one goal on a campaign cave per ISO week (UTC Monday), the same for everyone,
 * from WEEKLY in rotation. It's checked on the normal clear (caves.ts submit) from what every app
 * already forwards (time, kills, secrets) plus, for "untouched", the damage the game notes inside its
 * replay ({ wk: { h } }). Like the boards, the claims are the game's; a checkpoint run never counts.
 * The first completion each week pays WEEKLY_BANANAS (also outside the daily cap).
 */
export type WeeklyKind = "speed" | "secrets" | "hunter" | "untouched";
export type Weekly = { cave: number; kind: WeeklyKind; goal: number };

/** Per cave (caves-levels.js v16): name, par (s), foes and secrets at the start of a run. */
export const CAVE_FACTS: Record<number, { name: string; par: number; foes: number; secrets: number }> = {
  1: { name: "Lost Temple", par: 160, foes: 29, secrets: 6 },
  2: { name: "Paper Hands Alley", par: 220, foes: 59, secrets: 7 },
  3: { name: "Data Center", par: 270, foes: 62, secrets: 7 },
  4: { name: "Walled Garden", par: 300, foes: 71, secrets: 7 },
  5: { name: "The Feed", par: 300, foes: 77, secrets: 6 },
  6: { name: "Ad Factory", par: 330, foes: 79, secrets: 6 },
  7: { name: "Notification Center", par: 330, foes: 60, secrets: 6 },
  8: { name: "The Cloud", par: 360, foes: 81, secrets: 6 },
  9: { name: "The Basement", par: 390, foes: 101, secrets: 6 },
  10: { name: "Big Tech HQ", par: 330, foes: 52, secrets: 7 },
};
const hunt = (cave: number) => Math.round(CAVE_FACTS[cave].foes * 0.9);
/** In rotation from 2026-W50; early caves come round often so newer holders can play most weeks. */
export const WEEKLY: Weekly[] = [
  { cave: 1, kind: "speed", goal: 160_000 },
  { cave: 1, kind: "secrets", goal: 6 },
  { cave: 2, kind: "hunter", goal: hunt(2) },
  { cave: 1, kind: "untouched", goal: 30 },
  { cave: 3, kind: "speed", goal: 270_000 },
  { cave: 2, kind: "secrets", goal: 7 },
  { cave: 4, kind: "hunter", goal: hunt(4) },
  { cave: 3, kind: "untouched", goal: 50 },
  { cave: 5, kind: "speed", goal: 300_000 },
  { cave: 6, kind: "secrets", goal: 6 },
  { cave: 7, kind: "hunter", goal: hunt(7) },
  { cave: 10, kind: "speed", goal: 330_000 },
];
export const WEEKLY_BANANAS = 75;
export const STREAK_BONUS = (n: number) => (n === 3 ? 10 : n === 7 ? 25 : n === 14 ? 50 : n >= 30 && n % 30 === 0 ? 100 : 0);

const W50_MONDAY = Date.UTC(2026, 11, 7);
/** Monday 00:00 UTC of an ISO week ("2026-W50"), or NaN. */
export function weekMonday(week: string): number {
  const m = /^(\d{4})-W(\d{2})$/.exec(week); if (!m) return NaN;
  const y = +m[1], w = +m[2], jan4 = Date.UTC(y, 0, 4), wd = new Date(jan4).getUTCDay() || 7;
  return jan4 - (wd - 1) * 86_400_000 + (w - 1) * 7 * 86_400_000;
}
const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
export function weeklyText(c: Weekly): string {
  const name = CAVE_FACTS[c.cave].name;
  if (c.kind === "speed") return `Clear ${name} in under ${fmt(c.goal)}`;
  if (c.kind === "secrets") return `Find all ${c.goal} secrets in ${name} and clear it`;
  if (c.kind === "hunter") return `Take down ${c.goal} foes in one run of ${name}`;
  return `Clear ${name} losing no more than ${c.goal} health`;
}
/** This week's challenge, with its id (= the week), text and end. */
export function weeklyFor(week: string): (Weekly & { week: string; text: string; ends: string }) | null {
  const mon = weekMonday(week); if (!Number.isFinite(mon)) return null;
  const i = Math.round((mon - W50_MONDAY) / (7 * 86_400_000)), c = WEEKLY[((i % WEEKLY.length) + WEEKLY.length) % WEEKLY.length];
  return { ...c, week, text: weeklyText(c), ends: new Date(mon + 7 * 86_400_000).toISOString() };
}
/** Did this clear meet the challenge? body = the run as submitted (already through runProblem). */
export function meetsWeekly(c: Weekly, body: { cave?: unknown; timeMs?: unknown; kills?: unknown; secrets?: unknown; replay?: unknown }): boolean {
  if (body.cave !== c.cave || body.replay === "checkpoint") return false;
  if (c.kind === "speed") return Number(body.timeMs) < c.goal;
  if (c.kind === "secrets") return Number.isInteger(body.secrets) && (body.secrets as number) >= c.goal && (body.secrets as number) <= CAVE_FACTS[c.cave].secrets;
  if (c.kind === "hunter") return Number.isInteger(body.kills) && (body.kills as number) >= c.goal;
  // untouched: the game's own count of damage taken, carried in the replay
  if (typeof body.replay !== "string" || body.replay.length > 200_000) return false;
  try { const h = (JSON.parse(body.replay) as { wk?: { h?: unknown } }).wk?.h; return Number.isInteger(h) && (h as number) >= 0 && (h as number) <= c.goal; } catch { return false; }
}

/** "2026-12-11" for the day before a YYYY-MM-DD. */
export const dayBefore = (day: string) => new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
export type Streak = { d: string; n: number; best: number };
/** The streak after a Daily Cave clear on `day`; same object back when nothing changes. */
export function nextStreak(s: Streak | null, day: string): { s: Streak; changed: boolean; bonus: number } {
  if (s && s.d >= day) return { s, changed: false, bonus: 0 }; // already counted today (or an older daily)
  const n = s && s.d === dayBefore(day) ? s.n + 1 : 1;
  return { s: { d: day, n, best: Math.max(n, s?.best ?? 0) }, changed: true, bonus: STREAK_BONUS(n) };
}
