/**
 * Outbound event relay to the owner's Grok agents (2026-10-28). The agents only read
 * and draft for the owner's approval — this module only pushes facts out; nothing in
 * the worker lets an agent act, post, trade or spend.
 *
 * POST <GROK_RELAY_URL>, header `X-OnlyMonkes-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>" keyed with GROK_RELAY_KEY>`, body
 * `{ source, type, priority, ts, data }`. `priority` is false unless the event is urgent
 * (bot down, fatal crash). Events: Sentry error alerts, daily sales stats, holder-count
 * changes, bot health failures, notable signal changes, config/rollout changes. No DMs and no wallet-private data: payloads are built from
 * allowlisted fields and scrubbed again before sending (no addresses, inbox IDs, wallets).
 *
 * Never throws and never blocks a response: unset secrets → no-op; per-type rate limit;
 * one retry with a short timeout on network errors / 429 / 5xx.
 */

export type AgentEventType = "sentry_error" | "sales_daily" | "holders_change" | "bot_health" | "newspaper_x_draft" | "signal_event" | "upgrade_event";

export interface AgentEvent {
  type: AgentEventType;
  priority?: boolean;
  data: Record<string, unknown>;
}

interface RateLimiter { limit(opts: { key: string }): Promise<{ success: boolean }> }

export interface AgentBridgeEnv {
  GROK_RELAY_URL?: string;
  GROK_RELAY_KEY?: string;
  AGENT_RELAY_LIMITER?: RateLimiter;
}

export const RELAY_TIMEOUT_MS = 3_000;
const RETRY_DELAY_MS = 400;
/** Per-isolate fallback when the rate-limit binding is missing: events per type per minute. */
const LOCAL_LIMIT_PER_MIN = 10;

const _local = new Map<string, { windowStart: number; count: number }>();

function localAllow(type: string, now: number): boolean {
  const w = _local.get(type);
  if (!w || now - w.windowStart >= 60_000) {
    _local.set(type, { windowStart: now, count: 1 });
    return true;
  }
  if (w.count >= LOCAL_LIMIT_PER_MIN) return false;
  w.count++;
  return true;
}

/** Keys that can carry a person or wallet — dropped wherever they appear. */
const PRIVATE_KEY = /wallet|address|owner|buyer|seller|inbox|email|^ip$|^user(id|name)?$|token$|secret|key$|signature|sender|recipient|message|content/i;
/** Values that look like an XMTP inbox ID (64 hex) or a Solana address (base58, 32–44). */
const PRIVATE_VALUE = /\b[0-9a-f]{64}\b|\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;

/** Pure: a copy with private-looking keys removed and private-looking strings redacted. */
export function scrubPrivate(value: unknown, depth = 0): unknown {
  if (depth > 6) return null;
  if (typeof value === "string") return PRIVATE_VALUE.test(value) ? value.replace(new RegExp(PRIVATE_VALUE, "g"), "[redacted]") : value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrubPrivate(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (!PRIVATE_KEY.test(k)) out[k] = scrubPrivate(v, depth + 1);
    return out;
  }
  return value;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Stripe-style signature header value for a raw JSON body: `t=<seconds>,v1=<hex HMAC-SHA256("<t>.<body>")>`. */
export async function signRelayBody(secret: string, body: string, nowMs: number): Promise<string> {
  const t = String(Math.floor(nowMs / 1000));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${t}.${body}`)));
  return `t=${t},v1=${Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** Sends one event. Resolves true when the relay accepted it; never throws. */
export async function relayEvent(env: AgentBridgeEnv, event: AgentEvent, now = Date.now()): Promise<boolean> {
  try {
    const url = env.GROK_RELAY_URL;
    const key = env.GROK_RELAY_KEY;
    if (!url || !key || !/^https:\/\//.test(url)) return false;
    const allowed = env.AGENT_RELAY_LIMITER
      ? (await env.AGENT_RELAY_LIMITER.limit({ key: `agent:${event.type}` })).success
      : localAllow(event.type, now);
    if (!allowed) return false;
    const body = JSON.stringify({
      source: "onlymonkes-actions",
      type: event.type,
      priority: event.priority === true,
      ts: new Date(now).toISOString(),
      data: scrubPrivate(event.data),
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-OnlyMonkes-Signature": await signRelayBody(key, body, Date.now()) },
          body,
          signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
        });
        if (res.ok) return true;
        if (res.status !== 429 && res.status < 500) return false;
      } catch { /* network error or timeout — retry once */ }
      if (attempt === 0) await sleep(RETRY_DELAY_MS);
    }
    return false;
  } catch {
    return false;
  }
}

// ─── Event builders (allowlisted fields only) ────────────────────────────────

/** Sentry issue-alert / issue webhook → public-safe summary. */
export function sentryEvent(payload: unknown): AgentEvent | null {
  const p = payload as { data?: { issue?: Record<string, unknown>; event?: Record<string, unknown> }; action?: string } | null;
  const issue = p?.data?.issue ?? p?.data?.event;
  if (!issue || typeof issue !== "object") return null;
  const level = String(issue.level ?? "error");
  const s = (v: unknown, n = 200) => (typeof v === "string" ? v.slice(0, n) : null);
  return {
    type: "sentry_error",
    priority: level === "fatal",
    data: {
      action: s(p?.action, 40),
      title: s(issue.title),
      culprit: s(issue.culprit),
      level,
      shortId: s(issue.shortId, 40),
      count: Number(issue.count) || null,
      userCount: Number(issue.userCount) || null,
      firstSeen: s(issue.firstSeen, 40),
      lastSeen: s(issue.lastSeen, 40),
      project: s((issue.project as { slug?: unknown } | undefined)?.slug, 60),
      link: s(issue.web_url ?? issue.permalink, 300),
    },
  };
}

interface StatsLike {
  holders: number;
  holdersDelta: number | null;
  floorSol: number | null;
  floorChg24h: number | null;
  volume24hSol: number | null;
  recentSales: Array<{ priceSol: number; ts: number }>;
}

/** Once a day from the stats snapshot: floor, volume, sales in the last 24h (no buyers/sellers). */
export function salesDailyEvent(s: StatsLike, now = Date.now()): AgentEvent {
  const day = s.recentSales.filter((x) => now - x.ts < 86_400_000);
  return {
    type: "sales_daily",
    data: {
      floorSol: s.floorSol,
      floorChg24hPct: s.floorChg24h,
      volume24hSol: s.volume24hSol,
      sales24h: day.length,
      avgSaleSol: day.length ? Math.round((day.reduce((a, x) => a + x.priceSol, 0) / day.length) * 1000) / 1000 : null,
      holders: s.holders,
    },
  };
}

/** When the holder count moved since the last snapshot; null when unchanged or unknown. */
export function holdersChangeEvent(s: StatsLike): AgentEvent | null {
  if (!s.holdersDelta || !(s.holders > 0)) return null;
  return { type: "holders_change", data: { holders: s.holders, delta: s.holdersDelta } };
}

/** The Daily Monke went out: its X draft for the agents to stage for the owner (draft only, never posted by them). */
export function newspaperDraftEvent(r: { date: string; issueNo: number; headline: string; xText: string }, pageUrl: string, imageUrl: string | null): AgentEvent {
  return {
    type: "newspaper_x_draft",
    data: {
      date: r.date,
      issueNo: r.issueNo,
      headline: r.headline.slice(0, 90),
      xDraft: r.xText.slice(0, 280),
      pageUrl,
      imageUrl,
      account: "@xOnlyMonkes",
      instructions: "Draft only for the owner's approval. Original post, never a reply.",
    },
  };
}

/**
 * Bot health transition (only on change, see probeBot). Down is urgent. The check is hourly, so
 * the gap between "down" and "recovered" is not the real downtime: the note says so
 * (2026-12-31: short hangs were added up as about 7 hours down).
 */
export function botHealthEvent(up: boolean, detail: string, downSinceIso: string | null): AgentEvent {
  const note = up
    ? "Checked once an hour: it may have come back long before this. Do not report the gap as downtime."
    : "Three checks over about a minute failed. Checked once an hour, so the length is not known.";
  return { type: "bot_health", priority: !up, data: { state: up ? "recovered" : "down", detail: detail.slice(0, 200), downSince: downSinceIso, note } };
}

/**
 * Liveness through the public tunnel: an unauthenticated POST /command must answer 401
 * (the bot is up and refusing, as it should). Anything else — 5xx, Cloudflare 530, timeout —
 * counts as down. Never sends the bot secret.
 */
async function probeOnce(baseUrl: string): Promise<{ up: boolean; detail: string }> {
  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}/command`, { method: "POST", signal: AbortSignal.timeout(RELAY_TIMEOUT_MS * 2) });
    return res.status === 401 ? { up: true, detail: "401 as expected" } : { up: false, detail: `HTTP ${res.status}` };
  } catch (err) {
    return { up: false, detail: (err as Error)?.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
}

/** Waits before the 2nd and 3rd look: longer than a deploy restart or a hang of a few seconds. */
export const PROBE_RETRY_WAITS_MS = [20_000, 50_000];

/** "Down" only when every look fails; one good answer means up. */
export async function probeBot(baseUrl: string, waitsMs: number[] = PROBE_RETRY_WAITS_MS): Promise<{ up: boolean; detail: string }> {
  let last = await probeOnce(baseUrl);
  for (const ms of waitsMs) {
    if (last.up) return last;
    await new Promise((r) => setTimeout(r, ms));
    last = await probeOnce(baseUrl);
  }
  return last;
}

// ─── Signals and upgrades (2026-12-21) ───────────────────────────────────────

export interface SignalToken { symbol: string; composite: number; regime: string; alignedTFs: number }

const HIGH_CONVICTION = 70;
const SHARP_SHIFT = 25;

/**
 * New high-conviction signals and sharp score shifts between two /api/signals snapshots.
 * Info only (no trade calls). Null on the first snapshot (nothing to compare), when nothing
 * notable changed, or when the snapshot is empty.
 */
export function signalEvent(prev: SignalToken[] | null, next: SignalToken[]): AgentEvent | null {
  if (!prev || !next.length) return null;
  const before = new Map(prev.map((t) => [t.symbol, t.composite]));
  const fresh = next
    .filter((t) => Math.abs(t.composite) >= HIGH_CONVICTION && !(before.has(t.symbol) && Math.abs(before.get(t.symbol)!) >= HIGH_CONVICTION))
    .sort((a, b) => Math.abs(b.composite) - Math.abs(a.composite))
    .slice(0, 5)
    .map((t) => ({ symbol: t.symbol.slice(0, 20), composite: Math.round(t.composite), regime: t.regime.slice(0, 20), alignedTFs: t.alignedTFs }));
  const freshSyms = new Set(fresh.map((f) => f.symbol));
  const shifts = next
    .filter((t) => before.has(t.symbol) && !freshSyms.has(t.symbol) && Math.abs(t.composite - before.get(t.symbol)!) >= SHARP_SHIFT)
    .sort((a, b) => Math.abs(b.composite - before.get(b.symbol)!) - Math.abs(a.composite - before.get(a.symbol)!))
    .slice(0, 5)
    .map((t) => ({ symbol: t.symbol.slice(0, 20), from: Math.round(before.get(t.symbol)!), to: Math.round(t.composite) }));
  if (!fresh.length && !shifts.length) return null;
  return { type: "signal_event", data: { newHighConviction: fresh, sharpShifts: shifts, tokensTracked: next.length } };
}

/** A config or rollout change, with only the names of what changed (never values). */
export function upgradeEvent(kind: string, changed: string[]): AgentEvent {
  return { type: "upgrade_event", data: { kind: kind.slice(0, 40), changed: changed.slice(0, 30).map((c) => c.slice(0, 60)) } };
}
