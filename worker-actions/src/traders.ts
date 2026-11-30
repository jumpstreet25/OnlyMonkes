/**
 * Traders board (2026-11-30, owner: "list everyone who trades often … simply by Trader #").
 * The bot (Monke_Eliza lib/walletPnl) works out Saga Monke holders' realized trading P&L from the
 * chain and pushes an anonymous board here hourly. No wallet, name or monke ever reaches this
 * route: each row is a stable "Trader #n" and numbers only.
 *   POST /api/traders  Bearer BOT_HTTP_SECRET  { at, days, traders: [...] }  → 204
 *   GET  /api/traders                                                       → the last board
 */
import { bearerOk } from "./botAuth";
import type { Env } from "./index";

export const isTradersPath = (p: string) => p === "/api/traders";

const KEY = "traders:v1";
const MAX_ROWS = 50;
const TTL_S = 3 * 86_400;

export type TraderRow = { n: number; closed: number; winRate: number; realizedSol: number; medianPnlPct: number; medianHoldS: number; bot: boolean };
export type TradersBoard = { at: number; days: number; traders: TraderRow[] };

const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);

/** Only these fields, clamped; anything else in the body is dropped. */
export function parseBoard(body: unknown): TradersBoard | null {
  const b = body as { at?: unknown; days?: unknown; traders?: unknown } | null;
  if (!b || !Array.isArray(b.traders)) return null;
  const traders: TraderRow[] = [];
  for (const r of b.traders.slice(0, MAX_ROWS) as Record<string, unknown>[]) {
    const n = num(r?.n, 1, 1e6), closed = num(r?.closed, 0, 1e5), winRate = num(r?.winRate, 0, 1);
    const realizedSol = num(r?.realizedSol, -1e5, 1e5), medianPnlPct = num(r?.medianPnlPct, -100, 1e5), medianHoldS = num(r?.medianHoldS, 0, 1e8);
    if (n === null || closed === null || winRate === null || realizedSol === null || medianPnlPct === null || medianHoldS === null) continue;
    traders.push({ n: Math.round(n), closed: Math.round(closed), winRate, realizedSol, medianPnlPct, medianHoldS, bot: r?.bot === true });
  }
  return { at: num(b.at, 0, 1e14) ?? Date.now(), days: Math.round(num(b.days, 1, 365) ?? 30), traders };
}

export async function handleTraders(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const json = (d: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json", ...extra } });
  if (request.method === "POST") {
    if (!bearerOk(request.headers.get("Authorization"), env.BOT_HTTP_SECRET)) return json({ error: "unauthorized" }, 401);
    const board = parseBoard(await request.json().catch(() => null));
    if (!board) return json({ error: "bad board" }, 400);
    await env.COMMUNITY_DATA.put(KEY, JSON.stringify(board), { expirationTtl: TTL_S });
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "GET") return json({ error: "method" }, 405);
  const raw = await env.COMMUNITY_DATA.get(KEY).catch(() => null);
  const board: TradersBoard = raw ? JSON.parse(raw) : { at: 0, days: 30, traders: [] };
  return json(board, 200, { "Cache-Control": "public, max-age=300" });
}
