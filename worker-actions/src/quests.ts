/**
 * Weekly quest card (2026-12-22, owner: "reach cave 3, finish a Kart race… ties the games together").
 * Quests are read from the D1 play log (play.ts), so a quest only counts runs a game's worker already
 * accepted. A week is Monday–Sunday UTC (the same ISO week as the Caves weekly challenge).
 *
 *   POST /api/quests/me     { proof }  -> { week, closes, quests: [{ id, need, have, done, bananas, claimed }], bonus: { bananas, done, claimed } }
 *   POST /api/quests/claim  { proof }  -> { bananas }   (phone only, once per quest per week)
 *
 * Reward: bananas, credited to the same ledger the MonkeCaves bananas use (caves:earned:<holder>), which the
 * phone already collects (collectCavesBananas). Marked in D1 first and paid after, so a lost reply costs
 * bananas and a retry never doubles them. The standalone MonkeCaves dApp and testers can read their card
 * but never claim (bananas live on the OnlyMonkes phone).
 */
import type { Env } from "./index";
import { cavesHolderId, cavesWho, isoWeek } from "./caves";
import { addEarned } from "./cavesState";
import { playId, utcDay } from "./play";

export const isQuestPath = (path: string) => path === "/api/quests/me" || path === "/api/quests/claim";

export type Counts = Record<string, number>;
export interface QuestDef { id: string; games: readonly string[]; need: number; bananas: number }

/** Weekly set. KO has no worker run yet, so it joins when the quick-match KO does. */
export const QUESTS: readonly QuestDef[] = [
  { id: "caves", games: ["caves"], need: 2, bananas: 40 },
  { id: "kart", games: ["kart"], need: 2, bananas: 40 },
  { id: "arena", games: ["stunt", "royale"], need: 1, bananas: 40 },
];
export const BONUS_BANANAS = 100;
export const BONUS_ID = "bonus";

const num = async (kv: { get(key: string): Promise<string | null> }, key: string) => parseInt((await kv.get(key)) ?? "0", 10) || 0;

/** Monday 00:00 UTC of the week containing `ms`, as "YYYY-MM-DD", and the Sunday after it. */
export function weekSpan(ms: number): { start: string; end: string; closes: number } {
  const d = new Date(ms);
  const back = (d.getUTCDay() + 6) % 7;
  const mon = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back);
  return { start: utcDay(mon), end: utcDay(mon + 6 * 86_400_000), closes: mon + 7 * 86_400_000 };
}

export function evaluate(counts: Counts, claimed: ReadonlySet<string>) {
  const quests = QUESTS.map((q) => {
    const have = Math.min(q.need, q.games.reduce((t, g) => t + (counts[g] ?? 0), 0));
    return { id: q.id, need: q.need, have, done: have >= q.need, bananas: q.bananas, claimed: claimed.has(q.id) };
  });
  const all = quests.every((q) => q.done);
  return { quests, bonus: { bananas: BONUS_BANANAS, done: all, claimed: claimed.has(BONUS_ID) } };
}

async function counts(env: Env, holder: string, start: string, end: string): Promise<Counts> {
  const { results } = await env.PLAY_DB!.prepare("SELECT game, SUM(n) AS n FROM plays WHERE holder = ?1 AND day >= ?2 AND day <= ?3 GROUP BY game")
    .bind(holder, start, end).all<{ game: string; n: number }>();
  const out: Counts = {};
  for (const r of results ?? []) out[r.game] = Number(r.n) || 0;
  return out;
}

async function claimedSet(env: Env, holder: string, week: string): Promise<Set<string>> {
  const { results } = await env.PLAY_DB!.prepare("SELECT quest FROM quest_claims WHERE holder = ?1 AND week = ?2").bind(holder, week).all<{ quest: string }>();
  return new Set((results ?? []).map((r) => r.quest));
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function playerKey(id: any): Promise<string> {
  return "tester" in id ? id.tester : playId(id.wallet);
}

export async function handleQuests(request: Request, env: Env, path: string, now = Date.now()): Promise<Response> {
  if (request.method !== "POST") return json({ error: "not found" }, 404);
  if (!env.PLAY_DB) return json({ error: "quests are not on yet" }, 503);
  let body: any = null;
  try { body = await request.json(); } catch { /* bad body */ }
  const claim = path === "/api/quests/claim";
  const id = await cavesWho(env, body?.proof, claim ? "quest-claim" : "quest-me");
  if ("error" in id) return json({ error: id.error }, id.status);
  const week = isoWeek(now), span = weekSpan(now);
  let holder: string, state: ReturnType<typeof evaluate>;
  try {
    holder = await playerKey(id);
    state = evaluate(await counts(env, holder, span.start, span.end), await claimedSet(env, holder, week));
  } catch { return json({ error: "try again" }, 503); }

  if (!claim) return json({ week, closes: span.closes, ...state });

  // Claiming moves bananas, which live on the OnlyMonkes phone: not testers, not the standalone dApp.
  if ("tester" in id || (id as any).access) return json({ bananas: 0 });
  const due = [
    ...state.quests.filter((q) => q.done && !q.claimed).map((q) => ({ quest: q.id, bananas: q.bananas })),
    ...(state.bonus.done && !state.bonus.claimed ? [{ quest: BONUS_ID, bananas: state.bonus.bananas }] : []),
  ];
  if (due.length === 0) return json({ bananas: 0 });
  let paid = 0;
  try {
    const db = env.PLAY_DB;
    const rs = await db.batch(due.map((d) => db.prepare("INSERT OR IGNORE INTO quest_claims (holder, week, quest, bananas, at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(holder, week, d.quest, d.bananas, now)));
    due.forEach((d, i) => { if ((rs[i] as any)?.meta?.changes === 1) paid += d.bananas; });
  } catch { return json({ error: "try again" }, 503); }
  if (paid > 0) {
    try { await addEarned(env, await cavesHolderId(id as any), paid); } catch { return json({ error: "try again" }, 503); }
  }
  return json({ bananas: paid });
}
