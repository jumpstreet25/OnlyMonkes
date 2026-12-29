/**
 * StuntMonke bests (2026-12-16, designed by Ashman): the world's best BananaPoints and best money in
 * one run, plus each holder's own bests. The game (onlymonkes.app/viewer/stunt, stunt-sim.js) runs on
 * the player's device; a run ends when the rider crashes. Inside the web app's Games tab the page
 * posts the finished run and the app sends it here with the holder sign-in token (same proofs as
 * racer.ts). Anyone can read the world bests; only Saga Monke holders post.
 *
 * The checks only stop impossible runs: the game version, points under a per-second ceiling, money
 * exactly half the points (what the game pays). KV is written only when a best
 * is beaten (writes are the free plan's limit), so there is no per-submit write.
 * Every map has its own bests (2026-12-17, Ashman). Boulevard keeps the original KV keys; the others add
 * ":<map>". Inferno (and its levels Cloud Breaker and Red Sky Pipe, which share its board) is for Storm Kong, Ultra Ape, Big Banana, Magma Deck and Hellfire Kick riders only, so its runs must say which ride.
 *   POST /api/stunt/run   { proof, v, pts, money, secs, dist, n?, map?, ride? } → { ok, map, best, world, improved }
 *   GET  /api/stunt/board?map=<map> → { map, world }   (30 s edge cache)
 * Leaderboards (2026-12-17, Ashman): two lists per map, never reset and never expire (no TTL, no reset job): HOLDERS (Saga
 * Monke holders, shown as Monke #n) and TESTERS (everyone else, under a name they choose: 2-16 letters/numbers, no
 * "Monke #n" look-alikes, one name per tester). Each list keeps the best 200 players; one row per player (their best run).
 *   POST /api/stunt/guest { gid, name, v, pts, money, secs, dist, map?, ride? } → { ok, rank, world } | { error }  (a pts 0 run renames)
 *   GET  /api/stunt/leaderboard?map=<map> → { map, holders: Row[], testers: Row[] } (top 50 each, 30 s edge cache)
 *   POST /api/stunt/deal → a run dealt by the server for the #4151 campaign (stuntDeal.ts)
 * KV: stunt:top[:map] (holders), stunt:toptest[:map] (testers): [{ id, name, n, pts, at }]
 * KV (COMMUNITY_DATA): stunt:best:<id>[:<map>] { pts, money, n, at }, stunt:world[:<map>] { pts: Rec, money: Rec }
 */
import { recordPlay } from "./play";
import type { Env } from "./index";
import { holderClaimsFromToken } from "./webAuth";
import { walletFromDeviceProof } from "./livekitAuth";
import { sha256Hex } from "./cryptoVerify";
import { handleStuntDeal } from "./stuntDeal";

/** stunt-sim.js STUNT_VERSION. Bump both together when scoring or money changes. */
export const STUNT_VERSION = 1;
/** Highest average BananaPoints per second a run can plausibly hold (tricks + combos + flips). */
export const MAX_PTS_PER_SEC = 400;
const MAX_SECS = 4 * 3600;
const MAX_SPEED = 140; // m/s, over the fastest ride: Big Banana 200 mph + 3 battery levels + 50 mph Extra Speed ≈ 128 m/s
/** stunt-maps.js MAPS (every map, holiday ones too) and the rides that may enter Inferno. */
export const STUNT_MAPS = ["boulevard", "highway", "cliffs", "cyber", "ramps", "police", "inferno", "christmas", "newyear", "halloween", "thanksgiving", "july4", "easter"];
const TOP_KEEP = 200, TOP_SHOW = 50;
export const INFERNO_RIDES = ["storm", "ultra", "bigbanana", "infboard", "infkick"];
const cleanMap = (m: unknown) => (typeof m === "string" && STUNT_MAPS.includes(m) ? m : m === undefined || m === null ? "boulevard" : null);
const suffix = (map: string) => (map === "boulevard" ? "" : `:${map}`);
/** stunt-sim.js moneyFor: the game pays half the BananaPoints (2,000 points = $1,000). */
export const moneyFor = (pts: number) => Math.floor(pts / 2);

type Rec = { v: number; n: number | null; name: string; at: number };
type World = { pts: Rec | null; money: Rec | null };

export const isStuntPath = (path: string) => path === "/api/stunt/run" || path === "/api/stunt/board" || path === "/api/stunt/guest" || path === "/api/stunt/leaderboard" || path === "/api/stunt/deal";

export function stuntProofMessage(pts: number, money: number, nonce: string): string {
  return `OnlyMonkes StuntMonke\naction:run:${pts}:${money}\nnonce:${nonce}`;
}

function json(body: unknown, status = 200, cache = "no-store"): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": cache, "Access-Control-Allow-Origin": "*" } });
}

/** Why a run is refused, or null. */
export function runProblem(r: Record<string, unknown>): string | null {
  if (r.v !== STUNT_VERSION) return "old game version";
  const map = cleanMap(r.map);
  if (!map) return "unknown map";
  if (map === "inferno" && !INFERNO_RIDES.includes(r.ride as string)) return "Inferno is for Storm Kong, Ultra Ape, Big Banana, Magma Deck and Hellfire Kick";
  const pts = r.pts, money = r.money, secs = r.secs, dist = r.dist;
  if (![pts, money, secs, dist].every((x) => typeof x === "number" && Number.isFinite(x) && x >= 0)) return "bad run";
  if (!Number.isInteger(pts) || !Number.isInteger(money)) return "bad run";
  if ((secs as number) > MAX_SECS) return "run too long";
  if ((dist as number) > (secs as number) * MAX_SPEED + 50) return "too far for the time";
  if ((pts as number) > (secs as number) * MAX_PTS_PER_SEC + 300) return "too many points for the time";
  if (money !== moneyFor(pts as number)) return "money doesn't match";
  return null;
}

async function who(env: Env, proof: any, pts: number, money: number): Promise<{ wallet: string } | { error: string; status: number }> {
  if (proof?.kind === "holder") {
    const c = await holderClaimsFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    if (!c) return { error: "sign in again", status: 401 };
    return c.tier === "monke" ? { wallet: c.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  if (proof?.kind === "device") {
    const r = await walletFromDeviceProof(env, proof, (nonce) => stuntProofMessage(pts, money, nonce));
    if ("error" in r) return r;
    return r.tier === "sagaMonke" ? { wallet: r.wallet } : { error: "the board is for Saga Monke holders", status: 403 };
  }
  return { error: "proof required", status: 401 };
}

const enc = new TextEncoder();
const idFor = async (wallet: string) => (await sha256Hex(enc.encode(`om-stunt:${wallet}`))).slice(0, 40);
const cleanN = (n: unknown) => (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 10014 ? (n as number) : null);
const nameOf = (n: number | null) => (n ? `Monke #${n}` : "A Saga Monke holder");
const shown = (r: Rec | null) => (r ? { v: r.v, n: r.n, name: r.name } : null);

async function readWorld(env: Env, map = "boulevard"): Promise<World> {
  try { return { pts: null, money: null, ...(JSON.parse((await env.COMMUNITY_DATA.get(`stunt:world${suffix(map)}`)) ?? "{}") as Partial<World>) }; } catch { return { pts: null, money: null }; }
}

type Row = { id: string; name: string; n: number | null; pts: number; at: number };
const BAD_WORDS = ["fuck", "shit", "bitch", "cunt", "nigg", "fag", "rape", "nazi", "hitler", "dick", "cock", "pussy", "whore", "slut", "porn", "sex"];
/** A tester's chosen name, or null. */
export function cleanName(x: unknown): string | null {
  if (typeof x !== "string") return null;
  const t = x.normalize("NFKC").replace(/\s+/g, " ").trim();
  if (t.length < 2 || t.length > 16 || !/^[\p{L}\p{N} _.\-]+$/u.test(t)) return null;
  const flat = t.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (BAD_WORDS.some((w) => flat.includes(w)) || /monke\s*#?\s*\d/i.test(t) || /holder|admin|onlymonkes|saga\s*monke/i.test(t)) return null;
  return t;
}
async function readTop(env: Env, key: string): Promise<Row[]> {
  try { const a = JSON.parse((await env.COMMUNITY_DATA.get(key)) ?? "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
/** Put a player's run on a list: one row each, their best; a KV write only when the list changes. Returns the rank (1-based) or null. */
async function updateTop(env: Env, key: string, row: Row): Promise<number | null> {
  const list = await readTop(env, key);
  const i = list.findIndex((r) => r.id === row.id);
  if (i >= 0) {
    const old = list[i];
    if (row.pts > old.pts) list[i] = row; else if (row.name !== old.name || (row.n ?? null) !== (old.n ?? null)) list[i] = { ...old, name: row.name, n: row.n };
    else return list.sort((a, b) => b.pts - a.pts).findIndex((r) => r.id === row.id) + 1;
  } else {
    if (row.pts <= 0) return null;
    if (list.length >= TOP_KEEP && row.pts <= Math.min(...list.map((r) => r.pts))) return null;
    list.push(row);
  }
  list.sort((a, b) => b.pts - a.pts || a.at - b.at);
  const kept = list.slice(0, TOP_KEEP);
  await env.COMMUNITY_DATA.put(key, JSON.stringify(kept));
  const rank = kept.findIndex((r) => r.id === row.id);
  return rank < 0 ? null : rank + 1;
}
const publicRows = (l: Row[]) => l.slice(0, TOP_SHOW).map((r, i) => ({ rank: i + 1, name: r.name, n: r.n, pts: r.pts }));

async function submit(env: Env, body: any, now = Date.now()): Promise<Response> {
  const bad = runProblem(body ?? {});
  if (bad) return json({ error: bad }, 400);
  const pts = body.pts as number, money = body.money as number;
  const id = await who(env, body.proof, pts, money);
  if ("error" in id) return json({ error: id.error }, id.status);
  const map = cleanMap(body.map) as string;
  const holder = await idFor(id.wallet), n = cleanN(body.n), kv = env.COMMUNITY_DATA;
  await recordPlay(env, "stunt", { wallet: id.wallet, name: nameOf(n), n }, now);
  const bestKey = `stunt:best:${holder}${suffix(map)}`;
  let best = { pts: 0, money: 0 };
  try { best = { ...best, ...(JSON.parse((await kv.get(bestKey)) ?? "{}") as typeof best) }; } catch { /* first run */ }
  const improved = { pts: pts > best.pts, money: money > best.money };
  if (improved.pts || improved.money) {
    best = { pts: Math.max(pts, best.pts), money: Math.max(money, best.money) };
    await kv.put(bestKey, JSON.stringify({ ...best, n, at: now }));
  }
  await updateTop(env, `stunt:top${suffix(map)}`, { id: holder, name: nameOf(n), n, pts, at: now });
  const world = await readWorld(env, map);
  let worldChanged = false;
  const rec = (v: number): Rec => ({ v, n, name: nameOf(n), at: now });
  if (pts > (world.pts?.v ?? 0)) { world.pts = rec(pts); worldChanged = true; }
  if (money > (world.money?.v ?? 0)) { world.money = rec(money); worldChanged = true; }
  if (worldChanged) await kv.put(`stunt:world${suffix(map)}`, JSON.stringify(world));
  return json({ ok: true, map, best, improved, world: { pts: shown(world.pts), money: shown(world.money) } });
}

async function guestSubmit(env: Env, body: any, now = Date.now()): Promise<Response> {
  const bad = runProblem(body ?? {});
  if (bad) return json({ error: bad }, 400);
  const name = cleanName(body.name);
  if (!name) return json({ error: "pick another name (2-16 letters or numbers)" }, 400);
  if (typeof body.gid !== "string" || !/^[A-Za-z0-9-]{12,64}$/.test(body.gid)) return json({ error: "bad id" }, 400);
  const map = cleanMap(body.map) as string, pts = body.pts as number, money = body.money as number;
  const id = "g" + (await sha256Hex(enc.encode(`om-stunt-guest:${body.gid}`))).slice(0, 39);
  const key = `stunt:toptest${suffix(map)}`;
  const list = await readTop(env, key);
  if (list.some((r) => r.id !== id && r.name.toLowerCase() === name.toLowerCase())) return json({ error: "that name is taken" }, 409);
  const rank = await updateTop(env, key, { id, name, n: null, pts, at: now });
  const world = await readWorld(env, map);
  const rec = (v: number): Rec => ({ v, n: null, name, at: now });
  let changed = false;
  if (pts > (world.pts?.v ?? 0)) { world.pts = rec(pts); changed = true; }
  if (money > (world.money?.v ?? 0)) { world.money = rec(money); changed = true; }
  if (changed) await env.COMMUNITY_DATA.put(`stunt:world${suffix(map)}`, JSON.stringify(world));
  return json({ ok: true, map, rank, world: { pts: shown(world.pts), money: shown(world.money) } });
}

export async function handleStunt(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (path === "/api/stunt/board" && request.method === "GET") {
    const map = cleanMap(new URL(request.url).searchParams.get("map") ?? undefined);
    if (!map) return json({ error: "unknown map" }, 400);
    const w = await readWorld(env, map);
    return json({ map, world: { pts: shown(w.pts), money: shown(w.money) } }, 200, "public, max-age=30");
  }
  if (path === "/api/stunt/leaderboard" && request.method === "GET") {
    const map = cleanMap(new URL(request.url).searchParams.get("map") ?? undefined);
    if (!map) return json({ error: "unknown map" }, 400);
    const [h, t] = await Promise.all([readTop(env, `stunt:top${suffix(map)}`), readTop(env, `stunt:toptest${suffix(map)}`)]);
    return json({ map, holders: publicRows(h), testers: publicRows(t) }, 200, "public, max-age=30");
  }
  if (path === "/api/stunt/guest" && request.method === "POST") {
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    return guestSubmit(env, body);
  }
  if (path === "/api/stunt/run" && request.method === "POST") {
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    return submit(env, body);
  }
  if (path === "/api/stunt/deal" && request.method === "POST") return handleStuntDeal(request, env);
  return json({ error: "not found" }, 404);
}

export const __test = { submit, readWorld, guestSubmit };
