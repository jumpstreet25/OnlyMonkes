/**
 * Bridge tag (2026-12-04, owner: "my messages from jump.skr land as incoming messages on opposite
 * devices"). Until switch day the bot copies Main Chat between the old network (phones) and our own
 * server (website) as "🔁 name [tag]: text". The tag is an HMAC of the sender's wallet made with the
 * bot's secret: nobody can turn it back into a wallet or forge it.
 *
 * The bridge ended with switch day (2026-12-09), so the app no longer asks for the tag (nothing
 * answers, and the request sat as the last line of the bot DM). A tag already cached or in the DM
 * history still marks old copied lines as the holder's own.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { BOT_INBOX_IDS } from "@/lib/constants";

const KEY = "om_bridge_tag_v1";
const RECHECK_MS = 7 * 24 * 3600_000;
const TAG = /^BRIDGE_TAG:([0-9a-f]{10})$/;

export const useBridgeTag = create<{ tag: string | null }>(() => ({ tag: null }));

/** Pure: the newest tag the bot sent in a batch of raw DM messages (newest first), or null. */
export function tagFromHistory(raw: { senderInboxId?: string; content?: unknown }[]): string | null {
  for (const m of raw) {
    if (!m?.senderInboxId || !BOT_INBOX_IDS.includes(m.senderInboxId)) continue;
    const c = typeof m.content === "function" ? (m.content as () => unknown)() : m.content;
    const hit = typeof c === "string" ? TAG.exec(c.trim()) : null;
    if (hit) return hit[1];
  }
  return null;
}

let running = false;

/** Load the tag for this wallet from the cache, or from the bot DM history. Never sends. Never throws. */
export async function ensureBridgeTag(client: { conversations: { findOrCreateDm: (id: any) => Promise<any> } } | null, wallet: string | null | undefined): Promise<void> {
  if (!client || !wallet || running) return;
  running = true;
  try {
    const cached = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as { wallet: string; tag: string; at: number } | null;
    useBridgeTag.setState({ tag: cached?.wallet === wallet ? cached.tag : null });
    if (cached?.wallet === wallet && Date.now() - cached.at < RECHECK_MS) return;
    const dm = await client.conversations.findOrCreateDm(BOT_INBOX_IDS[0] as any);
    await dm.sync?.().catch?.(() => {});
    const tag = tagFromHistory(await dm.messages({ limit: 30 }));
    if (tag) {
      useBridgeTag.setState({ tag });
      await AsyncStorage.setItem(KEY, JSON.stringify({ wallet, tag, at: Date.now() }));
    }
  } catch {
    /* the bot may be restarting; the next launch asks again */
  } finally {
    running = false;
  }
}
