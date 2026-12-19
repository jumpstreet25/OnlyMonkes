/**
 * MonkeCaves ledger (2026-12-19): the one place that must be strictly serial.
 *
 *  - Founders Pack claims: the first 50 Saga Monke holders, one claim per wallet AND per monke number.
 *    The owner's team wallets (hashed allowlist) get the pack without using one of the 50.
 *  - Item mints: one at a time, because the minter reads the tree's next leaf index before sending. Purchases and
 *    claims queue an item here (the wallet is kept only until it is minted); the queue drains at once and hourly.
 *
 * A Durable Object (single instance, SQLite-backed) so two people claiming the same instant can't both take
 * slot 50, and two mints can't race for a leaf. Wallets only ever arrive here as hashes.
 */

import { heliusKey } from "./heliusKeys";
import { mintItem, mintConfigured, MINTABLE } from "./cavesMint";
import { markMinted } from "./cavesShop";
import { drainQueue, enqueue } from "./mintQueue";
import { claimFounders, emptyFounders, slotsLeft, type FoundersState } from "./foundersClaims";

interface LedgerEnv { CAVES_MINT_KEY?: string; CAVES_ITEM_TREE?: string; CAVES_ITEM_COLLECTION?: string; [k: string]: unknown }

export class CavesLedger {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private ctx: DurableObjectState, private env: LedgerEnv) {}

  /** Runs jobs strictly one after another, even though a job awaits the network. */
  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => {});
    return run;
  }

  /** Mints everything queued, one at a time; a no-op until the minter is configured. */
  drain(): Promise<{ minted: number; failed: number }> {
    if (!mintConfigured(this.env)) return Promise.resolve({ minted: 0, failed: 0 });
    return this.serial(() => drainQueue(
      this.ctx.storage as any,
      (wallet, sku) => mintItem(this.env, `https://mainnet.helius-rpc.com/?api-key=${heliusKey(this.env as any)}`, wallet, sku),
      (wallet, sku, assetId) => markMinted((this.env as any).DEVICE_INTEGRITY, wallet, sku, assetId),
    ));
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
    if (path === "/founders/left") return json({ left: slotsLeft((await this.ctx.storage.get<FoundersState>("founders")) ?? emptyFounders()) });
    const body = request.method === "POST" ? await request.json().catch(() => null) as any : null;
    if (path === "/founders/claim" && body) {
      return this.serial(async () => {
        const st = (await this.ctx.storage.get<FoundersState>("founders")) ?? emptyFounders();
        const r = claimFounders(st, { hash: String(body.hash), n: Number.isInteger(body.n) ? body.n : null, team: !!body.team, at: Date.now() });
        if (r.ok && !r.already) await this.ctx.storage.put("founders", st);
        return json(r, r.ok ? 200 : 409);
      });
    }
    if (path === "/founders/status" && body) {
      const st = (await this.ctx.storage.get<FoundersState>("founders")) ?? emptyFounders();
      return json({ left: slotsLeft(st), claimed: !!st.claims[String(body.hash)] });
    }
    if (path === "/queue" && body) {
      const { wallet, hash, sku } = body as { wallet: string; hash: string; sku: string };
      if (!MINTABLE.has(sku) || typeof wallet !== "string" || typeof hash !== "string") return json({ error: "bad request" }, 400);
      await enqueue(this.ctx.storage as any, hash, { wallet, sku });
      this.ctx.waitUntil(this.drain()); // mint right away; a failure stays queued for the hourly drain
      return json({ ok: true });
    }
    if (path === "/drain") return json(await this.drain());
    return json({ error: "not found" }, 404);
  }
}
