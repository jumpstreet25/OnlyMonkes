// 2026-12-21: a sticker reaction TOGGLES (a second one from the same sender removes it), and
// SDK 8 streams our own sends back. The optimistic apply plus the echo therefore added the
// sticker and removed it again a moment later ("pops up and disappears"). Native emoji
// reactions are add/remove actions, so they never had this. Remember what we sent and skip
// its echo once; also never apply the same message id twice.
const STICKER_ECHO_TTL_MS = 60_000;
const _pendingOwnStickers = new Map<string, number>();
const _appliedStickerIds = new Set<string>();

const stickerKey = (url: string, targetId: string) => `${url}|${targetId}`;

export function markOwnStickerPending(url: string, targetId: string, now = Date.now()): void {
  _pendingOwnStickers.set(stickerKey(url, targetId), now);
}

export function clearOwnStickerPending(url: string, targetId: string): void {
  _pendingOwnStickers.delete(stickerKey(url, targetId));
}

/** False for a replayed message id, or for the echo of a sticker this device already applied. */
export function shouldApplyStickerReaction(
  raw: { id?: string; senderInboxId?: string },
  content: string,
  myInboxId: string,
  now = Date.now(),
): boolean {
  if (raw.id) {
    if (_appliedStickerIds.has(raw.id)) return false;
    _appliedStickerIds.add(raw.id);
    if (_appliedStickerIds.size > 500) _appliedStickerIds.delete(_appliedStickerIds.values().next().value as string);
  }
  const body = content.slice("STICKER_REACT:".length);
  const lastColon = body.lastIndexOf(":");
  if (lastColon === -1 || raw.senderInboxId !== myInboxId) return true;
  const key = stickerKey(body.slice(0, lastColon), body.slice(lastColon + 1));
  const sentAt = _pendingOwnStickers.get(key);
  if (sentAt === undefined) return true;
  _pendingOwnStickers.delete(key);
  return now - sentAt > STICKER_ECHO_TTL_MS;
}
