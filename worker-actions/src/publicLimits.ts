/**
 * Rate limits for public routes that spend Helius credits or KV quota with no
 * sign-in (audit 2026-11-04). Each route gets a per-IP budget and a global
 * ceiling. Ratelimit bindings count per Cloudflare location and are approximate:
 * the per-IP budget stops one client, the global ceiling bounds a flood that
 * rotates IPs. A missing binding (local dev) never blocks.
 */

type RateLimiter = { limit: (opts: { key: string }) => Promise<{ success: boolean }> };

export interface PublicLimitEnv {
  /** 30 per minute per key (wrangler.toml). */
  PUBLIC_IP_LIMITER?: RateLimiter;
  /** 300 per minute per key (wrangler.toml). */
  PUBLIC_GLOBAL_LIMITER?: RateLimiter;
}

const ROUTES: [RegExp, string][] = [
  [/^\/api\/verify$/, "verify"], // up to 8 DAS/RPC calls per unknown wallet
  [/^\/api\/treasury\/status$/, "treasury"],
  [/^\/monke\/[^/]+(\/image)?$/, "monke"], // getAsset (+ image decode)
  [/^\/claim$/, "claim"], // KV write per request
  [/^\/api\/device-integrity\/challenge$/, "dichallenge"], // KV write per request
  [/^\/api\/monkememe\/generate$/, "meme"],
  [/^\/api\/community\/events\/[^/]+\/rsvps$/, "rsvps"], // KV list
  [/^\/api\/referral\/leaderboard$/, "refboard"], // KV list + N gets
  [/^\/api\/stunt\/(guest|leaderboard)$/, "stuntboard"], // KV read/write, no sign-in
  [/^\/api\/stunt\/deal$/, "stuntdeal"], // signature work only, no KV
  [/^\/api\/play\/pass$/, "gamespass"], // signature check, one KV write per phone per day
  [/^\/api\/racer\/cup$/, "racercup"], // KV reads: cup board GET, cup submit
  [/^\/api\/racer\/week$/, "racerweek"], // KV reads: week cup standings + six track podiums
  [/^\/api\/caves\/replay$/, "cavesreplay"], // KV get of a replay (top list + up to ~200 KB)
  [/^\/api\/caves\/daily$/, "cavesdaily"], // KV get: one day's Daily Cave board
  [/^\/api\/floor$/, "floor"], // edge-cached; a miss asks the bot
  [/^\/api\/testers\/(redeem|me|left)$/, "testers"], // tester key redeem (KV writes) + seat check + seats left
  [/^\/api\/games\/perf$/, "gameperf"], // frame-time reports (in-memory sums, KV read on GET)
  [/^\/api\/pass\/(redeem|link\/start|link\/complete)$/, "pass"], // Founder Pass: KV writes, signature checks
  [/^\/api\/pass\/link\/[0-9a-z]{24}$/, "passlink"], // link poll (KV read every 2 s for up to 5 min)
  [/^\/daily(\/\d{4}-\d{2}-\d{2})?\/?$/, "daily"], // KV reads: newspaper index + up to 5 issues
  [/^\/api\/stunt\/hook$/, "stunthook"], // GitHub webhook: HMAC check, one GitHub API call per valid push
  [/^\/api\/games\/funnel$/, "gamefunnel"], // drop-off reports (in-memory sums, KV read on GET)
];

export function publicLimitName(path: string): string | null {
  for (const [re, name] of ROUTES) if (re.test(path)) return name;
  return null;
}

/** True when this request should get a 429. */
export async function publicRateLimited(request: Request, path: string, env: PublicLimitEnv): Promise<boolean> {
  const name = publicLimitName(path);
  if (!name) return false;
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (env.PUBLIC_IP_LIMITER && !(await env.PUBLIC_IP_LIMITER.limit({ key: `${name}:${ip}` })).success) return true;
  if (env.PUBLIC_GLOBAL_LIMITER && !(await env.PUBLIC_GLOBAL_LIMITER.limit({ key: `g:${name}` })).success) {
    console.warn(`[limits] global ceiling hit: ${name}`);
    return true;
  }
  return false;
}
