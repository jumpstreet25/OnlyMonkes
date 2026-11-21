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
 *   GET /api/manifest   headers expo-platform, expo-runtime-version, expo-channel-name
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

const MANIFEST_EDGE_TTL_S = 60;
const ASSET_RE = /^\/assets\/([0-9a-f]{64})$/;

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("method not allowed", { status: 405 });
    if (url.pathname === "/health") return new Response("ok");
    if (url.pathname === "/api/manifest") return manifest(request, env, ctx);
    const asset = ASSET_RE.exec(url.pathname);
    if (asset) return assetResponse(request, env, ctx, asset[1]);
    return new Response("not found", { status: 404 });
  },
};

async function manifest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const req = parseManifestRequest(request.headers);
  if ("error" in req) return new Response(req.error, { status: 400 });

  const stored = await cachedJson<StoredManifest>(
    `https://updates.internal/m/${req.runtime}/${req.channel}`,
    `manifests/${req.runtime}/${req.channel}/latest.json`,
    env, ctx,
  );
  const base = { "expo-protocol-version": "1", "expo-sfv-version": "0", "cache-control": "private, max-age=0" };
  // Nothing published for this runtime/channel yet: the phone keeps its built-in bundle.
  if (!stored) return new Response(null, { status: 204, headers: base });

  const { body, contentType } = manifestResponseParts(stored);
  return new Response(body, { status: 200, headers: { ...base, "content-type": contentType } });
}

async function cachedJson<T>(cacheKey: string, r2Key: string, env: Env, ctx: ExecutionContext): Promise<T | null> {
  const cache = caches.default;
  const hit = await cache.match(cacheKey);
  if (hit) return hit.status === 200 ? (await hit.json()) as T : null;
  const obj = await env.UPDATES.get(r2Key);
  const text = obj ? await obj.text() : null;
  let value: T | null = null;
  try { value = text ? (JSON.parse(text) as T) : null; } catch { value = null; }
  ctx.waitUntil(cache.put(cacheKey, new Response(value ? JSON.stringify(value) : "null", {
    status: value ? 200 : 404,
    headers: { "cache-control": `public, max-age=${MANIFEST_EDGE_TTL_S}` },
  })));
  return value;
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
