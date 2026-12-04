/**
 * Admin video studio (2026-12-04): the owner queues a Remotion video from the phone, the owner's PC
 * renders it (~/OnlyMonkes-video/poller.mjs) and the MP4 lands on media.onlymonkes.app.
 * Worker: worker-actions/src/videoJobs.ts (owner wallet only).
 */
import { isFeedError, tradingBearer } from "@/lib/trading/feed";

const BASE = "https://onlymonkes.app";

export type VideoTemplate = "trades" | "announce";
export type VideoAccent = "gold" | "blue" | "green" | "purple" | "pink";
export type AnnounceProps = {
  title: string; subtitle?: string; points: { head: string; sub?: string }[]; cta?: string; monke?: number; accent?: VideoAccent;
};
export type VideoJob = {
  id: string; template: VideoTemplate; props: Partial<AnnounceProps>; status: "queued" | "rendering" | "done" | "failed";
  createdAt: number; startedAt?: number; doneAt?: number; url?: string; bytes?: number; error?: string;
};
export const ACCENTS: VideoAccent[] = ["gold", "blue", "green", "purple", "pink"];
export const ACCENT_COLOR: Record<VideoAccent, string> = { gold: "#FFD700", blue: "#6CB4EE", green: "#22C55E", purple: "#A78BFA", pink: "#F472B6" };
/** Same caps as the worker, so the form never sends text it would cut. */
export const LIMITS = { title: 28, subtitle: 60, head: 18, sub: 60, cta: 28, points: 4 };

type Result<T> = T | { error: string };

async function call<T>(path: string, init: RequestInit = {}, canPrompt = false): Promise<Result<T>> {
  const token = await tradingBearer(canPrompt);
  if (isFeedError(token)) return { error: token.error };
  try {
    const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { error: body.error || `HTTP ${res.status}` };
    return body;
  } catch {
    return { error: "No connection. Try again." };
  }
}

export const listVideoJobs = () => call<{ jobs: VideoJob[] }>("/api/video/jobs");
export const createVideoJob = (template: VideoTemplate, props: AnnounceProps | Record<string, never>) =>
  call<{ job: VideoJob }>("/api/video/jobs", { method: "POST", body: JSON.stringify({ template, props }) }, true);
export const deleteVideoJob = (id: string) => call<{ ok: true }>("/api/video/jobs/delete", { method: "POST", body: JSON.stringify({ id }) });

/** Pure: form fields → request props (empty rows and blanks dropped, text capped). */
export function buildAnnounceProps(f: { title: string; subtitle: string; points: { head: string; sub: string }[]; cta: string; monke: string; accent: VideoAccent }): AnnounceProps | { error: string } {
  const t = (s: string, n: number) => s.replace(/\s+/g, " ").trim().slice(0, n);
  const title = t(f.title, LIMITS.title);
  if (!title) return { error: "Add a title." };
  const points = f.points
    .map((p) => ({ head: t(p.head, LIMITS.head), sub: t(p.sub, LIMITS.sub) }))
    .filter((p) => p.head)
    .slice(0, LIMITS.points)
    .map((p) => (p.sub ? p : { head: p.head }));
  if (!points.length) return { error: "Add at least one point." };
  const out: AnnounceProps = { title, points, accent: f.accent };
  const subtitle = t(f.subtitle, LIMITS.subtitle), cta = t(f.cta, LIMITS.cta);
  if (subtitle) out.subtitle = subtitle;
  if (cta) out.cta = cta;
  const n = Number(f.monke);
  if (f.monke.trim() && Number.isInteger(n) && n >= 1 && n <= 10014) out.monke = n;
  return out;
}

/** Roughly how long a render takes on the PC, for the "rendering" line. */
export const RENDER_ESTIMATE_S = 90;
