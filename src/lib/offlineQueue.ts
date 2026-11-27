/**
 * offlineQueue.ts — Main Chat outbox (and, since 2026-11-27, one outbox per DM: pass a `key`).
 *
 * Every Main Chat text message is saved here BEFORE it is sent and removed only
 * once XMTP confirms it (2026-11-21: two messages sent on a Seeker after a
 * resume never reached the network, and nothing kept them — they vanished on
 * reopen). Anything still here is shown again as a 🕐 bubble after each
 * (re)connect and resent, unless the network already has it.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

const AK_QUEUE = "offline_msg_queue_v1";
/** The outbox key for a 1:1 DM with this peer. */
export const dmOutboxKey = (peerInboxId: string) => `dm_outbox_v1:${peerInboxId}`;
const MAX_QUEUE_SIZE = 50;
/** Give up on a message this old — resending a "GM" hours later is worse than not. */
export const OUTBOX_MAX_AGE_MS = 60 * 60_000;

export interface QueuedMessage {
  id: string;         // matches the optimistic message id in chatStore
  content: string;
  replyTo?: { id: string; content: string; senderAddress: string; senderUsername?: string };
  queuedAt: number;
  retryCount: number;
}

const _flushing = new Set<string>();
/** Messages whose first send is still running (it may finish after its timeout), with its start time. */
const _inFlight = new Map<string, number>();
/**
 * A first send can hang long after the message reached the network (2026-11-27: "GMonke" landed in
 * ~1.5 min, its bubble stayed "not sent" 31 min until a later resume). After IN_FLIGHT_CHECK_MS the outbox
 * looks for it on the network and settles the bubble; after IN_FLIGHT_RESEND_MS, if it still isn't
 * there, it is resent.
 */
export const IN_FLIGHT_CHECK_MS = 30_000;
export const IN_FLIGHT_RESEND_MS = 180_000;

export function markInFlight(id: string): void { _inFlight.set(id, Date.now()); }
export function clearInFlight(id: string): void { _inFlight.delete(id); }

async function loadQueue(key = AK_QUEUE): Promise<QueuedMessage[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

async function saveQueue(queue: QueuedMessage[], key = AK_QUEUE): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(queue));
}

export async function enqueueMessage(msg: QueuedMessage, key = AK_QUEUE): Promise<void> {
  const queue = (await loadQueue(key)).filter(m => m.id !== msg.id);
  queue.push(msg);
  while (queue.length > MAX_QUEUE_SIZE) queue.shift();
  await saveQueue(queue, key);
}

export async function dequeueMessage(id: string, key = AK_QUEUE): Promise<void> {
  const queue = await loadQueue(key);
  await saveQueue(queue.filter(m => m.id !== id), key);
}

export async function getQueuedMessages(key = AK_QUEUE): Promise<QueuedMessage[]> {
  return loadQueue(key);
}

export async function getQueueSize(): Promise<number> {
  return (await loadQueue()).length;
}

/**
 * Resend everything still in the outbox.
 *
 * @param sendFn       send a plain text message via XMTP
 * @param replyFn      send a reply via XMTP
 * @param updateStatus chatStore.updateMessageStatus
 * @param alreadySent  true when the network already has this message (a send
 *                     that timed out but went through) — it is then dropped, not resent
 */
export async function flushOfflineQueue(
  sendFn: (text: string) => Promise<void>,
  replyFn: (replyTo: QueuedMessage["replyTo"], text: string) => Promise<void>,
  updateStatus: (id: string, status: "sending" | "sent" | "failed" | "pending") => void,
  alreadySent?: (msg: QueuedMessage) => Promise<boolean>,
  key = AK_QUEUE,
): Promise<void> {
  if (_flushing.has(key)) return;
  _flushing.add(key);

  try {
    const queue = await loadQueue(key);
    if (queue.length === 0) return;

    const done = new Set<string>();
    for (const msg of queue) {
      const startedAt = _inFlight.get(msg.id);
      if (startedAt !== undefined) {
        const age = Date.now() - startedAt;
        if (age < IN_FLIGHT_CHECK_MS) continue;
        if (alreadySent && await alreadySent(msg).catch(() => false)) {
          updateStatus(msg.id, "sent");
          done.add(msg.id);
          continue;
        }
        if (age < IN_FLIGHT_RESEND_MS) continue;
        _inFlight.delete(msg.id); // hung for good: let the outbox resend it below
      }
      if (Date.now() - msg.queuedAt > OUTBOX_MAX_AGE_MS) {
        updateStatus(msg.id, "failed");
        done.add(msg.id);
        continue;
      }
      try {
        if (alreadySent && await alreadySent(msg)) {
          updateStatus(msg.id, "sent");
          done.add(msg.id);
          continue;
        }
        updateStatus(msg.id, "sending");
        if (msg.replyTo) await replyFn(msg.replyTo, msg.content);
        else await sendFn(msg.content);
        updateStatus(msg.id, "sent");
        done.add(msg.id);
      } catch {
        msg.retryCount++;
        updateStatus(msg.id, "pending");
      }
    }

    // Re-read so a message queued while this flush ran is kept.
    const latest = await loadQueue(key);
    const byId = new Map(queue.map(m => [m.id, m]));
    await saveQueue(latest.filter(m => !done.has(m.id)).map(m => byId.get(m.id) ?? m), key);
  } finally {
    _flushing.delete(key);
  }
}
