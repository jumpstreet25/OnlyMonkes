/** Helpers for the Leaderboard's Games tab (GamesBoardView): row cleanup + time formats matching each game. */
export type BoardRow = { name: string; n: number | null; t: number; done?: number };

export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

/** MonkeKart race day: the player's local date turning over at 3am, same as racer-sim.js todayId
 *  (First Snow "2026-11-15" held until Monday Nov 16 3am). */
export function raceDay(d = new Date()): string {
  const t = new Date(d.getTime() - 3 * 3_600_000), p = (v: number) => String(v).padStart(2, "0");
  const id = `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`;
  return id < "2026-11-15" ? "2026-11-15" : id;
}

/** The race day before `day` (YYYY-MM-DD), or null before the first board. MonkeKart shows 48 h: two tracks. */
export function prevRaceDay(day: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] - 1)).toISOString().slice(0, 10);
  return d < "2026-11-15" ? null : d;
}

/** Week cup (2026-12-04, worker racer.ts): the ISO week of a race day ("2026-W49") and its six
 *  tracks, Monday–Saturday (Sunday is the catch-up day). Same as racer-sim.js cupWeek/weekDays. */
export function cupWeek(day: string): string {
  const [y, m, d] = day.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d));
  const wd = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - wd);
  const w = Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(w).padStart(2, "0")}`;
}
export const WEEK_TRACKS = 6;
export function weekDays(week: string): string[] {
  const [y, w] = week.split("-W").map(Number), j4 = Date.UTC(y, 0, 4), wd = new Date(j4).getUTCDay() || 7;
  const mon = j4 + ((w - 1) * 7 + 1 - wd) * 86_400_000;
  return Array.from({ length: WEEK_TRACKS }, (_, k) => new Date(mon + k * 86_400_000).toISOString().slice(0, 10));
}
const WD = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"], MON = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "MON" for a YYYY-MM-DD; "NOV 30" with month. */
export const dayName = (day: string) => WD[new Date(`${day}T12:00:00Z`).getUTCDay()];
export const monthDay = (day: string) => { const [, m, d] = day.split("-").map(Number); return `${MON[m - 1]} ${d}`; };

/** MonkeKart: m:ss.cc (as racer.js shows it). */
export const fmtRace = (ms: number) => {
  const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
};

/** MonkeCaves: m:ss.d (as caves.js fmtRun shows it). */
export const fmtCave = (ms: number) => {
  const v = Math.max(0, ms), s = Math.floor(v / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}.${Math.floor((v % 1000) / 100)}`;
};

/** Board rows from the worker, kept to a safe shape (names are holder-chosen text). */
export function cleanRows(v: unknown, max: number): BoardRow[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((r) => r && typeof r === "object" && Number.isFinite((r as BoardRow).t))
    .slice(0, max)
    .map((r: any) => ({ name: String(r.name ?? "Monke").slice(0, 24), n: Number.isInteger(r.n) ? r.n : null, t: r.t, ...(Number.isInteger(r.done) ? { done: Math.max(0, Math.min(WEEK_TRACKS, r.done)) } : {}) }));
}

/** Cross-game daily streaks from /api/play/streaks: names are generated server-side (Monke #n / Player xxxx); only real streaks of 2+ days are kept. */
export type StreakRow = { name: string; n: number | null; streak: number; best: number };
export const cleanStreaks = (v: any): StreakRow[] => (Array.isArray(v) ? v : []).filter((r) => r && Number.isInteger(r.streak) && r.streak >= 2).slice(0, 10).map((r) => ({ name: typeof r.name === "string" ? r.name.slice(0, 24) : "Monke", n: Number.isInteger(r.n) ? r.n : null, streak: r.streak, best: Number.isInteger(r.best) ? r.best : r.streak }));
