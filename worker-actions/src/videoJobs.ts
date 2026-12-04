/**
 * Admin video studio (2026-12-04, owner: "I want videos made inside the app, just for me").
 *
 * Remotion can't run on a phone, so the app only queues a request; the owner's PC
 * (~/OnlyMonkes-video/poller.mjs) renders it and uploads the MP4 here. Owner only: the caller's
 * trading session / web holder token must belong to ADMIN_WALLET_PUBKEY.
 *
 *   GET  /api/video/jobs                admin   → { jobs, templates }
 *   POST /api/video/jobs                admin   { template, props }  → { job }
 *   POST /api/video/jobs/delete         admin   { id }               → { ok }
 *   GET  /api/video/render/next         Bearer VIDEO_RENDER_SECRET   → { job } | 204
 *   PUT  /api/video/render/<id>         Bearer VIDEO_RENDER_SECRET   body video/mp4 → { url }
 *   POST /api/video/render/<id>/fail    Bearer VIDEO_RENDER_SECRET   { error }
 *
 * Finished files go to the MEDIA bucket under video/<id>-<random>.mp4 (media.onlymonkes.app,
 * unguessable like the test APK links). Only the newest MAX_JOBS jobs are kept; older files are deleted.
 */
import { bearerOk } from "./botAuth";
import { tradingClaimsFromToken } from "./webAuth";

export const isVideoPath = (p: string) => p.startsWith("/api/video/");

type Bucket = {
  put(key: string, value: ArrayBuffer | ReadableStream, opts?: { httpMetadata?: { contentType?: string; cacheControl?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
};
export type VideoEnv = {
  COMMUNITY_DATA: KVNamespace;
  MEDIA?: Bucket;
  ADMIN_WALLET_PUBKEY?: string;
  VIDEO_RENDER_SECRET?: string;
  XMTP_JWT_PRIVATE_KEY?: string;
};

const KEY = "video:jobs:v1";
const MAX_JOBS = 30;
const MAX_QUEUED = 3;
const MAX_PER_DAY = 20;
const STALE_RENDER_MS = 25 * 60_000;
const MAX_BYTES = 95 * 1024 * 1024;
const MEDIA_BASE = "https://media.onlymonkes.app";

export const TEMPLATES = ["trades", "announce"] as const;
export type Template = (typeof TEMPLATES)[number];
export const ACCENTS = ["gold", "blue", "green", "purple", "pink"] as const;
export type AnnounceProps = {
  title: string; subtitle?: string; points: { head: string; sub?: string }[]; cta?: string; monke?: number; accent?: (typeof ACCENTS)[number];
};
export type JobStatus = "queued" | "rendering" | "done" | "failed";
export type Job = {
  id: string; template: Template; props: AnnounceProps | Record<string, never>; status: JobStatus;
  createdAt: number; startedAt?: number; doneAt?: number; url?: string; key?: string; bytes?: number; error?: string;
};

/** Printable text only, trimmed and capped. Remotion draws it as plain text (no HTML). */
const text = (v: unknown, max: number): string | undefined => {
  if (typeof v !== "string") return undefined;
  const s = v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
  return s || undefined;
};

/** Pure: validated props for a template, or an error. */
export function parseVideoRequest(body: unknown): { template: Template; props: Job["props"] } | { error: string } {
  const b = (body && typeof body === "object" ? body : {}) as { template?: unknown; props?: unknown };
  if (!TEMPLATES.includes(b.template as Template)) return { error: "unknown template" };
  if (b.template === "trades") return { template: "trades", props: {} };
  const p = (b.props && typeof b.props === "object" ? b.props : {}) as Record<string, unknown>;
  const title = text(p.title, 28);
  if (!title) return { error: "title is required" };
  const points = (Array.isArray(p.points) ? p.points : [])
    .slice(0, 4)
    .map((x) => (x && typeof x === "object" ? { head: text((x as any).head, 18), sub: text((x as any).sub, 60) } : null))
    .filter((x): x is { head: string; sub: string | undefined } => !!x?.head)
    .map((x) => (x.sub ? x : { head: x.head }));
  if (!points.length) return { error: "add at least one point" };
  const n = Number(p.monke);
  const props: AnnounceProps = { title, points };
  const subtitle = text(p.subtitle, 60), cta = text(p.cta, 28);
  if (subtitle) props.subtitle = subtitle;
  if (cta) props.cta = cta;
  if (Number.isInteger(n) && n >= 1 && n <= 10014) props.monke = n;
  if (ACCENTS.includes(p.accent as any)) props.accent = p.accent as AnnounceProps["accent"];
  return { template: "announce", props };
}

/** Pure: the oldest queued job (or a render that went quiet past STALE_RENDER_MS). */
export function nextJob(jobs: Job[], now: number): Job | undefined {
  return jobs
    .filter((j) => j.status === "queued" || (j.status === "rendering" && now - (j.startedAt ?? 0) > STALE_RENDER_MS))
    .sort((a, b) => a.createdAt - b.createdAt)[0];
}

const randomId = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((x) => x.toString(16).padStart(2, "0")).join("");

async function load(env: VideoEnv): Promise<Job[]> {
  const raw = await env.COMMUNITY_DATA.get(KEY).catch(() => null);
  try { const j = raw ? JSON.parse(raw) : []; return Array.isArray(j) ? j : []; } catch { return []; }
}

async function save(env: VideoEnv, jobs: Job[]): Promise<void> {
  jobs.sort((a, b) => b.createdAt - a.createdAt);
  const drop = jobs.splice(MAX_JOBS);
  await env.COMMUNITY_DATA.put(KEY, JSON.stringify(jobs));
  if (env.MEDIA) for (const j of drop) if (j.key) await env.MEDIA.delete(j.key).catch(() => {});
}

export async function handleVideo(path: string, request: Request, env: VideoEnv, cors: Record<string, string>): Promise<Response> {
  const json = (d: unknown, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
  const now = Date.now();

  // ── Renderer (owner's PC) ──
  if (path.startsWith("/api/video/render/")) {
    if (!env.VIDEO_RENDER_SECRET || !bearerOk(request.headers.get("Authorization"), env.VIDEO_RENDER_SECRET)) return json({ error: "unauthorized" }, 401);
    const jobs = await load(env);
    if (path === "/api/video/render/next" && request.method === "GET") {
      const j = nextJob(jobs, now);
      if (!j) return new Response(null, { status: 204, headers: cors });
      j.status = "rendering"; j.startedAt = now; delete j.error;
      await save(env, jobs);
      return json({ job: j });
    }
    const m = path.match(/^\/api\/video\/render\/([a-f0-9]{16})(\/fail)?$/);
    const j = m ? jobs.find((x) => x.id === m[1]) : undefined;
    if (!m || !j) return json({ error: "no such job" }, 404);
    if (m[2] && request.method === "POST") {
      const b = (await request.json().catch(() => ({}))) as { error?: unknown };
      j.status = "failed"; j.doneAt = now; j.error = text(b.error, 300) ?? "render failed";
      await save(env, jobs);
      return json({ ok: true });
    }
    if (!m[2] && request.method === "PUT") {
      if (!env.MEDIA) return json({ error: "media bucket missing" }, 503);
      if (j.status !== "rendering") return json({ error: "job is not rendering" }, 409);
      const len = Number(request.headers.get("Content-Length") ?? 0);
      if (!(len > 0) || len > MAX_BYTES) return json({ error: "size" }, 413);
      if (!/^video\/mp4/.test(request.headers.get("Content-Type") ?? "")) return json({ error: "mp4 only" }, 415);
      const buf = await request.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) return json({ error: "size" }, 413);
      const key = `video/${j.id}-${randomId(12)}.mp4`;
      await env.MEDIA.put(key, buf, { httpMetadata: { contentType: "video/mp4", cacheControl: "public, max-age=31536000, immutable" } });
      Object.assign(j, { status: "done", doneAt: now, key, url: `${MEDIA_BASE}/${key}`, bytes: buf.byteLength });
      await save(env, jobs);
      return json({ url: j.url });
    }
    return json({ error: "method" }, 405);
  }

  // ── Admin (the app) ──
  const auth = request.headers.get("Authorization") ?? "";
  const claims = await tradingClaimsFromToken(env as any, auth.startsWith("Bearer ") ? auth.slice(7).trim() : "");
  if (!claims) return json({ error: "sign in again", reason: "auth" }, 401);
  if (!env.ADMIN_WALLET_PUBKEY || claims.wallet !== env.ADMIN_WALLET_PUBKEY) return json({ error: "admin only", reason: "not_admin" }, 403);

  if (path === "/api/video/jobs" && request.method === "GET") {
    const jobs = (await load(env)).sort((a, b) => b.createdAt - a.createdAt).map(({ key: _k, ...j }) => j);
    return json({ jobs, templates: TEMPLATES });
  }
  if (path === "/api/video/jobs" && request.method === "POST") {
    const r = parseVideoRequest(await request.json().catch(() => null));
    if ("error" in r) return json({ error: r.error }, 400);
    const jobs = await load(env);
    if (jobs.filter((j) => j.status === "queued" || j.status === "rendering").length >= MAX_QUEUED) return json({ error: "3 videos are already waiting" }, 429);
    if (jobs.filter((j) => now - j.createdAt < 86_400_000).length >= MAX_PER_DAY) return json({ error: "daily limit reached" }, 429);
    const job: Job = { id: randomId(8), template: r.template, props: r.props, status: "queued", createdAt: now };
    jobs.push(job);
    await save(env, jobs);
    return json({ job });
  }
  if (path === "/api/video/jobs/delete" && request.method === "POST") {
    const { id } = ((await request.json().catch(() => ({}))) ?? {}) as { id?: unknown };
    const jobs = await load(env);
    const i = jobs.findIndex((j) => j.id === id);
    if (i < 0) return json({ error: "no such job" }, 404);
    const [j] = jobs.splice(i, 1);
    if (j.key && env.MEDIA) await env.MEDIA.delete(j.key).catch(() => {});
    await save(env, jobs);
    return json({ ok: true });
  }
  return json({ error: "not found" }, 404);
}
