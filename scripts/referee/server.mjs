// The referee's front door: plain HTTP on this machine only. The Cloudflare tunnel passes /fair/* to it; everything
// else (the review pile) can only be read on the server itself with review.mjs.
//   POST /fair/deal { game, gid, token? }        → { on, seed, nth, deal }
//   POST /fair/run  { deal, gid, token?, rec }   → { ok, id }
//   GET  /fair/run?id=…                          → { state, pts, caught, counts }
//   GET  /fair/status                            → { on, waiting, checked, refused }
// Env: FAIR_SECRET, FAIR_JWT_KEY, FAIR_WINDOW "<from>/<to>" (empty = off), FAIR_TEST_KEY_SHA, FAIR_DB, FAIR_PORT.
import http from "node:http";
import { createReferee, LIMITS } from "./core.mjs";
import { createRider } from "./rider.mjs";

const ORIGINS = ["https://onlymonkes.app", "https://www.onlymonkes.app"];
const HELD_MAX = 40_000_000;
export function startServer(env = process.env, port = +(env.FAIR_PORT || 3004)) {
  const span = (env.FAIR_WINDOW || "").split("/").map((x) => Date.parse(x));
  const rider = createRider(), ref = createReferee({
    file: env.FAIR_DB || ":memory:", secret: env.FAIR_SECRET, jwtKey: env.FAIR_JWT_KEY, jwtIssuer: "https://onlymonkes-actions.jumpstreet25.workers.dev",
    window: span.length === 2 && span.every(Number.isFinite) && span[0] < span[1] ? span : null, testKeySha: env.FAIR_TEST_KEY_SHA || null, ride: rider.ride,
  });
  let going = false, held = 0;   // held: characters of all uploads in memory right now
  const pump = async () => { if (going) return; going = true; try { while (await ref.work()) await new Promise((r) => setTimeout(r, 50)); } catch (e) { console.error("[referee]", e?.message); } finally { going = false; } };
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin, url = new URL(req.url, "http://x"), h = { "Content-Type": "application/json", "Cache-Control": "no-store", Vary: "Origin", ...(ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Content-Type" } : {}) };
    const send = (o, status = 200) => { if (!res.writableEnded) { res.writeHead(status, h); res.end(JSON.stringify(o)); } };
    if (req.method === "OPTIONS") { res.writeHead(204, h); return res.end(); }
    try {
      if (req.method === "GET" && url.pathname === "/fair/status") return send(ref.status());
      if (req.method === "GET" && url.pathname === "/fair/run") { const r = ref.result(url.searchParams.get("id")); return send(r ?? { error: "not found" }, r ? 200 : 404); }
      if (req.method !== "POST" || !["/fair/deal", "/fair/run"].includes(url.pathname)) return send({ error: "not found" }, 404);
    } catch { return send({ error: "unavailable" }, 500); }
    let text = "", size = 0; req.setEncoding("utf8");
    res.on("close", () => { held -= size; size = 0; });
    req.on("data", (c) => { size += c.length; held += c.length; if (held > HELD_MAX) { send({ error: "busy, try again" }, 503); req.destroy(); } else if (size > LIMITS.bodyChars) { send({ error: "too big" }, 413); req.destroy(); } else text += c; });
    req.on("end", () => {
      if (res.writableEnded) return;
      let body; try { body = JSON.parse(text); } catch { return send({ error: "bad json" }, 400); }
      try {
        const { status = 200, ...out } = (url.pathname === "/fair/deal" ? ref.deal : ref.submit)(body, String(req.headers["cf-connecting-ip"] || "local"));
        send(out, status); if (out.ok) void pump();
      } catch (e) { console.error("[referee]", e?.message); send({ error: "unavailable" }, 500); }
    });
  });
  server.requestTimeout = 15_000; server.headersTimeout = 10_000; server.maxConnections = 2000;
  server.listen(port, "127.0.0.1", () => { void pump(); });
  const daily = setInterval(() => ref.tidy(), 86_400_000); daily.unref?.();
  return { server, ref, stop: () => { clearInterval(daily); server.close(); server.closeAllConnections?.(); return rider.stop(); } };
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) startServer();
