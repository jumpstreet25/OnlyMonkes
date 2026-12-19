/**
 * The mint queue inside CavesLedger (pure; the storage is passed in). A purchase or claim adds
 * `q:<hash>:<sku>` = { wallet, sku } (the wallet is kept only until the item is minted); draining mints each
 * entry, records the asset id, and deletes the entry. A mint that fails stays queued for the next drain.
 */

export interface QItem { wallet: string; sku: string }
export interface QueueStore {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean | void>;
  list<T>(opts: { prefix: string }): Promise<Map<string, T>>;
}

export const queueKey = (hash: string, sku: string) => `q:${hash}:${sku}`;
export const mintedKey = (hash: string, sku: string) => `minted:${hash}:${sku}`;

export async function enqueue(store: QueueStore, hash: string, item: QItem): Promise<void> {
  if (await store.get(mintedKey(hash, item.sku))) return;
  await store.put(queueKey(hash, item.sku), item);
}

export async function drainQueue(
  store: QueueStore,
  mint: (wallet: string, sku: string) => Promise<{ assetId: string; signature: string }>,
  record: (wallet: string, sku: string, assetId: string) => Promise<void>,
  max = 20,
): Promise<{ minted: number; failed: number }> {
  let minted = 0, failed = 0;
  for (const [key, item] of [...(await store.list<QItem>({ prefix: "q:" })).entries()].slice(0, max)) {
    const hash = key.split(":")[1];
    try {
      const done = await store.get<{ assetId: string }>(mintedKey(hash, item.sku));
      const r = done ?? await mint(item.wallet, item.sku);
      if (!done) await store.put(mintedKey(hash, item.sku), r);
      await record(item.wallet, item.sku, r.assetId);
      await store.delete(key);
      if (!done) minted++;
    } catch { failed++; }
  }
  return { minted, failed };
}
