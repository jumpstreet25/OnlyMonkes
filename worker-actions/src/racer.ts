/**
 * Monke RC daily board, weekly cup and bananas (2026-11-11; ghosts removed 2026-11-23, owner). The game
 * (onlymonkes.app/viewer/racer, racer-sim.js) builds one track per race day (the player's local
 * date, 3am→3am, since 2026-11-14; before that the UTC date); a holder's
 * app posts each finished daily race here with a holder proof (phone: Device Integrity
 * key, web: holder token — same as caves.ts). Best time per holder per day, top 10
 * kept on write.
 *
 * Daily bananas: the first finished daily race of a race day pays DAILY_BANANAS, only
 * when the app asks (`pay: true` — the phone, where bananas live; the web never
 * collects). Marked paid before the reply.
 *
 * Release switch, env RACER_BOARD: "off" (default) | "testers" | "on"; testers =
 * RACER_TESTERS (comma-separated sha256 hex of wallets). The game runs on the player's
 * device, so these checks only stop impossible races (a known version, today's or the
 * just-ended track, laps that add up, a time over the floor, one submit per 10 s).
 *   POST /api/racer/run   { proof, v, course, ms, laps: [ms×3], n?, name?, pay? }
 *                         → { ok, day, best, improved, rank, top, paid, prize? }
 *   GET  /api/racer/board ?day=  → { day, top }               (only when "on")
 *   POST /api/racer/cup   { proof, v, week, legs: [{ course, ms, laps }×3], n?, name?, pay? }
 *                         → { ok, week, best, improved, rank, top, paid, prize? }
 *   GET  /api/racer/cup   ?week= → { week, top }             (only when "on")
 * Week cup (2026-12-04, owner: "hold races for more than a day … all tracks combined for one
 * race time"): Monday–Saturday each bring a track (the date's track, as before) and every track of
 * the ISO week stays open until the cup closes, Monday 3am New York (+ the 2 h grace); Sunday
 * brings none, it's the catch-up day. A holder's cup time is the sum of their best time on each
 * of the six tracks; standings rank tracks done first, then the total. When a week closes, the
 * three fastest who finished all six win CUP_PRIZES and everyone who finished all six gets
 * FINISH_BANANAS, paid in the reply to that holder's next phone race within two weeks (the
 * finisher bananas ride in `paid`, which the 3.4 app already credits up to 100; `finisher` says why).
 *   GET  /api/racer/week ?week=&board= → { week, days, closes, tracks: {day: top3}, top, finishers }
 * The first daily race of a New York race day pays DAILY_BANANAS, whichever track it is on.
 * Before this the cup was three special tracks raced back to back (RV 5, 2026-11-23, POST
 * /api/racer/cup); that POST now refuses, and GET /api/racer/cup serves the week's finishers.
 * KV (COMMUNITY_DATA): racer:day:<bday>:<id> { t, n, name, at }, racer:top:<bday> [...],
 *                      racer:wk:v<RV>:<week>:<id> { t, done, n, name, at }, racer:wktop:v<RV>:<week> [...],
 *                      racer:cupprize:<week>:<id>, racer:finprize:<week>:<id>
 *                      (old cup: racer:cupt:v<RV>:<week>:<id>, racer:cuptop:v<RV>:<week>)
 *                      racer:paid:<day>:<id>
 *                      (<bday> = v<RV>:<day> from RV 2; <day> alone for RV 1)
 *                      Tester book (2026-12-03, testers.ts): racer:tday/ttop/twk/twktop — the same
 *                      shapes for tester-key seats ({ kind: "tester" } proof); never paid, no cup
 *                      prizes; GET /board, /week and /cup take ?board=testers.
 */
import type { Env } from "./index";
import { holderClaimsFromToken } from "./webAuth";
import { walletFromDeviceProof } from "./livekitAuth";
import { noteBeaten, passedBy } from "./gameAlerts";
import { sha256Hex } from "./cryptoVerify";
import { cleanName } from "./referrals";
import { playWho, recordPlay } from "./play";
import { monkeImageForNumber } from "./shareCard";
import { testerFromProof, type Tester } from "./testers";

/** racer-sim.js RV. Bump both together when the physics or track builder changes.
 *  RV 6 (2026-11-24): oil is a slide, taller hills, longer tunnels (new tracks, TRACK_V 5). */
export const RACER_VERSION = 6;
export const LAPS = 3;
/** RV 2: shortest track is ~1,440 units; boosting the whole way (126 u/s) can't lap under ~11.4 s. */
export const MIN_LAP_MS = 10_000;
const MAX_MS = 20 * 60_000;
const TOP = 10;
const GRACE_MS = 2 * 3_600_000;
export const DAILY_BANANAS = 20;
export const CUP_TRACKS = 3;
/** Bananas for #1, #2, #3 of a finished cup week (among those who finished all six tracks). */
export const CUP_PRIZES = [300, 150, 75];
/** Tracks in a week cup (Monday–Saturday) and the bananas for finishing all of them. */
export const WEEK_TRACKS = 6;
/** When the week cup took over from the three-track cup (2026-12-04 21:00 UTC). */
const WEEK_CUP_FROM = Date.UTC(2026, 11, 4, 21);
export const FINISH_BANANAS = 50;
const WEEK_TOP = 50;

export function racerProofMessage(action: string, nonce: string): string {
  return `OnlyMonkes Racer\naction:${action}\nnonce:${nonce}`;
}

export const isRacerPath = (path: string) => path === "/api/racer/run" || path === "/api/racer/board" || path === "/api/racer/cup" || path === "/api/racer/week";

function json(body: unknown, status = 200, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": cache } });
}

/** The race day is the player's local date, turning over at 3am local (racer-sim.js todayId, since
 *  2026-11-14). One board per date. HOLDS launch a track early — a date in [from, until) races the
 *  `until` track: First Snow 2026-11-15 from Nov 14, the first hilly figure-8 2026-11-21 from the
 *  evening of Nov 20. Keep in step with racer-sim.js HOLDS. */
const DAY_START_MS = 3 * 3_600_000;
const HOLDS: [string, string][] = [["2026-11-14", "2026-11-15"], ["2026-11-20", "2026-11-21"]];
const NY_DATE = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const clampHold = (id: string) => { for (const [from, until] of HOLDS) if (id >= from && id < until) return until; return id; };
/** The New York race day: the default board when a caller sends no ?day. */
export const dayId = (ms: number) => clampHold(NY_DATE.format(new Date(ms - DAY_START_MS)));
const utcDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** True when `course` is the race day somewhere on Earth now (UTC−12 … UTC+14), or was within the grace. */
export function dayIsLive(course: string, now: number): boolean {
  const lo = clampHold(utcDate(now - GRACE_MS - DAY_START_MS - 12 * 3_600_000));
  const hi = clampHold(utcDate(now - DAY_START_MS + 14 * 3_600_000));
  return course >= lo && course <= hi;
}

/** ISO week ("2026-W48") of a YYYY-MM-DD date — racer-sim.js cupWeek. */
export function cupWeek(date: string): string {
  const [y, m, d] = date.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d));
  const wd = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - wd);
  const w = Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(w).padStart(2, "0")}`;
}
const WEEK_RE = /^\d{4}-W\d{2}$/;
/** True when `week` holds a race day that is live somewhere now (same window as dayIsLive). */
export function weekIsLive(week: string, now: number): boolean {
  const lo = utcDate(now - GRACE_MS - DAY_START_MS - 12 * 3_600_000), hi = utcDate(now - DAY_START_MS + 14 * 3_600_000);
  return cupWeek(lo) === week || cupWeek(hi) === week;
}

/** Monday–Saturday of an ISO week: the week cup's six tracks. */
export function weekDays(week: string): string[] {
  const [y, w] = week.split("-W").map(Number), j4 = Date.UTC(y, 0, 4), wd = new Date(j4).getUTCDay() || 7;
  const mon = j4 + ((w - 1) * 7 + 1 - wd) * 86_400_000;
  return Array.from({ length: WEEK_TRACKS }, (_, k) => utcDate(mon + k * 86_400_000));
}
const isSunday = (day: string) => new Date(`${day}T12:00:00Z`).getUTCDay() === 0;
/** The cup week still open in New York (closes Monday 3am New York, plus the grace). */
const openWeek = (now: number) => cupWeek(dayId(now - GRACE_MS));
/** True when `course` is a track of a cup week that hasn't closed and its day has started somewhere. */
export function trackIsOpen(course: string, now: number): boolean {
  if (isSunday(course)) return false;
  if (course > clampHold(utcDate(now - DAY_START_MS + 14 * 3_600_000))) return false;
  return cupWeek(course) >= openWeek(now);
}
/** When `week`'s cup closes: the Monday after it, 3am New York (ms). */
export function weekCloses(week: string): number {
  const mon = Date.parse(`${weekDays(week)[0]}T00:00:00Z`) + 7 * 86_400_000, day = utcDate(mon);
  for (const h of [7, 8]) { const t = mon + h * 3_600_000; if (dayId(t) === day && dayId(t - 1) !== day) return t; }
  return mon + 8 * 3_600_000;
}

/** Lap checks shared by daily and cup races. */
function lapsProblem(t: unknown, laps: unknown): string | null {
  if (typeof t !== "number" || !Number.isFinite(t)) return "bad time";
  if (t > MAX_MS) return "too slow to count";
  if (!Array.isArray(laps) || laps.length !== LAPS || !laps.every((l) => Number.isFinite(l))) return "bad laps";
  if (laps.some((l) => l < MIN_LAP_MS)) return "faster than possible";
  if (Math.abs(laps.reduce((a, b) => a + b, 0) - t) > 50) return "laps don't add up";
  return null;
}

/** Why a cup run is refused, or null. */
export function cupProblem(r: Record<string, unknown>, now = Date.now()): string | null {
  if (r.v !== RACER_VERSION) return "old game version";
  const week = r.week, legs = r.legs as { course?: unknown; ms?: unknown; laps?: unknown }[];
  if (typeof week !== "string" || !WEEK_RE.test(week)) return "bad week";
  if (!weekIsLive(week, now)) return "not this week's cup";
  if (!Array.isArray(legs) || legs.length !== CUP_TRACKS) return "bad legs";
  for (let k = 0; k < CUP_TRACKS; k++) {
    if (legs[k]?.course !== `${week}-${k + 1}`) return "wrong cup track";
    const bad = lapsProblem(legs[k].ms, legs[k].laps);
    if (bad) return bad;
  }
  return null;
}

/** Why a race is refused, or null. */
export function runProblem(r: Record<string, unknown>, now = Date.now()): string | null {
  if (r.v !== RACER_VERSION) return "old game version";
  const course = r.course;
  if (typeof course !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(course)) return "only the week's tracks count";
  if (!trackIsOpen(course, now)) return "not this week's track";
  return lapsProblem(r.ms, r.laps);
}
async function who(env: Env, proof: any, action: string): Promise<{ wallet: string } | Tester | { error: string; status: number }> {
  if (proof?.kind === "tester") return testerFromProof(env, proof);
  if (proof?.kind === "holder") {
    const c = await holderClaimsFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    if (!c) return { error: "sign in again", status: 401 };
    // Boards are for Saga Monke holders only (owner 2026-11-23) — a Genesis Token alone never posts a time.
    return c.tier === "monke" ? { wallet: c.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  if (proof?.kind === "device") {
    const r = await walletFromDeviceProof(env, proof, (nonce) => racerProofMessage(action, nonce));
    if ("error" in r) return r;
    return r.tier === "sagaMonke" ? { wallet: r.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  return { error: "proof required", status: 401 };
}

const enc = new TextEncoder();
const idFor = async (wallet: string) => (await sha256Hex(enc.encode(`om-racer:${wallet}`))).slice(0, 40);

type Entry = { t: number; n: number | null; name: string; at: number };
type TopRow = Entry & { id: string };
/** Board and best-time keys carry the game version from RV 2 on (each RV has its own
 *  track for the day); the daily banana key does not, so a version change never pays twice. */
const boardDay = (day: string) => (RACER_VERSION === 1 ? day : `v${RACER_VERSION}:${day}`);
/** Board book: "" holders, "t" tester-key seats (testers.ts) — separate keys, never mixed. */
type Book = "" | "t";
const topKey = (day: string, book: Book = "") => `racer:${book}top:${boardDay(day)}`;
const nameOf = (r: { name: string; n: number | null }) => r.name || (r.n ? `Monke #${r.n}` : "A Saga Monke holder");
const shown = (r: Entry) => ({ name: nameOf(r), n: r.n, t: r.t });

async function readTop(env: Env, day: string, book: Book = ""): Promise<TopRow[]> {
  try { return JSON.parse((await env.COMMUNITY_DATA.get(topKey(day, book))) ?? "[]") as TopRow[]; } catch { return []; }
}

/** Proof → released → one submit per 10 s. Returns the holder id or a refusal. */
async function admit(env: Env, proof: unknown, action: string, now: number): Promise<{ holder: string; book: Book; seat: Tester | null; id: unknown } | Response> {
  const mode = env.RACER_BOARD ?? "off";
  const id = await who(env, proof, action);
  if ("error" in id) return json({ error: id.error }, id.status);
  const seat = "tester" in id ? id : null;
  if (mode !== "on") {
    const testers = (env.RACER_TESTERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (mode !== "testers" || seat || !testers.includes(await sha256Hex(enc.encode((id as { wallet: string }).wallet)))) return json({ error: "not released" }, 404);
  }
  const holder = seat ? seat.tester : await idFor((id as { wallet: string }).wallet);
  const kv = env.COMMUNITY_DATA;
  const lastKey = `racer:last:${holder}`;
  const last = parseInt((await kv.get(lastKey)) ?? "0", 10) || 0;
  if (now - last < 10_000) return json({ error: "slow down" }, 429);
  await kv.put(lastKey, String(now), { expirationTtl: 60 });
  return { holder, book: seat ? "t" : "", seat, id };
}

/** A top-3 finish in one of the last two closed cup weeks, not paid yet: paid now (phone only). */
async function cupPrize(env: Env, holder: string, now: number): Promise<{ week: string; rank: number; bananas: number } | null> {
  const kv = env.COMMUNITY_DATA;
  for (const back of [7, 14]) {
    const week = cupWeek(dayId(now - GRACE_MS - back * 86_400_000));
    if (week >= openWeek(now)) continue;
    // A week cup ranks those who finished all six; a week from before it, the old cup board.
    const wk = (await readWeekTop(env, week)).filter((r) => r.done >= WEEK_TRACKS);
    const top: TopRow[] = wk.length ? wk : await readCupTop(env, week);
    const at = top.slice(0, CUP_PRIZES.length).findIndex((r) => r.id === holder);
    if (at < 0) continue;
    const key = `racer:cupprize:${week}:${holder}`;
    if (await kv.get(key)) continue;
    await kv.put(key, String(CUP_PRIZES[at]), { expirationTtl: 60 * 86_400 });
    return { week, rank: at + 1, bananas: CUP_PRIZES[at] };
  }
  return null;
}

/** Finished all six tracks of one of the last two closed weeks, not paid yet: FINISH_BANANAS now. */
async function finisherPrize(env: Env, holder: string, now: number): Promise<{ week: string; bananas: number } | null> {
  const kv = env.COMMUNITY_DATA;
  for (const back of [7, 14]) {
    const week = cupWeek(dayId(now - GRACE_MS - back * 86_400_000));
    if (week >= openWeek(now)) continue;
    const mine = JSON.parse((await kv.get(wkKey(week, holder))) ?? "null") as WeekEntry | null;
    if (!mine || mine.done < WEEK_TRACKS) continue;
    const key = `racer:finprize:${week}:${holder}`;
    if (await kv.get(key)) continue;
    await kv.put(key, String(FINISH_BANANAS), { expirationTtl: 60 * 86_400 });
    return { week, bananas: FINISH_BANANAS };
  }
  return null;
}

type WeekEntry = Entry & { done: number };
type WeekRow = WeekEntry & { id: string };
const wkKey = (week: string, holder: string, book: Book = "") => `racer:${book}wk:v${RACER_VERSION}:${week}:${holder}`;
const wkTopKey = (week: string, book: Book = "") => `racer:${book}wktop:v${RACER_VERSION}:${week}`;
async function readWeekTop(env: Env, week: string, book: Book = ""): Promise<WeekRow[]> {
  try { return JSON.parse((await env.COMMUNITY_DATA.get(wkTopKey(week, book))) ?? "[]") as WeekRow[]; } catch { return []; }
}
const byWeek = (a: WeekRow, b: WeekRow) => b.done - a.done || a.t - b.t || a.at - b.at;
/** Re-adds a holder's six track bests into their cup time and places them in the week standings. */
async function updateWeek(env: Env, week: string, holder: string, book: Book, look: { n: number | null; name: string }, now: number): Promise<{ t: number; done: number; rank: number | null }> {
  const kv = env.COMMUNITY_DATA;
  const bests = await Promise.all(weekDays(week).map(async (d) => (JSON.parse((await kv.get(`racer:${book}day:${boardDay(d)}:${holder}`)) ?? "null") as Entry | null)?.t ?? null));
  const got = bests.filter((t): t is number => typeof t === "number");
  const entry: WeekEntry = { t: got.reduce((a, b) => a + b, 0), done: got.length, ...look, at: now };
  let top = await readWeekTop(env, week, book);
  const prev = top.find((r) => r.id === holder);
  if (!prev || prev.t !== entry.t || prev.done !== entry.done || prev.name !== entry.name || prev.n !== entry.n) {
    await kv.put(wkKey(week, holder, book), JSON.stringify(entry), { expirationTtl: 60 * 86_400 });
    top = [...top.filter((r) => r.id !== holder), { ...entry, id: holder }].sort(byWeek).slice(0, WEEK_TOP);
    await kv.put(wkTopKey(week, book), JSON.stringify(top), { expirationTtl: 60 * 86_400 });
  }
  const at = top.findIndex((r) => r.id === holder);
  return { t: entry.t, done: entry.done, rank: at < 0 ? null : at + 1 };
}
const shownWeek = (r: WeekRow) => ({ ...shown(r), done: r.done });

const cupTopKey = (week: string, book: Book = "") => `racer:${book}cuptop:v${RACER_VERSION}:${week}`;
async function readCupTop(env: Env, week: string, book: Book = ""): Promise<TopRow[]> {
  try { return JSON.parse((await env.COMMUNITY_DATA.get(cupTopKey(week, book))) ?? "[]") as TopRow[]; } catch { return []; }
}
/** Look and name on a board row: a tester's come from their seat, a holder's from the page. */
const rowWho = (seat: Tester | null, body: any) => seat ? { n: seat.n, name: seat.name } : { n: monkeImageForNumber(Number(body.n)) ? Number(body.n) : null, name: cleanName(body.name) };

async function submitCup(env: Env, body: any, now = Date.now()): Promise<Response> {
  // The week cup replaced the three-track cup (2026-12-04): a page still holding the old cup gets told.
  if (now >= WEEK_CUP_FROM) return json({ error: "the cup is now this week's six tracks" }, 410);
  const bad = cupProblem(body ?? {}, now);
  if (bad) return json({ error: bad }, 400);
  const week = body.week as string;
  const t = Math.round((body.legs as { ms: number }[]).reduce((a, l) => a + l.ms, 0));
  const ok = await admit(env, body?.proof, `cup:${week}:${t}`, now);
  if (ok instanceof Response) return ok;
  const { holder, book, seat } = ok, kv = env.COMMUNITY_DATA;
  const prize = body.pay === true && !seat ? await cupPrize(env, holder, now) : null;
  const key = `racer:${book}cupt:v${RACER_VERSION}:${week}:${holder}`;
  const prev = JSON.parse((await kv.get(key)) ?? "null") as Entry | null;
  let top = await readCupTop(env, week, book);
  const reply = (best: number, improved: boolean) => {
    const at = top.findIndex((r) => r.id === holder);
    return json({ ok: true, week, best, improved, rank: at < 0 ? null : at + 1, top: top.map(shown), paid: 0, prize });
  };
  if (prev && prev.t <= t) return reply(prev.t, false);
  const entry: Entry = { t, ...rowWho(seat, body), at: now };
  await kv.put(key, JSON.stringify(entry), { expirationTtl: 21 * 86_400 });
  top = [...top.filter((r) => r.id !== holder), { ...entry, id: holder }].sort((a, b) => a.t - b.t || a.at - b.at).slice(0, TOP);
  await kv.put(cupTopKey(week, book), JSON.stringify(top), { expirationTtl: 60 * 86_400 });
  return reply(t, true);
}

async function submit(env: Env, body: any, now = Date.now()): Promise<Response> {
  const bad = runProblem(body ?? {}, now);
  if (bad) return json({ error: bad }, 400);
  const day = body.course as string;
  const t = Math.round(body.ms);
  const ok = await admit(env, body?.proof, `run:${day}:${t}`, now);
  if (ok instanceof Response) return ok;
  const { holder, book, seat, id } = ok, kv = env.COMMUNITY_DATA;
  await recordPlay(env, "kart", playWho(id, body), now);

  let paid = 0;
  if (body.pay === true && !seat) {
    // One payment per New York race day, whichever of the week's tracks it is on.
    const paidKey = `racer:paid:${dayId(now)}:${holder}`;
    if (!(await kv.get(paidKey))) {
      paid = DAILY_BANANAS;
      await kv.put(paidKey, String(paid), { expirationTtl: 3 * 86_400 });
    }
  }
  const prize = body.pay === true && !seat ? await cupPrize(env, holder, now) : null;
  const finisher = body.pay === true && !seat ? await finisherPrize(env, holder, now) : null;
  if (finisher) paid += finisher.bananas;

  const key = `racer:${book}day:${boardDay(day)}:${holder}`;
  const prev = JSON.parse((await kv.get(key)) ?? "null") as Entry | null;
  let top = await readTop(env, day, book);
  const look = rowWho(seat, body);
  const reply = async (best: number, improved: boolean) => {
    const at = top.findIndex((r) => r.id === holder);
    const week = await updateWeek(env, cupWeek(day), holder, book, look, now);
    return json({ ok: true, day, best, improved, rank: at < 0 ? null : at + 1, top: top.map(shown), paid, prize, finisher, week: { id: cupWeek(day), ...week, of: WEEK_TRACKS } });
  };
  if (prev && prev.t <= t) return reply(prev.t, false);
  const entry: Entry = { t, ...look, at: now };
  // Kept past the cup's close so the week's time can still be added up.
  await kv.put(key, JSON.stringify(entry), { expirationTtl: 10 * 86_400 });
  const before = top;
  top = [...top.filter((r) => r.id !== holder), { ...entry, id: holder }].sort((a, b) => a.t - b.t || a.at - b.at).slice(0, TOP);
  await kv.put(topKey(day, book), JSON.stringify(top), { expirationTtl: 35 * 86_400 });
  if (!seat) await noteBeaten(env, "racer", day, passedBy(before, top, holder), { name: entry.name, n: entry.n, t }, now);
  return reply(t, true);
}

export async function handleRacer(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/racer/run" && request.method === "POST") {
    if (Number(request.headers.get("Content-Length") ?? 0) > 20_000) return json({ error: "too big" }, 413);
    let body: any = null;
    try { body = await request.json(); } catch { /* bad body */ }
    return submit(env, body);
  }
  if (path === "/api/racer/cup" && request.method === "POST") {
    if (Number(request.headers.get("Content-Length") ?? 0) > 20_000) return json({ error: "too big" }, 413);
    let body: any = null;
    try { body = await request.json(); } catch { /* bad body */ }
    return submitCup(env, body);
  }
  if ((path === "/api/racer/cup" || path === "/api/racer/week") && request.method === "GET") {
    if (env.RACER_BOARD !== "on") return json({ error: "not released" }, 404);
    const wq = new URL(request.url).searchParams.get("week") ?? "";
    const week = WEEK_RE.test(wq) ? wq : openWeek(Date.now());
    const book: Book = new URL(request.url).searchParams.get("board") === "testers" ? "t" : "";
    const wk = await readWeekTop(env, week, book);
    // The old cup path: the week's finishers in its old shape (a week from before: the old board).
    if (path === "/api/racer/cup") {
      const done = wk.filter((r) => r.done >= WEEK_TRACKS);
      return json({ week, ...(book ? { board: "testers" } : {}), top: (done.length || week >= cupWeek(utcDate(WEEK_CUP_FROM)) ? done.slice(0, TOP).map(shown) : (await readCupTop(env, week, book)).map(shown)) }, 200, "public, max-age=60");
    }
    const days = weekDays(week), tracks: Record<string, ReturnType<typeof shown>[]> = {};
    for (const d of days) tracks[d] = (await readTop(env, d, book)).slice(0, 3).map(shown);
    return json({ week, ...(book ? { board: "testers" } : {}), days, closes: weekCloses(week), tracks, top: wk.slice(0, TOP).map(shownWeek), finishers: wk.filter((r) => r.done >= WEEK_TRACKS).length }, 200, "public, max-age=60");
  }
  const q = new URL(request.url).searchParams.get("day") ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : dayId(Date.now());
  if (path === "/api/racer/board" && request.method === "GET") {
    if (env.RACER_BOARD !== "on") return json({ error: "not released" }, 404);
    const book: Book = new URL(request.url).searchParams.get("board") === "testers" ? "t" : "";
    return json({ day, ...(book ? { board: "testers" } : {}), top: (await readTop(env, day, book)).map(shown) }, 200, "public, max-age=60");
  }
  return json({ error: "not found" }, 404);
}

export const __test = { submit, submitCup, updateWeek };
