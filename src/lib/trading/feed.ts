/**
 * Trading dashboard feed (2026-12-02) — app side of worker-actions/src/trading.ts.
 *
 * The bot pushes every MonkeTrades card (MonkeBrain alert, bounce watch) with its live status;
 * Saga Monke holders read it here.
 *   Phone: the Device Integrity hardware key signs a server nonce once → 24h session token
 *          (same proof as referrals/LiveKit, no wallet prompt), kept in SecureStore.
 *   Web:   the holder token the web sign-in already stored (om_web_xmtp_token).
 * The last good feed is cached so the screen opens instantly and still shows something offline.
 */
import type { WatchFeed } from "./watch";
import { Buffer } from "buffer";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAppStore } from "@/store/appStore";
import { getDevicePublicKeyBase64, isDeviceAttestAvailable, signWithDeviceKey } from "@/lib/deviceAttest";
import { reverifyDevice } from "@/lib/deviceReverify";

const BASE = "https://onlymonkes.app";
const SESSION_KEY = "om_trading_session_v1";
const WEB_TOKEN_KEY = "om_web_xmtp_token";
const CACHE_KEY = "om_trading_feed_cache_v1";

export type SignalKind = "brain" | "bounce";
export type SignalStatus = "live" | "t1" | "t2" | "stop" | "expired";
export type SignalBook = "newToken" | "meme" | "established";

export interface Signal {
  id: string;
  kind: SignalKind;
  symbol: string;
  mint: string;
  ts: number;
  book?: SignalBook;
  score: number;
  band?: string;
  entry: number;
  t1: number;
  t2: number;
  stop: number;
  mcapUsd?: number;
  liqUsd?: number;
  status: SignalStatus;
  last?: number;
  lastTs?: number;
  peakPct?: number;
  resultPct?: number;
  resolvedTs?: number;
  /** Timeframes aligned (0–4) and 1h RSI when the card posted. */
  aligned?: number;
  rsi1h?: number;
  /** Price trail since the card (SOL), oldest first. */
  spark?: number[];
}

export type CopySet = "A" | "B" | "C" | "D";
/** Quiet-day context: when the last card posted, coins on setup watch, market mood 0–100. */
export interface FeedStatus { lastSignalTs?: number; watching?: number; mood?: number }

export interface RecordWindow {
  signals: number;
  resolved: number;
  wins: number;
  winRate: number | null;
  avgPct: number | null;
  bestPct: number | null;
}

/** Research-only paper trade (TA shadow / copy study). Never a buy. */
export interface PaperCard {
  id: string;
  kind: "shadow" | "copy";
  symbol: string;
  mint: string;
  ts: number;
  open: boolean;
  closedAt?: number;
  mcapUsd?: number;
  liqUsd?: number;
  monkeScore?: number;
  band?: string;
  book?: SignalBook;
  taScore?: number;
  aligned?: number;
  rsi1h?: number;
  nowPct?: number;
  peakPct?: number;
  resultPct?: number;
  exitReason?: string;
  walletLabels?: string[];
  /** Different tracked wallets that bought it close together (sent from 2). */
  confluence?: number;
  /** The first wallet is a scalper ("fast", holds under 3 min) or holds longer ("slow"). */
  walletHold?: "fast" | "slow";
  walletBuySol?: number;
  legs?: { delayS: number; pct: number | null }[];
  entry?: number;
  t1?: number;
  t2?: number;
  stop?: number;
  last?: number;
  status?: SignalStatus;
  /** No MonkeScore because: "curve" (no SOL pool yet) / "nochart" (too new to chart). */
  scoreNote?: "curve" | "nochart";
  /** Copy study wallet set. */
  set?: CopySet;
  /** Hermes runner-cohort facts. */
  hermes?: {
    buyers?: number; buys1h?: number; sells1h?: number; ageMin?: number; chg1h?: number;
    peakX?: number; nowX?: number; dead?: boolean; devBuySol?: number; gradMin?: number;
  };
}
export interface PaperRecord { kind: "shadow" | "copy"; set?: CopySet; closed: number; wins: number; winRate: number | null; avgPct: number | null }

/** Top traders from the bot's daily log: anonymous names only, research only. `paper` = our own paper copy of them (+10 s leg). */
export interface TraderCard {
  name: string; days: number; wr: number; pnlUsd: number; trades: number; coins: number;
  paper?: { wins: number; losses: number; open: number; avgPct: number | null };
}
/** A tracked wallet's own results, by label ("#31"), never an address. `copy` = our paper copy of it at +10 s, after fees. */
export interface WalletStat {
  label: string; featured?: boolean; coins: number; closed: number; wins: number; winRate: number | null;
  /** SOL on what it sold; the coins it still holds are apart, because unsold losers would hide in this number. */
  pnlSol: number; unsoldCoins: number; unsoldCostSol: number;
  medHoldMin?: number; sinceTs: number; lastBuyTs: number; curve?: number[];
  copy?: { closed: number; winRate: number | null; avgPct: number | null };
}
export interface TradersFeed { cards: TraderCard[]; status: { days: number; wallets: number; qualified: number; inD: number } }

export interface Feed {
  at: number;
  signals: Signal[];
  paper?: PaperCard[];
  paperRecord?: PaperRecord[];
  /** Absent from older bots. */
  traders?: TradersFeed;
  status?: FeedStatus;
  /** Meme / New watch cards (lib/trading/watch.ts): research only, never a buy. Absent from older bots. */
  watch?: WatchFeed;
  /** Tracked wallets (Signals → Wallets). Absent from older bots. */
  wallets?: WalletStat[];
  record: {
    d7: RecordWindow;
    d30: RecordWindow;
    byBook: Partial<Record<SignalBook | "bounce", RecordWindow>>;
    /** The bot's own closed AutonoMonke fills; winRate = closed in profit. Absent from older bots. */
    realFills?: { d7: RecordWindow; d30: RecordWindow; curve?: number[] };
  };
}

export type FeedError = { error: string; reason: "auth" | "not_holder" | "no_proof" | "network" | "server" };
export const isFeedError = (v: unknown): v is FeedError => !!v && typeof v === "object" && "reason" in v && "error" in v;

type Session = { token: string; expiresAt: number; wallet: string };

async function readSecure<T>(key: string): Promise<T | null> {
  try {
    const raw = await SecureStore.getItemAsync(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

async function phoneSession(canPrompt: boolean, retried = false): Promise<Session | FeedError> {
  const wallet = useAppStore.getState().wallet?.address;
  if (!wallet) return { error: "Connect your wallet first.", reason: "auth" };
  const now = Math.floor(Date.now() / 1000);
  const cached = await readSecure<Session>(SESSION_KEY);
  if (cached && cached.wallet === wallet && cached.expiresAt > now + 300) return cached;
  if (Platform.OS !== "android" || !isDeviceAttestAvailable()) {
    return { error: "This phone can't prove it's verified.", reason: "no_proof" };
  }
  try {
    const ch = await fetch(`${BASE}/api/device-integrity/challenge`, { method: "POST" });
    const { nonce } = (await ch.json().catch(() => ({}))) as { nonce?: string };
    if (!ch.ok || !nonce) return { error: "Couldn't reach OnlyMonkes. Try again.", reason: "network" };
    const devicePubKey = await getDevicePublicKeyBase64();
    const message = `OnlyMonkes Trading\naction:session\nnonce:${nonce}`;
    const sig = await signWithDeviceKey(Buffer.from(message, "utf8").toString("base64"));
    const res = await fetch(`${BASE}/api/trading/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proof: { kind: "device", wallet, devicePubKey, nonce, sig } }),
    });
    const body = (await res.json().catch(() => ({}))) as { token?: string; expiresAt?: number; error?: string; reason?: string };
    if (res.status === 403 && body.reason === "not_holder") return { error: "MonkeTrades is for Saga Monke holders.", reason: "not_holder" };
    if (res.status === 403 && !retried && /device not verified/i.test(body.error ?? "")) {
      const r = await reverifyDevice("trading:session", { walletPrompt: canPrompt });
      if (r.status === "clean") return phoneSession(false, true);
      return { error: "This phone isn't verified yet. Open the verify step, then try again.", reason: "no_proof" };
    }
    if (!res.ok || !body.token || !body.expiresAt) return { error: body.error || "Sign-in failed. Try again.", reason: "server" };
    const s: Session = { token: body.token, expiresAt: body.expiresAt, wallet };
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(s)).catch(() => {});
    return s;
  } catch {
    return { error: "No connection. Try again.", reason: "network" };
  }
}

/** Bearer for the actions worker: web holder token or the phone's 24h trading session (also used by the admin Video screen). */
export async function tradingBearer(canPrompt: boolean): Promise<string | FeedError> {
  if (Platform.OS === "web") {
    const s = await readSecure<{ token: string; expiresAt: number }>(WEB_TOKEN_KEY);
    if (!s || s.expiresAt <= Math.floor(Date.now() / 1000) + 60) return { error: "Connect your wallet to see MonkeTrades.", reason: "auth" };
    return s.token;
  }
  const s = await phoneSession(canPrompt);
  return isFeedError(s) ? s : s.token;
}

export async function clearTradingSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY).catch(() => {});
}

/** Fetch the live feed. canPrompt: a user tap may ask the wallet to re-verify the phone. */
export async function fetchFeed(opts: { canPrompt?: boolean } = {}, retried = false): Promise<Feed | FeedError> {
  const token = await tradingBearer(opts.canPrompt ?? false);
  if (isFeedError(token)) return token;
  try {
    const res = await fetch(`${BASE}/api/trading/feed`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401 && !retried && Platform.OS !== "web") {
      await clearTradingSession();
      return fetchFeed(opts, true);
    }
    const body = (await res.json().catch(() => ({}))) as Feed & { error?: string; reason?: string };
    if (res.status === 401) return { error: "Sign in again to see MonkeTrades.", reason: "auth" };
    if (res.status === 403) return { error: "MonkeTrades is for Saga Monke holders.", reason: "not_holder" };
    if (!res.ok || !Array.isArray(body.signals)) return { error: body.error || "MonkeTrades is unavailable right now.", reason: "server" };
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(body)).catch(() => {});
    return body;
  } catch {
    return { error: "No connection. Showing the last update.", reason: "network" };
  }
}

export async function cachedFeed(): Promise<Feed | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    const f = raw ? (JSON.parse(raw) as Feed) : null;
    return f && Array.isArray(f.signals) ? f : null;
  } catch {
    return null;
  }
}

// ─── Pure helpers (tested) ──────────────────────────────────────────────────

export const pctFrom = (price: number, entry: number) => ((price - entry) / entry) * 100;

/** Where `price` sits on the stop → T2 rail, 0..1 (clamped). */
export function railPos(price: number, s: Pick<Signal, "stop" | "t2">): number {
  if (!(s.t2 > s.stop)) return 0;
  return Math.min(1, Math.max(0, (price - s.stop) / (s.t2 - s.stop)));
}

/** Token logo by mint (DexScreener's CDN); callers fall back to a letter when it fails. */
export const tokenLogoUrl = (mint: string) => `https://dd.dexscreener.com/ds-data/tokens/solana/${mint}.png`;

export type EntryNote = { kind: "under" | "near" | "over" | "chasing"; pct: number };
/** Pure: how far a live card's price is from its entry. Over +8% (or past half-way to T1) is chasing. */
export function entryNote(s: Signal): EntryNote | null {
  if (!isOpen(s) || !s.last) return null;
  const pct = pctFrom(s.last, s.entry);
  const t1Pct = pctFrom(s.t1, s.entry);
  if (pct < -1) return { kind: "under", pct };
  if (pct <= 2) return { kind: "near", pct };
  if (pct >= 8 || (t1Pct > 0 && pct >= t1Pct / 2)) return { kind: "chasing", pct };
  return { kind: "over", pct };
}

/** Pure: the card's one-line reason, as i18n keys + params (no bucket breakdown — that stays private). */
export function whyParts(s: Signal): { key: string; params?: Record<string, string | number> }[] {
  const out: { key: string; params?: Record<string, string | number> }[] = [];
  if (s.kind === "bounce") out.push({ key: "bounce" });
  if (s.aligned !== undefined && s.aligned >= 2) out.push({ key: "aligned", params: { n: s.aligned } });
  if (s.rsi1h !== undefined) {
    const r = Math.round(s.rsi1h);
    out.push({ key: r < 40 ? "rsiLow" : r > 62 ? "rsiHot" : "rsiMid", params: { rsi: r } });
  }
  if (s.liqUsd && s.mcapUsd && s.liqUsd / s.mcapUsd >= 0.1) out.push({ key: "deepLiq" });
  return out.slice(0, 3);
}

/** Pure: seconds-or-minutes since `ts`, for the "updated" line. */
export function fmtAgoShort(ts: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  return s < 60 ? `${s}s` : fmtAge(ts, now);
}

export function isOpen(s: Signal): boolean {
  return s.resolvedTs === undefined && (s.status === "live" || s.status === "t1");
}

/** Price in SOL, readable at any size: 0.0₅1234 style for tiny prices. */
export function fmtSol(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v) || v <= 0) return "—";
  if (v >= 1) return v.toFixed(v >= 100 ? 1 : 3);
  if (v >= 0.001) return v.toFixed(5);
  const zeros = Math.floor(-Math.log10(v));
  const digits = (v * 10 ** (zeros + 1)).toFixed(3).replace(".", "").slice(0, 4);
  const sub = String(zeros).split("").map((d) => "₀₁₂₃₄₅₆₇₈₉"[+d]).join("");
  return `0.0${sub}${digits}`;
}

export function fmtUsd(v: number | undefined): string {
  if (v === undefined || !Number.isFinite(v) || v <= 0) return "—";
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}k`;
  return `$${v.toFixed(0)}`;
}

export function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
}

export function fmtAge(ts: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ts) / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
}

export type SignalFilter = "all" | "open" | "wallets" | "established" | "meme" | "newToken" | "bounce";

export function filterSignals(list: Signal[], f: SignalFilter): Signal[] {
  switch (f) {
    case "open": return list.filter(isOpen);
    case "bounce": return list.filter((s) => s.kind === "bounce");
    case "all": return list;
    case "wallets": return [];
    default: return list.filter((s) => s.kind === "brain" && s.book === f);
  }
}

/** Open cards first (newest first), then finished ones (newest first). */
export function sortSignals(list: Signal[]): Signal[] {
  return [...list].sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.ts - a.ts);
}

// ─── Tracked wallets ────────────────────────────────────────────────────────

/** "#4★" → "#4": the ★ (possibly the same operator as #1) is display only. */
export const plainLabel = (l: string) => l.replace("★", "");

/** Under this many closed coins a win rate says little; the screen marks it. */
export const SMALL_SAMPLE = 20;

export function walletFor(wallets: WalletStat[] | undefined, p: Pick<PaperCard, "walletLabels">): WalletStat | undefined {
  const l = p.walletLabels?.[0];
  return l ? wallets?.find((w) => plainLabel(w.label) === plainLabel(l)) : undefined;
}

/** Copy trades of one wallet (any of its buyers), or of all: open ones first, then newest. */
export function walletTrades(paper: PaperCard[] | undefined, label: string | null): PaperCard[] {
  return (paper ?? [])
    .filter((p) => p.kind === "copy" && (!label || (p.walletLabels ?? []).some((l) => plainLabel(l) === plainLabel(label))))
    .sort((a, b) => Number(b.open) - Number(a.open) || b.ts - a.ts);
}

/** One line over several paper books: closed, wins and the average weighted by trades. */
export function combineRecords(recs: PaperRecord[]): { closed: number; winRate: number | null; avgPct: number | null } {
  const ok = recs.filter((x) => x.closed > 0);
  const closed = ok.reduce((a, x) => a + x.closed, 0);
  if (!closed) return { closed: 0, winRate: null, avgPct: null };
  return { closed, winRate: ok.reduce((a, x) => a + x.wins, 0) / closed, avgPct: ok.reduce((a, x) => a + (x.avgPct ?? 0) * x.closed, 0) / closed };
}

export const fmtSolSigned = (v: number, d = 2) => `${v > 0 ? "+" : ""}${v.toFixed(d)}`;
export function fmtMins(m: number | undefined): string {
  if (m === undefined) return "—";
  return m < 1 ? `${Math.round(m * 60)}s` : m < 60 ? `${Math.round(m)}m` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}
