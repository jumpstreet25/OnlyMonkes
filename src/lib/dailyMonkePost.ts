/**
 * The Daily Monke in Main Chat (2026-12-11). The bot posts ONE message: the front page, then
 * "📖 Read all 12 pages: onlymonkes.app/daily/<date>". From the bot (the caller checks the XMTP sender)
 * that message is drawn as a newspaper card that opens the 12-page reader (app/daily/[date].tsx).
 * Anyone else's text that looks like it stays a normal message.
 */

const LINK_RE = /\n📖 Read all (\d{1,2}) pages: onlymonkes\.app\/daily\/(\d{4}-\d{2}-\d{2})$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface PaperPost {
  date: string;
  pages: number;
  /** "Fri Dec 11" (or "SHORT EDITION · Wed, Dec 9"), from the masthead line. */
  dateLine: string;
  /** Front page lines, without the masthead and the disclaimer. */
  lines: string[];
}

export function isPaperDate(date: string): boolean {
  if (!DATE_RE.test(date)) return false;
  const d = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function parsePaperPost(content: string): PaperPost | null {
  if (typeof content !== "string" || !content.startsWith("📰 THE DAILY MONKE") || content.length > 2000) return null;
  const m = LINK_RE.exec(content);
  if (!m) return null;
  const pages = Number(m[1]);
  const date = m[2];
  if (!isPaperDate(date) || pages < 1 || pages > 40) return null;
  const [first, ...rest] = content.slice(0, m.index).split("\n");
  const dateLine = first.replace(/^📰 THE DAILY MONKE\s*·?\s*/, "").trim();
  const lines = rest.map((l) => l.trim()).filter((l) => l && l !== "Info only, not advice.");
  return { date, pages, dateLine, lines };
}

/** The reader's page: the in-app view (no "get the app" buttons). */
export function paperReaderUrl(date: string): string {
  return `https://onlymonkes.app/daily/${date}?app=1`;
}

/** Links the reader may open inside itself: the paper's own pages. Everything else goes to the browser. */
export function isPaperPageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname === "onlymonkes.app" && /^\/daily(\/\d{4}-\d{2}-\d{2})?\/?$/.test(u.pathname) && !u.username && !u.port;
  } catch {
    return false;
  }
}

export interface PaperCover { image: string | null; headline: string | null }

const unescape = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");

/** Pure: cover picture (our media host only) and headline from the paper page's meta tags. */
export function parseCover(html: string): PaperCover {
  const meta = (prop: string) => {
    const m = new RegExp(`<meta (?:property|name)="${prop}" content="([^"]{1,500})"`).exec(html);
    return m ? unescape(m[1]) : null;
  };
  const img = meta("og:image");
  let image: string | null = null;
  if (img) {
    try {
      const u = new URL(img);
      if (u.protocol === "https:" && u.hostname === "media.onlymonkes.app" && /^\/news\/[\w.-]+\.jpe?g$/i.test(u.pathname)) image = u.toString();
    } catch { /* no cover */ }
  }
  const headline = meta("og:description");
  return { image, headline: headline && headline.length <= 120 ? headline : null };
}

const _covers = new Map<string, Promise<PaperCover>>();

/** The cover for a date, fetched once per app run (a failed read is retried next run). */
export function fetchCover(date: string): Promise<PaperCover> {
  if (!isPaperDate(date)) return Promise.resolve({ image: null, headline: null });
  let p = _covers.get(date);
  if (!p) {
    p = (async () => {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 8_000);
      try {
        const r = await fetch(`https://onlymonkes.app/daily/${date}`, { signal: ctl.signal, headers: { Accept: "text/html" } });
        if (!r.ok) throw new Error(`http ${r.status}`);
        return parseCover((await r.text()).slice(0, 8_000));
      } finally {
        clearTimeout(t);
      }
    })();
    p.catch(() => _covers.delete(date));
    _covers.set(date, p);
  }
  return p;
}
