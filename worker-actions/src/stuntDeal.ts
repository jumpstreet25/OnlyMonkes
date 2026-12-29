/**
 * StuntMonke runs dealt by the server for the "Find #4151" campaign (2026-12-29). The server picks the street's seed
 * and whether #4151 (the OnlyTreasury monke) hangs over one of its big ramps, so nobody can make him appear by editing
 * the page or by restarting over and over:
 *   - the sighting is decided per player and two-minute window from a secret, so asking again in the same window
 *     gives the same answer (nothing is stored: KV writes are the free plan's limit);
 *   - "player" is the signed-in holder's wallet, or else the network address (IPv6 by /64), never the page's own id,
 *     which anyone can reset;
 *   - the deal is signed. A catch will only count with a deal of ours, for the same player, not older than the
 *     longest run, and not faster than real time (checkDeal). Replaying the recorded run comes after that.
 *
 *   POST /api/stunt/deal { gid, token?, k? } → { on: false } | { on: true, seed, nth, slot, deal, test? }
 *
 * STUNT_HUNT (wrangler.toml) is the campaign window "<from ISO>/<to ISO>"; empty = off. The private test link's key
 * (k) gets test deals at any time; they are marked in the signed part and can never count.
 */
import type { Env } from "./index";
import { sha256Hex } from "./cryptoVerify";
import { holderClaimsFromToken } from "./webAuth";

/** He is there in exactly one window out of every this many (once per 16 minutes), so nobody hits an endless dry spell. */
export const ODDS = 8;
export const SLOT_MS = 2 * 60_000;
/** stunt-sim.js HUNT.ramps: which big ramp of the street he hangs over (1 to 3). */
const RAMPS = 3;
/** Longest a deal can be used: the replay's longest run plus time on the menu. */
export const DEAL_TTL_MS = 90 * 60_000;
const TEST_KEY_SHA256 = "25f17a33b707dc9d9f7a485cab583d44b7d7d1476b35caaf0e3884314f334f02";

export type DealEnv = Pick<Env, "XMTP_JWT_PRIVATE_KEY"> & { STUNT_HUNT?: string };
/** s seed, n ramp (null = not in this run), p player, t dealt at (ms), w window, x test */
export type Deal = { s: number; n: number | null; p: string; t: number; w: number; x?: 1 };

const enc = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function hmacKey(secret: string): Promise<CryptoKey> {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`om-stunt-deal-v1|${secret}`));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

/** One home network is one player: IPv4 as it is, IPv6 by its /64. */
export function networkOf(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [a, b = ""] = ip.toLowerCase().split("::"), head = a ? a.split(":") : [], tail = b ? b.split(":") : [];
  const full = ip.includes("::") ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}

/** Is now inside "<from>/<to>"? Anything unreadable is off. */
export function huntOn(window: string | undefined, now: number): boolean {
  const [from, to] = (window ?? "").split("/").map((x) => Date.parse(x));
  return Number.isFinite(from) && Number.isFinite(to) && now >= from && now < to;
}

/** Which big ramp he hangs over for this player in this window, or null (most of the time). */
export async function sighting(secret: string, who: string, slot: number): Promise<number | null> {
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(`sight|${who}|${Math.floor(slot / ODDS)}`)));
  const pick = new DataView(mac.buffer).getUint32(0) % ODDS;
  return pick === slot % ODDS ? 1 + (mac[4] % RAMPS) : null;
}

export async function signDeal(secret: string, d: Deal): Promise<string> {
  const body = b64(enc.encode(JSON.stringify(d)));
  return `${body}.${b64(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(`deal|${body}`))))}`;
}

const playerFor = (id: string) => sha256Hex(enc.encode(`om-stunt-player:${id}`)).then((h) => h.slice(0, 32));

/** The signed deal when it is ours, still fresh, and the run could really have been ridden since; else why not. */
export async function checkDeal(secret: string, deal: unknown, run: { player: string; secs: number }, now = Date.now()): Promise<Deal | { error: string }> {
  const m = typeof deal === "string" && deal.length < 600 ? /^([\w-]+)\.([\w-]+)$/.exec(deal) : null;
  if (!m) return { error: "bad deal" };
  let d: Deal;
  try {
    if (!(await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64(m[2]), enc.encode(`deal|${m[1]}`)))) return { error: "bad deal" };
    d = JSON.parse(new TextDecoder().decode(unb64(m[1])));
  } catch { return { error: "bad deal" }; }
  if (d.p !== (await playerFor(run.player))) return { error: "another player's run" };
  if (now - d.t > DEAL_TTL_MS || d.t > now) return { error: "run too old" };
  if (!(run.secs >= 0) || run.secs * 1000 > now - d.t + 2000) return { error: "faster than real time" };
  return d;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}

export async function handleStuntDeal(request: Request, env: Env & DealEnv, now = Date.now()): Promise<Response> {
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const test = typeof body?.k === "string" && body.k.length <= 64 && (await sha256Hex(enc.encode(body.k))) === TEST_KEY_SHA256;
  if (!test && !huntOn(env.STUNT_HUNT, now)) return json({ on: false });
  if (!env.XMTP_JWT_PRIVATE_KEY) return json({ on: false });
  if (typeof body?.gid !== "string" || !/^[A-Za-z0-9-]{12,64}$/.test(body.gid)) return json({ error: "bad id" }, 400);
  const claims = typeof body.token === "string" && body.token ? await holderClaimsFromToken(env as any, body.token) : null;
  const holder = claims?.tier === "monke" ? `w:${claims.wallet}` : null;
  const who = holder ?? `ip:${networkOf(request.headers.get("CF-Connecting-IP") ?? "unknown")}`;
  const slot = Math.floor(now / SLOT_MS), nth = await sighting(env.XMTP_JWT_PRIVATE_KEY, `${test ? "test|" : ""}${who}`, slot);
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000_000;
  const d: Deal = { s: seed, n: nth, p: await playerFor(holder ?? `g:${body.gid}`), t: now, w: slot, ...(test ? { x: 1 as const } : {}) };
  return json({ on: true, seed, nth, slot, deal: await signDeal(env.XMTP_JWT_PRIVATE_KEY, d), ...(test ? { test: true } : {}) });
}
