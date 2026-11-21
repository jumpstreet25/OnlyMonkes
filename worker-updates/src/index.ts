/**
 * onlymonkes-updates — our own expo-updates server for the 3.1+ app (2026-11-21).
 *
 * Why: the 3.1 binary has an update-signing certificate built in and installs only
 * updates signed with our private key. Expo's hosted signed updates need a paid plan,
 * so updates are served from here instead. A stolen Expo login (or a stolen Cloudflare
 * login) can't push code to phones: the manifest and its signature are made on the
 * publisher's PC by scripts/ota-publish-signed.mjs (native-3.1) — the private key never
 * reaches Cloudflare or Expo. This worker only serves what is in R2, byte for byte.
 *
 * Protocol: expo-updates v1 (multipart/mixed with a signed "manifest" part).
 *   GET /api/manifest   (never cached) headers expo-platform, expo-runtime-version, expo-channel-name
 *   GET /assets/<sha256 hex>   immutable, content-addressed
 * R2 (bucket onlymonkes-updates):
 *   manifests/<runtime>/<channel>/latest.json = { body, signature }  (publish writes it last)
 *   assets/<sha256 hex>
 * 3.0 (runtime 3.4) keeps using Expo; nothing here can reach it (its URL is u.expo.dev).
 */
import { manifestResponseParts, parseManifestRequest, type StoredManifest } from "./manifest";

export interface Env {
  UPDATES: R2Bucket;
}

const ASSET_RE = /^\/assets\/([0-9a-f]{64})$/;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname === "/api/manifest") return manifest(request, env);
    const asset = ASSET_RE.exec(url.pathname);
    if (asset) return assetResponse(request, env, ctx, asset[1]);
    return new Response("not found", { status: 404 });
  },
};

async function manifest(request: Request, env: Env): Promise<Response> {
  const req = parseManifestRequest(request.headers);
  if ("error" in req) return new Response(req.error, { status: 400 });

  // Read R2 on every check, no edge cache: a cached "nothing published" outlived its 60s
  // max-age on the first device test (2026-11-21) and hid a fresh update for minutes.
  // One R2 read per app launch stays far inside the free tier.
  const stored = await readJson<StoredManifest>(env, `manifests/${req.runtime}/${req.channel}/latest.json`);
  const base = { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0" };
  // Nothing published for this runtime/channel yet: the phone keeps its built-in bundle.
  if (!stored) return new Response(null, { status: 204, headers: base });

  const { body, contentType } = manifestResponseParts(stored);
  return new Response(body, { status: 200, headers: { ...base, "content-type": contentType } });
}

async function readJson<T>(env: Env, key: string): Promise<T | null> {
  const obj = await env.UPDATES.get(key);
  if (!obj) return null;
  try { return JSON.parse(await obj.text()) as T; } catch { return null; }
}

async function assetResponse(request: Request, env: Env, ctx: ExecutionContext, hash: string): Promise<Response> {
  const cache = caches.default;
  const cacheKey = new Request(`https://updates.internal/a/${hash}`);
  const hit = await cache.match(cacheKey);
  if (hit) return hit;
  const obj = await env.UPDATES.get(`assets/${hash}`);
  if (!obj) return new Response("not found", { status: 404 });
  const res = new Response(request.method === "HEAD" ? null : obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
      "content-length": String(obj.size),
      "cache-control": "public, max-age=31536000, immutable",
      etag: obj.httpEtag,
    },
  });
  if (request.method === "GET") ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}
