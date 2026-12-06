/**
 * Game tester keys (owner 2026-12-03). Three keys (test group, OnlyMonkes X account, the owner's X),
 * 10 seats each, 30 days. A key lets someone without a Saga Monke play both games in full in the
 * browser (all caves, the daily kart track and cup); their times go to separate TESTER boards
 * (caves.ts / racer.ts `book: "t"`), never the holder boards, and never earn bananas.
 *
 * A seat is one person: redeeming a key takes a seat and returns a personal token. The game keeps it
 * and shows it as a personal link (onlymonkes.app/viewer/tester#t=<token>, the token only in the #
 * so it never reaches a server log) to carry the seat to another device.
 *
 * Env TESTER_KEYS (secret, JSON): [{ "id": "group", "label": "Test group", "hash": "<sha256 hex of
 * the key>", "exp": "2027-01-02T00:00:00Z", "seats": 10, "off": false }, …]. Only hashes are stored;
 * the keys themselves are handed out by the owner. Switch a key off (or change exp) by updating the
 * secret: every request re-checks it, so a switched-off key stops its seats at once.
 *   POST /api/testers/redeem { key, name? } → { token, name, n, label, exp }
 *   POST /api/testers/me     { token }      → { name, n, label, exp }
 *   POST /api/testers/left   { key }        → { left, seats }   (read-only, for the invite page)
 * KV (COMMUNITY_DATA): tester:seats:<keyId> [seatId…]   (seats taken on that key)
 *                      tester:tok:<sha256(token)> { seat, key, name, n, at }
 *                      tester:ip:<keyId>:<sha256(ip)> { seat, name, n }
 * One seat per IP per key (2026-12-06, key links are public): a second redeem from the same IP gets a
 * fresh token for the seat it already has (lost link, other browser) instead of a new seat, so one
 * person can't take every seat by reloading. Shared IPs (same wifi, carrier NAT) share that seat.
 */
import type { Env } from "./index";
import { sha256Hex } from "./cryptoVerify";
import { cleanName } from "./referrals";
import { monkeImageForNumber } from "./shareCard";

export type TesterKey = { id: string; label: string; hash: string; exp: string; seats?: number; off?: boolean };
export type Tester = { tester: string; key: string; name: string; n: number | null };

export const TESTER_SEATS = 10;
export const isTestersPath = (path: string) => path === "/api/testers/redeem" || path === "/api/testers/me" || path === "/api/testers/left";

const enc = new TextEncoder();
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export function testerKeys(env: Env): TesterKey[] {
  try {
    const list = JSON.parse(env.TESTER_KEYS ?? "[]");
    return Array.isArray(list) ? list.filter((k) => k && typeof k.id === "string" && /^[0-9a-f]{64}$/.test(k.hash) && !Number.isNaN(Date.parse(k.exp))) : [];
  } catch {
    return [];
  }
}

const live = (k: TesterKey | undefined, now: number): k is TesterKey => !!k && !k.off && Date.parse(k.exp) > now;
/** Board id of a seat: never equal to a holder id (those are 40 hex chars, this starts with "t"). */
export const testerBoardId = async (seat: string) => `t${(await sha256Hex(enc.encode(`om-tester:${seat}`))).slice(0, 39)}`;

/** A random monke look for a new seat (not a burned or missing number). */
function randomMonke(): number | null {
  for (let i = 0; i < 20; i++) {
    const n = 1 + (crypto.getRandomValues(new Uint32Array(1))[0] % 8888);
    if (monkeImageForNumber(n)) return n;
  }
  return null;
}

async function seatFor(env: Env, token: unknown, now: number): Promise<(Tester & { label: string; exp: string }) | { error: string; status: number }> {
  if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return { error: "tester link not recognised", status: 401 };
  const rec = JSON.parse((await env.COMMUNITY_DATA.get(`tester:tok:${await sha256Hex(enc.encode(token))}`)) ?? "null") as { seat: string; key: string; name: string; n: number | null } | null;
  if (!rec) return { error: "tester link not recognised", status: 401 };
  const key = testerKeys(env).find((k) => k.id === rec.key);
  if (!live(key, now)) return { error: "this tester key has ended", status: 403 };
  return { tester: await testerBoardId(rec.seat), key: rec.key, name: rec.name, n: rec.n, label: key.label, exp: key.exp };
}

/** The tester behind a game proof ({ kind: "tester", token }), or why not. */
export async function testerFromProof(env: Env, proof: any, now = Date.now()): Promise<Tester | { error: string; status: number }> {
  const s = await seatFor(env, proof?.token, now);
  if ("error" in s) return s;
  return { tester: s.tester, key: s.key, name: s.name, n: s.n };
}

async function keyFromBody(env: Env, body: any, now: number): Promise<TesterKey | Response> {
  const raw = typeof body?.key === "string" ? body.key.trim().toUpperCase() : "";
  if (!raw || raw.length > 64) return json({ error: "enter a tester key" }, 400);
  const h = await sha256Hex(enc.encode(raw));
  const key = testerKeys(env).find((k) => k.hash === h);
  if (!key) return json({ error: "that key isn't valid" }, 403);
  if (!live(key, now)) return json({ error: "this tester key has ended" }, 403);
  return key;
}

async function seatsLeft(env: Env, body: any, now: number): Promise<Response> {
  const key = await keyFromBody(env, body, now);
  if (key instanceof Response) return key;
  const seats = JSON.parse((await env.COMMUNITY_DATA.get(`tester:seats:${key.id}`)) ?? "[]") as string[];
  const total = key.seats ?? TESTER_SEATS;
  return json({ left: Math.max(0, total - seats.length), seats: total });
}

async function redeem(env: Env, body: any, now: number, ip: string | null): Promise<Response> {
  const key = await keyFromBody(env, body, now);
  if (key instanceof Response) return key;
  const kv = env.COMMUNITY_DATA, seatsKey = `tester:seats:${key.id}`;
  const ttl = Math.max(60, Math.round((Date.parse(key.exp) - now) / 1000) + 30 * 86_400);
  const ipKey = ip ? `tester:ip:${key.id}:${await sha256Hex(enc.encode(`om-tester-ip:${ip}`))}` : null;
  const issue = async (seat: string, name: string, n: number | null) => {
    const token = hex(crypto.getRandomValues(new Uint8Array(32)));
    await kv.put(`tester:tok:${await sha256Hex(enc.encode(token))}`, JSON.stringify({ seat, key: key.id, name, n, at: now }), { expirationTtl: ttl });
    return json({ token, name, n, label: key.label, exp: key.exp });
  };
  const mine = ipKey ? (JSON.parse((await kv.get(ipKey)) ?? "null") as { seat: string; name: string; n: number | null } | null) : null;
  if (mine?.seat) return issue(mine.seat, mine.name, mine.n);
  const seats = JSON.parse((await kv.get(seatsKey)) ?? "[]") as string[];
  if (seats.length >= (key.seats ?? TESTER_SEATS)) return json({ error: "all seats on this key are taken" }, 409);
  const seat = hex(crypto.getRandomValues(new Uint8Array(12)));
  const name = cleanName(body?.name) || `Tester ${seats.length + 1}`;
  const n = randomMonke();
  // KV isn't atomic: two redeems in the same instant could both take the last seat (one over at worst).
  await kv.put(seatsKey, JSON.stringify([...seats, seat]));
  if (ipKey) await kv.put(ipKey, JSON.stringify({ seat, name, n }), { expirationTtl: ttl });
  return issue(seat, name, n);
}

export async function handleTesters(request: Request, env: Env, path: string, now = Date.now()): Promise<Response> {
  if (request.method !== "POST") return json({ error: "not found" }, 404);
  if (Number(request.headers.get("Content-Length") ?? 0) > 2_000) return json({ error: "too big" }, 413);
  let body: any = null;
  try { body = await request.json(); } catch { /* bad body */ }
  if (path === "/api/testers/redeem") return redeem(env, body, now, request.headers.get("CF-Connecting-IP"));
  if (path === "/api/testers/left") return seatsLeft(env, body, now);
  const s = await seatFor(env, body?.token, now);
  if ("error" in s) return json({ error: s.error }, s.status);
  return json({ name: s.name, n: s.n, label: s.label, exp: s.exp });
}
