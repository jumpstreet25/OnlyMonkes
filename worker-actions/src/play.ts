/**
 * Cross-game play log (2026-12-22, owner: streak board + weekly quest card + giveaway weights).
 * KV allows 1,000 writes a day for the whole account, so play counts live in D1 (free plan: 100k row
 * writes a day). Each game calls recordPlay from its own verified run submit (a client can't post a
 * play on its own), so a play is a run the worker already accepted. Nothing here throws into a run:
 * no D1 binding or a D1 error just means the play isn't counted.
 *
 *   GET /api/play/streaks[?board=testers]  -> { top: [{ name, n, streak, best }] }  (5 min edge cache)
 *
 * Streak = consecutive UTC days with at least one play in any game, ending today or yesterday.
 */
import type { Env } from "./index";

export const GAMES = ["caves", "kart", "ko", "stunt", "royale"] as const;
export type Game = (typeof GAMES)[number];
export const isPlayPath = (path: string) => path === "/api/play/streaks";

const enc = new TextEncoder();
const TOP = 10;
const WINDOW_DAYS = 60;
/** A day's count per game is only a tally; this keeps one noisy client from inflating weights. */
const DAY_CAP = 50;

export const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

export async function playId(wallet: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", enc.encode(`om-play:${wallet}`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

const cleanMonke = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 10014 ? (v as number) : null);

/** Board names are never typed (dApp Store rule on user-generated content, 2026-12-22): the Monke's number, else a short code from the player id. */
export const boardName = (n: number | null, holder: string) => (n ? `Monke #${n}` : `Player ${holder.slice(0, 4)}`);

export interface PlayWho { wallet?: string; tester?: string; name?: unknown; n?: unknown }

/** The player behind a verified proof: a tester seat, or a wallet with the name/monke the game sent. */
export const playWho = (id: any, body: any): PlayWho =>
  id && "tester" in id ? { tester: id.tester, name: id.name, n: id.n } : { wallet: id?.wallet, name: body?.name, n: Number(body?.n) };

/** Count one accepted run. Never throws. */
export async function recordPlay(env: Env, game: Game, who: PlayWho, now = Date.now()): Promise<void> {
  const db = env.PLAY_DB;
  if (!db || !GAMES.includes(game)) return;
  try {
    const tester = !!who.tester;
    const holder = tester ? String(who.tester) : who.wallet ? await playId(who.wallet) : "";
    if (!holder) return;
    const day = utcDay(now), monke = cleanMonke(who.n);
    await db.batch([
      db.prepare("INSERT INTO plays (holder, game, day, n) VALUES (?1, ?2, ?3, 1) ON CONFLICT (holder, game, day) DO UPDATE SET n = MIN(n + 1, ?4)").bind(holder, game, day, DAY_CAP),
      db.prepare("INSERT INTO players (holder, name, monke, tester, seen) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (holder) DO UPDATE SET name = COALESCE(NULLIF(?2, ''), name), monke = COALESCE(?3, monke), seen = ?5")
        .bind(holder, "", monke, tester ? 1 : 0, day),
    ]);
  } catch { /* a play that isn't counted must never fail a run */ }
}

/** A finished Royale match for one human: a play, plus lifetime wins/matches/kills. Never throws. */
export async function recordRoyale(env: Env, wallet: string, r: { won: boolean; kills: number; deaths: number }, now = Date.now()): Promise<void> {
  const db = env.PLAY_DB;
  if (!db || !wallet) return;
  try {
    const holder = await playId(wallet), day = utcDay(now);
    const kills = Math.max(0, Math.min(Math.trunc(r.kills) || 0, 200));
    await db.batch([
      db.prepare("INSERT INTO plays (holder, game, day, n) VALUES (?1, 'royale', ?2, 1) ON CONFLICT (holder, game, day) DO UPDATE SET n = MIN(n + 1, ?3)").bind(holder, day, DAY_CAP),
      db.prepare("INSERT INTO royale_stats (holder, matches, wins, kills) VALUES (?1, 1, ?2, ?3) ON CONFLICT (holder) DO UPDATE SET matches = matches + 1, wins = wins + ?2, kills = kills + ?3")
        .bind(holder, r.won ? 1 : 0, kills),
    ]);
  } catch { /* a result that isn't counted must never break the match end */ }
}

/** Current and best streak from a player's play days ("YYYY-MM-DD", any order). */
export function streakOf(days: string[], today: string): { streak: number; best: number } {
  const nums = [...new Set(days.map(dayNum))].filter(Number.isFinite).sort((a, b) => a - b);
  let best = 0, run = 0, prev = -Infinity;
  for (const d of nums) { run = d === prev + 1 ? run + 1 : 1; prev = d; if (run > best) best = run; }
  const t = dayNum(today);
  const alive = nums.length > 0 && (prev === t || prev === t - 1);
  return { streak: alive ? run : 0, best };
}

export async function streakBoard(env: Env, book: "" | "t", now = Date.now()): Promise<{ name: string; n: number | null; streak: number; best: number }[]> {
  const db = env.PLAY_DB;
  if (!db) return [];
  const since = utcDay(now - WINDOW_DAYS * 86_400_000);
  const { results } = await db.prepare(
    "SELECT p.holder AS holder, p.day AS day, pl.monke AS monke FROM (SELECT DISTINCT holder, day FROM plays WHERE day >= ?1) p JOIN players pl ON pl.holder = p.holder WHERE pl.tester = ?2 ORDER BY p.holder LIMIT 30000",
  ).bind(since, book ? 1 : 0).all<{ holder: string; day: string; monke: number | null }>();
  const by = new Map<string, { name: string; n: number | null; days: string[] }>();
  for (const r of results ?? []) {
    const e = by.get(r.holder) ?? { name: boardName(r.monke, r.holder), n: r.monke, days: [] };
    e.days.push(r.day);
    by.set(r.holder, e);
  }
  const today = utcDay(now);
  return [...by.values()]
    .map((e) => ({ name: e.name, n: e.n, ...streakOf(e.days, today) }))
    .filter((e) => e.streak >= 2)
    .sort((a, b) => b.streak - a.streak || b.best - a.best || a.name.localeCompare(b.name))
    .slice(0, TOP);
}

export async function handlePlay(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/play/streaks" && request.method === "GET") {
    const book = new URL(request.url).searchParams.get("board") === "testers" ? "t" : "";
    let top: Awaited<ReturnType<typeof streakBoard>> = [];
    try { top = await streakBoard(env, book); } catch { /* D1 hiccup: an empty board, not a 500 */ }
    return new Response(JSON.stringify({ ...(book ? { board: "testers" } : {}), top }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
    });
  }
  return new Response(JSON.stringify({ error: "not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
}
