/**
 * Trading dashboard (2026-12-02, owner: "a dedicated trading dashboard inside OnlyMonkes instead
 * of having it in the MonkeTrades channel" + "a website that shows no data except Connect Wallet").
 *
 * The bot (Monke_Eliza lib/trading/dashboardFeed.ts) pushes every MonkeTrades card as a structured
 * signal with its live status and the 7d/30d record. Saga Monke holders read it here — the same
 * content the Trades group already shows its members, nothing about any user.
 *
 *   POST /api/trading/feed     Bearer BOT_HTTP_SECRET  { at, signals, record, paper?, traders?, watch?, wallets? }  → 204
 *   GET  /api/trading/feed     Bearer <holder token | trading session>           → the feed
 *   POST /api/trading/session  { proof }  (phone: Device Integrity key)           → { token, expiresAt }
 *
 * The web app signs in with its holder token (webAuth.ts). A phone trades its hardware-key proof
 * for a 24h session token once instead of signing every refresh.
 */
import { bearerOk } from "./botAuth";
import { walletFromDeviceProof } from "./livekitAuth";
import { issueTradingToken, tradingClaimsFromToken } from "./webAuth";
import type { Env } from "./index";

export const isTradingPath = (p: string) => p === "/api/trading/feed" || p === "/api/trading/session";

export const tradingProofMessage = (nonce: string) => `OnlyMonkes Trading\naction:session\nnonce:${nonce}`;

const KEY = "trading:feed:v1";
const TTL_S = 7 * 86_400;
const MAX_SIGNALS = 150;
const MEMO_MS = 20_000;

type Kind = "brain" | "bounce";
type Status = "live" | "t1" | "t2" | "stop" | "expired";
const KINDS = new Set<Kind>(["brain", "bounce"]);
const STATUSES = new Set<Status>(["live", "t1", "t2", "stop", "expired"]);
const BOOKS = new Set(["newToken", "meme", "established"]);
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type Signal = {
  id: string; kind: Kind; symbol: string; mint: string; ts: number; book?: string; score: number; band?: string;
  entry: number; t1: number; t2: number; stop: number; mcapUsd?: number; liqUsd?: number;
  status: Status; last?: number; lastTs?: number; peakPct?: number; resultPct?: number; resolvedTs?: number;
  aligned?: number; rsi1h?: number; spark?: number[];
};
/** Quiet-day context: last card time, coins on setup watch, market mood 0–100. */
export type FeedStatus = { lastSignalTs?: number; watching?: number; mood?: number };
const MAX_SPARK = 40;
export type RecordWindow = { signals: number; resolved: number; wins: number; winRate: number | null; avgPct: number | null; bestPct: number | null };
/** realFills: the bot's own closed AutonoMonke fills (aggregate only — counts and %, never wallets or sizes). */
export type PaperCard = {
  id: string; kind: "shadow" | "copy"; symbol: string; mint: string; ts: number; open: boolean; closedAt?: number;
  mcapUsd?: number; liqUsd?: number; monkeScore?: number; band?: string; book?: string; taScore?: number; aligned?: number; rsi1h?: number;
  nowPct?: number; peakPct?: number; resultPct?: number; exitReason?: string; walletLabels?: string[]; walletBuySol?: number;
  confluence?: number; walletHold?: "fast" | "slow";
  legs?: { delayS: number; pct: number | null }[]; entry?: number; t1?: number; t2?: number; stop?: number; last?: number; status?: Status;
  scoreNote?: "curve" | "nochart"; hermes?: Hermes; set?: CopySet;
};
type CopySet = "A" | "B" | "C" | "D";
const SETS = new Set<CopySet>(["A", "B", "C", "D"]);
export type Hermes = { buyers?: number; buys1h?: number; sells1h?: number; ageMin?: number; chg1h?: number; peakX?: number; nowX?: number; dead?: boolean; devBuySol?: number; gradMin?: number };

function parseHermes(v: unknown): Hermes | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const h: Hermes = {};
  const n: Record<string, number | undefined> = {
    buyers: num(r.buyers, 0, 50), buys1h: num(r.buys1h, 0, 1e7), sells1h: num(r.sells1h, 0, 1e7), ageMin: num(r.ageMin, 0, 1e7),
    chg1h: num(r.chg1h, -100, 1e6), peakX: num(r.peakX, 0, 1e5), nowX: num(r.nowX, 0, 1e5), devBuySol: num(r.devBuySol, 0, 1e5), gradMin: num(r.gradMin, 0, 1e6),
  };
  for (const [k, x] of Object.entries(n)) if (x !== undefined) (h as Record<string, unknown>)[k] = x;
  if (r.dead === true) h.dead = true;
  return Object.keys(h).length ? h : undefined;
}
/** Top traders (bot alpha/topTraders): anonymous names only ("Trader A"), research only. */
export type TraderCard = { name: string; days: number; wr: number; pnlUsd: number; trades: number; coins: number; paper?: { wins: number; losses: number; open: number; avgPct: number | null } };
export type TradersFeed = { cards: TraderCard[]; status: { days: number; wallets: number; qualified: number; inD: number } };
export type PaperRecord = { kind: "shadow" | "copy"; set?: CopySet; closed: number; wins: number; winRate: number | null; avgPct: number | null };
/** Meme / New watch cards (bot lib/trading/watchFeed.ts, 2026-12-26): runner-cohort coins inside the
 *  $100k–$3M / $40k-liquidity gate, multiples from when they passed it. Research only — never a buy. */
export type WatchBook = "meme" | "newToken";
export type WatchCard = {
  id: string; mint: string; symbol: string; book: WatchBook; ts: number; open: boolean; closedAt?: number;
  ageMin?: number; mcapUsd?: number; liqUsd?: number; buys1h?: number; sells1h?: number;
  nowX?: number; peakX?: number; x24?: number; x48?: number; x7d?: number; dead?: boolean; lostTrack?: boolean; monkeScore?: number;
};
export type WatchRecord = { book: WatchBook; days: number; n: number; ran2x: number; died: number; lostTrack: number; med24: number | null };
export type WatchFeed = { cards: WatchCard[]; record: WatchRecord[] };
const MAX_WATCH = 80;
const WATCH_BOOKS = new Set<WatchBook>(["meme", "newToken"]);
/** paper: research-only paper trades (TA shadow, copy study) — never carries a buy action. */
export type Feed = {
  at: number; signals: Signal[];
  record: { d7: RecordWindow; d30: RecordWindow; byBook: Record<string, RecordWindow>; realFills?: { d7: RecordWindow; d30: RecordWindow; curve?: number[] } };
  paper?: PaperCard[]; paperRecord?: PaperRecord[]; traders?: TradersFeed; status?: FeedStatus; watch?: WatchFeed; wallets?: WalletCard[];
};
const MAX_PAPER = 80;

const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;
const price = (v: unknown) => { const n = num(v, 0, 1e12); return n !== undefined && n > 0 ? n : undefined; };

function parseSignal(r: Record<string, unknown>): Signal | null {
  const kind = r?.kind as Kind, status = r?.status as Status;
  const mint = typeof r?.mint === "string" && BASE58.test(r.mint) ? r.mint : "";
  const symbol = typeof r?.symbol === "string" ? r.symbol.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 16) : "";
  const entry = price(r?.entry), t1 = price(r?.t1), t2 = price(r?.t2), stop = price(r?.stop);
  const ts = num(r?.ts, 0, 1e14), score = num(r?.score, -100, 100);
  if (!KINDS.has(kind) || !STATUSES.has(status) || !mint || !symbol || !entry || !t1 || !t2 || !stop || ts === undefined || score === undefined) return null;
  const s: Signal = { id: `${kind}:${mint}:${Math.round(ts)}`, kind, symbol, mint, ts: Math.round(ts), score: Math.round(score), entry, t1, t2, stop, status };
  if (typeof r.book === "string" && BOOKS.has(r.book)) s.book = r.book;
  if (typeof r.band === "string" && /^[a-z_]{1,24}$/.test(r.band)) s.band = r.band;
  const opt = { mcapUsd: num(r.mcapUsd, 0, 1e13), liqUsd: num(r.liqUsd, 0, 1e12), last: price(r.last), lastTs: num(r.lastTs, 0, 1e14), peakPct: num(r.peakPct, -100, 1e6), resultPct: num(r.resultPct, -100, 1e6), resolvedTs: num(r.resolvedTs, 0, 1e14), aligned: num(r.aligned, 0, 4), rsi1h: num(r.rsi1h, 0, 100) };
  for (const [k, v] of Object.entries(opt)) if (v !== undefined) (s as Record<string, unknown>)[k] = v;
  if (Array.isArray(r.spark)) {
    const pts = (r.spark as unknown[]).slice(-MAX_SPARK).map(price).filter((x): x is number => x !== undefined);
    if (pts.length >= 2) s.spark = pts;
  }
  return s;
}

function parseWindow(w: unknown): RecordWindow {
  const r = (w ?? {}) as Record<string, unknown>;
  const n = (v: unknown, hi: number) => Math.round(num(v, 0, hi) ?? 0);
  const orNull = (v: unknown, lo: number, hi: number) => num(v, lo, hi) ?? null;
  return { signals: n(r.signals, 1e6), resolved: n(r.resolved, 1e6), wins: n(r.wins, 1e6), winRate: orNull(r.winRate, 0, 1), avgPct: orNull(r.avgPct, -100, 1e6), bestPct: orNull(r.bestPct, -100, 1e6) };
}

function parsePaper(r: Record<string, unknown>): PaperCard | null {
  const kind = r?.kind === "shadow" || r?.kind === "copy" ? r.kind : null;
  const mint = typeof r?.mint === "string" && BASE58.test(r.mint) ? r.mint : "";
  const symbol = typeof r?.symbol === "string" ? r.symbol.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 16) : "";
  const ts = num(r?.ts, 0, 1e14);
  if (!kind || !mint || !symbol || ts === undefined || typeof r.open !== "boolean") return null;
  const c: PaperCard = { id: `${kind}:${mint}:${Math.round(ts)}`, kind, symbol, mint, ts: Math.round(ts), open: r.open };
  const nums: Record<string, number | undefined> = {
    closedAt: num(r.closedAt, 0, 1e14), mcapUsd: num(r.mcapUsd, 0, 1e13), liqUsd: num(r.liqUsd, 0, 1e12),
    monkeScore: num(r.monkeScore, -100, 100), taScore: num(r.taScore, -100, 100), aligned: num(r.aligned, 0, 4), rsi1h: num(r.rsi1h, 0, 100),
    nowPct: num(r.nowPct, -100, 1e6), peakPct: num(r.peakPct, -100, 1e6), resultPct: num(r.resultPct, -100, 1e6), walletBuySol: num(r.walletBuySol, 0, 1e6),
    entry: price(r.entry), t1: price(r.t1), t2: price(r.t2), stop: price(r.stop), last: price(r.last),
  };
  for (const [k, v] of Object.entries(nums)) if (v !== undefined) (c as Record<string, unknown>)[k] = v;
  if (typeof r.band === "string" && /^[a-z_]{1,24}$/.test(r.band)) c.band = r.band;
  if (typeof r.book === "string" && BOOKS.has(r.book)) c.book = r.book;
  if (typeof r.status === "string" && STATUSES.has(r.status as Status)) c.status = r.status as Status;
  if (typeof r.exitReason === "string") c.exitReason = r.exitReason.replace(/[^\w %+.\-]/g, "").slice(0, 40);
  if (Array.isArray(r.walletLabels)) c.walletLabels = r.walletLabels.filter((l): l is string => typeof l === "string" && WALLET_LABEL.test(l)).slice(0, 3);
  const confluence = num(r.confluence, 2, 50);
  if (confluence !== undefined) c.confluence = Math.round(confluence);
  if (r.walletHold === "fast" || r.walletHold === "slow") c.walletHold = r.walletHold;
  if (typeof r.set === "string" && SETS.has(r.set as CopySet)) c.set = r.set as CopySet;
  if (r.scoreNote === "curve" || r.scoreNote === "nochart") c.scoreNote = r.scoreNote;
  const hermes = parseHermes(r.hermes);
  if (hermes) c.hermes = hermes;
  if (Array.isArray(r.legs)) {
    c.legs = (r.legs as Record<string, unknown>[]).slice(0, 4).map((l) => ({ delayS: Math.round(num(l?.delayS, 0, 120) ?? 0), pct: num(l?.pct, -100, 1e6) ?? null }));
  }
  return c;
}

function parsePaperRecord(r: Record<string, unknown>): PaperRecord | null {
  const kind = r?.kind === "shadow" || r?.kind === "copy" ? r.kind : null;
  if (!kind) return null;
  return {
    kind, ...(typeof r.set === "string" && SETS.has(r.set as CopySet) ? { set: r.set as CopySet } : {}), closed: Math.round(num(r.closed, 0, 1e6) ?? 0), wins: Math.round(num(r.wins, 0, 1e6) ?? 0),
    winRate: num(r.winRate, 0, 1) ?? null, avgPct: num(r.avgPct, -100, 1e6) ?? null,
  };
}

function parseWatchCard(r: Record<string, unknown>): WatchCard | null {
  const book = r?.book as WatchBook;
  const mint = typeof r?.mint === "string" && BASE58.test(r.mint) ? r.mint : "";
  const symbol = typeof r?.symbol === "string" ? r.symbol.replace(/[^A-Za-z0-9._-]/g, "").slice(0, 16) : "";
  const ts = num(r?.ts, 0, 1e14);
  if (!WATCH_BOOKS.has(book) || !mint || !symbol || ts === undefined || typeof r.open !== "boolean") return null;
  const c: WatchCard = { id: `watch:${mint}:${Math.round(ts)}`, mint, symbol, book, ts: Math.round(ts), open: r.open };
  const nums: Record<string, number | undefined> = {
    closedAt: num(r.closedAt, 0, 1e14), ageMin: num(r.ageMin, 0, 1e8), mcapUsd: num(r.mcapUsd, 0, 1e13), liqUsd: num(r.liqUsd, 0, 1e12),
    buys1h: num(r.buys1h, 0, 1e7), sells1h: num(r.sells1h, 0, 1e7), monkeScore: num(r.monkeScore, -100, 100),
    nowX: num(r.nowX, 0, 1e5), peakX: num(r.peakX, 0, 1e5), x24: num(r.x24, 0, 1e5), x48: num(r.x48, 0, 1e5), x7d: num(r.x7d, 0, 1e5),
  };
  for (const [k, v] of Object.entries(nums)) if (v !== undefined) (c as Record<string, unknown>)[k] = v;
  if (r.dead === true) c.dead = true;
  if (r.lostTrack === true) c.lostTrack = true;
  return c;
}

/** Only gated watch cards and per-book records; anything else (wallets, levels, buy links) is dropped. */
export function parseWatch(v: unknown): WatchFeed | undefined {
  const r = v as { cards?: unknown; record?: unknown } | null;
  if (!r || typeof r !== "object" || !Array.isArray(r.cards)) return undefined;
  const cards = (r.cards.slice(0, MAX_WATCH) as Record<string, unknown>[]).map(parseWatchCard).filter((c): c is WatchCard => !!c);
  const record: WatchRecord[] = [];
  for (const x of Array.isArray(r.record) ? (r.record.slice(0, 2) as Record<string, unknown>[]) : []) {
    const book = x?.book as WatchBook;
    if (!WATCH_BOOKS.has(book)) continue;
    const n = (v: unknown) => Math.round(num(v, 0, 1e6) ?? 0);
    record.push({ book, days: Math.round(num(x.days, 1, 90) ?? 30), n: n(x.n), ran2x: n(x.ran2x), died: n(x.died), lostTrack: n(x.lostTrack), med24: num(x.med24, 0, 1e5) ?? null });
  }
  return { cards, record };
}

/** Tracked wallets (bot lib/trading/walletCards.ts): the study label and the wallet's own results. Never an address. */
export type WalletCard = {
  label: string; featured?: boolean; coins: number; closed: number; wins: number; winRate: number | null; pnlSol: number;
  unsoldCoins: number; unsoldCostSol: number; medHoldMin?: number; sinceTs: number; lastBuyTs: number; curve?: number[];
  copy?: { closed: number; winRate: number | null; avgPct: number | null };
};
/** "#31", "B3", with an optional ★ (possibly the same operator as #1). */
const WALLET_LABEL = /^(#\d{1,4}|[BCD]\d{1,3})★?$/;
const MAX_WALLETS = 30;

/** Labels only: a card whose label is anything else (an address, a name) is dropped whole. */
export function parseWallets(v: unknown): WalletCard[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: WalletCard[] = [];
  for (const r of v.slice(0, MAX_WALLETS) as Record<string, unknown>[]) {
    if (typeof r?.label !== "string" || !WALLET_LABEL.test(r.label)) continue;
    const n = (x: unknown) => Math.round(num(x, 0, 1e6) ?? 0);
    const medHoldMin = num(r.medHoldMin, 0, 1e7);
    const curve = Array.isArray(r.curve) ? (r.curve as unknown[]).slice(0, MAX_SPARK).map((x) => num(x, -1e6, 1e6)).filter((x): x is number => x !== undefined) : [];
    const copy = r.copy && typeof r.copy === "object" ? (r.copy as Record<string, unknown>) : null;
    out.push({
      label: r.label, ...(r.featured === true ? { featured: true } : {}),
      coins: n(r.coins), closed: n(r.closed), wins: n(r.wins), winRate: num(r.winRate, 0, 1) ?? null, pnlSol: num(r.pnlSol, -1e6, 1e6) ?? 0,
      unsoldCoins: n(r.unsoldCoins), unsoldCostSol: num(r.unsoldCostSol, 0, 1e6) ?? 0, ...(medHoldMin !== undefined ? { medHoldMin } : {}),
      sinceTs: num(r.sinceTs, 0, 1e14) ?? 0, lastBuyTs: num(r.lastBuyTs, 0, 1e14) ?? 0, ...(curve.length >= 2 ? { curve } : {}),
      ...(copy ? { copy: { closed: n(copy.closed), winRate: num(copy.winRate, 0, 1) ?? null, avgPct: num(copy.avgPct, -100, 1e6) ?? null } } : {}),
    });
  }
  return out;
}

const TRADER_NAME = /^Trader [A-Z]{1,2}$/;
/** Names only: anything that is not "Trader A"…"Trader ZZ" (an address, a label) is dropped. */
export function parseTraders(v: unknown): TradersFeed | undefined {
  const r = v as { cards?: unknown; status?: Record<string, unknown> } | null;
  if (!r || typeof r !== "object" || !r.status || typeof r.status !== "object") return undefined;
  const cards: TraderCard[] = [];
  for (const c of Array.isArray(r.cards) ? (r.cards.slice(0, 8) as Record<string, unknown>[]) : []) {
    if (typeof c?.name !== "string" || !TRADER_NAME.test(c.name)) continue;
    const p = c.paper && typeof c.paper === "object" ? (c.paper as Record<string, unknown>) : null;
    const paper = p ? { wins: Math.round(num(p.wins, 0, 1e5) ?? 0), losses: Math.round(num(p.losses, 0, 1e5) ?? 0), open: Math.round(num(p.open, 0, 1e5) ?? 0), avgPct: num(p.avgPct, -100, 1e6) ?? null } : undefined;
    cards.push({ name: c.name, days: Math.round(num(c.days, 0, 400) ?? 0), wr: Math.round(num(c.wr, 0, 100) ?? 0), pnlUsd: Math.round(num(c.pnlUsd, -1e9, 1e9) ?? 0), trades: Math.round(num(c.trades, 0, 1e6) ?? 0), coins: Math.round(num(c.coins, 0, 1e5) ?? 0), ...(paper ? { paper } : {}) });
  }
  const st = r.status;
  return { cards, status: { days: Math.round(num(st.days, 0, 400) ?? 0), wallets: Math.round(num(st.wallets, 0, 1e6) ?? 0), qualified: Math.round(num(st.qualified, 0, 1e5) ?? 0), inD: Math.round(num(st.inD, 0, 100) ?? 0) } };
}

/** Only known fields, clamped; anything else in the body is dropped. */
export function parseFeed(body: unknown): Feed | null {
  const b = body as { at?: unknown; signals?: unknown; record?: Record<string, unknown>; paper?: unknown; paperRecord?: unknown; traders?: unknown; status?: Record<string, unknown>; watch?: unknown; wallets?: unknown } | null;
  if (!b || !Array.isArray(b.signals)) return null;
  const signals = (b.signals.slice(0, MAX_SIGNALS) as Record<string, unknown>[]).map(parseSignal).filter((s): s is Signal => !!s);
  const byBookIn = (b.record?.byBook ?? {}) as Record<string, unknown>;
  const byBook: Record<string, RecordWindow> = {};
  for (const k of ["established", "meme", "newToken", "bounce"]) if (byBookIn[k]) byBook[k] = parseWindow(byBookIn[k]);
  const rf = b.record?.realFills as { d7?: unknown; d30?: unknown; curve?: unknown } | undefined;
  const curve = rf && Array.isArray(rf.curve) ? (rf.curve as unknown[]).slice(0, 60).map((v) => num(v, -1e5, 1e5) ?? 0) : undefined;
  const realFills = rf && typeof rf === "object" ? { d7: parseWindow(rf.d7), d30: parseWindow(rf.d30), ...(curve?.length ? { curve } : {}) } : undefined;
  const st = b.status && typeof b.status === "object" ? b.status : null;
  const status: FeedStatus | undefined = st ? Object.fromEntries(Object.entries({
    lastSignalTs: num(st.lastSignalTs, 0, 1e14), watching: num(st.watching, 0, 1000), mood: num(st.mood, 0, 100),
  }).filter(([, v]) => v !== undefined).map(([k, v]) => [k, Math.round(v as number)])) : undefined;
  const paper = Array.isArray(b.paper) ? (b.paper.slice(0, MAX_PAPER) as Record<string, unknown>[]).map(parsePaper).filter((c): c is PaperCard => !!c) : undefined;
  const paperRecord = Array.isArray(b.paperRecord) ? (b.paperRecord.slice(0, 6) as Record<string, unknown>[]).map(parsePaperRecord).filter((x): x is PaperRecord => !!x) : undefined;
  const traders = parseTraders(b.traders);
  const watch = parseWatch(b.watch);
  const wallets = parseWallets(b.wallets);
  return {
    at: num(b.at, 0, 1e14) ?? Date.now(), signals,
    record: { d7: parseWindow(b.record?.d7), d30: parseWindow(b.record?.d30), byBook, ...(realFills ? { realFills } : {}) },
    ...(paper ? { paper } : {}), ...(paperRecord ? { paperRecord } : {}), ...(traders ? { traders } : {}), ...(status ? { status } : {}), ...(watch ? { watch } : {}), ...(wallets?.length ? { wallets } : {}),
  };
}

let memo: { at: number; raw: string | null } | null = null;

/** One alerted token as the owner's Grok agents see it: what the card showed, no levels or users. */
export type AgentSignal = { symbol: string; mint: string; at: string; kind: Kind; book?: string; score: number; status: Status; resultPct?: number; peakPct?: number };
const AGENT_SIGNALS_WINDOW_MS = 48 * 3_600_000;
const MAX_AGENT_SIGNALS = 40;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Pure: the last 48h of MonkeTrades cards, newest first, for X sentiment checks (agent-relay). */
export function agentSignals(raw: string | null, now = Date.now()): AgentSignal[] {
  let feed: Partial<Feed> | null = null;
  try { feed = raw ? JSON.parse(raw) : null; } catch { feed = null; }
  const list = Array.isArray(feed?.signals) ? feed!.signals : [];
  return list
    .filter((s) => s && typeof s.ts === "number" && now - s.ts < AGENT_SIGNALS_WINDOW_MS && now - s.ts >= -60_000)
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MAX_AGENT_SIGNALS)
    .map((s) => {
      const o: AgentSignal = { symbol: s.symbol, mint: s.mint, at: new Date(s.ts).toISOString(), kind: s.kind, score: s.score, status: s.status };
      if (s.book) o.book = s.book;
      if (typeof s.resultPct === "number") o.resultPct = round1(s.resultPct);
      if (typeof s.peakPct === "number") o.peakPct = round1(s.peakPct);
      return o;
    });
}

/** GET /api/agent-relay/signals (Bearer GROK_INBOUND_KEY): read-only, nothing here acts. */
export async function readAgentSignals(env: Env): Promise<AgentSignal[]> {
  if (!memo || Date.now() - memo.at > MEMO_MS) memo = { at: Date.now(), raw: await env.COMMUNITY_DATA.get(KEY).catch(() => null) };
  return agentSignals(memo.raw);
}

export async function handleTrading(path: string, request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const json = (d: unknown, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

  if (path === "/api/trading/session") {
    if (request.method !== "POST") return json({ error: "POST only" }, 405);
    const body = (await request.json().catch(() => null)) as { proof?: unknown } | null;
    const r = await walletFromDeviceProof(env, body?.proof, tradingProofMessage);
    if ("error" in r) return json({ error: r.error }, r.status);
    if (r.tier !== "sagaMonke") return json({ error: "MonkeTrades is for Saga Monke holders", reason: "not_holder" }, 403);
    return json(await issueTradingToken(env as any, r.wallet, "monke"));
  }

  if (request.method === "POST") {
    if (!bearerOk(request.headers.get("Authorization"), env.BOT_HTTP_SECRET)) return json({ error: "unauthorized" }, 401);
    const feed = parseFeed(await request.json().catch(() => null));
    if (!feed) return json({ error: "bad feed" }, 400);
    const raw = JSON.stringify(feed);
    await env.COMMUNITY_DATA.put(KEY, raw, { expirationTtl: TTL_S });
    memo = { at: Date.now(), raw };
    return new Response(null, { status: 204, headers: cors });
  }
  if (request.method !== "GET") return json({ error: "method" }, 405);

  const auth = request.headers.get("Authorization") ?? "";
  const claims = await tradingClaimsFromToken(env as any, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
  if (!claims) return json({ error: "sign in again", reason: "auth" }, 401);
  if (claims.tier !== "monke") return json({ error: "MonkeTrades is for Saga Monke holders", reason: "not_holder" }, 403);

  if (!memo || Date.now() - memo.at > MEMO_MS) memo = { at: Date.now(), raw: await env.COMMUNITY_DATA.get(KEY).catch(() => null) };
  const feed: Feed = memo.raw ? JSON.parse(memo.raw) : { at: 0, signals: [], record: { d7: parseWindow(null), d30: parseWindow(null), byBook: {} } };
  return json(feed);
}
