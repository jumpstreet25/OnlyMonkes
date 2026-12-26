/**
 * onlymonkes.app front door (owner, 2026-10-22: the web app lives on the apex).
 * The web app's static build is served for every path except the public-site
 * paths the actions worker answers (worker-actions/src/site.ts isSitePath —
 * keep this list in step): those go to onlymonkes-actions over the ACTIONS
 * service binding, request unchanged (host stays onlymonkes.app).
 */
interface Env {
  ASSETS: { fetch: (req: Request) => Promise<Response> };
  ACTIONS: { fetch: (req: Request) => Promise<Response> };
  LEDGER: { fetch: (req: Request) => Promise<Response> };
  LIVEKIT_TOKEN: { fetch: (req: Request) => Promise<Response> };
  CONFIG: { get: (key: string) => Promise<{ body: ReadableStream; httpEtag: string } | null> };
  /** Tester key behind onlymonkes.app/play (secret; unset = the page asks for a key). */
  PLAY_KEY?: string;
}

/**
 * onlymonkes.app/play (2026-12-06): short tester invite link for posts. Sends the visitor to the
 * invite screen with the current key in the # part (never in a server log). The key lives in the
 * PLAY_KEY secret so it can be swapped or switched off without a deploy.
 */
/** Current MonkeCaves test APK (scripts/apk/upload-apk.sh test, 30-day link). */
const CAVE_TESTER_APK = "/download/t/51e30aa468a4df419b09b63d2b94366e/MonkeCaves-0.4.1-test.apk";

export function playRedirect(origin: string, key: string | undefined): Response {
  const k = (key ?? "").trim().toUpperCase();
  const to = /^[A-Z0-9-]{4,40}$/.test(k) ? `${origin}/viewer/tester#k=${k}` : `${origin}/viewer/tester`;
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

// /svc/* — services the web app would otherwise call on other hosts, answered
// here so the site only needs onlymonkes.app (company filters often block
// *.workers.dev and raw.githubusercontent.com). Workers on our account are
// reached over service bindings (a fetch to another *.workers.dev of the same
// account is refused); GitHub files are fetched and briefly cached.
// config/ files and two shared images, from R2 bucket onlymonkes-config (OnlyMonkes master
// scripts/config/publish-config.sh). Phones, the bot and the actions worker read them here since
// 2026-11-28, when the GitHub account was hidden and every raw.githubusercontent.com URL gave 404;
// GitHub is only the fallback for a file not published yet.
const CONFIG_PATH = /^[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)?\.(json|png)$/;
const ASSET_FILES = new Set(["icon.png", "watermark.png"]);
const typeOf = (f: string) => (f.endsWith(".png") ? "image/png" : "application/json; charset=utf-8");

async function fromConfigBucket(key: string, env: Env): Promise<Response> {
  const obj = await env.CONFIG.get(key).catch(() => null);
  const headers = { "Content-Type": typeOf(key), "Cache-Control": "public, max-age=60", "Access-Control-Allow-Origin": "*" };
  if (obj) return new Response(obj.body, { headers: { ...headers, ETag: obj.httpEtag } });
  const res = await fetch(`https://raw.githubusercontent.com/jumpstreet25/OnlyMonkes/master/${key}`, { cf: { cacheTtl: 60, cacheEverything: true } } as RequestInit);
  return new Response(res.ok ? res.body : "Not found", { status: res.ok ? 200 : 404, headers });
}

async function serviceRoute(path: string, request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  if (path.startsWith("/svc/ledger/")) {
    const target = `https://monkeledger.jumpstreet25.workers.dev${path.slice("/svc/ledger".length)}${url.search}`;
    return env.LEDGER.fetch(new Request(target, request));
  }
  if (path === "/svc/livekit-token") {
    return env.LIVEKIT_TOKEN.fetch(new Request("https://onlymonkes-livekit-token.jumpstreet25.workers.dev/", request));
  }
  if (path.startsWith("/svc/config/")) {
    const file = path.slice("/svc/config/".length);
    if (!CONFIG_PATH.test(file) || file.includes("..") || request.method !== "GET") return new Response("Not found", { status: 404 });
    return fromConfigBucket(`config/${file}`, env);
  }
  if (path.startsWith("/svc/asset/")) {
    const file = path.slice("/svc/asset/".length);
    if (!ASSET_FILES.has(file) || request.method !== "GET") return new Response("Not found", { status: 404 });
    return fromConfigBucket(`assets/${file}`, env);
  }
  return null;
}

// Report-only first (2026-10-31): violations go to /svc/csp-report and the
// Workers logs; enforce once those are clean. No inline scripts in the export;
// Expo web injects inline styles; XMTP + Skia need WebAssembly.
const APP_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "report-uri /svc/csp-report",
].join("; ");

async function cspReport(request: Request): Promise<Response> {
  if (request.method !== "POST") return new Response("Not found", { status: 404 });
  try {
    const body = (await request.text()).slice(0, 8192);
    const r = (JSON.parse(body)["csp-report"] ?? {}) as Record<string, string>;
    const host = (u?: string) => { try { return u ? new URL(u).host || u : ""; } catch { return (u ?? "").slice(0, 40); } };
    console.log(`[csp] ${r["effective-directive"] ?? r["violated-directive"] ?? "?"} blocked=${host(r["blocked-uri"])} page=${host(r["document-uri"])}${new URL(r["document-uri"] ?? "https://x/").pathname}`);
  } catch { /* malformed report */ }
  return new Response(null, { status: 204 });
}

function isSitePath(path: string): boolean {
  return (
    path === "/welcome" || path === "/get" || path === "/live" || path === "/founders" || path === "/founders/" || path === "/bot" || path === "/health" || path === "/actions.json" || path === "/claim" || path === "/escrow" ||
    path === "/robots.txt" || path === "/sitemap.xml" ||
    path === "/referrals" || path === "/referrals/" || /^\/r\/[^/]+(\/card\.png)?\/?$/.test(path) ||
    /^\/daily(\/\d{4}-\d{2}-\d{2})?\/?$/.test(path) ||
    /^\/(legal|terms|privacy|copyright)(\/|\.html)?$/.test(path) ||
    /^\/monkecaves\/(terms|privacy|refunds)\/?$/.test(path) ||
    /^\/(open|monke|api|frames|download|site|\.well-known)\//.test(path) ||
    /^\/helius-(webhook|events)$/.test(path)
  );
}

// public/_headers isn't applied once this worker runs first, so the app's
// responses get the same security headers here. The 3D viewer may be framed
// by our own pages only.
/** A file in the per-deploy build folder (_expo/static/js/<sha>-<timestamp>/); the old shared `web` folder is not. */
export function isBuildFolderAsset(path: string): boolean {
  return /^\/_expo\/static\/js\/[0-9a-f]{6,}-\d{9,}\/[\w.-]+\.js$/.test(path);
}

function withSecurityHeaders(res: Response, path: string): Response {
  const out = new Response(res.body, res);
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  out.headers.set("Permissions-Policy", "camera=(self), microphone=(self), geolocation=(self), payment=()");
  // App code is re-checked on every visit (ETag → 304, cheap). It was cached
  // immutable for a year, but the export's entry-<hash>.js keeps its name
  // across builds while its contents (the chunk names it loads) change: a
  // returning browser ran last build's entry against this build's chunks →
  // "Requiring unknown module" and a black page (three times, 2026-10-29).
  // Images/fonts under /assets/ and canvaskit-<version>.wasm really are
  // versioned by name and stay immutable; the legacy canvaskit.wasm keeps an hour.
  // /viewer/build/ holds the bundled games, named by content hash (build-games.mjs).
  // Since 2026-12-05 deploy-site.sh moves the JS into a folder named <sha>-<timestamp> per deploy,
  // so a URL there is never reused and holds the same bytes forever: immutable. A folder that
  // answered with the index.html fallback (a chunk that no longer exists) is never cached long.
  if (isBuildFolderAsset(path) && !(out.headers.get("Content-Type") ?? "").includes("text/html")) {
    out.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (path.startsWith("/_expo/static/")) {
    out.headers.set("Cache-Control", "no-cache");
  } else if (path.startsWith("/assets/") || path.startsWith("/viewer/build/") || /^\/canvaskit-[0-9][\w.-]*\.wasm$/.test(path)) {
    out.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (path === "/canvaskit.wasm") {
    out.headers.set("Cache-Control", "public, max-age=3600");
  }
  if (path.startsWith("/viewer/")) {
    out.headers.delete("X-Frame-Options");
    out.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
  } else {
    out.headers.set("X-Frame-Options", "DENY");
    out.headers.set("Content-Security-Policy-Report-Only", APP_CSP);
  }
  return out;
}

// Every subdomain we serve is HTTPS behind Cloudflare; includeSubDomains/preload can follow later.
/**
 * XMTP SDK 8's client wasm is ~39 MiB, over Cloudflare's 25 MiB asset limit, so the site
 * ships only the brotli copy (scripts/web/build-xmtp.mjs) and serves it here under the
 * plain name with Content-Encoding: br. encodeBody "manual" passes the bytes through as
 * they are (the runtime would otherwise compress them again). Every browser the web app
 * supports accepts br over https.
 */
async function xmtpClientWasm(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  url.pathname = "/xmtp/worker/xmtp_sdk.wasm.br";
  const asset = await env.ASSETS.fetch(new Request(url.toString(), { method: "GET", headers: { "Accept-Encoding": "identity" } }));
  if (!asset.ok) return withHsts(new Response("not found", { status: 404 }));
  return new Response(request.method === "HEAD" ? null : asset.body, {
    status: 200,
    headers: {
      "Content-Type": "application/wasm",
      "Content-Encoding": "br",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Strict-Transport-Security": "max-age=15552000",
      "Vary": "Accept-Encoding",
    },
    encodeBody: "manual",
  } as ResponseInit);
}

/**
 * A tab still running an older build asks for that build's route chunks (dms-…, trading-…) from
 * its own _expo/static/js/<build>/ folder, which the next deploy removed (owner 2026-12-05:
 * "Loading module …/dms-….js failed" after #348 went live). The assets fallback answered with
 * index.html, so the screen just failed. Answer with a script: a build with lib/staleBuild shows
 * "New version, tap to reload"; an older one is reloaded, at most once a minute so a real gap can't loop.
 */
export const STALE_CHUNK_JS =
  'try{if(typeof window!=="undefined"&&window.__omStaleAware){window.__omStale=1;window.dispatchEvent(new Event("om-stale-build"))}else{var k="om-stale-reload",t=+(sessionStorage.getItem(k)||0);if(Date.now()-t>60000){sessionStorage.setItem(k,String(Date.now()));location.reload()}}}catch(e){}';

export function isBuildChunk(path: string): boolean {
  return /^\/_expo\/static\/js\/[\w-]+\/[\w.-]+\.js$/.test(path);
}

function withHsts(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set("Strict-Transport-Security", "max-age=15552000");
  return out;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url), path = url.pathname;
    // Banana Rockets was replaced by Monke RC (2026-11-11); links already shared still work.
    if (/^\/viewer\/rockets?(\.html)?\/?$/.test(path)) return withHsts(Response.redirect(`${url.origin}/viewer/racer${url.search}`, 301));
    if (path === "/play" || path === "/play/") return withHsts(playRedirect(url.origin, env.PLAY_KEY));
    // MonkeCaves tester APK (2026-12-22): short link to the current test build. Test links expire after 30 days: repoint on each upload.
    if (/^\/cavetester\/?$/i.test(path)) return withHsts(new Response(null, { status: 302, headers: { Location: `${url.origin}${CAVE_TESTER_APK}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } }));
    // Monke KO (2026-12-12): short link to the game page (?n= and other flags pass through).
    if (/^\/ko\/?$/i.test(path)) return withHsts(Response.redirect(`${url.origin}/viewer/box${url.search}`, 302));
    // StuntMonke (2026-12-16, designed by Ashman): short link to the game page (?n= passes through).
    if (/^\/stunt\/?$/i.test(path)) return withHsts(Response.redirect(`${url.origin}/viewer/stunt${url.search}`, 302));
    // MonkeKart with the modelled cartoon monkes (free demo track, no board): ?n=<monke> picks the driver.
    if (/^\/kart-test\/?$/i.test(path)) {
      const q = new URLSearchParams(url.search); q.set("mode", "demo"); q.set("toon", "1");
      return withHsts(Response.redirect(`${url.origin}/viewer/racer?${q}`, 302));
    }
    if (path === "/svc/csp-report") return cspReport(request);
    if (path === "/xmtp/worker/xmtp_sdk.wasm") return xmtpClientWasm(request, env);
    if (path.startsWith("/svc/")) {
      const res = await serviceRoute(path, request, env);
      if (res) return withHsts(res);
    }
    if (isSitePath(path)) {
      const res = withHsts(await env.ACTIONS.fetch(request));
      if (!path.startsWith("/api/") && !res.headers.has("X-Frame-Options")) res.headers.set("X-Frame-Options", "DENY");
      return res;
    }
    const asset = await env.ASSETS.fetch(request);
    if (isBuildChunk(path) && (asset.headers.get("Content-Type") ?? "").includes("text/html")) {
      return withHsts(new Response(STALE_CHUNK_JS, {
        status: 200,
        headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
      }));
    }
    return withHsts(withSecurityHeaders(asset, path));
  },
};
