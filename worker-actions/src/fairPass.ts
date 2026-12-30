/**
 * Games pass (2026-12-30): one short-lived proof that a player is a Saga Monke holder, for the fair-play referee on our
 * own server (web-app branch scripts/referee). The referee checks it with the public key, so after this one request a
 * day no game run costs a Worker call or a KV write. A phone used to need three calls and one write for every run.
 *
 *   POST /api/play/pass { proof } → { pass, expiresAt }   proof: holder sign-in token (web) or Device Integrity key (phone)
 *
 * The pass has its own audience: it opens nothing else (not chat, not trading, not RPC), so it is safe to hand to a game
 * page. Whoever wins something is checked again for a monke at that moment; the pass never decides a prize.
 */
import type { Env } from "./index";
import { walletFromDeviceProof } from "./livekitAuth";
import { holderClaimsFromToken, issueToken } from "./webAuth";

export const PASS_AUDIENCE = "om-play";
export const PASS_TTL_S = 24 * 3600;
export const isFairPassPath = (path: string) => path === "/api/play/pass";
export const passProofMessage = (nonce: string) => `OnlyMonkes Games\naction:pass\nnonce:${nonce}`;

export async function handleFairPass(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const json = (d: unknown, status = 200) =>
    new Response(JSON.stringify(d), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
  if (request.method !== "POST") return json({ error: "POST only" }, 405);
  if (!env.XMTP_JWT_PRIVATE_KEY) return json({ error: "unavailable" }, 503);
  const proof = ((await request.json().catch(() => null)) as { proof?: any } | null)?.proof;
  let wallet: string, monke: boolean;
  if (proof?.kind === "holder") {
    const c = await holderClaimsFromToken(env as any, typeof proof.token === "string" ? proof.token : "");
    if (!c) return json({ error: "sign in again" }, 401);
    wallet = c.wallet; monke = c.tier === "monke";
  } else if (proof?.kind === "device") {
    const r = await walletFromDeviceProof(env, proof, passProofMessage);
    if ("error" in r) return json({ error: r.error }, r.status);
    wallet = r.wallet; monke = r.tier === "sagaMonke";
  } else return json({ error: "invalid proof" }, 400);
  if (!monke) return json({ error: "for Saga Monke holders", reason: "not_holder" }, 403);
  const { token, expiresAt } = await issueToken(env as any, wallet, "monke", PASS_AUDIENCE, "play:run", PASS_TTL_S);
  return json({ pass: token, expiresAt });
}
