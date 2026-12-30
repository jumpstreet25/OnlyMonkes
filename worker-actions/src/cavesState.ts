/**
 * MonkeCaves per-player state and its small "already used / slow down" markers (2026-12-22, owner: KV
 * allows 1,000 writes a day for the whole account, so a day of play would run it dry; D1 allows 100k).
 *
 * With the D1 binding (PLAY_DB) these live in D1 (migrations/0004_caves_state.sql). Without it (tests, a
 * missing binding) they stay in KV exactly as before, so every function here has both paths and the same
 * contract. Nothing about the boards, replays or purchases' entitlements moved (phase 2).
 *
 *   caves_player   top cave, bananas earned / paid, daily streak          (was caves:prog / earned / paid / streak)
 *   caves_day      the clears paid on one UTC day                         (was caves:day)
 *   caves_weekly   who finished the weekly challenge in a week            (was caves:wkc)
 *   caves_marks    last-run / last-collect time, for the 10 s slow-down   (was caves:last / caves:collect)
 *   caves_hard     the caves beaten on HARD, one row each (migrations/0005; KV caves:hard:<holder> without D1)
 *   caves_nonce    used sign-in and payment nonces                        (was <purpose>:used:*)
 *
 * Moving without losing anyone: a player's row is made the first time D1 sees them, copied from their KV keys
 * (INSERT OR IGNORE, so two requests at once can't clash). Day records and weekly marks are read from KV once
 * when D1 has none (those keys expire in days). Nonce markers also check KV for a short while after the switch.
 * If D1 errors on something that holds bananas, the request fails with 503 (StateUnavailable) instead of
 * quietly using KV, which would split a player's totals across two stores. Rate markers just fall back to KV.
 */
import { nextStreak, type Streak } from "./cavesWeekly";
import { useNonceOnce } from "./challengeNonce";
import { sha256Hex } from "./cryptoVerify";

type KV = { get(k: string): Promise<string | null>; put(k: string, v: string, o?: { expirationTtl?: number }): Promise<void> };
/** Just what this file needs, so the auth and shop envs fit too. */
export interface StateEnv { PLAY_DB?: D1Database; COMMUNITY_DATA: any }
type Env = StateEnv;
export class StateUnavailable extends Error {}
/** KV day records live 3 days and weekly marks 10, so the legacy fallback can stop soon after the switch. */
const LEGACY_DAY_UNTIL = "2026-12-30";
const LEGACY_WEEK_UNTIL = "2027-01-12";

const num = async (kv: KV, key: string) => parseInt((await kv.get(key)) ?? "0", 10) || 0;
const db = (env: object): D1Database | null => (env as { PLAY_DB?: D1Database }).PLAY_DB ?? null;
const guard = async <T>(f: () => Promise<T>): Promise<T> => { try { return await f(); } catch (e) { if (e instanceof StateUnavailable) throw e; throw new StateUnavailable(String(e)); } };

// ---- markers ----

/** True when the player may go (and marks them), false inside the window. Never fails a request. */
export async function rateOk(env: Env, kind: "last" | "collect", holder: string, now: number, windowMs = 10_000): Promise<boolean> {
  const d = db(env);
  if (d) {
    try {
      const r = await d.prepare("INSERT INTO caves_marks (k, at) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET at = ?2 WHERE ?2 - at >= ?3").bind(`${kind}:${holder}`, now, windowMs).run();
      return (r.meta?.changes ?? 0) === 1;
    } catch { /* D1 hiccup: fall through to KV */ }
  }
  const kv = env.COMMUNITY_DATA, key = `caves:${kind}:${holder}`;
  if (now - ((await num(kv, key)) || 0) < windowMs) return false;
  await kv.put(key, String(now), { expirationTtl: 60 });
  return true;
}

/** True the first time a nonce is seen (sign-in and payment confirms). */
export async function firstUse(env: object, kv: KV, prefix: string, nonce: string, exp: number, nowMs = Date.now()): Promise<boolean> {
  const d = db(env);
  if (!d) return useNonceOnce(kv, prefix, nonce, exp, nowMs);
  const k = `${prefix}${nonce.slice(0, 24)}`;
  try {
    const stmts = [d.prepare("INSERT OR IGNORE INTO caves_nonce (k, exp) VALUES (?1, ?2)").bind(k, exp)];
    if (Math.random() < 0.02) stmts.push(d.prepare("DELETE FROM caves_nonce WHERE exp < ?1").bind(Math.floor(nowMs / 1000) - 60));
    const rs = await d.batch(stmts);
    if ((rs[0].meta?.changes ?? 0) !== 1) return false;
  } catch { return useNonceOnce(kv, prefix, nonce, exp, nowMs); }
  // Marked in KV before the switch? (read only, covers the minutes around the deploy)
  return !(await kv.get(k));
}

// ---- player ----

interface Player { top: number; earned: number; paid: number; streak: Streak | null }

async function player(env: Env, holder: string): Promise<Player> {
  const d = db(env)!, kv = env.COMMUNITY_DATA;
  const read = () => d.prepare("SELECT top_cave, earned, paid, streak_d, streak_n, streak_best FROM caves_player WHERE holder = ?1").bind(holder).first<any>();
  let r = await read();
  if (!r) {
    const prog = JSON.parse((await kv.get(`caves:prog:${holder}`)) ?? "null") as { max: number; l?: number } | null;
    const top = prog ? (prog.l === 2 ? prog.max : Math.min(prog.max, 4)) : 0;
    const st = JSON.parse((await kv.get(`caves:streak:${holder}`)) ?? "null") as Streak | null;
    await d.prepare("INSERT OR IGNORE INTO caves_player (holder, top_cave, earned, paid, streak_d, streak_n, streak_best) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
      .bind(holder, top, await num(kv, `caves:earned:${holder}`), await num(kv, `caves:paid:${holder}`), st?.d ?? null, st?.n ?? 0, st?.best ?? 0).run();
    r = await read();
  }
  if (!r) throw new StateUnavailable("player row missing");
  return { top: r.top_cave, earned: r.earned, paid: r.paid, streak: r.streak_d ? { d: r.streak_d, n: r.streak_n, best: r.streak_best } : null };
}

/** Highest cave beaten. */
export async function readTop(env: Env, holder: string): Promise<number> {
  if (db(env)) return guard(async () => (await player(env, holder)).top);
  const kv = env.COMMUNITY_DATA;
  const prog = JSON.parse((await kv.get(`caves:prog:${holder}`)) ?? "null") as { max: number; l?: number } | null;
  return prog ? (prog.l === 2 ? prog.max : Math.min(prog.max, 4)) : 0;
}
/** Raises the top cave to `cave`; true if that changed anything (KV also upgrades an old-layout record). */
export async function raiseTop(env: Env, holder: string, cave: number): Promise<number> {
  const d = db(env);
  if (d) return guard(async () => {
    const p = await player(env, holder);
    if (cave > p.top) await d.prepare("UPDATE caves_player SET top_cave = MAX(top_cave, ?2) WHERE holder = ?1").bind(holder, cave).run();
    return Math.max(p.top, cave);
  });
  const kv = env.COMMUNITY_DATA, key = `caves:prog:${holder}`;
  const prog = JSON.parse((await kv.get(key)) ?? "null") as { max: number; l?: number } | null;
  const cur = prog ? (prog.l === 2 ? prog.max : Math.min(prog.max, 4)) : 0, stored = !!prog && prog.l === 2;
  const max = Math.max(cur, cave);
  if (max !== cur || !stored) await kv.put(key, JSON.stringify({ max, l: 2 }));
  return max;
}

// ---- day record ----

export type DayRec = { caves: number[]; total: number };
export async function readDay(env: Env, holder: string, day: string): Promise<DayRec> {
  const empty = { caves: [] as number[], total: 0 }, d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => {
    const r = await d.prepare("SELECT caves, total FROM caves_day WHERE holder = ?1 AND day = ?2").bind(holder, day).first<{ caves: string; total: number }>();
    if (r) return { caves: JSON.parse(r.caves) as number[], total: r.total };
    if (day <= LEGACY_DAY_UNTIL) { const old = JSON.parse((await kv.get(`caves:day:${holder}:${day}`)) ?? "null") as DayRec | null; if (old) return old; }
    return empty;
  });
  return (JSON.parse((await kv.get(`caves:day:${holder}:${day}`)) ?? "null") as DayRec | null) ?? empty;
}
/** Saves the day record and adds `bananas` to the earned total, together. */
export async function saveDay(env: Env, holder: string, day: string, rec: DayRec, bananas: number): Promise<void> {
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => {
    await player(env, holder);
    const stmts = [d.prepare("INSERT INTO caves_day (holder, day, caves, total) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (holder, day) DO UPDATE SET caves = ?3, total = ?4").bind(holder, day, JSON.stringify(rec.caves), rec.total)];
    if (bananas) stmts.push(d.prepare("UPDATE caves_player SET earned = earned + ?2 WHERE holder = ?1").bind(holder, bananas));
    await d.batch(stmts);
  });
  await kv.put(`caves:day:${holder}:${day}`, JSON.stringify(rec), { expirationTtl: 3 * 86_400 });
  if (bananas) await kv.put(`caves:earned:${holder}`, String((await num(kv, `caves:earned:${holder}`)) + bananas));
}

// ---- earned / paid ----

export async function addEarned(env: Env, holder: string, n: number): Promise<void> {
  if (!n) return;
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => { await player(env, holder); await d.prepare("UPDATE caves_player SET earned = earned + ?2 WHERE holder = ?1").bind(holder, n).run(); });
  await kv.put(`caves:earned:${holder}`, String((await num(kv, `caves:earned:${holder}`)) + n));
}
/** Unpaid bananas (capped) after marking them paid; 0 if nothing is owed or another request got there first. */
export async function takeBananas(env: Env, holder: string, cap = 10_000): Promise<number> {
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => {
    const p = await player(env, holder), owed = Math.max(0, Math.min(cap, p.earned - p.paid));
    if (!owed) return 0;
    // Mark first, pay after: a lost reply costs bananas, a retry never doubles them. The compare-and-set stops two at once paying twice.
    const r = await d.prepare("UPDATE caves_player SET paid = ?3 WHERE holder = ?1 AND paid = ?2").bind(holder, p.paid, p.earned).run();
    return (r.meta?.changes ?? 0) === 1 ? owed : 0;
  });
  const earned = await num(kv, `caves:earned:${holder}`), paid = await num(kv, `caves:paid:${holder}`);
  const bananas = Math.max(0, Math.min(cap, earned - paid));
  if (bananas) await kv.put(`caves:paid:${holder}`, String(earned));
  return bananas;
}

// ---- HARD mode ----

/** A player's id in every caves store: 40 hex of sha256("om-caves:" + wallet). */
export const cavesHolderId = async (wallet: string) => (await sha256Hex(new TextEncoder().encode(`om-caves:${wallet}`))).slice(0, 40);

/** Records a HARD clear. True only the first time this player beats this cave on Hard; `bonus` is added to earned in the same step. */
export async function markHard(env: Env, holder: string, cave: number, bonus: number, now: number): Promise<boolean> {
  const d = db(env);
  if (d) return guard(async () => {
    await player(env, holder);
    // One transaction: pay only if this cave has no row yet, then add the row. Two requests at once can't both be paid.
    const r = await d.batch([
      d.prepare("UPDATE caves_player SET earned = earned + ?2 WHERE holder = ?1 AND NOT EXISTS (SELECT 1 FROM caves_hard WHERE holder = ?1 AND cave = ?3)").bind(holder, bonus, cave),
      d.prepare("INSERT OR IGNORE INTO caves_hard (holder, cave, at) VALUES (?1, ?2, ?3)").bind(holder, cave, now),
    ]);
    return (r[1].meta?.changes ?? 0) === 1;
  });
  const list = await kvHard(env, holder);
  if (list.includes(cave)) return false;
  await env.COMMUNITY_DATA.put(`caves:hard:${holder}`, JSON.stringify([...list, cave]));
  await addEarned(env, holder, bonus);
  return true;
}
const kvHard = async (env: Env, holder: string) => JSON.parse((await env.COMMUNITY_DATA.get(`caves:hard:${holder}`)) ?? "[]") as number[];
/** The caves beaten on HARD, in order. Never throws: a hiccup shows none rather than failing the shop or a progress request. */
export async function readHard(env: Env, holder: string): Promise<number[]> {
  try {
    const d = db(env);
    const list = d ? (await d.prepare("SELECT cave FROM caves_hard WHERE holder = ?1").bind(holder).all<{ cave: number }>()).results.map((r) => r.cave) : await kvHard(env, holder);
    return list.sort((a, b) => a - b);
  } catch { return []; }
}

// ---- streak ----

/** Counts a Daily Cave clear on `day`; returns the streak and its milestone bonus (already added to earned). */
export async function bumpStreak(env: Env, holder: string, day: string): Promise<{ s: Streak; bonus: number }> {
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => {
    const p = await player(env, holder), st = nextStreak(p.streak, day);
    if (st.changed) await d.batch([
      d.prepare("UPDATE caves_player SET streak_d = ?2, streak_n = ?3, streak_best = ?4 WHERE holder = ?1").bind(holder, st.s.d, st.s.n, st.s.best),
      ...(st.bonus ? [d.prepare("UPDATE caves_player SET earned = earned + ?2 WHERE holder = ?1").bind(holder, st.bonus)] : []),
    ]);
    return { s: st.s, bonus: st.changed ? st.bonus : 0 };
  });
  const sk = `caves:streak:${holder}`, st = nextStreak(JSON.parse((await kv.get(sk)) ?? "null") as Streak | null, day);
  if (st.changed) await kv.put(sk, JSON.stringify(st.s));
  if (st.bonus) await addEarned(env, holder, st.bonus);
  return { s: st.s, bonus: st.bonus };
}

// ---- weekly challenge ----

export async function weeklyDone(env: Env, holder: string, week: string): Promise<boolean> {
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => {
    if (await d.prepare("SELECT 1 AS x FROM caves_weekly WHERE week = ?1 AND holder = ?2").bind(week, holder).first()) return true;
    return week <= LEGACY_WEEK_UNTIL ? !!(await kv.get(`caves:wkc:${week}:${holder}`)) : false;
  });
  return !!(await kv.get(`caves:wkc:${week}:${holder}`));
}
/** Marks the week done; true only for the request that got there first. */
export async function markWeekly(env: Env, holder: string, week: string): Promise<boolean> {
  const d = db(env), kv = env.COMMUNITY_DATA;
  if (d) return guard(async () => (await d.prepare("INSERT OR IGNORE INTO caves_weekly (week, holder) VALUES (?1, ?2)").bind(week, holder).run()).meta?.changes === 1);
  await kv.put(`caves:wkc:${week}:${holder}`, "1", { expirationTtl: 10 * 86_400 });
  const countKey = `caves:wkc:${week}:n`;
  await kv.put(countKey, String((await num(kv, countKey)) + 1), { expirationTtl: 30 * 86_400 }); // two at once can lose one: it's a display count
  return true;
}
/** How many finished this week's challenge (D1 rows plus the KV count from before the switch). */
export async function weeklyCount(env: Env, week: string): Promise<number> {
  const d = db(env), kv = env.COMMUNITY_DATA, legacy = await num(kv, `caves:wkc:${week}:n`);
  if (!d) return legacy;
  try { return legacy + ((await d.prepare("SELECT COUNT(*) AS n FROM caves_weekly WHERE week = ?1").bind(week).first<{ n: number }>())?.n ?? 0); } catch { return legacy; }
}
