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
 * ":<map>". Inferno is for Storm Kong, Ultra Ape and Big Banana riders only, so its runs must say which ride.
 *   POST /api/stunt/run   { proof, v, pts, money, secs, dist, n?, map?, ride? } → { ok, map, best, world, improved }
 *   GET  /api/stunt/board?map=<map> → { map, world }   (30 s edge cache)
 * KV (COMMUNITY_DATA): stunt:best:<id>[:<map>] { pts, money, n, at }, stunt:world[:<map>] { pts: Rec, money: Rec }
 */
import type { Env } from "./index";
import { holderClaimsFromToken } from "./webAuth";
import { walletFromDeviceProof } from "./livekitAuth";
import { sha256Hex } from "./cryptoVerify";

/** stunt-sim.js STUNT_VERSION. Bump both together when scoring or money changes. */
export const STUNT_VERSION = 1;
/** Highest average BananaPoints per second a run can plausibly hold (tricks + combos + flips). */
export const MAX_PTS_PER_SEC = 400;
const MAX_SECS = 4 * 3600;
const MAX_SPEED = 140; // m/s, over the fastest ride: Big Banana 200 mph + 3 battery levels + 50 mph Extra Speed ≈ 128 m/s
/** stunt-maps.js MAPS (every map, holiday ones too) and the rides that may enter Inferno. */
export const STUNT_MAPS = ["boulevard", "highway", "cliffs", "cyber", "ramps", "police", "inferno", "christmas", "newyear", "halloween", "thanksgiving", "july4", "easter"];
export const INFERNO_RIDES = ["storm", "ultra", "bigbanana"];
const cleanMap = (m: unknown) => (typeof m === "string" && STUNT_MAPS.includes(m) ? m : m === undefined || m === null ? "boulevard" : null);
const suffix = (map: string) => (map === "boulevard" ? "" : `:${map}`);
/** stunt-sim.js moneyFor: the game pays half the BananaPoints (2,000 points = $1,000). */
export const moneyFor = (pts: number) => Math.floor(pts / 2);

type Rec = { v: number; n: number | null; name: string; at: number };
type World = { pts: Rec | null; money: Rec | null };

export const isStuntPath = (path: string) => path === "/api/stunt/run" || path === "/api/stunt/board";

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
  if (map === "inferno" && !INFERNO_RIDES.includes(r.ride as string)) return "Inferno is for Storm Kong, Ultra Ape and Big Banana";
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

async function submit(env: Env, body: any, now = Date.now()): Promise<Response> {
  const bad = runProblem(body ?? {});
  if (bad) return json({ error: bad }, 400);
  const pts = body.pts as number, money = body.money as number;
  const id = await who(env, body.proof, pts, money);
  if ("error" in id) return json({ error: id.error }, id.status);
  const map = cleanMap(body.map) as string;
  const holder = await idFor(id.wallet), n = cleanN(body.n), kv = env.COMMUNITY_DATA;
  const bestKey = `stunt:best:${holder}${suffix(map)}`;
  let best = { pts: 0, money: 0 };
  try { best = { ...best, ...(JSON.parse((await kv.get(bestKey)) ?? "{}") as typeof best) }; } catch { /* first run */ }
  const improved = { pts: pts > best.pts, money: money > best.money };
  if (improved.pts || improved.money) {
    best = { pts: Math.max(pts, best.pts), money: Math.max(money, best.money) };
    await kv.put(bestKey, JSON.stringify({ ...best, n, at: now }));
  }
  const world = await readWorld(env, map);
  let worldChanged = false;
  const rec = (v: number): Rec => ({ v, n, name: nameOf(n), at: now });
  if (pts > (world.pts?.v ?? 0)) { world.pts = rec(pts); worldChanged = true; }
  if (money > (world.money?.v ?? 0)) { world.money = rec(money); worldChanged = true; }
  if (worldChanged) await kv.put(`stunt:world${suffix(map)}`, JSON.stringify(world));
  return json({ ok: true, map, best, improved, world: { pts: shown(world.pts), money: shown(world.money) } });
}

export async function handleStunt(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" } });
  if (path === "/api/stunt/board" && request.method === "GET") {
    const map = cleanMap(new URL(request.url).searchParams.get("map") ?? undefined);
    if (!map) return json({ error: "unknown map" }, 400);
    const w = await readWorld(env, map);
    return json({ map, world: { pts: shown(w.pts), money: shown(w.money) } }, 200, "public, max-age=30");
  }
  if (path === "/api/stunt/run" && request.method === "POST") {
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
    return submit(env, body);
  }
  return json({ error: "not found" }, 404);
}

export const __test = { submit, readWorld };
