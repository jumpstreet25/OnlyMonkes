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
  const r = await readIssue(kv, date);
  if (!r) return { status: 404, body: { ok: false, error: "no issue" } };
  if (!canMove(r.status, to)) return { status: 409, body: { ok: false, error: `cannot move ${r.status} → ${to}` } };
  const note = str(b.note);
  const next: IssueRecord = {
    ...r,
    status: to,
    note: note ? cleanPages(note)?.slice(0, 200) ?? null : r.note,
    postedAt: to === "posted" ? new Date(nowMs).toISOString() : r.postedAt,
    pages: to === "posted" ? cleanPages(b.pages) : r.pages,
  };
  if (to === "posted") {
    const finalText = cleanFinalText(b.finalText, r.edition === "weekend");
    const finalHeadline = str(b.finalHeadline);
    if (finalText) {
      next.chatText = finalText;
      next.edited = true;
      if (finalHeadline && finalHeadline.trim() && finalHeadline.length <= 90 && !textProblems("headline", finalHeadline).length) next.headline = finalHeadline;
    }
  }
  await writeIssue(kv, next);
  return { status: 200, body: { ok: true, status: to }, ...(to === "posted" ? { posted: next } : {}) };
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

/** Pure: the posted issue as a page. The chat text already passed the rules; it is escaped anyway. */
export function renderDailyPage(r: IssueRecord, older: string[]): string {
  const img = imageUrl(r);
  const lines = r.chatText.split("\n").filter((l) => l.trim() !== "{{NUMBERS}}");
  const body = lines.map((l) => (l.trim() ? `<p>${escHtml(l)}</p>` : "")).join("");
  const pages = r.pages ? r.pages.split("\n").map((l) => (l.trim() ? `<p>${escHtml(l)}</p>` : "<br>")).join("") : "";
  const title = `The Daily Monke · ${longDate(r.date)}`;
  const desc = r.headline;
  const back = older.filter((d) => d !== r.date).slice(0, 7).map((d) => `<a href="/daily/${d}">${escHtml(longDate(d))}</a>`).join("");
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
:root{color-scheme:light;--paper:#f1ead9;--ink:#24211c;--rule:#3b362e;--muted:#6b6355;--accent:#7a3cff}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:17px/1.6 Georgia,"Times New Roman",serif}
main{max-width:720px;margin:0 auto;padding:24px 18px 56px}
.mast{text-align:center;border-bottom:3px double var(--rule);padding-bottom:10px;margin-bottom:18px}
.mast a{color:inherit;text-decoration:none;font:700 clamp(30px,7vw,46px)/1.05 Georgia,serif;letter-spacing:.02em}
.mast small{display:block;color:var(--muted);font-size:14px;margin-top:6px}
img.front{width:100%;height:auto;border:1px solid var(--rule);display:block}
article p{margin:.35em 0}h2{font-size:15px;letter-spacing:.08em;text-transform:uppercase;border-top:1px solid var(--rule);padding-top:12px;margin:26px 0 6px}
.cta{display:flex;flex-wrap:wrap;gap:10px;margin:28px 0}.cta a{flex:1 1 200px;text-align:center;padding:12px 14px;border:2px solid var(--ink);color:var(--ink);text-decoration:none;font-weight:700}
.cta a.go{background:var(--ink);color:var(--paper)}.back a{display:inline-block;margin:0 14px 6px 0;color:var(--muted)}
footer{color:var(--muted);font-size:13px;border-top:1px solid var(--rule);padding-top:10px;margin-top:30px}
</style></head><body><main>
<header class="mast"><a href="/daily">THE DAILY MONKE</a><small>${escHtml(longDate(r.date))} · No. ${r.issueNo} · printed in the OnlyMonkes Main Chat</small></header>
${img ? `<img class="front" src="${escHtml(img)}" alt="${escHtml(r.imageAlt)}" width="${IMAGE_W}" height="${IMAGE_H}">` : ""}
<article>${body}</article>
${pages ? `<h2>Monke pages</h2><article>${pages}</article>` : ""}
<div class="cta"><a class="go" href="/open/chat">Read it live in the app</a><a href="/get">Get OnlyMonkes</a></div>
<p>Saga Monkes holders get the paper in Main Chat every morning, can play the puzzle by DMing the bot <b>/guess</b>, and can turn on a morning ping with <b>/paper push on</b>.</p>
${back ? `<h2>Earlier issues</h2><nav class="back">${back}</nav>` : ""}
<footer>Information only, not financial advice. ${r.edited ? "Collection and trading figures come from OnlyMonkes' own data; outside news was checked against public sources by a second AI editor before printing." : "Written by an AI editor from public sources; sources are named in each line."}</footer>
</main></body></html>`;
}

/** GET /daily or /daily/<date>: only posted issues are public. */
export async function handleDailyPage(kv: KV, path: string): Promise<Response> {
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
  return new Response(renderDailyPage(r, index), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff" },
  });
}
