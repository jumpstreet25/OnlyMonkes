/**
 * StuntMonke push hook (2026-12-19, owner): Ashton's merges to the StuntMonke repo's `main` start the
 * `stunt-sync` workflow on OnlyMonkes at once, instead of waiting for GitHub's cron (it fired only a few
 * times a day). A GitHub webhook on his repo posts here; the signature is checked with STUNT_WEBHOOK_SECRET,
 * then the workflow is dispatched with STUNT_DISPATCH_TOKEN (fine-grained token, Actions: write on
 * OnlyMonkes only). Both secrets live only in this worker, never in his repo. The workflow keeps its own
 * gate and game checks, and its concurrency group queues overlapping runs, so this only changes WHEN it runs.
 *
 *   POST /api/stunt/hook   X-GitHub-Event: push | ping, X-Hub-Signature-256: sha256=<hmac of the body>
 */
import type { Env } from "./index";

const SOURCE_REPO = "jumpstreet25/StuntMonke";
const TARGET = "repos/jumpstreet25/OnlyMonkes/actions/workflows/stunt-sync.yml/dispatches";
const MAX_BODY = 512 * 1024;

export const isStuntHookPath = (path: string) => path === "/api/stunt/hook";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function signBody(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return "sha256=" + hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** true for a push to main of the StuntMonke repo; everything else is ignored. */
export function isMainPush(event: string | null, payload: unknown): boolean {
  if (event !== "push" || !payload || typeof payload !== "object") return false;
  const p = payload as { ref?: unknown; repository?: { full_name?: unknown }; deleted?: unknown };
  return p.ref === "refs/heads/main" && p.repository?.full_name === SOURCE_REPO && p.deleted !== true;
}

const reply = (status: number, text: string) => new Response(text, { status, headers: { "Content-Type": "text/plain" } });

export async function handleStuntHook(request: Request, env: Env, fetchFn: typeof fetch = fetch): Promise<Response> {
  if (request.method !== "POST") return reply(405, "POST only");
  const secret = env.STUNT_WEBHOOK_SECRET;
  if (!secret) return reply(503, "not configured");
  const body = await request.text();
  if (body.length > MAX_BODY) return reply(413, "too large");
  const sig = request.headers.get("X-Hub-Signature-256") ?? "";
  if (!sameString(sig, await signBody(secret, body))) return reply(401, "bad signature");
  const event = request.headers.get("X-GitHub-Event");
  if (event === "ping") return reply(200, "pong");
  let payload: unknown = null;
  try { payload = JSON.parse(body); } catch { return reply(400, "bad json"); }
  if (!isMainPush(event, payload)) return reply(200, "ignored");
  const token = env.STUNT_DISPATCH_TOKEN;
  if (!token) return reply(503, "dispatch token not set");
  const res = await fetchFn(`https://api.github.com/${TARGET}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "stunt-hook", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "master", inputs: { deploy: "true" } }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!res || res.status !== 204) {
    console.warn(`[stunt-hook] dispatch failed: ${res ? res.status : "no answer"}`);
    return reply(502, "dispatch failed");
  }
  console.log("[stunt-hook] stunt-sync dispatched");
  return reply(202, "dispatched");
}
