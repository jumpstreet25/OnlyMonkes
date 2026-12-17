/**
 * StuntMonke world bests (worker-actions/src/stunt.ts). The game page posts each finished run
 * ({ type: "stunt", event: "run", v, pts, money, secs, dist, n, map, ride }); it goes to the worker with a
 * holder proof (web: the holder sign-in token) and the reply (own bests + world bests) goes back
 * to the page. Money is game money kept in the page; nothing here touches bananas or a wallet.
 */
import { holderGameProof } from "@/lib/royaleProof";

const WORKER_BASE = "https://onlymonkes.app";
type Rec = { v: number; n: number | null; name: string } | null;
export type StuntRunReply = { ok: true; map?: string; best: { pts: number; money: number }; world: { pts: Rec; money: Rec } };

const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);

export async function submitStuntRun(run: Record<string, unknown>): Promise<StuntRunReply | null> {
  const pts = num(run.pts), money = num(run.money), secs = num(run.secs), dist = num(run.dist);
  if (pts == null || money == null || secs == null || dist == null) return null;
  try {
    const proof = await holderGameProof((nonce) => `OnlyMonkes StuntMonke\naction:run:${pts}:${money}\nnonce:${nonce}`, false);
    const res = await fetch(`${WORKER_BASE}/api/stunt/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ proof, v: run.v, pts, money, secs, dist, n: run.n, map: typeof run.map === "string" ? run.map : undefined, ride: typeof run.ride === "string" ? run.ride : undefined }),
    });
    const out = (await res.json().catch(() => null)) as StuntRunReply | null;
    return res.ok && out?.ok ? out : null;
  } catch {
    return null;
  }
}
