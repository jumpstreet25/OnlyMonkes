/**
 * MonkeCaves speed-run board (2026-11-07; ALL-TIME since 2026-11-30, owner: "the levels are not
 * changing, we only add caves and polish them" — a rebuilt cave still gets a fresh slot via EDITION). The game (onlymonkes.app/viewer/caves)
 * posts each cleared cave to its host; the app (phone: Device Integrity key, web: holder
 * token, same proofs as referrals.ts) sends it here. Best time per holder per cave per
 * ISO week.
 *
 * Release switch, env CAVES_BOARD: "off" (default) | "testers" | "on".
 * "testers" accepts runs only from CAVES_TESTERS (comma-separated sha256 hex of wallets);
 * each accepted run's reply carries that cave's top 10, and GET /board stays hidden.
 * "on" is the public launch: anyone can read the board.
 *
 * The game runs on the player's device, so a run can be faked. These checks only stop
 * impossible ones: a known level version, a time over the fastest walkable route (+ boss),
 * one submit per 10 s per holder. Wallets are stored only as hashes.
 *   POST /api/caves/run   { proof, v, cave, timeMs, kills?, secrets?, n?, name? } → { ok, week, best, improved, rank, top }
 *   GET  /api/caves/board ?week=2026-W45                                     → { week, caves: { 1: [...], …, 10: [...] } }
 *   GET  /api/caves/board ?mode=hard  and  /replay ?mode=hard&…              → the HARD boards (see HARD below)
 *   GET  /api/caves/replay ?week=2026-W45&cave=1&rank=1                      → that board row's replay (JSON text)
 *   POST /api/caves/progress { proof }                                       → { max, today, cap }
 *   POST /api/caves/collect  { proof }                                       → { bananas }   (phone only, everything owed, once)
 *   GET  /api/caves/weekly                                                   → this week's challenge + how many finished it (cavesWeekly.ts)
 *
 * Campaign (owner 2026-11-13): progress is saved per holder (phone and web share it); a cave
 * unlocks when the one before it is beaten. A clear pays CLEAR_BANANAS(cave) once per cave per
 * UTC day, at most DAILY_BANANAS a day, its own cap (Jungle Royale has a separate 100). Before
 * progress was saved the only way into cave N was clearing 1..N-1 in one sitting, so a valid
 * cave N run marks every cave up to N as beaten. Bananas are earned here and collected by the
 * phone (bananas live on the phone; the web only mirrors the balance).
 * KV (COMMUNITY_DATA): caves:wk:<week>:c<cave>:<id> { t, n, name, at } (each holder's best)
 *                      caves:top:<week>:c<cave> [{ id, t, n, name, at }] (top 10, kept on write
 *                      so reading the board never lists keys)
 *                      caves:prog:<id> { max, l }         highest cave beaten (l: 2 = the 10-cave
 *                      layout; a record without it is from the 5-cave one, where 5 was Big Tech HQ)
 *                      caves:day:<id>:<YYYY-MM-DD> { caves, total }   paid clears that day
 *                      caves:earned:<id> / caves:paid:<id>  running totals; only submit writes
 *   Since 2026-12-22 these per-player keys, the weekly marks and the slow-down markers live in D1 when
 *   PLAY_DB is bound (cavesState.ts, migrations/0004); the KV keys are the fallback and the copy source.
 *                      earned and only collect writes paid, so the two never overwrite each other
 *                      caves:rp:<week>:c<cave>:<id>  the replay of each holder's best (2026-11-23)
 *                      Tester book (2026-12-03, testers.ts): caves:twk:… caves:ttop:… caves:trp:… — the
 *                      same shapes for tester-key seats ({ kind: "tester" } proof), all-time only, no
 *                      bananas; GET /board and /replay take ?board=testers.
 *
 * Replays (2026-11-23): the game runs in fixed 60 Hz ticks and records its inputs, so a run is
 * its replay (caves.js startReplay). A clear sends its replay; the holder's best keeps it and the
 * board row gets rp: true so the game can show ▶. Optional for now (phones on an older page send
 * none); the worker doesn't re-run it yet, so it's checked for shape and timing only.
 */
import { noteBeaten, passedBy } from "./gameAlerts";
import type { Env } from "./index";
import { holderClaimsFromToken } from "./webAuth";
import { cavesPlayerFromToken } from "./cavesAuth";
import { accessFor, clipLevel, looksFor, readEntitlements, withHard, type Looks } from "./cavesShop";
import { testPassUntil, withTestPass } from "./cavesTestPass";
import { walletFromDeviceProof } from "./livekitAuth";
import { sha256Hex } from "./cryptoVerify";
import { playWho, recordPlay } from "./play";
import { monkeImageForNumber } from "./shareCard";
import { testerFromProof, type Tester } from "./testers";
import { meetsWeekly, weeklyFor, WEEKLY_BANANAS } from "./cavesWeekly";
import { addEarned, bumpStreak, markHard, markWeekly, readHard, rateOk, raiseTop, readDay, readTop as readTopCave, saveDay, StateUnavailable, takeBananas, weeklyCount, weeklyDone } from "./cavesState";

/** Level set the floors below were measured on (caves.js LEVELS). Bump both together. */
export const CAVES_VERSION = 17;
/** Older game versions still accepted for the caves they didn't change (v2 → v3 rebuilt cave 2 only;
 *  v3 → v4 added Data Center as cave 3 and moved Big Tech HQ to cave 4), so a page cached through
 *  the deploy doesn't lose a run. A v3 "cave 3" run was Big Tech HQ, so it isn't accepted as cave 3;
 *  likewise v4 → v5 added Walled Garden as cave 4 (Big Tech HQ → cave 5), so v4 counts for caves 1–3;
 *  v5 → v6 rebuilt cave 5 (Big Tech HQ full size), so v5 counts for caves 1–4. v6 → v7 moved the rules
 *  into caves-sim.js with fixed math (same levels; only v6 replays stop playing), so v6 counts for all.
 *  v7 → v8 added floor heights to cave 1 (the great-hall pit can only be climbed out by its east steps),
 *  so v6 and v7 counted for caves 2–5; v8 → v9 added heights to caves 2–5 (cave 1 unchanged), so v8
 *  counted for cave 1 only; v9 → v10 made enemies smarter in every cave, so v6–v9 count for none.
 *  v10 → v11 (2026-12-02) added caves 5–9 and moved Big Tech HQ to cave 10; caves 1–4 play tick for tick
 *  the same (checked by re-simulating v11 runs on the v10 rules), so v10 counts for caves 1–4. A v10
 *  "cave 5" run was Big Tech HQ, so it isn't accepted as the new cave 5. v11 → v12 (2026-12-04) rebuilt
 *  caves 1–2 and swapped some secrets in caves 3–10 for monke eyes and lookalike walls; the main routes
 *  of caves 3–10 are the same walls (the autopilot, which never takes a secret, clears them all), so v11
 *  counts for caves 3–10 and v10 for none (its caves 1–2 are gone). v12 → v13 (2026-12-04) only made
 *  caves easier (doors stay open, at most 3 melee enemies attack at once, fewer enemies in caves 1
 *  and 7), so a v12 run counts everywhere and the boards carry on (no new edition). v13 → v14
 *  (2026-12-05) closed four secret closets that were open from the start (caves 1, 2, 5), added steps
 *  back up cave 2's canyon and changed only looks elsewhere (no banana walls, sky only outside), so a
 *  v13 run counts everywhere too. v14 → v15 (2026-12-05) added checkpoints (a run that died and
 *  carried on is sent with replay "checkpoint": progress and bananas, no board time); the caves are
 *  unchanged, so a v14 run counts everywhere. v15 → v16 (2026-12-12, owner: "start fresh boards") added
 *  power-ups (caves-powerups.js) to every cave: every board starts a new edition and no older run counts
 *  (the old times stay stored, unshown). v16 → v17 (2026-12-30) only made caves 2, 3, 9 and 10 easier (like
 *  v13) and added HARD mode; caves 1 and 4–8 play tick for tick the same. A v16 run counts everywhere on the
 *  normal boards and they carry on. */
const STILL_VALID: Record<number, number[]> = { 16: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] };
/**
 * HARD mode (2026-12-30, owner): a beaten cave again, with elites. The game sends a Hard clear as cave 100 + N
 * (101–110), so every app and web host already forwards it (they pass the cave number through, like the Daily
 * Cave's date). It has its own board and replays per cave, never touches the weekly challenge, and pays
 * HARD_BANANAS once per cave a day inside the same daily cap, plus HARD_FIRST_BANANAS the first time ever
 * (outside the cap, 100 × 10 caves in all). All ten beaten earns the Crown gun finish (cavesShop.ts withHard).
 */
const HARD = 100;
export const isHard = (cave: number) => Number.isInteger(cave) && cave > HARD && cave < 2 * HARD;
/** The cave itself: 103 → 3. */
export const baseCave = (cave: number) => (isHard(cave) ? cave - HARD : cave);
/**
 * Fastest possible clear per cave (ms), a little under the shortest walkable route at full
 * speed (3.2 cells/s, secret walls and doors counted open) plus the boss kill. v2 (Lost Temple
 * cave 1): 140 cells ≈ 44 s (v8's pit only makes the route longer). v3 (Paper Hands Alley cave 2, 2026-11-13): 222 cells ≈ 70 s + the
 * bear (18 hits × 0.32 s); 62 s since the bear can be shot from range. v4 (Data Center cave 3,
 * 2026-11-14): ~170 cells through three badge rooms ≈ 53 s → 48 s. v5 (Walled Garden cave 4,
 * 2026-11-14): ~330 cells (maze, mall, the long T&C corridor) ≈ 103 s → 92 s. v6 (Big Tech HQ cave 5
 * rebuilt, 2026-11-14): 272 cells (lobby, office, ad sales, legal, boardroom, roof) ≈ 85 s, plus
 * the Banana Phone (40 hits × 0.32 s, partly shot on the approach) → 80 s. v11 (2026-12-02), shortest
 * route through the three badges, ×0.8 like the others: The Feed 250 cells (78 s) → 62 s, Ad Factory 305
 * (95 s) → 76 s, Notification Center 219 (68 s) → 54 s, The Cloud 314 (98 s) → 78 s, The Basement 324
 * (101 s) → 80 s; Big Tech HQ (now cave 10) unchanged. v12 (2026-12-04) rebuilt caves 1–2: Lost Temple
 * 176 cells (55 s) → 44 s, Paper Hands Alley 196 cells (61 s) → 49 s + the bear → 52 s.
 */
export const MIN_MS: Record<number, number> = { 1: 44_000, 2: 52_000, 3: 48_000, 4: 92_000, 5: 62_000, 6: 76_000, 7: 54_000, 8: 78_000, 9: 80_000, 10: 80_000 };
const MAX_MS = 60 * 60_000;
/** Biggest replay kept (an hour-long run with constant turning is ~150 KB; 2 minutes is ~5 KB). */
export const REPLAY_MAX_CHARS = 200_000;
const TICK_MS = 1000 / 60;
const TOP = 10;

export function cavesProofMessage(action: string, nonce: string): string {
  return `OnlyMonkes Caves\naction:${action}\nnonce:${nonce}`;
}

export const isCavesPath = (path: string) => path === "/api/caves/run" || path === "/api/caves/board" || path === "/api/caves/replay" || path === "/api/caves/daily" || path === "/api/caves/progress" || path === "/api/caves/collect" || path === "/api/caves/weekly";

/** Bananas for a clear: deeper caves pay more (caves 9–10 reach the daily cap on their own). Once per
 *  cave per UTC day, DAILY_BANANAS a day. */
export const CLEAR_BANANAS = (cave: number) => 15 + 10 * cave;
export const DAILY_BANANAS = 100;
/** Hard clears pay double, and the first Hard clear of each cave a bonus on top (once ever). */
export const HARD_BANANAS = (cave: number) => 2 * CLEAR_BANANAS(cave);
export const HARD_FIRST_BANANAS = 100;
const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const num = async (kv: KVNamespace, key: string) => parseInt((await kv.get(key)) ?? "0", 10) || 0;

/** Records a clear: progress up to this cave, and today's bananas if this cave hasn't paid today. */
/** Highest cave beaten in the 10-cave layout. Saved before caves 5–9 existed (no l), a 5 was Big Tech
 *  HQ: it comes over as 4, so the holder carries on at the new cave 5 rather than skipping five caves. */
async function readMax(env: Env, holder: string): Promise<{ max: number }> {
  return { max: await readTopCave(env, holder) };
}

async function recordClear(env: Env, holder: string, cave: number, now: number, tester = false): Promise<{ max: number; bananas: number; today: number }> {
  const max = await raiseTop(env, holder, baseCave(cave));
  if (tester) return { max, bananas: 0, today: 0 }; // testers save progress, never earn bananas
  const dayKey = utcDay(now), day = await readDay(env, holder, dayKey);
  if (day.caves.includes(cave)) return { max, bananas: 0, today: day.total };
  const bananas = Math.max(0, Math.min(isHard(cave) ? HARD_BANANAS(baseCave(cave)) : CLEAR_BANANAS(cave), DAILY_BANANAS - day.total));
  day.caves.push(cave); day.total += bananas;
  await saveDay(env, holder, dayKey, day, bananas);
  return { max, bananas, today: day.total };
}

/** The weekly challenge on a campaign clear: null when this run isn't on its cave. First completion
 *  of the week pays WEEKLY_BANANAS (testers: noted, no bananas, no count). */
async function checkWeekly(env: Env, holder: string, body: any, now: number, tester: boolean): Promise<Record<string, unknown> | null> {
  const c = weeklyFor(isoWeek(now));
  if (!c || body.cave !== c.cave) return null;
  if (!meetsWeekly(c, body)) return { week: c.week, done: false };
  if (tester) return { week: c.week, done: true, first: false, bananas: 0 };
  if (await weeklyDone(env, holder, c.week) || !(await markWeekly(env, holder, c.week))) return { week: c.week, done: true, first: false, bananas: 0 };
  await addEarned(env, holder, WEEKLY_BANANAS);
  return { week: c.week, done: true, first: true, bananas: WEEKLY_BANANAS };
}

async function progress(env: Env, body: any, now = Date.now()): Promise<Response> {
  const id = await who(env, body?.proof, "progress");
  if ("error" in id) return json({ error: id.error }, id.status);
  const holder = await holderId(id);
  const { max } = await readMax(env, holder);
  const day = await readDay(env, holder, utcDay(now));
  const hard = await readHard(env, holder);
  return json({ max, today: day.total, cap: DAILY_BANANAS, hard, ...("access" in id && id.access ? { access: id.access, freeCaves: FREE_CAVES, clip: id.clip ?? 0, looks: withHard(id.looks!, hard) } : {}) });
}

async function collect(env: Env, body: any, now = Date.now()): Promise<Response> {
  const id = await who(env, body?.proof, "collect");
  if ("error" in id) return json({ error: id.error }, id.status);
  // Bananas are paid by the OnlyMonkes phone app only; the standalone dApp never collects them.
  if ("tester" in id || id.access) return json({ bananas: 0 });
  const holder = await holderId(id);
  if (!(await rateOk(env, "collect", holder, now))) return json({ bananas: 0 });
  return json({ bananas: await takeBananas(env, holder) });
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/** ISO 8601 week, e.g. "2026-W45" (weeks start Monday, UTC). */
export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const thu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const jan4 = new Date(Date.UTC(thu.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((thu.getTime() - jan4.getTime()) / 86_400_000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${thu.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

const enc = new TextEncoder();
const idFor = async (wallet: string) => (await sha256Hex(enc.encode(`om-caves:${wallet}`))).slice(0, 40);
const walletHash = async (wallet: string) => sha256Hex(enc.encode(wallet));
/** `access` is set only for MonkeCaves dApp players (proof kind "caves"): holders and phone/web proofs always have the full game. */
type Who = { wallet: string; access?: { full: boolean; royale: boolean }; clip?: number; looks?: Looks } | Tester;
/** Caves 1–5 are free for everyone; 6 and up need the full game (holder or the $3 unlock). */
export const FREE_CAVES = 5;
const holderId = async (id: Who) => ("tester" in id ? id.tester : idFor(id.wallet));

/** Server-side checks on a submitted run. Returns the reason it's refused, or null. */
export function runProblem(r: { v?: unknown; cave?: unknown; timeMs?: unknown; kills?: unknown }): string | null {
  const hard = isHard(r.cave as number), cave = baseCave(r.cave as number);
  if (r.v !== CAVES_VERSION && (hard || !STILL_VALID[r.v as number]?.includes(cave))) return "old game version";
  if (!Number.isInteger(cave) || !MIN_MS[cave]) return "unknown cave";
  const t = r.timeMs as number;
  if (!Number.isFinite(t)) return "bad time";
  if (t < MIN_MS[cave]) return "faster than possible";
  if (t > MAX_MS) return "too slow to count";
  if (r.kills !== undefined && (!Number.isInteger(r.kills) || (r.kills as number) < 0 || (r.kills as number) > 200)) return "bad kills";
  return null;
}

/** A replay worth keeping for this run, or null: right format, same version/cave/time, and enough
 *  recorded ticks to cover the time (the clock starts on the first input, so ticks ≥ time + 1 tick). */
export function replayFor(r: { v?: unknown; cave?: unknown; timeMs?: unknown; replay?: unknown }): string | null {
  if (typeof r.replay !== "string" || r.replay.length > REPLAY_MAX_CHARS) return null;
  let p: any;
  try { p = JSON.parse(r.replay); } catch { return null; }
  if (!p || p.f !== 1 || p.v !== r.v || p.cave !== baseCave(r.cave as number) || !!p.hard !== isHard(r.cave as number) || p.ms !== Math.round(r.timeMs as number)) return null;
  if (!Number.isInteger(p.ticks) || p.ticks <= 0 || p.ticks * TICK_MS + 1 < p.ms) return null;
  if (typeof p.data !== "string" || typeof p.sums !== "string" || !/^[A-Za-z0-9+/=]*$/.test(p.data + p.sums)) return null;
  return r.replay;
}

async function who(env: Env, proof: any, action: string): Promise<Who | { error: string; status: number }> {
  if (proof?.kind === "tester") return testerFromProof(env, proof);
  if (proof?.kind === "holder") {
    const c = await holderClaimsFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    if (!c) return { error: "sign in again", status: 401 };
    // Boards are for Saga Monke holders only (owner 2026-11-23) — a Genesis Token alone never posts a time.
    return c.tier === "monke" ? { wallet: c.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  if (proof?.kind === "caves") {
    const p = await cavesPlayerFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    if (!p) return { error: "sign in again", status: 401 };
    let ent = await readEntitlements(env.DEVICE_INTEGRITY, p.wallet);
    if (await testPassUntil(env, p.wallet, p.tier)) ent = withTestPass(ent);
    return { wallet: p.wallet, access: accessFor(p.tier, ent), clip: clipLevel(ent), looks: looksFor(ent) };
  }
  if (proof?.kind === "device") {
    const r = await walletFromDeviceProof(env, proof, (nonce) => cavesProofMessage(action, nonce));
    if ("error" in r) return r;
    return r.tier === "sagaMonke" ? { wallet: r.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  return { error: "proof required", status: 401 };
}

type Entry = { t: number; n: number | null; name: string; at: number; rp?: true };
type TopRow = Entry & { id: string };
/** A rebuilt cave gets fresh board slots so times on the old map don't outrank it (cave 2 rebuilt in v3,
 *  cave 3 became Data Center in v4, cave 4 became Walled Garden in v5, cave 5 rebuilt full size in v6).
 *  v11: Big Tech HQ moved to cave 10 and plays exactly as before, so cave 10 keeps its slot (c5v6:
 *  times, replays and the all-time board come along); the new cave 5 (The Feed) starts fresh. */
// v12 (2026-12-04, owner: "fresh boards"): caves 1–2 rebuilt, new slots; the old times stay stored.
// v16 (2026-12-12, owner: power-ups, "start fresh boards"): every cave gets a new slot. The slots before
// it (c1v12, c2v12, c3v4, c4v5, c5v11, c6–c9, Big Tech HQ's c5v6) stay stored, unshown.
// HARD boards (v17) are their own slots: "h3v17" for cave 3 on Hard.
const caveSlot = (cave: number) => (isHard(cave) ? `h${baseCave(cave)}v17` : `c${cave}v16`);
/** Board book: "" holders, "t" tester-key seats (testers.ts) — separate keys, never mixed. */
type Book = "" | "t";
const topKey = (week: string, cave: number, book: Book = "") => `caves:${book}top:${week}:${caveSlot(cave)}`;
const entryKey = (week: string, cave: number, holder: string, book: Book = "") => `caves:${book}wk:${week}:${caveSlot(cave)}:${holder}`;
/** Board names are never typed (dApp Store rule on user-generated content, owner 2026-12-22): a Monke's own number, else a short code from the player's id. Rows stored before that with a typed name show as the plain fallback. */
const GENERATED_NAME = /^Player [a-z0-9]{4}$/;
const boardName = (n: number | null, holder: string) => (n ? `Monke #${n}` : `Player ${holder.slice(0, 4)}`);
const shown = (r: Entry) => ({ name: r.n ? `Monke #${r.n}` : GENERATED_NAME.test(r.name) ? r.name : "A Saga Monke holder", n: r.n, t: r.t, ...(r.rp ? { rp: true as const } : {}) });
const replayKey = (week: string, cave: number, holder: string, book: Book = "") => `caves:${book}rp:${week}:${caveSlot(cave)}:${holder}`;

async function readTop(env: Env, week: string, cave: number, book: Book = ""): Promise<TopRow[]> {
  try { return JSON.parse((await env.COMMUNITY_DATA.get(topKey(week, cave, book))) ?? "[]") as TopRow[]; } catch { return []; }
}

/** The all-time board's period key (stored in place of an ISO week; never expires). */
export const ALL_TIME = "all";
const SEED_WEEKS = 6;
const WEEK_MS = 7 * 86_400_000;
const PERIOD_RE = /^(\d{4}-W\d{2}|all)$/;

/**
 * First touch of a cave's all-time board: fold in the weekly boards still stored (≤5 weeks), each
 * holder's best kept, replays copied, so the move to all-time drops nobody's time.
 */
async function ensureAllTime(env: Env, cave: number, now = Date.now()): Promise<TopRow[]> {
  const kv = env.COMMUNITY_DATA;
  const raw = await kv.get(topKey(ALL_TIME, cave));
  if (raw != null) { try { return JSON.parse(raw) as TopRow[]; } catch { return []; } }
  const best = new Map<string, TopRow & { wk: string }>();
  for (let i = 0; i < SEED_WEEKS; i++) {
    const wk = isoWeek(now - i * WEEK_MS);
    for (const r of await readTop(env, wk, cave)) {
      const cur = best.get(r.id);
      if (!cur || r.t < cur.t) best.set(r.id, { ...r, wk });
    }
  }
  const top: TopRow[] = [];
  for (const { wk, ...r } of [...best.values()].sort((a, b) => a.t - b.t || a.at - b.at).slice(0, TOP)) {
    let rp = r.rp;
    if (rp) {
      const replay = await kv.get(replayKey(wk, cave, r.id));
      if (replay) await kv.put(replayKey(ALL_TIME, cave, r.id), replay); else rp = undefined;
    }
    const row: TopRow = { ...r, ...(rp ? { rp } : {}) };
    if (!rp) delete row.rp;
    await kv.put(entryKey(ALL_TIME, cave, r.id), JSON.stringify({ t: row.t, n: row.n, name: row.name, at: row.at, ...(row.rp ? { rp: true } : {}) }));
    top.push(row);
  }
  await kv.put(topKey(ALL_TIME, cave), JSON.stringify(top));
  return top;
}

// ── Daily Cave (2026-12-05, games plan phase 2) ──
// One arena a day, built by the game from the date (public/viewer/caves-daily.js). The game sends
// it as an ordinary clear with cave = the date as a number (20261207), so every app and web host
// already forwards it. Its own board per day (8 days kept), never touches campaign progress, and
// the first clear of each day pays DAILY_CAVE_BANANAS (inside the same daily banana cap).
export const DAILY_VERSION = 1; // = caves-daily.js DAILY_VERSION: a new builder = new layouts = new boards
export const DAILY_CAVE_BANANAS = 25;
const DAILY_MIN_MS = 15_000, DAILY_MAX_MS = 30 * 60_000;
/** "2026-12-07" for a daily id near today (players' local dates are within a day of UTC), else null. */
export function dailyDayOf(cave: unknown, now = Date.now()): string | null {
  if (!Number.isInteger(cave) || (cave as number) < 20260101 || (cave as number) > 20991231) return null;
  const c = String(cave), day = `${c.slice(0, 4)}-${c.slice(4, 6)}-${c.slice(6, 8)}`;
  const t = Date.parse(`${day}T12:00:00Z`);
  return Number.isFinite(t) && Math.abs(t - now) <= 2 * 86_400_000 && new Date(t).toISOString().slice(0, 10) === day ? day : null;
}
const dailyTopKey = (day: string, book: Book) => `caves:daily:${book}top:v${DAILY_VERSION}:${day}`;
const dailyEntryKey = (day: string, holder: string, book: Book) => `caves:daily:${book}e:v${DAILY_VERSION}:${day}:${holder}`;
const DAILY_TTL = 8 * 86_400;
export async function readDaily(env: Env, day: string, book: Book = ""): Promise<TopRow[]> {
  try { return JSON.parse((await env.COMMUNITY_DATA.get(dailyTopKey(day, book))) ?? "[]") as TopRow[]; } catch { return []; }
}

async function submitDaily(env: Env, body: any, day: string, now: number): Promise<Response> {
  if (body.v !== CAVES_VERSION) return json({ error: "old game version" }, 400);
  const t = Math.round(body.timeMs);
  if (!Number.isFinite(t) || t < DAILY_MIN_MS || t > DAILY_MAX_MS) return json({ error: "bad time" }, 400);
  if (body.kills !== undefined && (!Number.isInteger(body.kills) || body.kills < 0 || body.kills > 200)) return json({ error: "bad kills" }, 400);
  const id = await who(env, body?.proof, `run:${body.cave}:${body.timeMs}`);
  if ("error" in id) return json({ error: id.error }, id.status);
  const tester = "tester" in id, book: Book = tester ? "t" : "";
  const holder = await holderId(id), kv = env.COMMUNITY_DATA;
  if (!(await rateOk(env, "last", holder, now))) return json({ error: "slow down" }, 429);
  await recordPlay(env, "caves", playWho(id, body), now);
  // Bananas: the first clear of the day, inside the daily cap.
  const { max } = await readMax(env, holder);
  let pay: Record<string, unknown> = { tester: true };
  if (!tester) {
    const dayKey = utcDay(now), rec = await readDay(env, holder, dayKey);
    let bananas = 0;
    if (!rec.caves.includes(0)) {
      bananas = Math.max(0, Math.min(DAILY_CAVE_BANANAS, DAILY_BANANAS - rec.total));
      rec.caves.push(0); rec.total += bananas;
      await saveDay(env, holder, dayKey, rec, bananas);
    }
    pay = { bananas, today: rec.total, cap: DAILY_BANANAS };
    // Streak (cavesWeekly.ts): one write on the first clear of a new day; milestone bonus outside the cap.
    const st = await bumpStreak(env, holder, day);
    pay.streak = { n: st.s.n, best: st.s.best, bonus: st.bonus };
  }
  let top = await readDaily(env, day, book);
  const prev = (JSON.parse((await kv.get(dailyEntryKey(day, holder, book))) ?? "null") as Entry | null) ?? top.find((r) => r.id === holder) ?? null;
  const reply = (best: number, improved: boolean) => {
    const at = top.findIndex((r) => r.id === holder);
    return json({ ok: true, week: day, daily: day, best, improved, rank: at < 0 ? null : at + 1, top: top.map(shown), max, ...pay });
  };
  if (prev && prev.t <= t) return reply(prev.t, false);
  const n = tester ? (id as Tester).n : monkeImageForNumber(Number(body.n)) ? Number(body.n) : null;
  const entry: Entry = { t, n, name: boardName(n, holder), at: now };
  await kv.put(dailyEntryKey(day, holder, book), JSON.stringify(entry), { expirationTtl: DAILY_TTL });
  const before = top;
  top = [...top.filter((r) => r.id !== holder), { ...entry, id: holder }].sort((a, b) => a.t - b.t || a.at - b.at).slice(0, TOP);
  await kv.put(dailyTopKey(day, book), JSON.stringify(top), { expirationTtl: DAILY_TTL });
  if (!tester) await noteBeaten(env, "caves", `D${day}`, passedBy(before, top, holder), { name: entry.name, n: entry.n, t }, now);
  return reply(t, true);
}

async function submit(env: Env, body: any, now = Date.now()): Promise<Response> {
  const mode = env.CAVES_BOARD ?? "off";
  const day = dailyDayOf(body?.cave, now);
  if (day) return mode === "on" ? submitDaily(env, body, day, now) : json({ error: "not released" }, 404);
  const bad = runProblem(body ?? {});
  if (bad) return json({ error: bad }, 400);
  const id = await who(env, body?.proof, `run:${body.cave}:${body.timeMs}`);
  if ("error" in id) return json({ error: id.error }, id.status);
  const tester = "tester" in id, book: Book = tester ? "t" : "";
  if (!tester && id.access && !id.access.full && baseCave(body.cave) > FREE_CAVES) return json({ error: "unlock the full game to play this cave", locked: "full" }, 403);
  // Banana Clips (more ammo carried): only a dApp player who owns that tier may claim it; every other proof plays without.
  const claimedClip = body.clip === undefined ? 0 : body.clip;
  if (!Number.isInteger(claimedClip) || claimedClip < 0 || claimedClip > 3) return json({ error: "bad clip" }, 400);
  if (claimedClip > 0 && (tester || claimedClip > (id.clip ?? 0))) return json({ error: "you don't own that clip", locked: "clip" }, 403);
  if (mode !== "on") {
    const testers = (env.CAVES_TESTERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (mode !== "testers" || tester || !testers.includes(await walletHash(id.wallet))) return json({ error: "not released" }, 404);
  }
  const holder = await holderId(id);
  const kv = env.COMMUNITY_DATA;
  if (!(await rateOk(env, "last", holder, now))) return json({ error: "slow down" }, 429);
  await recordPlay(env, "caves", playWho(id, body), now);

  const cleared = await recordClear(env, holder, body.cave as number, now, tester);
  const weekly = await checkWeekly(env, holder, body, now, tester); // null for a Hard run
  // The first Hard clear of a cave, ever: a bonus, and a step towards the Crown finish.
  const hard = isHard(body.cave);
  const first = hard && (await markHard(env, holder, baseCave(body.cave), tester ? 0 : HARD_FIRST_BANANAS, now));
  const hardOut: { hard?: number[]; bonus?: number } = hard ? { hard: await readHard(env, holder), bonus: first && !tester ? HARD_FIRST_BANANAS : 0 } : {};
  const week = ALL_TIME;
  const cave = body.cave as number;
  let top = tester || hard ? await readTop(env, week, cave, book) : await ensureAllTime(env, cave, now);
  const key = entryKey(week, cave, holder, book);
  const stored = JSON.parse((await kv.get(key)) ?? "null") as Entry | null;
  const prev = stored ?? top.find((r) => r.id === holder) ?? null;
  // A tester's look and name are the seat's (testers.ts), not what the page sends.
  const n = tester ? (id as Tester).n : monkeImageForNumber(Number(body.n)) ? Number(body.n) : null;
  const t = Math.round(body.timeMs);
  const reply = (best: number, improved: boolean) => {
    const at = top.findIndex((r) => r.id === holder);
    // `bananas` is everything this clear paid (the phone collects when it's above 0); `bonus` is the part outside the cap.
    const pay = tester ? { tester: true } : { bananas: cleared.bananas + (hardOut.bonus ?? 0), today: cleared.today, cap: DAILY_BANANAS };
    return json({ ok: true, week, best, improved, rank: at < 0 ? null : at + 1, top: top.map(shown), max: cleared.max, ...pay, ...hardOut, ...(weekly ? { weekly } : {}) });
  };
  // A checkpoint run (game v14.1+: died and carried on from a badge) unlocks the next cave and pays
  // its bananas, but never posts a board time. The game marks it in the replay field, which every app
  // and web host already forwards unchanged.
  if (body.replay === "checkpoint") return reply(prev?.t ?? 0, false);
  if (prev && prev.t <= t) return reply(prev.t, false);
  const replay = replayFor(body);
  const entry: Entry = { t, n, name: boardName(n, holder), at: now, ...(replay ? { rp: true as const } : {}) };
  // All-time: no expiry. The replay goes first so a board row never points at a missing one.
  if (replay) await kv.put(replayKey(week, cave, holder, book), replay);
  await kv.put(key, JSON.stringify(entry));
  // Two holders improving in the same instant can drop one from the top list until their next run.
  const before = top;
  top = [...top.filter((r) => r.id !== holder), { ...entry, id: holder }].sort((a, b) => a.t - b.t || a.at - b.at).slice(0, TOP);
  await kv.put(topKey(week, cave, book), JSON.stringify(top));
  if (!tester) await noteBeaten(env, "caves", hard ? `${baseCave(cave)} (Hard)` : String(cave), passedBy(before, top, holder), { name: entry.name, n: entry.n, t }, now);
  return reply(t, true);
}

/** HARD boards, all-time, keyed by the cave itself (1–10). */
export async function hardBoard(env: Env, book: Book = ""): Promise<Record<number, ReturnType<typeof shown>[]>> {
  const caves = Object.keys(MIN_MS).map(Number);
  const rows = await Promise.all(caves.map((c) => readTop(env, ALL_TIME, HARD + c, book)));
  return Object.fromEntries(caves.map((c, i) => [c, rows[i].map(shown)]));
}

export async function board(env: Env, week: string = ALL_TIME, book: Book = ""): Promise<Record<number, ReturnType<typeof shown>[]>> {
  const out: Record<number, ReturnType<typeof shown>[]> = {};
  for (const cave of Object.keys(MIN_MS).map(Number)) out[cave] = (book ? await readTop(env, ALL_TIME, cave, book) : week === ALL_TIME ? await ensureAllTime(env, cave) : await readTop(env, week, cave)).map(shown);
  return out;
}

export async function handleCaves(request: Request, env: Env, path: string): Promise<Response> {
  try { return await handleCavesInner(request, env, path); } catch (e) {
    if (e instanceof StateUnavailable) return json({ error: "try again in a moment" }, 503);
    throw e;
  }
}
async function handleCavesInner(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/api/caves/run" && request.method === "POST") {
    let body: any = null;
    try { body = await request.json(); } catch { /* bad body */ }
    return submit(env, body);
  }
  if ((path === "/api/caves/progress" || path === "/api/caves/collect") && request.method === "POST") {
    let body: any = null;
    try { body = await request.json(); } catch { /* bad body */ }
    return path === "/api/caves/progress" ? progress(env, body) : collect(env, body);
  }
  if (path === "/api/caves/board" && request.method === "GET") {
    // Testers see the board in their run replies; the public board waits for "on".
    if (env.CAVES_BOARD !== "on") return json({ error: "not released" }, 404);
    const sp = new URL(request.url).searchParams, q = sp.get("week") ?? "";
    const book: Book = sp.get("board") === "testers" ? "t" : "";
    if (sp.get("mode") === "hard") return new Response(JSON.stringify({ week: ALL_TIME, mode: "hard", ...(book ? { board: "testers" } : {}), caves: await hardBoard(env, book) }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
    const week = book ? ALL_TIME : PERIOD_RE.test(q) ? q : ALL_TIME; // default: all-time (old weeks stay readable while stored)
    return new Response(JSON.stringify({ week, ...(book ? { board: "testers" } : {}), caves: await board(env, week, book) }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
  }
  if (path === "/api/caves/weekly" && request.method === "GET") {
    if (env.CAVES_BOARD !== "on") return json({ error: "not released" }, 404);
    const c = weeklyFor(isoWeek(Date.now()))!;
    return new Response(JSON.stringify({ ...c, bananas: WEEKLY_BANANAS, finished: await weeklyCount(env, c.week) }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
    });
  }
  if (path === "/api/caves/daily" && request.method === "GET") {
    if (env.CAVES_BOARD !== "on") return json({ error: "not released" }, 404);
    const sp = new URL(request.url).searchParams, day = sp.get("day") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00Z`))) return json({ error: "day=YYYY-MM-DD" }, 400);
    const book: Book = sp.get("board") === "testers" ? "t" : "";
    return new Response(JSON.stringify({ day, top: (await readDaily(env, day, book)).map(shown) }), {
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" },
    });
  }
  if (path === "/api/caves/replay" && request.method === "GET") {
    if (env.CAVES_BOARD !== "on") return json({ error: "not released" }, 404);
    const q = new URL(request.url).searchParams;
    const week = q.get("week") ?? "", cave = Number(q.get("cave")) + (q.get("mode") === "hard" ? HARD : 0), rank = Number(q.get("rank") ?? "1");
    const book: Book = q.get("board") === "testers" ? "t" : "";
    if (!PERIOD_RE.test(week) || !MIN_MS[baseCave(cave)] || !Number.isInteger(rank) || rank < 1 || rank > TOP) return json({ error: "bad request" }, 400);
    const row = (await readTop(env, week, cave, book))[rank - 1];
    const replay = row?.rp ? await env.COMMUNITY_DATA.get(replayKey(week, cave, row.id, book)) : null;
    if (!replay) return json({ error: "no replay" }, 404);
    return new Response(replay, { headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=60" } });
  }
  return json({ error: "not found" }, 404);
}

export const __test = { submit, progress, collect };
/** For quests.ts: the same proof check and ledger id the caves bananas use. */
export { who as cavesWho, holderId as cavesHolderId };
