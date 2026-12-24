/**
 * The Daily Monke — queue for the daily OnlyMonkes newspaper (2026-12-08).
 *
 * The owner's Grok editor writes each issue overnight (news sections, chat text, an X draft and a
 * finished 1080×1350 masthead JPEG) and POSTs it here with GROK_INBOUND_KEY. The bot polls with
 * BOT_HTTP_SECRET, posts it to Main Chat as soon as it is here, adds its own community pages
 * (sales, games, poll, puzzle) and reports `posted` back. Only then does the issue show on the
 * public page /daily/<date>, and its X draft go to the Grok agents (draft only — the owner posts).
 *
 * Nothing here posts, sends, trades or spends. Everything the editor sends is untrusted text:
 * it is checked against fixed rules and rejected (never repaired) when it breaks one.
 * The Grok key can only queue an issue as `pending`; it can never set any other status.
 */
import { scrubPrivate } from "./agentBridge";

export const ET = "America/New_York";
export const ISSUE_KEY = (date: string) => `agent:newspaper:v1:${date}`;
export const INDEX_KEY = "agent:newspaper:index:v1";
export const KEEP_DAYS = 60;
export const MAX_BODY_BYTES = 1_300_000;
export const MAX_IMAGE_BYTES = 900_000;
export const IMAGE_W = 1080;
export const IMAGE_H = 1350;
export const MEDIA_BASE = "https://media.onlymonkes.app";
export const PAGE_BASE = "https://onlymonkes.app/daily";

export const SECTION_IDS = ["front", "seeker", "solana", "solflare", "builders", "saga", "safety", "week", "ahead"] as const;
export const MOODS = ["calm", "up", "down", "choppy", "euphoric", "fearful"] as const;
export type IssueStatus = "pending" | "posted" | "skipped" | "failed";
export const STATUSES: IssueStatus[] = ["pending", "posted", "skipped", "failed"];

/** Shared with the bot (it re-checks before posting). Case-insensitive, word boundaries. */
export const BANNED_PHRASES = [
  "will (hit|reach|moon|pump|dump|go up|go down|double|triple)", "price target", "buy now", "sell now", "buy the dip",
  "should (buy|sell)", "moon(ing|shot|s)?", "pump(ing|s|ed)?", "dump(ing|s|ed)?", "bullish", "bearish", "\\d+x gains?",
  "100x", "10x", "guaranteed", "free money", "ape in", "nfa", "to the moon", "get rich", "act now", "last chance", "hurry",
  "not financial advice but",
];
const BANNED_RE = new RegExp(`\\b(?:${BANNED_PHRASES.join("|")})\\b`, "i");
const URL_RE = /(?:https?:\/\/|www\.)\S+/i;
const DOMAIN_RE = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|xyz|app|fun|gg|co|so|ai|dev|me|finance|money|trade|exchange|link|site|info|ly)\b/i;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/;
const BASE58_RE = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/;
const HEX64_RE = /\b[0-9a-f]{64}\b/i;
// Control characters (newline and tab allowed) and zero-width / bidi marks that can hide text.
const HIDDEN_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁤﻿]/;

export interface IssueItem { text: string; source: string; confidence: "high" | "reported" }
export interface IssueSection { id: (typeof SECTION_IDS)[number]; title: string; items: IssueItem[] }
export interface IssueRecord {
  date: string;
  edition: "daily" | "weekend";
  issueNo: number;
  headline: string;
  mood: { label: (typeof MOODS)[number] };
  sections: IssueSection[];
  chatText: string;
  xText: string;
  imageAlt: string;
  imageKey: string | null;
  receivedAt: string;
  status: IssueStatus;
  postedAt: string | null;
  note: string | null;
  /** The bot's community pages as posted (sales, games, poll, puzzle), shown on the public page. */
  pages: string | null;
  /** True when the bot posted the version checked by the Claude editor (chatText replaced by it). */
  edited?: boolean;
  /** The full paper (2026-12-09): desks, calendar and the bot's own feed lines, as the bot posted them. */
  desks?: Desk[];
  events?: PaperEvent[];
  feedLines?: string[];
  /** Who wrote the front page: the Claude editor, Grok's issue as it came, or the bot's short edition. */
  kind?: "checked" | "grok" | "short";
  /** Today's Guess the Monke picture (bot upload), shown with the Monke pages. */
  puzzleImage?: string | null;
}

/** Pure: the bot's puzzle picture — an https Cloudinary upload or our media host, nothing else. */
export function puzzleImageOk(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 300) return false;
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" || x.username || x.password || x.port || x.search || x.hash) return false;
    if (x.hostname === "media.onlymonkes.app") return /\.(jpe?g|png)$/i.test(x.pathname);
    return x.hostname === "res.cloudinary.com" && /^\/[\w-]+\/image\/upload\/[\w/.,-]+\.(jpe?g|png)$/i.test(x.pathname);
  } catch {
    return false;
  }
}

// ─── The full paper: desks, calendar, source links ────────────────────────────

/** Same list as the bot (newspaper/rules.ts). Titles are fixed here, never taken from a sender. */
export const DESKS = [
  { id: "onlymonkes", title: "OnlyMonkes", emoji: "🐒" },
  { id: "sagamonkes", title: "Saga Monkes", emoji: "🖼" },
  { id: "mobile", title: "Solana Mobile & Seeker", emoji: "📱" },
  { id: "solana", title: "Solana", emoji: "🌐" },
  { id: "solflare", title: "Solflare", emoji: "🔥" },
  { id: "games", title: "Games", emoji: "🎮" },
  { id: "builders", title: "Builders", emoji: "🛠" },
  { id: "oss", title: "Open source on the rise", emoji: "⭐" },
  { id: "nft", title: "NFTs & culture", emoji: "🎨" },
  { id: "safety", title: "Stay safe", emoji: "🛡" },
] as const;
export type DeskId = (typeof DESKS)[number]["id"];
const DESK_IDS = new Set<string>(DESKS.map((d) => d.id));
export interface DeskItem { text: string; source: string; url: string | null }
export interface Desk { id: DeskId; items: DeskItem[] }
export interface PaperEvent { name: string; when: string; where: string; source: string; url: string | null }

/** Hosts a source link may point to (https, subdomains allowed). Same list as the bot. */
export const LINK_HOSTS = [
  "onlymonkes.app", "sagamonkes.com", "monkebounce.com", "solana.com", "solana.org", "solanamobile.com", "solflare.com", "github.com",
  "anza.xyz", "firedancer.io", "jito.network", "jup.ag", "helius.dev", "x.com", "colosseum.org", "colosseum.com", "magiceden.io",
  "tensor.trade", "metaplex.com", "xmtp.org", "theblock.co", "coindesk.com", "decrypt.co", "blockworks.co", "blockworks.com",
  "cointelegraph.com", "solanafloor.com", "solanacompass.com", "lu.ma", "luma.com", "npmjs.com", "crates.io", "phantom.com", "backpack.app",
];

export function linkOk(u: unknown): u is string {
  if (typeof u !== "string" || u.length > 300) return false;
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" || x.username || x.password || x.port) return false;
    const h = x.hostname.toLowerCase();
    return LINK_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
  } catch {
    return false;
  }
}

const plainOk = (v: unknown, max: number): v is string => typeof v === "string" && !!v.trim() && v.length <= max && !textProblems("t", v).length;

/** Pure: desks with every item that breaks a rule dropped (a bad link is dropped, the item kept), in print order. */
export function cleanDesks(raw: unknown): Desk[] {
  if (!Array.isArray(raw)) return [];
  const out: Desk[] = [];
  for (const d of raw.slice(0, 20)) {
    const id = (d as { id?: unknown })?.id;
    if (typeof id !== "string" || !DESK_IDS.has(id) || out.some((x) => x.id === id)) continue;
    const items: DeskItem[] = [];
    const rawItems = (d as { items?: unknown }).items;
    for (const it of Array.isArray(rawItems) ? rawItems.slice(0, 8) : []) {
      const r = (it ?? {}) as Record<string, unknown>;
      if (!plainOk(r.text, 240) || !plainOk(r.source, 40)) continue;
      items.push({ text: r.text.trim(), source: r.source.trim(), url: linkOk(r.url) ? r.url : null });
      if (items.length >= 5) break;
    }
    if (items.length) out.push({ id: id as DeskId, items });
  }
  return DESKS.map((d) => out.find((x) => x.id === d.id)).filter((x): x is Desk => !!x);
}

/** Pure: upcoming events (the issue's date to 120 days out), sorted, at most 12. */
export function cleanEvents(raw: unknown, today: string): PaperEvent[] {
  if (!Array.isArray(raw) || !isRealDate(today)) return [];
  const t0 = Date.parse(`${today}T00:00:00Z`);
  const out: PaperEvent[] = [];
  for (const e of raw.slice(0, 30)) {
    const r = (e ?? {}) as Record<string, unknown>;
    const when = typeof r.when === "string" && isRealDate(r.when) ? r.when : null;
    const t = when ? Date.parse(`${when}T00:00:00Z`) : NaN;
    if (!when || t < t0 || t > t0 + 120 * 86_400_000) continue;
    if (!plainOk(r.name, 80) || !plainOk(r.where, 40) || !plainOk(r.source, 40)) continue;
    out.push({ name: r.name.trim(), when, where: r.where.trim(), source: r.source.trim(), url: linkOk(r.url) ? r.url : null });
  }
  return out.sort((a, b) => a.when.localeCompare(b.when)).slice(0, 12);
}

// ─── Grok's news wire ─────────────────────────────────────────────────────────
// The Grok reporter (it reads X, where most Saga Monkes / Bounce / Solana Mobile news is posted) sends
// short items for the desks through the night. Untrusted: the bot hands them to the Claude editor as the
// "stringer" list and only items it can stand behind are printed. Nothing here posts anything.

export const WIRE_KEY = (date: string) => `agent:newswire:v1:${date}`;
export const WIRE_DESKS = [...DESKS.map((d) => d.id), "events"] as const;
export const WIRE_MAX_ITEMS = 80;
/** Each POST is one KV write; the account's free plan allows ~1,000 writes a day for everything. */
export const WIRE_MAX_POSTS = 12;
export interface WireItem { desk: (typeof WIRE_DESKS)[number]; text: string; source: string; url: string | null; postedAt: string | null }
interface WireRecord { date: string; posts: number; items: WireItem[] }

/** Pure: a wire POST's items, each broken one dropped with its reason. */
export function cleanWire(body: unknown): { items: WireItem[]; rejected: string[] } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const items: WireItem[] = [];
  const rejected: string[] = [];
  const raw = Array.isArray(b.items) ? b.items : [];
  if (raw.length > 30) rejected.push("items: at most 30 per post (rest ignored)");
  for (const [i, it] of raw.slice(0, 30).entries()) {
    const r = (it ?? {}) as Record<string, unknown>;
    const desk = str(r.desk) ?? "";
    if (!(WIRE_DESKS as readonly string[]).includes(desk)) { rejected.push(`items[${i}].desk: one of ${WIRE_DESKS.join(", ")}`); continue; }
    const text = str(r.text) ?? "";
    const source = str(r.source) ?? "";
    const probs = [...textProblems(`items[${i}].text`, text), ...textProblems(`items[${i}].source`, source)];
    if (!text.trim() || text.length > 280) probs.push(`items[${i}].text: 1 to 280 characters`);
    if (!source.trim() || source.length > 60) probs.push(`items[${i}].source: 1 to 60 characters`);
    if (r.url !== undefined && r.url !== null && r.url !== "" && !linkOk(r.url)) probs.push(`items[${i}].url: https on an allowed site only`);
    if (probs.length) { rejected.push(...probs); continue; }
    const at = str(r.postedAt);
    items.push({ desk: desk as WireItem["desk"], text: text.trim(), source: source.trim(), url: linkOk(r.url) ? r.url : null, postedAt: at && Number.isFinite(Date.parse(at)) ? new Date(Date.parse(at)).toISOString() : null });
  }
  return { items, rejected };
}

export async function readWire(kv: KV, date: string): Promise<WireItem[]> {
  try {
    const v = await kv.get(WIRE_KEY(date));
    const r = v ? (JSON.parse(v) as WireRecord) : null;
    return Array.isArray(r?.items) ? r!.items : [];
  } catch {
    return [];
  }
}

/** Grok key only: adds items to today's wire (New York date). Duplicates (same text) are skipped. */
export async function postWire(kv: KV, body: unknown, nowMs = Date.now()): Promise<QueueResult> {
  const date = etDate(nowMs);
  const { items, rejected } = cleanWire(body);
  if (!items.length) return { status: 400, body: { ok: false, errors: rejected.length ? rejected : ["items: none"] } };
  let rec: WireRecord = { date, posts: 0, items: [] };
  try {
    const v = await kv.get(WIRE_KEY(date));
    if (v) rec = JSON.parse(v) as WireRecord;
  } catch { /* start fresh */ }
  if (rec.posts >= WIRE_MAX_POSTS) return { status: 429, body: { ok: false, error: `at most ${WIRE_MAX_POSTS} posts a day; batch your items` } };
  const seen = new Set(rec.items.map((x) => x.text.toLowerCase()));
  const fresh = items.filter((x) => !seen.has(x.text.toLowerCase()) && (seen.add(x.text.toLowerCase()), true));
  rec = { date, posts: rec.posts + 1, items: [...rec.items, ...fresh].slice(-WIRE_MAX_ITEMS) };
  await kv.put(WIRE_KEY(date), JSON.stringify(rec), { expirationTtl: 3 * 86_400 });
  return { status: 201, body: { ok: true, date, added: fresh.length, total: rec.items.length, postsLeft: WIRE_MAX_POSTS - rec.posts, rejected } };
}

// ─── Dates (always Eastern, DST-safe) ─────────────────────────────────────────

export function etDate(nowMs: number): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: ET, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(nowMs));
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")}`;
}

export function isRealDate(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = Date.parse(`${d}T12:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
}

/** 0 = Sunday … 6 = Saturday, for a YYYY-MM-DD calendar date. */
export function weekday(d: string): number {
  return new Date(`${d}T12:00:00Z`).getUTCDay();
}

export function isWeekend(d: string): boolean {
  const w = weekday(d);
  return w === 0 || w === 6;
}

function addDays(d: string, n: number): string {
  const t = new Date(`${d}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

// ─── Validation ───────────────────────────────────────────────────────────────

/** Pure: every rule a piece of text breaks (empty = clean). `allowSite` permits the bare text onlymonkes.app. */
export function textProblems(label: string, s: string, allowSite = false): string[] {
  const out: string[] = [];
  const t = allowSite ? s.replace(/\bonlymonkes\.app\b/gi, "") : s;
  if (URL_RE.test(t)) out.push(`${label}: contains a link`);
  else if (DOMAIN_RE.test(t)) out.push(`${label}: contains a domain`);
  if (EMAIL_RE.test(t)) out.push(`${label}: contains an email`);
  if (BASE58_RE.test(t)) out.push(`${label}: contains an address-like string`);
  if (HEX64_RE.test(t)) out.push(`${label}: contains a 64-hex id`);
  if (HIDDEN_RE.test(t)) out.push(`${label}: contains hidden characters`);
  const m = t.match(BANNED_RE);
  if (m) out.push(`${label}: banned wording "${m[0]}"`);
  return out;
}

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

export interface ParsedIssue {
  issue: Omit<IssueRecord, "imageKey" | "receivedAt" | "status" | "postedAt" | "note" | "pages"> | null;
  image: Uint8Array | null;
  errors: string[];
}

/** Pure: checks a POST body. Lists every failure; returns the issue only when there are none. */
export function validateIssue(body: unknown, nowMs = Date.now()): ParsedIssue {
  const errors: string[] = [];
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  const date = str(b.date) ?? "";
  const today = etDate(nowMs);
  if (!isRealDate(date)) errors.push("date: not a real YYYY-MM-DD date");
  else if (date !== today && date !== addDays(today, 1)) errors.push(`date: must be today or tomorrow in New York (${today})`);
  const weekend = isRealDate(date) && isWeekend(date);
  const edition = str(b.edition);
  if (edition !== (weekend ? "weekend" : "daily")) errors.push(`edition: must be "${weekend ? "weekend" : "daily"}" for this date`);

  const issueNo = b.issueNo;
  if (typeof issueNo !== "number" || !Number.isInteger(issueNo) || issueNo < 1 || issueNo > 100_000) errors.push("issueNo: integer 1 to 100000");

  const headline = str(b.headline) ?? "";
  if (!headline.trim() || headline.length > 90) errors.push("headline: 1 to 90 characters");
  errors.push(...textProblems("headline", headline));

  const chatText = str(b.chatText) ?? "";
  const chatMax = weekend ? 700 : 900;
  if (chatText.length > chatMax) errors.push(`chatText: at most ${chatMax} characters`);
  if (!chatText.startsWith("📰 THE DAILY MONKE")) errors.push('chatText: must start with "📰 THE DAILY MONKE"');
  if (weekend && !chatText.split("\n")[0].includes("WEEKEND")) errors.push("chatText: weekend first line must contain WEEKEND");
  if (!chatText.includes("Info only, not advice.")) errors.push('chatText: must contain "Info only, not advice."');
  const numbersLines = chatText.split("\n").filter((l) => l.trim() === "{{NUMBERS}}").length;
  const numbersAny = (chatText.match(/\{\{NUMBERS\}\}/g) ?? []).length;
  if (numbersAny !== numbersLines) errors.push("chatText: {{NUMBERS}} must be on a line of its own");
  if (weekend ? numbersLines > 1 : numbersLines !== 1) errors.push(`chatText: ${weekend ? "at most one" : "exactly one"} {{NUMBERS}} line`);
  errors.push(...textProblems("chatText", chatText.replace(/\{\{NUMBERS\}\}/g, "")));

  const xText = str(b.xText) ?? "";
  if (!xText.trim() || xText.length > 280) errors.push("xText: 1 to 280 characters");
  if (xText.trimStart().startsWith("@")) errors.push("xText: must not start with @ (original posts only)");
  errors.push(...textProblems("xText", xText, true));

  const moodLabel = str((b.mood as Record<string, unknown> | undefined)?.label);
  if (!moodLabel || !(MOODS as readonly string[]).includes(moodLabel)) errors.push(`mood.label: one of ${MOODS.join(", ")}`);

  const sections: IssueSection[] = [];
  let itemCount = 0;
  if (!Array.isArray(b.sections)) errors.push("sections: must be a list");
  else {
    for (const [i, raw] of b.sections.entries()) {
      const s = (raw ?? {}) as Record<string, unknown>;
      const id = str(s.id) ?? "";
      if (!(SECTION_IDS as readonly string[]).includes(id)) { errors.push(`sections[${i}].id: unknown "${id.slice(0, 20)}"`); continue; }
      const title = (str(s.title) ?? "").slice(0, 40);
      const items: IssueItem[] = [];
      for (const [j, it] of (Array.isArray(s.items) ? s.items : []).entries()) {
        const r = (it ?? {}) as Record<string, unknown>;
        const text = str(r.text) ?? "";
        const source = str(r.source) ?? "";
        const confidence = str(r.confidence);
        const at = `sections[${i}].items[${j}]`;
        if (!text.trim() || text.length > 200) errors.push(`${at}.text: 1 to 200 characters`);
        if (!source.trim() || source.length > 40) errors.push(`${at}.source: required, at most 40 characters`);
        if (confidence !== "high" && confidence !== "reported") errors.push(`${at}.confidence: "high" or "reported"`);
        if (id === "safety" && confidence !== "high") errors.push(`${at}: safety items must be "high" confidence`);
        errors.push(...textProblems(`${at}.text`, text), ...textProblems(`${at}.source`, source));
        items.push({ text, source, confidence: confidence === "reported" ? "reported" : "high" });
      }
      itemCount += items.length;
      sections.push({ id: id as IssueSection["id"], title, items });
    }
    const [min, max] = weekend ? [3, 4] : [3, 6];
    if (itemCount < min || itemCount > max) errors.push(`sections: ${min} to ${max} items in total (got ${itemCount})`);
  }

  const img = (b.image ?? {}) as Record<string, unknown>;
  const imageAlt = str(img.alt) ?? "";
  if (!imageAlt.trim() || imageAlt.length > 200) errors.push("image.alt: 1 to 200 characters");
  errors.push(...textProblems("image.alt", imageAlt));
  if (img.contentType !== "image/jpeg") errors.push('image.contentType: must be "image/jpeg"');
  const bytes = decodeBase64(str(img.base64) ?? "");
  if (!bytes) errors.push("image.base64: not valid base64");
  else if (bytes.length > MAX_IMAGE_BYTES) errors.push(`image: at most ${MAX_IMAGE_BYTES} bytes`);
  else {
    const size = sniffJpeg(bytes);
    if (!size) errors.push("image: not a JPEG");
    else if (size.width !== IMAGE_W || size.height !== IMAGE_H) errors.push(`image: must be ${IMAGE_W}x${IMAGE_H} (got ${size.width}x${size.height})`);
  }

  if (errors.length) return { issue: null, image: null, errors };
  return {
    issue: { date, edition: weekend ? "weekend" : "daily", issueNo: issueNo as number, headline, mood: { label: moodLabel as IssueRecord["mood"]["label"] }, sections, chatText, xText, imageAlt },
    image: bytes,
    errors,
  };
}

export function decodeBase64(s: string): Uint8Array | null {
  const clean = s.replace(/\s+/g, "");
  if (!clean || clean.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) return null;
  try {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Pure: JPEG width/height from its SOF marker, or null when it isn't a whole JPEG. */
export function sniffJpeg(b: Uint8Array): { width: number; height: number } | null {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) { i += marker === 0xff ? 1 : 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    if (len < 2) return null;
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
    i += 2 + len;
  }
  return null;
}

/** Pure: may a record move from one status to another? `posted` and `skipped` are final. */
export function canMove(from: IssueStatus, to: IssueStatus): boolean {
  if (from === "posted" || from === "skipped") return false;
  if (from === to) return to === "failed";
  return to === "posted" || to === "skipped" || to === "failed" || (from === "failed" && to === "pending");
}

/** Pure: the one exception to "posted is final" (2026-12-24): the bot posted only a short edition because the editor missed
 *  its window, and the checked edition arrived later the same day. A checked paper is never replaced, only a short one. */
export function canUpgrade(r: { status: IssueStatus; kind?: string }, to: IssueStatus, b: Record<string, unknown>): boolean {
  return b.upgrade === true && to === "posted" && r.status === "posted" && r.kind === "short" && b.kind === "checked";
}

/** Pure: the bot's community pages as stored: text only, links / addresses / hidden characters out, capped. */
export function cleanPages(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.replace(new RegExp(HIDDEN_RE.source, "g"), "").replace(new RegExp(URL_RE.source, "gi"), "");
  s = String(scrubPrivate(s)).trim();
  if (!s) return null;
  return s.length > 2500 ? `${s.slice(0, 2499)}…` : s;
}

export const imageUrl = (r: Pick<IssueRecord, "imageKey">): string | null => (r.imageKey ? `${MEDIA_BASE}/${r.imageKey}` : null);
export const pageUrl = (date: string): string => `${PAGE_BASE}/${date}`;

// ─── Storage ──────────────────────────────────────────────────────────────────

interface KV { get(key: string): Promise<string | null>; put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void> }
interface Bucket { put(key: string, value: Uint8Array | ArrayBuffer, opts?: unknown): Promise<unknown>; delete?(key: string): Promise<void> }

export async function readIssue(kv: KV, date: string): Promise<IssueRecord | null> {
  try {
    const v = await kv.get(ISSUE_KEY(date));
    return v ? (JSON.parse(v) as IssueRecord) : null;
  } catch {
    return null;
  }
}

async function writeIssue(kv: KV, r: IssueRecord): Promise<void> {
  await kv.put(ISSUE_KEY(r.date), JSON.stringify(r), { expirationTtl: KEEP_DAYS * 86_400 });
}

export async function readIndex(kv: KV): Promise<string[]> {
  try {
    const v = JSON.parse((await kv.get(INDEX_KEY)) ?? "[]");
    return Array.isArray(v) ? v.filter((d) => typeof d === "string" && isRealDate(d)) : [];
  } catch {
    return [];
  }
}

function randomToken(): string {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export type QueueResult = { status: number; body: Record<string, unknown> };

/** Stores a validated issue as `pending` (replacing a pending/failed one for the same date). */
export async function queueIssue(kv: KV, media: Bucket, body: unknown, nowMs = Date.now()): Promise<QueueResult> {
  const { issue, image, errors } = validateIssue(body, nowMs);
  if (!issue || !image) return { status: 400, body: { ok: false, errors } };
  const old = await readIssue(kv, issue.date);
  if (old && old.status !== "pending" && old.status !== "failed") return { status: 409, body: { ok: false, error: `already ${old.status}` } };
  const imageKey = `news/${issue.date}-${randomToken()}.jpg`;
  await media.put(imageKey, image, { httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" } });
  if (old?.imageKey && media.delete) await media.delete(old.imageKey).catch(() => {});
  const record: IssueRecord = { ...issue, imageKey, receivedAt: new Date(nowMs).toISOString(), status: "pending", postedAt: null, note: null, pages: null };
  await writeIssue(kv, record);
  const index = await readIndex(kv);
  if (!index.includes(issue.date)) await kv.put(INDEX_KEY, JSON.stringify([issue.date, ...index].sort().reverse().slice(0, KEEP_DAYS)));
  return { status: 201, body: { ok: true, date: issue.date, status: "pending", imageUrl: imageUrl(record) } };
}

/** Bot only: moves an issue's status. On `posted` it also stores the community pages. */
export async function setStatus(kv: KV, body: unknown, nowMs = Date.now()): Promise<QueueResult & { posted?: IssueRecord }> {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const date = str(b.date) ?? "";
  const to = str(b.status) as IssueStatus | null;
  if (!isRealDate(date)) return { status: 400, body: { ok: false, error: "date" } };
  if (!to || !STATUSES.includes(to) || to === "pending") return { status: 400, body: { ok: false, error: "status" } };
  let r = await readIssue(kv, date);
  let created = false;
  if (!r && to === "posted") {
    r = botRecord(b, date, nowMs);
    created = !!r;
  }
  if (!r) return { status: 404, body: { ok: false, error: "no issue" } };
  if (!canMove(r.status, to) && !canUpgrade(r, to, b)) return { status: 409, body: { ok: false, error: `cannot move ${r.status} → ${to}` } };
  const note = str(b.note);
  const next: IssueRecord = {
    ...r,
    status: to,
    note: note ? cleanPages(note)?.slice(0, 200) ?? null : r.note,
    postedAt: to === "posted" ? new Date(nowMs).toISOString() : r.postedAt,
    pages: to === "posted" ? cleanPages(b.pages) : r.pages,
  };
  if (to === "posted") {
    next.desks = cleanDesks(b.desks);
    next.events = cleanEvents(b.events, date);
    next.feedLines = Array.isArray(b.feedLines) ? b.feedLines.filter((l): l is string => plainOk(l, 300)).slice(0, 6) : [];
    next.puzzleImage = puzzleImageOk(b.puzzleImage) ? b.puzzleImage : null;
    const kind = str(b.kind);
    if (kind === "checked" || kind === "grok" || kind === "short") next.kind = kind;
    if (created && next.kind === "checked") next.edited = true;
    const finalText = cleanFinalText(b.finalText, r.edition === "weekend");
    const finalHeadline = str(b.finalHeadline);
    if (finalText && next.kind !== "grok" && next.kind !== "short") {
      next.chatText = finalText;
      next.edited = true;
      if (finalHeadline && finalHeadline.trim() && finalHeadline.length <= 90 && !textProblems("headline", finalHeadline).length) next.headline = finalHeadline;
    }
  }
  await writeIssue(kv, next);
  if (created) {
    const index = await readIndex(kv);
    if (!index.includes(date)) await kv.put(INDEX_KEY, JSON.stringify([date, ...index].sort().reverse().slice(0, KEEP_DAYS)));
  }
  return { status: 200, body: { ok: true, status: to }, ...(to === "posted" ? { posted: next } : {}) };
}

/** Issue numbers count from the first full paper (Wed 2026-12-09 = No. 1). */
export function issueNumber(date: string): number {
  return Math.max(1, Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse("2026-12-09T12:00:00Z")) / 86_400_000) + 1);
}

/** Pure: a record for a paper the bot posted without a Grok issue (Claude editor or short edition). Null when the text breaks a rule. */
export function botRecord(b: Record<string, unknown>, date: string, nowMs: number): IssueRecord | null {
  const weekend = isWeekend(date);
  const chatText = cleanFinalText(b.finalText, weekend);
  const headline = str(b.finalHeadline) ?? str(b.headline) ?? "";
  if (!chatText || !headline.trim() || headline.length > 90 || textProblems("headline", headline).length) return null;
  const at = new Date(nowMs).toISOString();
  return {
    date, edition: weekend ? "weekend" : "daily", issueNo: issueNumber(date), headline, mood: { label: "calm" }, sections: [],
    chatText, xText: `📰 The Daily Monke · ${headline}`.slice(0, 280), imageAlt: "", imageKey: null,
    receivedAt: at, status: "pending", postedAt: null, note: null, pages: null,
  };
}

/** Pure: the checked edition's text as the bot posted it (numbers filled in), or null when it breaks a rule. */
export function cleanFinalText(raw: unknown, weekend: boolean): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  if (raw.length > (weekend ? 700 : 900) + 200) return null;
  if (!raw.startsWith("📰 THE DAILY MONKE") || !raw.includes("Info only, not advice.")) return null;
  if (raw.includes("{{NUMBERS}}")) return null;
  return textProblems("finalText", raw).length ? null : raw;
}

/** What the bot and the editor read back. */
export function publicView(r: IssueRecord): Record<string, unknown> {
  const { imageKey: _k, ...rest } = r;
  return { ...rest, imageUrl: imageUrl(r), pageUrl: pageUrl(r.date) };
}

// ─── Public page ──────────────────────────────────────────────────────────────

const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function longDate(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function shortDay(d: string): string {
  return new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

/** The paper always has 12 pages: front page, one page per desk (10), back page. */
export const PAGE_COUNT = 2 + DESKS.length;

const srcLink = (url: string | null, label: string) =>
  url && linkOk(url) ? `<a href="${escHtml(url)}" rel="nofollow noopener noreferrer" target="_blank">${escHtml(label)} ↗</a>` : escHtml(label);

/** Pure: the posted issue as a 12-page paper, one page on screen at a time. The chat text already passed the rules; it is escaped anyway. */
export function renderDailyPage(r: IssueRecord, older: string[], opts: { app?: boolean } = {}): string {
  const app = !!opts.app;
  const img = imageUrl(r);
  const lines = r.chatText.split("\n").filter((l, i) => l.trim() !== "{{NUMBERS}}" && !(i === 0 && l.startsWith("📰")));
  const body = lines.map((l) => (l.trim() ? `<p>${escHtml(l)}</p>` : "")).join("");
  const monkePages = r.pages ? r.pages.split("\n").map((l) => (l.trim() ? `<p>${escHtml(l)}</p>` : "<br>")).join("") : "";
  const title = `The Daily Monke · ${longDate(r.date)}`;
  const desc = r.headline;
  const day = shortDay(r.date);
  const own = (r.feedLines ?? []).map((l) => `<li>${escHtml(l)}</li>`).join("");
  const cal = (r.events ?? []).map((e) => `<tr><td class="when">${escHtml(shortDay(e.when))}</td><td>${srcLink(e.url, e.name)}<span class="src"> · ${escHtml(e.where)} · ${escHtml(e.source)}</span></td></tr>`).join("");
  const back = older.filter((d) => d !== r.date).slice(0, 7).map((d) => `<a href="/daily/${d}${app ? "?app=1" : ""}">${escHtml(longDate(d))}</a>`).join("");
  const puzzle = r.puzzleImage && puzzleImageOk(r.puzzleImage) ? `<img class="puzzle" src="${escHtml(r.puzzleImage)}" alt="Guess the Monke: today's close-up" loading="lazy">` : "";

  const page = (n: number, section: string, inner: string) =>
    `<section class="page${n === 1 ? " on" : ""}" id="p${n}" data-n="${n}" aria-label="Page ${n} of ${PAGE_COUNT}">` +
    `<div class="run"><span>THE DAILY MONKE</span><span>${escHtml(section)}</span><span>${escHtml(day)}</span></div>${inner}` +
    `<div class="folio">Page ${n} of ${PAGE_COUNT}${n < PAGE_COUNT ? ` · <button type="button" data-go="${n + 1}">turn the page →</button>` : ""}</div></section>`;

  const deskPages = DESKS.map((meta, i) => {
    const d = (r.desks ?? []).find((x) => x.id === meta.id);
    const items = d?.items.length
      ? `<ul class="items">${d.items.map((it) => `<li>${escHtml(it.text)} <span class="src">${srcLink(it.url, it.source)}</span></li>`).join("")}</ul>`
      : `<p class="quiet">Quiet on this desk today. Nothing new made it past the editor's checks.</p>`;
    return page(i + 2, meta.title, `<h2 class="desk">${meta.emoji} ${escHtml(meta.title)}</h2>${items}`);
  });
  const inside = DESKS.map((meta, i) => {
    const count = (r.desks ?? []).find((x) => x.id === meta.id)?.items.length ?? 0;
    return `<li><button type="button" data-go="${i + 2}"><span>${meta.emoji} ${escHtml(meta.title)}</span><span class="dots"></span><span>${count ? `${count} · ` : ""}p. ${i + 2}</span></button></li>`;
  }).join("") + `<li><button type="button" data-go="${PAGE_COUNT}"><span>🗓 Calendar &amp; Monke pages</span><span class="dots"></span><span>p. ${PAGE_COUNT}</span></button></li>`;

  const front = page(1, "Front page",
    `<header class="mast"><a href="/daily${app ? "?app=1" : ""}">THE DAILY MONKE</a><small>${escHtml(longDate(r.date))} · No. ${r.issueNo} · printed in the OnlyMonkes Main Chat</small></header>` +
    `<div class="lead">${img ? `<img class="front" src="${escHtml(img)}" alt="${escHtml(r.imageAlt)}" width="${IMAGE_W}" height="${IMAGE_H}">` : ""}` +
    `<article>${r.headline ? `<h1>${escHtml(r.headline)}</h1>` : ""}${body}</article></div>` +
    `<h2>Inside today</h2><ol class="inside">${inside}</ol>`);

  const backPage = page(PAGE_COUNT, "Back page",
    `<h2 class="desk">🗓 On the calendar</h2>${cal ? `<table class="cal">${cal}</table>` : `<p class="quiet">No dates on the calendar yet.</p>`}` +
    (monkePages ? `<h2>Monke pages</h2><article>${monkePages}</article>${puzzle}` : puzzle) +
    (own ? `<h2>🛠 From the bot's wire</h2><ul class="items">${own}</ul>` : "") +
    (app
      ? `<p>Play the puzzle by DMing the bot <b>/guess</b>. Turn on a morning ping with <b>/paper push on</b>.</p>`
      : `<div class="cta"><a class="go" href="/open/chat">Read it live in the app</a><a href="/get">Get OnlyMonkes</a></div>` +
        `<p>Saga Monkes holders get the paper in Main Chat every morning, can play the puzzle by DMing the bot <b>/guess</b>, and can turn on a morning ping with <b>/paper push on</b>.</p>`) +
    (back ? `<h2>Earlier issues</h2><nav class="back">${back}</nav>` : ""));

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(desc)}">
<link rel="canonical" href="${escHtml(pageUrl(r.date))}">
<link rel="icon" type="image/png" href="/site/favicon.png">
<meta property="og:type" content="article"><meta property="og:site_name" content="OnlyMonkes">
<meta property="og:title" content="${escHtml(title)}"><meta property="og:description" content="${escHtml(desc)}">
<meta property="og:url" content="${escHtml(pageUrl(r.date))}">
${img ? `<meta property="og:image" content="${escHtml(img)}"><meta property="og:image:width" content="${IMAGE_W}"><meta property="og:image:height" content="${IMAGE_H}"><meta property="og:image:alt" content="${escHtml(r.imageAlt)}">` : ""}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escHtml(title)}"><meta name="twitter:description" content="${escHtml(desc)}">
${img ? `<meta name="twitter:image" content="${escHtml(img)}">` : ""}
<style>
:root{color-scheme:light;--paper:#f3ecdb;--table:#2a2620;--ink:#24211c;--rule:#3b362e;--muted:#6b6355;--dot:#b7ad98}
*{box-sizing:border-box}html,body{margin:0}body{background:var(--table);color:var(--ink);font:17px/1.6 Georgia,"Times New Roman",serif}
main{max-width:760px;margin:0 auto;padding:18px 12px 96px}
.book{position:relative}
.page{background:var(--paper);padding:18px 22px 22px;margin:0 0 18px;border-radius:2px;box-shadow:0 1px 0 #d8cfba,0 10px 30px rgba(0,0,0,.45);
 background-image:linear-gradient(90deg,rgba(0,0,0,.07),rgba(0,0,0,0) 14px,rgba(0,0,0,0) calc(100% - 10px),rgba(0,0,0,.05))}
.run{display:flex;justify-content:space-between;gap:10px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--rule);padding-bottom:6px;margin-bottom:12px}
.run span:nth-child(2){font-weight:700;color:var(--ink);text-align:center}
.folio{text-align:center;color:var(--muted);font-size:13px;border-top:1px solid var(--rule);margin-top:22px;padding-top:8px}
.folio button,.inside button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-decoration:underline}
.mast{text-align:center;border-bottom:3px double var(--rule);padding-bottom:10px;margin-bottom:16px}
.mast a{color:inherit;text-decoration:none;font:700 clamp(30px,8vw,52px)/1.05 Georgia,serif;letter-spacing:.02em}
.mast small{display:block;color:var(--muted);font-size:14px;margin-top:6px}
.lead img.front{width:100%;height:auto;border:1px solid var(--rule);display:block}
@media (min-width:700px){.lead{display:grid;grid-template-columns:44% 1fr;gap:22px;align-items:start}.lead h1{margin-top:0}}
article p{margin:.35em 0}h1{font:700 clamp(24px,4.6vw,32px)/1.15 Georgia,serif;margin:14px 0 10px}
h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;border-top:1px solid var(--rule);padding-top:12px;margin:24px 0 6px}
h2.desk{font:700 clamp(26px,6vw,36px)/1.1 Georgia,serif;letter-spacing:0;text-transform:none;border-top:0;border-bottom:3px double var(--rule);padding:4px 0 10px;margin:4px 0 8px}
ul.items{list-style:none;padding:0;margin:0}ul.items li{padding:9px 0;border-bottom:1px dotted var(--dot)}
@media (min-width:700px){ul.items{columns:2;column-gap:30px;column-rule:1px solid #cfc5ad}ul.items li{break-inside:avoid}}
.quiet{color:var(--muted);font-style:italic;margin:28px 0;text-align:center}
.src{color:var(--muted);font-size:14px;overflow-wrap:anywhere}.src a{color:var(--muted)}
ol.inside{list-style:none;padding:0;margin:0}.inside li button{display:flex;width:100%;gap:8px;text-decoration:none;padding:5px 0;text-align:left}
.inside .dots{flex:1;border-bottom:1px dotted var(--dot);margin-bottom:6px}
table.cal{width:100%;border-collapse:collapse}.cal td{padding:6px 4px;border-bottom:1px dotted var(--dot);vertical-align:top}.cal td.when{width:80px;font-weight:700;white-space:nowrap}.cal a{color:var(--ink)}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:26px 0}.cta a{flex:1 1 200px;text-align:center;padding:12px 14px;border:2px solid var(--ink);color:var(--ink);text-decoration:none;font-weight:700}
.cta a.go{background:var(--ink);color:var(--paper)}.back a{display:inline-block;margin:0 14px 6px 0;color:var(--muted)}
footer{color:#b9b09e;font-size:13px;padding:6px 4px}
img.puzzle{display:block;width:100%;max-width:520px;height:auto;margin:12px auto 0;border:1px solid var(--rule)}
nav.turn{display:none}
/* One page at a time (only with JS; without it every page is shown in order) */
.js .book{display:grid;grid-template-columns:minmax(0,1fr);perspective:2200px}
.js .page{grid-area:1/1;min-width:0;margin:0;visibility:hidden;transform-origin:left center;position:relative}
.js .page.flip{transform-style:preserve-3d;will-change:transform}.js .page.flip>*{backface-visibility:hidden}
.js .page.flip::after{content:"";position:absolute;inset:0;border-radius:2px;transform:rotateY(180deg);backface-visibility:hidden;background:#e8dfc8 linear-gradient(270deg,rgba(0,0,0,.18),rgba(0,0,0,0) 40%)}
.js .page.on,.js .page.under,.js .page.flip{visibility:visible}
.js .page.under{z-index:1}.js .page.on{z-index:2}.js .page.flip{z-index:3}
.shade{position:absolute;inset:0;pointer-events:none;background:linear-gradient(90deg,rgba(0,0,0,.35),rgba(0,0,0,0) 60%);opacity:0;border-radius:2px}
.js nav.turn{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:10;justify-content:center;align-items:center;gap:14px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:rgba(20,18,15,.92);color:#efe6d2;font-size:15px}
.turn button{font:700 15px Georgia,serif;color:var(--ink);background:var(--paper);border:0;border-radius:3px;padding:9px 16px;cursor:pointer;min-width:96px}
.turn button:disabled{opacity:.35;cursor:default}.turn .count{min-width:104px;text-align:center}
</style></head><body><main>
<div class="book" id="book">
${front}
${deskPages.join("\n")}
${backPage}
</div>
<footer>Information only, not financial advice. ${r.kind === "short" ? "Short edition: figures from OnlyMonkes' own data and public GitHub and Solana feeds." : r.edited ? "Collection and trading figures come from OnlyMonkes' own data. Outside news was gathered by AI reporters and checked against public sources by an AI editor before printing; links open the source." : "Written by an AI editor from public sources; sources are named in each line."}</footer>
</main>
<nav class="turn" aria-label="Turn the page"><button type="button" id="prev">← Back</button><span class="count" id="count" aria-live="polite">Page 1 of ${PAGE_COUNT}</span><button type="button" id="next">Next →</button></nav>
<script>
(function(){
  var d=document;d.documentElement.className+=" js";
  var pages=[].slice.call(d.querySelectorAll(".page")),N=pages.length,cur=1,busy=false;
  var calm=window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches;
  var prev=d.getElementById("prev"),next=d.getElementById("next"),count=d.getElementById("count"),book=d.getElementById("book");
  function P(n){return pages[n-1]}
  function label(){count.textContent="Page "+cur+" of "+N;prev.disabled=cur<=1;next.disabled=cur>=N;history.replaceState(null,"",cur>1?"#p"+cur:location.pathname+location.search)}
  function top(){var t=book.getBoundingClientRect().top;if(t<0)window.scrollTo({top:window.scrollY+t-12,behavior:calm?"auto":"smooth"})}
  function show(n){pages.forEach(function(p){p.className="page"});P(n).className="page on";cur=n;label()}
  function shade(p,from,to,ms){var s=d.createElement("div");s.className="shade";p.appendChild(s);var a=s.animate?s.animate([{opacity:from},{opacity:to}],{duration:ms,easing:"ease-in-out"}):null;var done=function(){s.remove()};if(a)a.onfinish=done;else done()}
  function go(n){
    n=Math.max(1,Math.min(N,n));if(n===cur||busy)return;
    var a=P(cur),b=P(n),fwd=n>cur,ms=calm||!a.animate?0:700;
    if(!ms){show(n);top();return}
    busy=true;
    var turner=fwd?a:b,rest=fwd?b:a;
    rest.className="page under";turner.className="page flip";
    shade(rest,fwd?1:0,fwd?0:1,ms);
    var k=[{transform:"rotateY(0deg)"},{transform:"rotateY(-180deg)"}];
    var anim=turner.animate(fwd?k:k.slice().reverse(),{duration:ms,easing:"cubic-bezier(.45,.05,.3,1)"});
    anim.onfinish=function(){busy=false;show(n);top()};
  }
  d.addEventListener("click",function(e){var t=e.target.closest&&e.target.closest("[data-go]");if(t){e.preventDefault();go(+t.getAttribute("data-go"))}});
  prev.onclick=function(){go(cur-1)};next.onclick=function(){go(cur+1)};
  d.addEventListener("keydown",function(e){if(e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==="ArrowRight"||e.key==="PageDown")go(cur+1);else if(e.key==="ArrowLeft"||e.key==="PageUp")go(cur-1)});
  var sx=0,sy=0,st=0;
  book.addEventListener("touchstart",function(e){var t=e.touches[0];sx=t.clientX;sy=t.clientY;st=Date.now()},{passive:true});
  book.addEventListener("touchend",function(e){var t=e.changedTouches[0],dx=t.clientX-sx,dy=t.clientY-sy;if(Math.abs(dx)>50&&Math.abs(dx)>1.5*Math.abs(dy)&&Date.now()-st<900)go(dx<0?cur+1:cur-1)},{passive:true});
  var m=/^#p(\\d+)$/.exec(location.hash);show(m?Math.max(1,Math.min(N,+m[1])):1);
})();
</script>
</body></html>`;
}

/** GET /daily or /daily/<date>: only posted issues are public. */
export async function handleDailyPage(kv: KV, path: string, app = false): Promise<Response> {
  const m = path.match(/^\/daily(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/);
  const index = await readIndex(kv);
  let date = m?.[1] ?? null;
  let r: IssueRecord | null = null;
  if (date) r = isRealDate(date) ? await readIssue(kv, date) : null;
  else {
    for (const d of index.slice(0, 5)) {
      const x = await readIssue(kv, d);
      if (x?.status === "posted") { r = x; date = d; break; }
    }
  }
  if (!r || r.status !== "posted") {
    return new Response("<!DOCTYPE html><meta charset=utf-8><title>The Daily Monke</title><p style=\"font:17px Georgia,serif;max-width:600px;margin:60px auto;padding:0 18px\">No paper here yet. The Daily Monke is printed every morning in the OnlyMonkes Main Chat. <a href=\"/get\">Get the app</a>.</p>", {
      status: date ? 404 : 200,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  return new Response(renderDailyPage(r, index, { app }), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff" },
  });
}
