/**
 * useXmtp
 *
 * Initializes an XMTP v5 client (random identity, persisted in SecureStore),
 * loads global group chat history, and subscribes to incoming messages.
 *
 * Open-access flow (Saga Monkes NFT holders):
 *   1. Admin runs first → creates XMTP group → config auto-published to GitHub.
 *   2. Every user fetches the config on init. If not yet a member, the app
 *      auto-sends a JOIN_REQUEST DM to the admin (once per device) and shows
 *      a "waiting" screen.
 *   3. Next time the admin's app opens it auto-approves ALL pending requests —
 *      no manual review needed. Admin just needs to open the app periodically.
 *   4. User hits "Retry" → now a member → chat opens.
 */

import { noteWidgetDm, noteWidgetTrades } from "@/lib/homeWidget";
import { Sentry } from "@/lib/sentry";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback } from "react";
import { AppState } from "react-native";
import { showGlassAlert } from "@/lib/glassAlert";
import { clearSession, clearMatricaSession, clearVerifiedNft, clearGenesisFlag, saveWalletBinding } from "@/lib/session";
import type { WalletBinding } from "@/lib/session";
import {
  getOrInitXmtpClient,
  getOrCreateGlobalChat,
  addMemberToGroup,
  decodeMessage,
  applyReaction,
  applyEdit,
  applyTranslation,
  applyStickerReaction,
  applyWithRetry,
  resolveReplyTargets,
  sendMessage,
  sendReply,
  sendReaction,
  sendEdit,
  sendStickerReaction,
  sendTypingIndicator,
  sendRemoteAttachment,
  sendJoinRequestDM,
  fetchJoinRequests,
  sendProfileUpdate,
  sendEventMessage,
  sendLiveRoomMessage,
  sendVideoRoomMessage,
  sendAvatarRoomMessage,
  parseProfileUpdate,
  openOrCreateDm,
  sendDmMessage,
  XMTP_SIGNATURE_REQUIRED_ERROR,
} from "@/lib/xmtp";
import { parseLiveRoomMessage, buildLiveRoomMessage, type LiveRoomData } from "@/lib/livekit";
import { parsePinMessage, pinMessage, unpinMessage, getPinnedMessages } from "@/lib/pinnedMessages";
import { parseDeleteMessage, buildDeleteMessage, markMessageDeleted, isMessageDeleted, filterDeleted, loadDeletedMessageIds } from "@/lib/deletedMessages";
import { parsePresenceMessage, updatePresence, buildPresenceMessage } from "@/lib/presence";
import { parseThreadMessage, trackThreadReply } from "@/lib/threads";
import { parseMarketplaceMessage, addListing, addBid, addSwapOffer, cancelBid, markPendingSwap, markSold, delistFrom, getListingById, getBidsForListing, recordHistoryEntry, getHistory as getMarketplaceHistory, swapMatchesMyBid, type NftSwapMessage } from "@/lib/marketplace";
import { parseVideoRoomMessage, type VideoRoomData } from "@/lib/liveVideo";
import { parseAvatarRoomMessage, type AvatarRoomData } from "@/lib/avatarRoom";
import { verifyNFTOwnership, verifyNftMintInCollection, checkMonkeLedgerWalletOwnership } from "@/lib/nftVerification";
import { cacheProfile, getCachedProfile, loadProfileCache, trackUser, loadAllTimeUsers, applyLocationSync, getLocatedUserCount, loadGlobeRoster } from "@/lib/userProfile";
import { loadWeeklyActivity, trackActivity } from "@/lib/activityTracker";
import { incrementProgress, updateStreak, getEarnedBadges, grantSpecialBadge, type BadgeDef } from "@/lib/badges";
import { processBananaGrant } from "@/lib/bananaGrant";
import { loadBananaState, mergeBananaBalance } from "@/lib/bananaRewards";
import { loadShopState, mergeOwnedItems, getEquippedStyles, addOwnedItem, equipItem, findShopItem } from "@/lib/bananaShop";
import { isAdminSender, isBotSender, displayNameFor } from "@/lib/trustedSenders";
import { isMineInbox } from "@/lib/inboxLinking";
import { registerPushTokensWithBot } from "@/lib/pushRegistration";
import { ensureBridgeTag } from "@/lib/bridgeTag";
import { applyThemeFromShop } from "@/lib/shopTheme";
import { processRsvpMessage } from "@/lib/eventRsvp";
import { parseEventMessage, saveEvent } from "@/lib/calendar";
import {
  fetchAppConfig,
  publishAppConfig,
} from "@/lib/remoteConfig";
import { toast } from "sonner-native";
import { useAppStore } from "@/store/appStore";
import { BOT_INBOX_IDS } from "@/lib/constants";
import { useChatStore } from "@/store/chatStore";
import { useTranslation } from "react-i18next";
// Typing-indicator timeout map — module-level so it survives re-renders
// Capped at 100 to prevent memory leak in long sessions
const _typingTimeouts = new Map<string, ReturnType<typeof setTimeout>>();
const MAX_TYPING_ENTRIES = 100;
function setTypingTimeout(key: string, timer: ReturnType<typeof setTimeout>) {
  if (_typingTimeouts.has(key)) clearTimeout(_typingTimeouts.get(key)!);
  _typingTimeouts.set(key, timer);
  // Evict oldest if over cap
  if (_typingTimeouts.size > MAX_TYPING_ENTRIES) {
    const oldest = _typingTimeouts.keys().next().value;
    if (oldest) { clearTimeout(_typingTimeouts.get(oldest)!); _typingTimeouts.delete(oldest); }
  }
}
// Throttle own typing broadcasts (one signal per 2.5 s max)
let _lastTypingSent = 0;
import { markOwnStickerPending, clearOwnStickerPending, shouldApplyStickerReaction } from "@/lib/stickerReactionEcho";
import { Image as ExpoImage } from "expo-image";
import { showLocalNotification, showLocalNotificationWithJoinAction, showLocalNotificationWithReactions, detectMention, getCachedPushToken, registerForExpoPushToken, CH_ALL, CH_MENTIONS, CH_BOT, CH_LIVE, CH_MARKET, CH_SOCIAL } from "@/lib/notifications";

import { loadCachedMessages, saveCachedMessages, appendCachedMessage, getLastReadTimestamp } from "@/lib/messageCache";
import type { ChatMessage, ReactionEmoji } from "@/types";
import type { XmtpClient, XmtpGroup } from "@/lib/xmtp";
import { lastXmtpCredentialFailure, allowXmtpCredentialPrompt, isUserAnswerFailure } from "@/lib/xmtpCredential";
import { shouldReport, reportKey } from "@/lib/reportLimit";

// ─── Timeout helper (prevents XMTP sync from hanging on poor network) ────────
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms),
    ),
  ]);
}

// ─── Module-level singletons ──────────────────────────────────────────────────

let _group: XmtpGroup | null = null;
let _client: XmtpClient | null = null;

export function getXmtpClient(): XmtpClient | null { return _client; }

/** Send a raw string to the global group (no MSG: wrapping). Used by marketplace listings/delists —
 *  the only two marketplace message types actually meant to be public (see marketplace.ts's doc
 *  comment). Everything else (bid/offer/accept/swap/complete) goes through sendRawToDm instead. */
export async function sendRawToGroup(raw: string): Promise<void> {
  if (!_group) throw new Error("Not connected to chat");
  await (_group as any).send(raw);
}

/**
 * Send a raw string directly to one peer's DM (no MSG: wrapping) — the private counterpart to
 * sendRawToGroup. 2026-09-13: added because marketplace bid/offer/accept/swap/complete messages
 * were being broadcast to the WHOLE Main Chat group via sendRawToGroup, contradicting
 * marketplace.ts's own doc comment ("PRIVATE (DM to seller)") — every bid amount, wallet address,
 * and even the signed swap transaction bytes were visible to every group member. Real funds don't
 * move any less safely either way (Solana's own signature requirement protects that regardless of
 * who can see the message), but there's no reason to leak bid amounts/wallets/tx bytes publicly
 * when the whole point of this path was always meant to be a private handshake between the two
 * actual parties.
 */
export async function sendRawToDm(peerInboxId: string, raw: string): Promise<void> {
  if (!_client) throw new Error("Not connected to chat");
  const dm = await openOrCreateDm(_client, peerInboxId);
  await sendDmMessage(dm, raw);
}

/** Admin: gift a shop item to a user. Sends GIFT_ITEM: message to group. */
export async function sendGiftItem(recipientInboxId: string, itemId: string): Promise<void> {
  if (!_group) throw new Error("Not connected to chat");
  const from = useAppStore.getState().username ?? "Admin";
  const payload = JSON.stringify({ recipientInboxId, itemId, from });
  await (_group as any).send(`GIFT_ITEM:${payload}`);
}
let _unsubscribeStream: (() => void) | null = null;
let _botChannelUnsubs: (() => void)[] = [];
let _myInboxId = "";
// The app owner's inboxId (from published remote config) — the only identity
// allowed to delete messages it didn't author (e.g. the bot's). Set during
// initialize(); used to authorize incoming DELETE: requests from other devices.
let _adminInboxId: string | null = null;
let _streamAlive = false;
let _lastStreamEvent = 0; // timestamp of last stream callback
let _fullSync: Promise<void> | null = null; // the running full syncMessages, shared (2026-11-27)

// ── Stream-health counters (read by HEALTH: beacon) ──────────────────────────
export const _streamHealth = {
  staleReconnects: 0,        // 90s watchdog tripped (Fix #2)
  foregroundReconnects: 0,   // initialize() called from AppState/heartbeat
  historyMergePreserved: 0,  // # of messages preserved across history merges
  sessionStartedAt: Date.now(),
  lastStaleAt: 0,
};

/** Read accessor for the most recent stream event timestamp (HEALTH: beacon). */
export function _getLastStreamEvent(): number { return _lastStreamEvent; }
/** Timing around a Main Chat send that didn't confirm (no content, no ids) — for Sentry. */
export function sendDiagnostics(): Record<string, number | boolean | string | null> {
  const now = Date.now();
  const ago = (t: number) => (t > 0 ? Math.round((now - t) / 1000) : null);
  return {
    sinceForegroundS: ago(_lastForegroundAt),
    sinceBackgroundS: ago(_lastBackgroundAt),
    sinceStreamEventS: ago(_lastStreamEvent),
    streamAlive: _streamAlive,
    initRunning: _initRunning,
    hasGroup: !!_group,
    appState: AppState.currentState ?? null,
  };
}
/** Read accessor for the current stream-alive flag (HEALTH: beacon). */
export function _getStreamAliveFlag(): boolean { return _streamAlive; }
let _profileBroadcastDone = false;
let _initRunning = false;
// Last time the app left the foreground: a load that spans background time is not slow.
let _lastBackgroundAt = 0;
let _lastForegroundAt = 0;
AppState.addEventListener("change", (s) => {
  if (s === "active") _lastForegroundAt = Date.now();
  else _lastBackgroundAt = Date.now();
});
// streamAllMessages() has no unsubscribe. Start it once per inbox, and
// drop duplicate deliveries so one DM cannot fire N "DM'd you" banners.
let _dmAllStreamInbox: string | null = null;
const _seenDmStreamIds = new Set<string>();
function dmFingerprint(raw: any): string {
  const id = raw?.id ?? raw?.messageId;
  if (typeof id === "string" && id.length > 0) return id;
  const sender = typeof raw?.senderInboxId === "string" ? raw.senderInboxId : "";
  const sent = raw?.sentAtNs ?? raw?.sentNs ?? raw?.sentAtMs ?? "";
  return `${sender}:${String(sent)}`;
}
function alreadySawDm(raw: any): boolean {
  const key = dmFingerprint(raw);
  if (!key || key === ":") return false;
  if (_seenDmStreamIds.has(key)) return true;
  _seenDmStreamIds.add(key);
  if (_seenDmStreamIds.size > 300) {
    const oldest = _seenDmStreamIds.values().next().value;
    if (oldest) _seenDmStreamIds.delete(oldest);
  }
  return false;
}
function isStaleStreamMsg(raw: any): boolean {
  const ns = raw?.sentAtNs ?? raw?.sentNs;
  let ms = 0;
  if (typeof ns === "bigint") ms = Number(ns / 1_000_000n);
  else if (typeof ns === "number" && ns > 1e15) ms = ns / 1e6;
  else if (typeof ns === "number" && ns > 1e12) ms = ns;
  else if (raw?.sentAt instanceof Date) ms = raw.sentAt.getTime();
  if (!ms) return false;
  return Date.now() - ms > 15_000;
}
// Badge minting removed — badges now award bananas via _layout.tsx callback.
// tryMintBadge kept as no-op for existing call sites.
function tryMintBadge(): void { /* no-op */ }

/**
 * Re-broadcast own profile with a push token.
 * Called from _layout.tsx after registerForPushNotifications() completes,
 * ensuring the bot always receives a valid ExponentPushToken.
 * Safe to call even if XMTP isn't ready yet — exits silently.
 */
let _profileDebounceTimer: ReturnType<typeof setTimeout> | null = null;

export async function triggerProfileRebroadcast(pushToken: string): Promise<void> {
  // Debounce 500ms — coalesces simultaneous calls (token change + push token)
  if (_profileDebounceTimer) clearTimeout(_profileDebounceTimer);
  return new Promise((resolve) => {
    _profileDebounceTimer = setTimeout(() => {
      _profileDebounceTimer = null;
      _doProfileRebroadcast(pushToken).then(resolve).catch(() => resolve());
    }, 500);
  });
}

async function _doProfileRebroadcast(pushToken: string): Promise<void> {
  if (!_group || !_myInboxId) return;
  const { username, bio, xAccount, wallet, tipWallet, verifiedNft, isLegendary,
    notificationsEnabled, mentionsOnly, botNotificationsEnabled,
    dmNotificationsEnabled, liveRoomNotificationsEnabled,
    mutedBotChannels, mutedSports, shopStyles: currentShopStyles,
  } = useAppStore.getState();
  try {
    const expoPushToken = useAppStore.getState().expoPushToken ?? await registerForExpoPushToken();
    const [bananaState, shopState] = await Promise.all([loadBananaState(), loadShopState()]);
    await sendProfileUpdate(
      _group as XmtpGroup, _myInboxId,
      username, bio, xAccount,
      wallet?.address ?? null, tipWallet ?? null,
      verifiedNft?.image ?? null, verifiedNft?.mint ?? null, isLegendary, pushToken,
      {
        all: notificationsEnabled,
        mentions: mentionsOnly,
        bot: botNotificationsEnabled,
        dm: dmNotificationsEnabled,
        live: liveRoomNotificationsEnabled,
        mutedChannels: mutedBotChannels,
        mutedSports,
      },
      expoPushToken,
      undefined, // location (not available here)
      getEarnedBadges(),
      Object.keys(currentShopStyles).length > 0 ? currentShopStyles : null,
      bananaState.balance,
      shopState.owned.length > 0 ? shopState.owned : null,
      shopState.pfpBindings ?? null,
    );
    void registerPushTokensWithBot(pushToken, expoPushToken);
    if (__DEV__) console.log('[XMTP] Re-broadcast profile with push token:', pushToken.slice(0, 30) + '…');
  } catch { /* non-critical */ }
}

let _profileBackfillDone = false;

/**
 * Wider one-time-per-session scan for PROFILE_UPDATE broadcasts the regular
 * 24h history window (initialize()'s main history load, ~line 712) misses —
 * anyone who set their profile more than 24h before this device's last sync,
 * and hasn't touched it since (no re-edit, no legendary streak, no shop
 * style equip — see broadcastProfile/triggerProfileRebroadcast call sites,
 * none of which fire unconditionally on every app open), never gets
 * ingested by the normal path. Confirmed real 2026-07-20: MonkeGlobe showing
 * 6/11 known Monkes traced back to exactly this gap, not (primarily) users
 * never having set a location.
 *
 * 30-day window, filtering ONLY for PROFILE_UPDATE (skips DELETE/EVENT/etc.
 * the main history load also handles) to keep decode cost down. Triggered
 * lazily from GlobeScreen on mount — NOT part of the Main Chat startup
 * critical path, since it only matters for the Globe/roster use case.
 */
export async function backfillProfileHistory(): Promise<{ scanned: number; newProfiles: number }> {
  if (_profileBackfillDone) return { scanned: 0, newProfiles: 0 };
  if (!_group || !_myInboxId) return { scanned: 0, newProfiles: 0 };
  _profileBackfillDone = true;
  try {
    // Local-only read otherwise — messages() serves whatever this device has
    // already synced from the network, not the full remote history (every
    // other historical read in this file syncs first — see initialize()
    // above; this one didn't).
    await withTimeout((_group as any).sync(), 15_000, "profileBackfill.sync");
    // 2026-08-05: was a 30-day, newest-first window — measured live on a
    // production device at 433 messages scanned / 0 new profiles found.
    // Root cause: most veteran members broadcast PROFILE_UPDATE exactly
    // once, near when they first joined, and never touch it again (nothing
    // in the app nudges a re-broadcast absent a profile edit/badge/shop
    // purchase/push-token registration). Newest-first from "30 days ago"
    // means recent PRESENCE-heartbeat spam (every 3 min per active member)
    // crowds out those old one-time broadcasts before the scan ever reaches
    // them — this is why a device that wasn't around for the ORIGINAL live
    // broadcast can never recover it via a recent-window scan, causing a
    // 3-vs-18 MonkeGlobe count mismatch between two devices on the same
    // build (one present for early broadcasts, one not).
    // Fix: scan the group's full lifetime OLDEST-first instead, so each
    // member's original onboarding broadcast is near the FRONT of the scan
    // order rather than buried behind everyone's current heartbeat noise.
    // `limit` is a safety valve on total pull size, not a recency window.
    // Also ingest LOCATION_SYNC payloads (bot roster of all known pins).
    const rawHistory: any[] = await (_group as any).messages({ direction: "ASCENDING", limit: 5000 });
    let newProfiles = 0;
    // rawHistory is already oldest-first (direction: "ASCENDING" above), so
    // later (newer) PROFILE_UPDATEs naturally overwrite earlier ones as we
    // iterate forward — same "last write wins" intent as the main history
    // load's seedProfilesAndEvents loop, no extra reverse needed here.
    for (const raw of rawHistory) {
      try {
        let content = raw.content();
        if (content && typeof content === "object" && typeof (content as any).text === "string") {
          content = (content as any).text;
        }
        if (typeof content !== "string") continue;
        // Strip bot MSG: envelope if present
        const text = content.startsWith("MSG:")
          ? content.slice(4).split(":").slice(1).join(":")
          : content;
        if (text.startsWith("LOCATION_SYNC:")) {
          if (!isBotSender(raw.senderInboxId as string)) continue;
          try {
            const locs = JSON.parse(text.slice("LOCATION_SYNC:".length));
            applyLocationSync(locs as Record<string, { u?: string; loc?: string; ni?: string }>);
          } catch { /* ignore */ }
          continue;
        }
        if (!text.startsWith("PROFILE_UPDATE:")) continue;
        const profile = parseProfileUpdate(text.startsWith("PROFILE_UPDATE:") ? text : content);
        // Same spoofing guard as the main history load — a client can only
        // legitimately broadcast an update for its own sender identity.
        if (!profile || profile.id !== (raw.senderInboxId as string)) continue;
        const hadProfile = !!getCachedProfile(profile.id);
        const nftImage = isValidNftImage(profile.nftImage) ? profile.nftImage : null;
        cacheProfile(profile.id, { username: profile.username, bio: profile.bio, xAccount: profile.xAccount, walletAddress: profile.walletAddress, tipWallet: profile.tipWallet, location: profile.location, nftImage, legendary: profile.legendary, pushToken: profile.pushToken, expoPushToken: profile.expoPushToken, badges: profile.badges, shopStyles: profile.shopStyles, statusMessage: profile.statusMessage });
        trackUser(profile.id, profile.username);
        if (!hadProfile) newProfiles++;
      } catch { /* skip malformed message */ }
    }

    // 2026-08-07: was every cold launch when 🌍 < 10 — bot only has ~7 pins
    // persisted so the threshold NEVER cleared, flooding bot DMs with
    // LOCATION_SYNC_REQUEST on every relaunch (and the user saw each one
    // live in the bot thread). Bot also broadcasts LOCATION_SYNC on a
    // scheduler + at startup. Cap to once per 24h.
    // 2026-10-24: no longer only when truly empty — a phone missing one or two
    // pins never asked, so its globe showed 17 while the web (fresh, empty,
    // so it asked) showed the bot's full 18 + self. Once a day for everyone.
    // Protocol message is hidden from chat UI (decodeMessage structured list).
    const LOCATION_SYNC_REQ_KEY = "location_sync_request_at_v1";
    const LOCATION_SYNC_COOLDOWN_MS = 24 * 60 * 60 * 1000;
    {
      try {
        const lastRaw = await AsyncStorage.getItem(LOCATION_SYNC_REQ_KEY);
        const lastAt = lastRaw ? parseInt(lastRaw, 10) : 0;
        if (!lastAt || Date.now() - lastAt > LOCATION_SYNC_COOLDOWN_MS) {
          const client = getXmtpClient();
          if (client) {
            const { openOrCreateDm } = await import("@/lib/xmtp");
            const { BOT_INBOX_IDS } = await import("@/lib/constants");
            const dm = await openOrCreateDm(client, BOT_INBOX_IDS[0]);
            await dm.send("LOCATION_SYNC_REQUEST");
            await AsyncStorage.setItem(LOCATION_SYNC_REQ_KEY, String(Date.now()));
            if (__DEV__) console.log("[XMTP] LOCATION_SYNC_REQUEST sent (cooldown-gated, sparse globe)");
          }
        } else if (__DEV__) {
          console.log("[XMTP] LOCATION_SYNC_REQUEST skipped (cooldown)");
        }
      } catch (err) {
        if (__DEV__) console.warn("[XMTP] LOCATION_SYNC_REQUEST failed:", err);
      }
    }

    if (__DEV__) console.log(`[XMTP] backfillProfileHistory: scanned ${rawHistory.length} messages, found ${newProfiles} new profiles, located=${getLocatedUserCount()}`);
    return { scanned: rawHistory.length, newProfiles };
  } catch (err) {
    if (__DEV__) console.warn("[XMTP] backfillProfileHistory failed:", err);
    return { scanned: 0, newProfiles: 0 };
  }
}

/** Authoritative group roster (inboxIds), for diagnostics comparing "who's actually a member" against "whose profile we've cached." */
export async function getGroupMembers(): Promise<string[]> {
  if (!_group) return [];
  try {
    const members = await (_group as any).members();
    return (members as { inboxId: string }[]).map(m => m.inboxId);
  } catch {
    return [];
  }
}

/**
 * 2026-08-05: one-time admin cleanup. Repeated app reinstalls during dev/
 * testing regenerate a brand-new XMTP inboxId per install (traced via
 * `.wallet_profile_index.json` on the bot side — the "wallet-derived,
 * stable inboxId" assumption in addMemberToGroup's doc comment doesn't
 * hold in practice), leaving stale duplicate memberships in the group and
 * inflating MonkeGlobe's roster count (39 raw members vs ~18 real people).
 * The bot's own inbox is deliberately NOT a group admin/superAdmin (so a
 * compromised bot could never unilaterally remove real members), so this
 * can only run from an actual super-admin session — i.e. here, in-app.
 * Gated on a LIVE protocol-level isSuperAdmin(myInboxId) check, not the
 * store's isGroupAdmin flag — that flag is set from AsyncStorage / a
 * remote-config adminInboxId match, both of which go stale across the
 * same reinstall-regenerates-inboxId issue this cleanup exists to fix, so
 * it can't be trusted to reflect this session's real permission. Verifies
 * removal via a real before/after member diff rather than trusting
 * removeMembers' own resolution/rejection, since the underlying binding
 * was observed throwing on genuine successes during a bot-side dry run of
 * the same cleanup.
 */
export async function amISuperAdmin(): Promise<boolean> {
  if (!_group || !_myInboxId) return false;
  try {
    await (_group as any).sync();
    return await (_group as any).isSuperAdmin(_myInboxId);
  } catch {
    return false;
  }
}
const STALE_DUPLICATE_INBOX_IDS = [
  "931475426aed924bc7dd19d9dcee1cab6a74d1ee238a402685888bd66811e20a",
  "ab90147fcca38a9ac72298bb7d265d028789408206129f7ffad8dc2967a1896b",
  "750659281c36bbec23c4be6059c20d637d30061a1b96983fa0a530dc832efdc7",
  "93e0b16c17af07039371943f73017f245b489cae99dc44d5a1bfeb704633bb82",
  "2fb7e9981b03587a83222e3a14687997adb1b262771df9f76a0b000439d593ac",
  "a4810fdd17d217a46aea448f03e25dad7b04214a54f87d43e68f2ce085d54f32",
  "3751b1ad9a7ae974ec002dd4eeaa289d2aa40e8fcb61006ccdfc93665c8f4bb9",
  "6ff1b93028873a9c94eb0cf432ec32568bbc59923ae1d90f89f14d3ebe6c0d48",
  "fe0f8db5db8e875a2a0adf6d7f8cf204d6d3830686f18153d534b61a802aa3ae",
  "ca00886616a8861962ad6fc446cf4dc3422f8ca19fc8a37b8150a1daa4e15e30",
  "43a273a7fcf834f5243f9cc2acd6f266faacf6e32383d8bfdb36207c5225ec75",
  "d913d0a6a2e5720af8015bb2cef3aff5e023528facfe5005152cea5cd0710f71",
];

/**
 * True when Main Chat already has this own message as PUBLISHED since `sinceMs`
 * (a send that timed out but went through) — the outbox drops it instead of
 * sending a duplicate. Unpublished/failed local copies don't count.
 */
export async function ownMessageOnNetwork(content: string, sinceMs: number): Promise<boolean> {
  if (!_group || !_myInboxId) return false;
  const raws: any[] = await (_group as any).messages({ afterNs: sinceMs * 1_000_000 });
  return raws.some((raw) => {
    if (raw.senderInboxId !== _myInboxId || raw.deliveryStatus !== "PUBLISHED") return false;
    return decodeMessage(raw, _myInboxId)?.content === content;
  });
}

export async function pruneStaleDuplicateMembers(): Promise<{ before: number; after: number; removed: number; stillPresent: string[] }> {
  if (!_group) throw new Error("Not connected to chat");
  await (_group as any).sync();
  const beforeIds = ((await (_group as any).members()) as { inboxId: string }[]).map(m => m.inboxId);
  for (const id of STALE_DUPLICATE_INBOX_IDS) {
    try { await (_group as any).removeMembers([id]); } catch { /* verified via real before/after diff below regardless */ }
  }
  await (_group as any).sync();
  const afterIds = ((await (_group as any).members()) as { inboxId: string }[]).map(m => m.inboxId);
  const stillPresent = STALE_DUPLICATE_INBOX_IDS.filter(id => afterIds.includes(id));
  return { before: beforeIds.length, after: afterIds.length, removed: beforeIds.length - afterIds.length, stillPresent };
}

const AK_JOIN_REQUEST_SENT = "xmtp_join_request_sent";
const AK_IS_ADMIN         = "xmtp_is_group_admin";
const AK_APPROVED_IDS     = "xmtp_approved_inbox_ids";
// Inbox IDs we have already shown a "joined" notification for. Tracked
// separately from approvedSet because approval can fail repeatedly (NFT verify,
// already-a-member, network) — without this dedup the same user re-notifies on
// every initialize().
const AK_NOTIFIED_IDS     = "xmtp_notified_inbox_ids";

/**
 * Validate that an nftImage URL is from a legitimate source (Saga Monkes).
 * Accepts: data URIs (base64 from local verification), IPFS gateways, Arweave, Shyft CDN.
 * Rejects: arbitrary URLs that could be non-collection images or malicious.
 */
function isValidNftImage(url: string | null | undefined): boolean {
  if (!url) return false;
  // Data URIs from local verification are always trusted
  if (url.startsWith("data:image/")) return true;
  // Known NFT image hosts
  const trusted = [
    "nftstorage.link", "ipfs.io", "cloudflare-ipfs.com", "gateway.pinata.cloud",
    "arweave.net", "ar-io.net",
    "shyft.to", "cdn.shyft.to",
    "helius-rpc.com", "nft-cdn.helius.xyz",
    "shdw-drive.genesysgo.net",
  ];
  try {
    const host = new URL(url).hostname;
    return trusted.some(t => host === t || host.endsWith("." + t));
  } catch {
    return false;
  }
}

/**
 * Cache of wallet addresses verified to own a Saga Monke.
 * Prevents redundant Helius/Shyft API calls on repeated PROFILE_UPDATE messages.
 * true = wallet owns a Saga Monke, false = does not.
 * Capped at 500 entries with LRU eviction to prevent unbounded growth.
 */
const _verifiedWallets = new Map<string, boolean>();
const MAX_VERIFIED_WALLETS = 500;

/**
 * Background-verify that a wallet owns a Saga Monke NFT. Tries our own MonkeLedger indexer
 * first (cosmetic-only call site, first one staged onto it — see nftVerification.ts's doc
 * comment on checkMonkeLedgerWalletOwnership) and only falls through to the full Helius/etc.
 * chain if MonkeLedger couldn't give a determinate answer. If it doesn't, null out the nftImage
 * in the profile cache.
 */
function bgVerifyWallet(inboxId: string, walletAddress: string): void {
  const cached = _verifiedWallets.get(walletAddress);
  if (cached === true) return;
  if (cached === false) {
    cacheProfile(inboxId, { nftImage: null });
    return;
  }
  const finish = (verified: boolean) => {
    _verifiedWallets.delete(walletAddress);
    _verifiedWallets.set(walletAddress, verified);
    if (_verifiedWallets.size > MAX_VERIFIED_WALLETS) {
      const oldest = _verifiedWallets.keys().next().value;
      if (oldest) _verifiedWallets.delete(oldest);
    }
    if (!verified) {
      console.warn(`[XMTP] Wallet ${walletAddress.slice(0, 8)}… for ${inboxId.slice(0, 8)}… has no Saga Monke — clearing PFP`);
      cacheProfile(inboxId, { nftImage: null });
    }
  };

  checkMonkeLedgerWalletOwnership(walletAddress).then((fromLedger) => {
    if (fromLedger !== null) {
      finish(fromLedger);
      return;
    }
    verifyNFTOwnership(walletAddress)
      .then((result) => finish(result.verified))
      .catch(() => {
        // Network error — leave image for now, re-check on next update
      });
  });
}

/**
 * Bidirectional sync between message senderNft and profile cache.
 * - If message has senderNft.image but cache doesn't, seed the cache (validated).
 * - If message has no senderNft but cache has nftImage, fill it in.
 */
function enrichWithNft(msg: ChatMessage): ChatMessage {
  const cached = getCachedProfile(msg.senderAddress);
  // Seed cache from message if we have a valid image not yet cached
  if (msg.senderNft?.image && !cached?.nftImage && isValidNftImage(msg.senderNft.image)) {
    cacheProfile(msg.senderAddress, { nftImage: msg.senderNft.image });
  }
  if (msg.senderNft) return msg;
  if (cached?.nftImage) {
    return { ...msg, senderNft: { mint: "", name: "", image: cached.nftImage } };
  }
  return msg;
}

export function useXmtp() {
  const { t } = useTranslation();
  const {
    setXmtpClient,
    setMyInboxId,
    setLoading,
    setError,
    setIsGroupMember,
    setIsGroupAdmin,
    setJoinRequests,
    setRemoteGroupId,
  } = useAppStore();
  const { setMessages, addMessage, mergeMessage, upgradeOwnMessage, applyReactionUpdate, setLoadingHistory } =
    useChatStore();

  // Adapts the Zustand `applyReactionUpdate(messages: ChatMessage[])` setter
  // to the updater-function shape applyWithRetry() expects (same shape
  // React's useState setter takes) — lets the retry helper be shared
  // verbatim with useDm.ts/useGroupChat.ts's plain useState-based setters.
  const applyReactionUpdateFn = useCallback(
    (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      applyReactionUpdate(updater(useChatStore.getState().messages));
    },
    [applyReactionUpdate],
  );

  const initialize = useCallback(async () => {
    if (_initRunning) return;
    _initRunning = true;
    if (__DEV__) console.log("[XMTP] initialize() called");
    setLoading(true);
    setError(null);
    // Startup timing (owner: Main Chat took ~1 min to load): each step's ms,
    // sent to Sentry once when the whole load is slow.
    const t0 = Date.now();
    const startedActive = AppState.currentState === "active";
    const marks: Record<string, number> = {};
    const mark = (step: string) => { marks[step] = Date.now() - t0; };
    let afterReady: (() => Promise<void>) | null = null;

    try {
      // Load caches in background — don't block XMTP client boot
      // loadAllTimeUsers seeds from profileCache, so it must run after loadProfileCache
      const cacheReady = loadProfileCache().then(() => Promise.all([loadAllTimeUsers(), loadWeeklyActivity(), loadGlobeRoster()]));

      // ── 1. Boot XMTP client (uses prefetched if available) ─────────────────
      const client = await getOrInitXmtpClient();
      mark("client");

      // Ensure caches are loaded before we start processing messages
      await cacheReady;
      mark("caches");
      if (__DEV__) console.log("[XMTP] client inboxId:", client.inboxId);
      _client = client;
      setXmtpClient(client as unknown as null);
      setMyInboxId(client.inboxId);
      _myInboxId = client.inboxId;

      // Seed own profile into the cache so PFP shows immediately for own messages
      const { wallet, username: ownUsername, verifiedNft: ownNft } = useAppStore.getState();
      cacheProfile(client.inboxId, {
        username: ownUsername ?? undefined,
        nftImage: ownNft?.image ?? null,
      });

      // ── 1b. Save wallet ↔ chat ID ↔ NFT binding ────────────────────────────
      if (wallet?.address && ownNft?.mint) {
        const binding: WalletBinding = {
          walletAddress: wallet.address,
          inboxId: client.inboxId,
          nftMint: ownNft.mint,
          nftName: ownNft.name ?? '',
          verifiedAt: Date.now(),
        };
        saveWalletBinding(binding).catch(() => {});
        if (__DEV__) console.log("[XMTP] Wallet binding saved:", wallet.address.slice(0, 8), "→", client.inboxId.slice(0, 12));
      }

      // ── 2. Fetch remote config (group ID + admin inboxId) ──────────────────
      const config = await fetchAppConfig();
      mark("config");
      setRemoteGroupId(config.globalGroupId);
      if (config.adminInboxId) _adminInboxId = config.adminInboxId;
      if (config.botChannels) {
        useAppStore.getState().setBotChannelIds({
          trades: config.botChannels.trades ?? '',
        });
      }
      if (config.genesisGroupId) {
        useAppStore.getState().setGenesisGroupId(config.genesisGroupId);
      }
      if (__DEV__) console.log("[XMTP] remote config:", config);

      // ── 3. Join the published global group (never create) ──────────────────
      const { group, isNewAdmin } = await getOrCreateGlobalChat(
        client,
        config.globalGroupId
      );
      mark("group");
      _group = group;

      // ── Restore admin flag across restarts ────────────────────────────────
      const storedAdmin = await AsyncStorage.getItem(AK_IS_ADMIN);
      if (storedAdmin === "1") {
        setIsGroupAdmin(true);
      } else if (config.adminInboxId && config.adminInboxId === client.inboxId) {
        // Admin detected by matching inboxId to published remote config.
        await AsyncStorage.setItem(AK_IS_ADMIN, "1");
        setIsGroupAdmin(true);
      }

      if (isNewAdmin) {
        // This client just created the group — persist the admin flag.
        await AsyncStorage.setItem(AK_IS_ADMIN, "1");
        setIsGroupAdmin(true);
        if (__DEV__) console.log("[XMTP] You are the admin (new). Group ID:", (group as any)?.id);
      }

      // ── Admin: ensure bot channels exist & publish config ───────────────
      const isAdmin =
        storedAdmin === "1" ||
        isNewAdmin ||
        !!(config.adminInboxId && config.adminInboxId === client.inboxId);
      if (isAdmin && group) {
        if (__DEV__) console.log("[XMTP] Admin detected — checking bot channels…");
        const mainGroupId = (group as any)?.id ?? config.globalGroupId;
        setRemoteGroupId(mainGroupId);

        // Fail-closed: never mint missing bot channels. Join configured IDs only.
        const existingBotIds = useAppStore.getState().botChannelIds ?? {} as any;
        const channelDefs = [
          { key: "trades", name: "Monke Trades" },
        ] as const;
        const botChannels: Record<string, string> = { ...existingBotIds };

        // Ensure bot is a member of all groups (main + channels)
        // Bot inbox ID from remote config (fallback to hardcoded for offline startup)
        const BOT_INBOX = config?.botInboxId ?? "998001a498174b8a194110ee792b10f97de4965665eaf0d088ed2c71bdf62363";
        const BOT_INBOXES = [BOT_INBOX];
        // Make sure the bot is in the main group and each bot channel. In the
        // background, and only when it's actually missing: an addMembers round
        // trip per group on every admin launch took ~9 s of Main Chat startup
        // (Sentry "Main Chat slow start", 2026-10-25), with the bot already in.
        const ensureBotIn = async (g: any, label: string) => {
          const members: string[] = await g.memberInboxIds().catch(() => []);
          for (const botId of BOT_INBOXES) {
            if (members.includes(botId)) continue;
            try {
              await g.addMembers([botId]);
              if (__DEV__) console.log(`[XMTP] Added ${botId.slice(0, 8)}… to ${label}`);
            } catch { /* not allowed / already added */ }
          }
        };
        // Runs after Main Chat has loaded (below): an addMembers commit at the
        // same time as the group sync can make the sync fail.
        afterReady = async () => {
          await ensureBotIn(group, "main group");
          for (const ch of channelDefs) {
            const chId = botChannels[ch.key];
            if (!chId) continue;
            try {
              const chGroup = await client.conversations.findGroup(chId as any);
              if (chGroup) await ensureBotIn(chGroup, ch.name);
            } catch { /* find failed */ }
          }
        };
      }

      // ── Auto-approve all pending join requests (admin) ───────────────────
      if (isAdmin && group) {
        // Fire-and-forget: approve genuinely new join requests automatically.
        // Tracks approved IDs in AsyncStorage so repeated app opens don't
        // re-notify for users who were already added.
        (async () => {
          try {
            const requests = await fetchJoinRequests(client);
            if (requests.length === 0) return;

            // Filter to only requests that haven't been processed before.
            const approvedRaw = await AsyncStorage.getItem(AK_APPROVED_IDS);
            const approvedSet = new Set<string>(
              approvedRaw ? JSON.parse(approvedRaw) : []
            );
            const notifiedRaw = await AsyncStorage.getItem(AK_NOTIFIED_IDS);
            const notifiedSet = new Set<string>(
              notifiedRaw ? JSON.parse(notifiedRaw) : []
            );
            const newRequests = requests.filter((r) => !approvedSet.has(r.inboxId));

            if (newRequests.length > 0) {
              // Update badge so admin sees how many are waiting.
              setJoinRequests(newRequests);

              // Notify admin only about users we have never notified for before.
              // Persist notifiedSet immediately so a crash mid-loop still suppresses
              // the duplicate alert on next initialize(). One notification per
              // user, personalized with their chosen @username (cached profile
              // fallback when the join request payload doesn't include it).
              const toNotify = newRequests.filter((r) => !notifiedSet.has(r.inboxId));
              if (toNotify.length > 0) {
                for (const r of toNotify) notifiedSet.add(r.inboxId);
                await AsyncStorage.setItem(
                  AK_NOTIFIED_IDS,
                  JSON.stringify([...notifiedSet])
                );
                for (const r of toNotify) {
                  const cached = getCachedProfile(r.inboxId);
                  const handle = r.username || cached?.username;
                  const title = handle
                    ? t("useXmtp.joinedChatWithHandle", { handle })
                    : t("useXmtp.newMonkeJoinedChat");
                  await showLocalNotification(title, t("useXmtp.tapToOpenApp"));
                }
              }

              // Auto-approve each new request.
              // NFT holders are admitted immediately; others are added normally.
              // Only mark as approved if addMemberToGroup actually succeeds.
              for (const req of newRequests) {
                try {
                  // NFT gate: verify the mint belongs to the Saga Monkes collection.
                  // 2026-08-20: was `if (req.nftMint) { verify... }` — a request with
                  // NO mint field skipped verification entirely and fell through to an
                  // unconditional approve. Required and verified now, matching the
                  // bot-side handleJoinRequest fix (xmtpOnlyMonkes.ts) — this closes the
                  // bypass that let a Genesis-only wallet join Main Chat by omitting the mint.
                  if (!req.walletAddress) {
                    if (__DEV__) console.log("[XMTP] No wallet on join request from", req.inboxId, "— skipping auto-approve");
                    continue;
                  }
                  const owns = await verifyNFTOwnership(req.walletAddress);
                  if (!owns.verified) {
                    if (__DEV__) console.log("[XMTP] Wallet does not hold a Saga Monke", req.inboxId, "— skipping auto-approve");
                    continue;
                  }
                  if (__DEV__) console.log("[XMTP] Wallet holds Saga Monke for", req.inboxId, "— auto-admitting");
                  await addMemberToGroup(group as XmtpGroup, req.inboxId);

                  // Also add to all bot channels
                  const channelIds = useAppStore.getState().botChannelIds;
                  if (channelIds) {
                    for (const [name, chId] of Object.entries(channelIds)) {
                      if (!chId) continue;
                      try {
                        const ch = await client.conversations.findGroup(chId as any);
                        if (ch) {
                          await (ch as any).addMembers([req.inboxId]);
                          if (__DEV__) console.log(`[XMTP] Added ${req.inboxId.slice(0, 8)}… to ${name} channel`);
                        }
                      } catch { /* already a member or non-critical */ }
                    }
                  }

                  approvedSet.add(req.inboxId);
                  useAppStore.getState().removeJoinRequest(req.inboxId);
                  if (__DEV__) console.log("[XMTP] Auto-approved:", req.inboxId);
                } catch (approveErr) {
                  if (__DEV__) console.warn("[XMTP] Failed to auto-approve", req.inboxId, approveErr);
                  // Do NOT add to approvedSet — leave visible in admin panel for manual action.
                }
              }

              // Persist updated approved set.
              await AsyncStorage.setItem(
                AK_APPROVED_IDS,
                JSON.stringify([...approvedSet])
              );
              if (__DEV__) console.log(`[XMTP] Auto-approved ${newRequests.length} join request(s).`);
            }
          } catch (err) {
            if (__DEV__) console.warn("[XMTP] Auto-approve failed:", err);
          }
        })();
      }

      if (!group) {
        // Fail-closed: never recreate Main/Trades. Ask admin / send join request.
        if (__DEV__) console.log("[XMTP] Production group not found — join or ask admin (not creating)");
        setIsGroupMember(false);

        if (config.adminInboxId) {
          const lastSentRaw = await AsyncStorage.getItem(AK_JOIN_REQUEST_SENT);
          const lastSent = lastSentRaw ? parseInt(lastSentRaw, 10) : 0;
          const elapsed = Date.now() - lastSent;
          // Re-send every 30s to handle bot restarts / missed DMs
          if (elapsed > 30_000) {
            const { username, verifiedNft, wallet } = useAppStore.getState();
            if (!wallet?.address) {
              // The bot denies JOIN_REQUEST with no wallet outright (see
              // xmtpOnlyMonkes.ts handleJoinRequest — "missing wallet — denying").
              // Sending it anyway just burns the 30s retry window on a request
              // that can never succeed; wait for the wallet to actually sync
              // instead of silently looping forever.
              if (__DEV__) console.warn("[XMTP] Skipping join request — wallet not synced yet");
            } else {
              try {
                await sendJoinRequestDM(
                  client,
                  config.adminInboxId,
                  client.inboxId,
                  username,
                  verifiedNft?.mint ?? null,
                  config.botInboxId ?? null,
                  wallet.address,
                );
                await AsyncStorage.setItem(AK_JOIN_REQUEST_SENT, String(Date.now()));
                if (__DEV__) console.log("[XMTP] Join request DM sent to bot (nft:", verifiedNft?.mint ?? "none", ")");
              } catch (err) {
                if (__DEV__) console.warn("[XMTP] Could not send join request DM:", err);
                // Was __DEV__-only — a failed send in a production build was
                // completely invisible, leaving the user stuck on "Joining
                // OnlyMonkes… Hang tight!" with zero signal anything went
                // wrong. Confirmed as a real-world hang 2026-08-25 (though
                // that specific case was a stale-APK payload-format mismatch,
                // not this catch — this covers the DM-send-itself-fails case).
                toast.error(t("useXmtp.joinRetrying"));
              }
            }
          }
        }

        setLoading(false);
        return;
      }

      // ── 4. Load message history ────────────────────────────────────────────
      // Use _group (module-level) which is set by both normal path and admin self-heal
      const activeGroup = _group!;
      setIsGroupMember(true);
      setLoadingHistory(true);

      // Load cached main chat messages immediately so Shared Images/Links are available
      try {
        const cached = await loadCachedMessages("main_chat");
        if (cached.length > 0) {
          cached.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
          setMessages(cached);
        }
      } catch { /* non-critical */ }
      // First sync the group to pull its latest messages from the network.
      // Then syncAllConversations triggers the epoch update for fresh installs
      // (new installation key needs the group to propagate its latest epoch).
      // The history read needs this group's sync; syncAll (every DM and group)
      // took ~13 s on the owner's Seeker and isn't needed for Main Chat, so it
      // gets 2 s more and then finishes in the background (the DM screen syncs
      // its own list).
      mark("beforeSync");
      // A failed or slow sync shows the messages already on the device instead
      // of failing the whole start (the stream and later resyncs catch up).
      // Sentry timings (2026-10-26): with a backlog the group sync ran past its
      // 15 s limit on every start, so Main Chat waited 15 s for nothing. Now it
      // waits at most 3 s, shows the device's messages, and the sync keeps going
      // in the background; whatever it brings is merged in when it lands.
      const rawGroupSync: Promise<unknown> = (activeGroup as any).sync();
      const groupSync = rawGroupSync.then(() => mark("groupSync"), (e) => { mark("groupSyncFailed"); console.warn("[XMTP] group.sync failed:", (e as Error)?.message); });
      const allSync = withTimeout(client.conversations.syncAllConversations(["allowed", "unknown"] as any), 15_000, "syncAll")
        .then(() => mark("syncAll"), () => mark("syncAllFailed"));
      await Promise.race([groupSync, new Promise((r) => setTimeout(r, 3_000))]);
      const syncedBeforeHistory = marks.groupSync !== undefined;
      // Fetch only last 24 hours of messages — reduced from 48h to cut PRESENCE
      // heartbeat flood in half (~50% fewer messages to decode on startup).
      const ONE_DAY_NS = 24 * 60 * 60 * 1_000_000_000;
      const afterNs = (Date.now() * 1_000_000) - ONE_DAY_NS;
      const rawHistory: any[] = await (activeGroup as any).messages({ afterNs });
      mark("history");

      // ── Reconstruct deletions from history ───────────────────────────────
      // A device that was offline/fresh-installed when a DELETE: broadcast
      // went out never persisted it locally — without this, the deleted
      // message would resurface once on this device's first sync. Authorize
      // the same way the live stream handler does: requester must be the
      // target's original sender, or the app admin.
      //
      // 2026-07-10: folded into the seedProfilesAndEvents loop below instead
      // of its own separate pass — that loop already calls raw.content() on
      // every message for PROFILE_UPDATE/EVENT/etc. detection, so scanning
      // for DELETE: here too is free. A standalone pass over the full 24h
      // history (re-decoding every message a second time) was adding a full
      // blocking scan to the startup critical path before any messages could
      // render. markMessageDeleted() writes are now batched with Promise.all
      // after the loop instead of sequentially awaited inside it.
      await loadDeletedMessageIds();
      const senderById = new Map<string, string>(rawHistory.map((raw: any) => [raw.id, raw.senderInboxId as string]));
      const pendingDeletes: string[] = [];

      // ── Helper: seed profile cache + events from raw messages ────────────
      const seedProfilesAndEvents = async (raws: any[]) => {
        // Iterate oldest-first so later (newer) PROFILE_UPDATEs win.
        for (const raw of [...raws].reverse()) {
          try {
            let content = raw.content();
            // Normalize: XMTP SDK may return { text: "..." } instead of raw string
            if (content && typeof content === "object" && typeof (content as any).text === "string") {
              content = (content as any).text;
            }
            if (typeof content === "string" && content.startsWith("DELETE:")) {
              const targetId = parseDeleteMessage(content);
              if (targetId && !isMessageDeleted(targetId)) {
                const requester = raw.senderInboxId as string;
                const targetSender = senderById.get(targetId);
                if (requester === config.adminInboxId || targetSender === requester) {
                  pendingDeletes.push(targetId);
                }
              }
            } else if (typeof content === "string" && content.startsWith("PROFILE_UPDATE:")) {
              const profile = parseProfileUpdate(content);
              // profile.id is attacker-controlled message content, not a
              // cryptographic identity — a client can only ever legitimately
              // broadcast an update for its OWN sender identity. Without this
              // check, anyone can spoof a PROFILE_UPDATE with id set to
              // another user's inboxId (e.g. the admin's) and have it cached
              // as that user's real profile — including a bogus nftImage —
              // since the isRemote-gated verification below only runs when
              // the (forgeable) id differs from the reader's own inboxId.
              if (profile && profile.id !== (raw.senderInboxId as string)) {
                if (__DEV__) console.warn("[XMTP] Dropped spoofed PROFILE_UPDATE — id != senderInboxId", profile.id, raw.senderInboxId);
              } else if (profile) {
                const nftImage = isValidNftImage(profile.nftImage) ? profile.nftImage : null;
                cacheProfile(profile.id, { username: profile.username, bio: profile.bio, xAccount: profile.xAccount, walletAddress: profile.walletAddress, tipWallet: profile.tipWallet, location: profile.location, nftImage, legendary: profile.legendary, pushToken: profile.pushToken, expoPushToken: profile.expoPushToken, badges: profile.badges, shopStyles: profile.shopStyles, statusMessage: profile.statusMessage });
                trackUser(profile.id, profile.username);
                // Cross-device sync: same wallet, different device → merge banana + shop
                const isRemote = profile.id !== _myInboxId;
                if (isRemote) {
                  // Only my own inboxes (signature-verified /myinboxes or used on this phone) —
                  // PROFILE_UPDATE `w` is typed by the sender and proves nothing.
                  if (isMineInbox(raw.senderInboxId as string, _myInboxId)) {
                    (async () => {
                      try {
                        if (profile.bananaBalance != null) {
                          const newBal = await mergeBananaBalance(profile.bananaBalance);
                          useAppStore.getState().setBananaBalance(newBal);
                        }
                        if (profile.shopOwned?.length) {
                          const changed = await mergeOwnedItems(profile.shopOwned, profile.pfpBindings);
                          if (changed) {
                            const styles = await getEquippedStyles();
                            useAppStore.getState().setShopStyles(styles);
                          }
                        }
                      } catch { /* non-critical */ }
                    })();
                  }
                }
              }
            } else if (typeof content === "string" && content.startsWith("EVENT:")) {
              try {
                const event = parseEventMessage(content);
                if (event) await saveEvent(event);
              } catch { /* ignore */ }
            } else if (typeof content === "string" && content.startsWith("LOCATION_SYNC:")) {
              // Bot broadcasts all known user locations (every 12h + on demand)
              if (isBotSender(raw.senderInboxId as string)) try {
                const locs = JSON.parse(content.slice("LOCATION_SYNC:".length));
                const n = applyLocationSync(locs as Record<string, { u?: string; loc?: string; ni?: string }>);
                if (__DEV__) console.log(`[XMTP] Location sync: updated ${n} users`);
              } catch { /* ignore */ }
            } else if (typeof content === "string" && content.startsWith("POLL_OPEN:")) {
              // A poll that opened while the app was closed: show it once on open, as long as
              // it's still running and this phone hasn't voted (the live stream does the rest).
              if (isBotSender(raw.senderInboxId as string)) (async () => {
                try {
                  const { parsePollOpen, markPollSeenIfFirstTime, getMyVote } = await import("@/lib/poll");
                  const data = parsePollOpen(content);
                  if (!data || data.resolvesAt <= Date.now() || await getMyVote(data.id)) return;
                  useAppStore.getState().rememberOpenPoll(data);
                  if (await markPollSeenIfFirstTime(`open-${data.id}`)) useAppStore.getState().setActivePoll(data);
                } catch { /* ignore */ }
              })();
            } else if (typeof content === "string" && content.startsWith("RSVP:")) {
              processRsvpMessage(content).catch(() => {});
            } else if (typeof content === "string" && (
              content.startsWith("NFT_LIST:") || content.startsWith("NFT_DELIST:")
            )) {
              // Rebuilding listing state from Main Chat history on load — only list/delist ever
              // appear here (bid/accept/swap/complete are private DMs, see the live-stream
              // handler's doc comment below for why).
              const market = parseMarketplaceMessage(content);
              if (market) {
                const from = raw.senderInboxId as string;
                switch (market.type) {
                  case 'list': addListing({ ...market.data, sellerInboxId: from }); break;
                  case 'delist': delistFrom(market.data.listingId, from); break;
                  default: break;
                }
              }
            } else if (typeof content === "string" && content.startsWith("LIVE_ROOM:")) {
              try {
                const data = parseLiveRoomMessage(content);
                if (data) {
                  if (data.active) {
                    useAppStore.getState().setActiveLiveRoom({ ...data, participantCount: 1 });
                  } else {
                    const current = useAppStore.getState().activeLiveRoom;
                    if (current?.id === data.id) useAppStore.getState().setActiveLiveRoom(null);
                  }
                }
              } catch { /* ignore */ }
            }
            // 2026-07-18: BANANA_BET_OPEN:/BANANA_BET_SETTLED: no longer render
            // an inline pill on history replay (or anywhere in Main Chat) —
            // BananaBetPopup/BananaBetResultPopup are the only surface now.
            // Falling through here without a match is intentional: these
            // message types are already in the system-prefix filter list, so
            // simply not handling them means they're silently dropped, same
            // as any other filtered system message. POLL_RESULT: (2026-07-20)
            // follows the same pattern — live-stream only. POLL_OPEN: is handled
            // above for polls still running when the app opens (2026-11-07).
          } catch { /* skip */ }
        }
      };

      // ── Helper: check if raw content is a reaction (native or legacy) ──
      const isReactionContent = (content: unknown): boolean => {
        if (typeof content === "string") return content.startsWith("REACT:");
        if (content && typeof content === "object") return !!((content as any).reaction || (content as any).reactionV2);
        return false;
      };

      const getReactionTargetId = (content: unknown): string => {
        if (typeof content === "string" && content.startsWith("REACT:")) return content.split(":")[2] ?? "";
        if (content && typeof content === "object") {
          const r = (content as any).reaction ?? (content as any).reactionV2;
          if (r) return r.reference ?? "";
        }
        return "";
      };

      // ── Helper: decode messages + apply reactions/edits ────────────────
      const decodeAndEnrich = (raws: any[]): ChatMessage[] => {
        // Separate content messages from reactions/edits to avoid O(n²) re-scan
        const contentRaws: any[] = [];
        const reactionRaws: any[] = [];
        for (const raw of raws) {
          try {
            const content = raw.content();
            // Native or legacy reaction
            if (isReactionContent(content)) {
              reactionRaws.push(raw);
              trackActivity(raw.senderInboxId as string, 'given');
              continue;
            }
            // Legacy sticker reaction / edit / translation (still string-based)
            if (typeof content === "string") {
              if (content.startsWith("STICKER_REACT:") || content.startsWith("EDIT:") || content.startsWith("TRANSLATION:")) {
                reactionRaws.push(raw);
                continue;
              }
            }
            contentRaws.push(raw);
          } catch { /* skip */ }
        }

        // Process banana grants from history (deduped by message ID)
        for (const raw of contentRaws) {
          try {
            const c = raw.content();
            if (typeof c === "string" && c.startsWith("BANANA_GRANT:")) {
              processBananaGrant(raw.id as string, c, raw.senderInboxId as string, _myInboxId, false).catch(() => {});
            }
          } catch { /* skip */ }
        }

        // Process gift items from history (recipient may have been offline when sent)
        for (const raw of contentRaws) {
          try {
            const c = raw.content();
            if (typeof c === "string" && c.startsWith("GIFT_ITEM:")) {
              const sender = raw.senderInboxId as string;
              if (!isAdminSender(sender, _adminInboxId) && !isBotSender(sender)) continue;
              const payload = JSON.parse(c.slice("GIFT_ITEM:".length));
              const { recipientInboxId, itemId } = payload as { recipientInboxId: string; itemId: string };
              if (recipientInboxId === _myInboxId && findShopItem(itemId)) {
                // Fire-and-forget — async but non-blocking for history decode.
                // Adds only: re-equipping on every history load would undo the user's own choice.
                (async () => {
                  try {
                    await addOwnedItem(itemId);
                    const styles = await getEquippedStyles();
                    useAppStore.getState().setShopStyles(styles);
                    applyThemeFromShop(styles);
                  } catch { /* skip */ }
                })();
              }
            }
          } catch { /* skip */ }
        }

        // Decode only content messages (skip system prefixes like TYPING, PRESENCE, etc.)
        let decoded = contentRaws
          .map((m) => decodeMessage(m, _myInboxId))
          .filter(Boolean) as ChatMessage[];

        // Resolve native reply targets (fill in replyTo.content from referenced messages)
        decoded = resolveReplyTargets(decoded);

        // Build sender map for activity tracking
        const _msgSenderMap = new Map<string, string>(decoded.map(m => [m.id, m.senderAddress]));

        // Track reaction targets
        for (const raw of reactionRaws) {
          try {
            const content = raw.content();
            const targetId = getReactionTargetId(content);
            if (targetId) {
              const targetSender = _msgSenderMap.get(targetId);
              if (targetSender) trackActivity(targetSender, 'received');
            }
          } catch { /* skip */ }
        }

        // Trim to most recent 150 BEFORE applying reactions (big perf win)
        // rawHistory arrives newest-first from XMTP, so decoded is also newest-first.
        // slice(0, 150) keeps the 150 newest, then reverse for oldest-first processing.
        decoded = decoded.slice(0, 150);
        decoded.reverse();
        const recentIds = new Set(decoded.map(m => m.id));

        // Apply reactions/edits only to the 50 visible messages
        for (const raw of reactionRaws) {
          try {
            const content = raw.content();
            if (isReactionContent(content)) {
              decoded = applyReaction(decoded, raw, _myInboxId);
            } else if (typeof content === "string" && content.startsWith("STICKER_REACT:")) {
              decoded = applyStickerReaction(decoded, raw, _myInboxId);
            } else if (typeof content === "string" && content.startsWith("EDIT:")) {
              decoded = applyEdit(decoded, raw);
            } else if (typeof content === "string" && content.startsWith("TRANSLATION:")) {
              // Spoof guard — only the bot may broadcast a translation.
              if (BOT_INBOX_IDS.includes(raw.senderInboxId as string)) {
                decoded = applyTranslation(decoded, raw);
              }
            }
          } catch { /* skip */ }
        }

        for (const msg of decoded) {
          trackUser(msg.senderAddress, msg.senderUsername);
          trackActivity(msg.senderAddress, 'sent');
        }

        return decoded.map(enrichWithNft).reverse();
      };

      // ── Seed profiles + decode all 50 messages ──────────────────────────
      await seedProfilesAndEvents(rawHistory);
      if (pendingDeletes.length > 0) {
        await Promise.all(pendingDeletes.map(id => markMessageDeleted(id))).catch(() => {});
      }
      const recentMessages = filterDeleted(decodeAndEnrich(rawHistory));
      // Newest-first for inverted FlashList (index 0 = visual bottom)
      recentMessages.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());

      if (recentMessages.length > 0) {
        // Union-merge with everything already in the store. The store on entry
        // may contain (a) cached messages loaded at line 673 — including media/
        // links older than the 24h history window, (b) messages that arrived
        // via the live stream between cache-load and now, and (c) optimistic
        // bubbles awaiting confirmation. All three were being silently dropped
        // by the old replace-with-merge logic, which is the "messages lost on
        // reopen" bug. Preserve everything not present in the history batch,
        // then drop in the freshly-decoded history (which carries reactions /
        // edits applied above) as the authoritative copy for that window.
        //
        // BUT: optimistic (opt-*) bubbles created by THIS device for own
        // messages will NOT match the real on-chain ID — different IDs, same
        // content. The filter below explicitly drops opt-* bubbles when a
        // matching real message exists in recentMessages (same sender +
        // same content + sentAt within 30s, wider than mergeMessage's 3s
        // because the cached opt-* can be reloaded much later than the
        // network roundtrip). Fixes the "own message duplicated after
        // reopen" bug — 2026-05-18.
        const existing = useChatStore.getState().messages;
        const historyIds = new Set(recentMessages.map(m => m.id));
        const preserved = existing.filter(m => {
          if (historyIds.has(m.id)) return false;
          if (m.id.startsWith('opt-')) {
            const realMatch = recentMessages.find(real =>
              real.senderAddress === m.senderAddress &&
              real.content === m.content &&
              Math.abs(real.sentAt.getTime() - m.sentAt.getTime()) < 30_000
            );
            if (realMatch) return false;
          }
          return true;
        });
        let merged = [...preserved, ...recentMessages];
        merged.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
        // Cap at 300 to mirror chatStore.mergeMessage's cap and keep memory
        // bounded on 8GB devices — newest 300 wins.
        if (merged.length > 300) merged = merged.slice(0, 300);
        setMessages(merged);
        // Persist the deduped set back to disk so future cold starts don't
        // re-resurrect the opt-* that already merged with the real ID. Skips
        // the optimistic ghost forever after the first reopen.
        saveCachedMessages("main_chat", merged).catch(() => {});
      }
      // If network returned 0 visible messages, keep the cached set already
      // loaded at line 553 — don't overwrite with empty array.
      setLoadingHistory(false); // UI is ready
      mark("ready");
      if (afterReady) void (afterReady as () => Promise<void>)().catch(() => {});
      // The group sync was still running when the history was read: merge what it
      // brings once it lands (same rules as syncMessages: own messages only
      // upgrade their optimistic bubble).
      if (!syncedBeforeHistory) {
        void groupSync.then(async () => {
          if (marks.groupSync === undefined) return; // the sync failed; the stream and resyncs catch up
          try {
            const late: any[] = await (activeGroup as any).messages({ afterNs });
            const { _msgIdSet } = useChatStore.getState();
            const lateMsgs = filterDeleted(resolveReplyTargets(
              late.map((m) => decodeMessage(m, _myInboxId)).filter((m): m is ChatMessage => !!m && !_msgIdSet.has(m.id)),
            )).reverse();
            for (const m of lateMsgs) {
              if (m.senderAddress === _myInboxId) upgradeOwnMessage(enrichWithNft(m));
              else mergeMessage(enrichWithNft(m));
            }
            mark("lateMerge");
          } catch { /* the stream and resyncs catch up */ }
        });
      }
      // Only a start that ran in the foreground the whole time: one begun in the
      // background and finished after the user came back counted the time away
      // (ONLYMONKES-14, "315s").
      if (marks.ready > 15_000 && startedActive && _lastBackgroundAt < t0 && _lastForegroundAt < t0 && AppState.currentState === "active") {
        Sentry.captureMessage(`Main Chat slow start: ${Math.round(marks.ready / 1000)}s`, { level: "warning", extra: { ...marks, history: rawHistory.length } });
      }

      // ── Reconstruct pinned messages from history ──────────────────────────
      // PIN/UNPIN system messages in history must be replayed so all users see
      // the same pinned state (not just the device that originally pinned).
      try {
        // Collect PIN actions and the message IDs they target
        const pinActions: { messageId: string; action: 'pin' | 'unpin'; sender: string }[] = [];
        const targetIds = new Set<string>();
        for (const raw of [...rawHistory].reverse()) {
          try {
            const content = raw.content();
            if (typeof content === "string" && content.startsWith("PIN:") && isAdminSender(raw.senderInboxId as string, _adminInboxId)) {
              const pin = parsePinMessage(content);
              if (pin) {
                pinActions.push({ ...pin, sender: raw.senderInboxId as string });
                if (pin.action === "pin") targetIds.add(pin.messageId);
              }
            }
          } catch { /* skip */ }
        }
        // Only decode the specific messages that were pinned (not all 3000)
        if (pinActions.length > 0) {
          const msgById = new Map<string, ChatMessage>();
          if (targetIds.size > 0) {
            for (const raw of rawHistory) {
              try {
                if (targetIds.has(raw.id)) {
                  const decoded = decodeMessage(raw, _myInboxId);
                  if (decoded) msgById.set(decoded.id, decoded);
                }
              } catch { /* skip */ }
            }
          }
          for (const pa of pinActions) {
            if (pa.action === "pin") {
              const target = msgById.get(pa.messageId);
              if (target) await pinMessage(target, pa.sender);
            } else {
              await unpinMessage(pa.messageId);
            }
          }
        }
      } catch { /* non-critical */ }

      // Persist to cache (capped at 50 by messageCache)
      if (recentMessages.length > 0) {
        saveCachedMessages("main_chat", recentMessages).catch(e => { if (__DEV__) console.warn("[XMTP] cache save failed:", e); });
      }

      // ── 5. Stream incoming messages ────────────────────────────────────────
      _unsubscribeStream?.();
      _botChannelUnsubs.forEach(u => u());
      _botChannelUnsubs = [];
      _streamAlive = false;

      const unsub = await (activeGroup as any).streamMessages(async (raw: any) => {
        // Stream is healthy — we just received a message. Mark alive even if
        // the content fails to decode below; that's a per-message issue, not
        // a stream-level failure.
        _streamAlive = true;
        _lastStreamEvent = Date.now();
        let content: unknown;
        try {
          content = raw.content();
          // Normalize: XMTP SDK may return { text: "..." } object instead of raw string
          if (content && typeof content === "object" && typeof (content as any).text === "string") {
            content = (content as any).text;
          }
        } catch {
          return;
        }
        // Top-level error boundary — prevents stream crash from killing all message processing
        try {

        // Notify the message owner when someone else reacts to their message.
        // Fires for both emoji REACT and sticker STICKER_REACT. Skips self-
        // reactions, respects the user's global notificationsEnabled toggle.
        const notifyMyMessageReaction = (
          targetId: string,
          reactorInboxId: string,
          reactionLabel: string,
        ) => {
          if (!targetId || !reactorInboxId || reactorInboxId === _myInboxId) return;
          const { messages: msgs } = useChatStore.getState();
          const targetMsg = msgs.find(m => m.id === targetId);
          if (!targetMsg || targetMsg.senderAddress !== _myInboxId) return;
          const { notificationsEnabled } = useAppStore.getState();
          if (!notificationsEnabled) return;
          const reactorProfile = getCachedProfile(reactorInboxId);
          const reactorName = reactorProfile?.username ?? reactorInboxId.slice(0, 8);
          showLocalNotification(
            t("useXmtp.reactedToYourMessage", { name: reactorName }),
            reactionLabel,
            CH_SOCIAL,
          ).catch(() => {});
        };

        // Native or legacy reaction
        if (isReactionContent(content)) {
          const targetId = getReactionTargetId(content);
          trackActivity(raw.senderInboxId as string, 'given');
          const { messages } = useChatStore.getState();
          if (targetId) {
            const targetMsg = messages.find(m => m.id === targetId);
            if (targetMsg) trackActivity(targetMsg.senderAddress, 'received');
          }
          applyWithRetry(m => applyReaction(m, raw, _myInboxId), applyReactionUpdateFn);
          // Pull the emoji from the raw content for the notification body.
          let emoji = "";
          if (typeof content === "string" && content.startsWith("REACT:")) {
            emoji = content.split(":")[1] ?? "";
          } else if (content && typeof content === "object") {
            const r = (content as any).reaction ?? (content as any).reactionV2;
            if (r?.content) emoji = String(r.content);
          }
          notifyMyMessageReaction(targetId, raw.senderInboxId as string, emoji ? `(${emoji})` : "(reaction)");
          return;
        }

        if (typeof content === "string" && content.startsWith("STICKER_REACT:")) {
          if (!shouldApplyStickerReaction(raw, content, _myInboxId)) return;
          applyWithRetry(m => applyStickerReaction(m, raw, _myInboxId), applyReactionUpdateFn);
          // STICKER_REACT format: STICKER_REACT:<url>:<targetId>. URL contains
          // colons (https://) so split on LAST colon to get targetId.
          const withoutPrefix = content.slice("STICKER_REACT:".length);
          const lastColon = withoutPrefix.lastIndexOf(":");
          const targetId = lastColon >= 0 ? withoutPrefix.slice(lastColon + 1) : "";
          if (lastColon > 0) ExpoImage.prefetch(withoutPrefix.slice(0, lastColon)).catch(() => {});
          notifyMyMessageReaction(targetId, raw.senderInboxId as string, "(MonkeSticker)");
          return;
        }

        if (typeof content === "string" && content.startsWith("EDIT:")) {
          const { messages } = useChatStore.getState();
          const updated = applyEdit(messages, raw);
          applyReactionUpdate(updated);
          return;
        }

        if (typeof content === "string" && content.startsWith("TRANSLATION:")) {
          // Spoof guard — only the bot may broadcast a translation.
          if (BOT_INBOX_IDS.includes(raw.senderInboxId as string)) {
            const { messages } = useChatStore.getState();
            const updated = applyTranslation(messages, raw);
            applyReactionUpdate(updated);
          }
          return;
        }

        if (typeof content === "string" && content.startsWith("TYPING:")) {
          // Format: TYPING:<inboxId>:<username>
          const parts = content.split(":");
          const typerId = parts[1] ?? (raw.senderInboxId as string);
          const typerUsername = parts[2] || undefined;
          // Ignore own typing signals
          if (typerId && typerId !== _myInboxId) {
            useChatStore.getState().setTypingUser(typerId, typerUsername);
            // Auto-clear after 4 s of silence
            setTypingTimeout(
              typerId,
              setTimeout(() => {
                useChatStore.getState().clearTypingUser(typerId);
                _typingTimeouts.delete(typerId);
              }, 4000)
            );
          }
          return;
        }

        if (typeof content === "string" && content.startsWith("PROFILE_UPDATE:")) {
          const profile = parseProfileUpdate(content);
          // profile.id is attacker-controlled message content, not a
          // cryptographic identity — see matching guard in seedProfilesAndEvents
          // above for the full spoofing scenario this closes.
          if (profile && profile.id !== (raw.senderInboxId as string)) {
            if (__DEV__) console.warn("[XMTP] Dropped spoofed PROFILE_UPDATE — id != senderInboxId", profile.id, raw.senderInboxId);
            return;
          }
          if (profile) {
            // Remote users must provide nftMint for PFP verification
            const isRemote = profile.id !== _myInboxId;
            const nftImage = isValidNftImage(profile.nftImage)
              ? (isRemote && !profile.nftMint ? null : profile.nftImage)
              : null;
            cacheProfile(profile.id, { username: profile.username, bio: profile.bio, xAccount: profile.xAccount, walletAddress: profile.walletAddress, tipWallet: profile.tipWallet, location: profile.location, nftImage, legendary: profile.legendary, pushToken: profile.pushToken, expoPushToken: profile.expoPushToken, badges: profile.badges, shopStyles: profile.shopStyles, statusMessage: profile.statusMessage });
            // Background-verify NFT mint belongs to Saga Monkes collection
            if (nftImage && profile.nftMint && isRemote) {
              verifyNftMintInCollection(profile.nftMint).then((valid) => {
                if (!valid) cacheProfile(profile.id, { nftImage: null });
              }).catch(() => {});
            }
            trackUser(profile.id, profile.username);
            // Cross-device sync: same wallet, different device → merge banana + shop
            if (isRemote) {
              // Only my own inboxes — PROFILE_UPDATE `w` is typed by the sender and proves nothing.
              if (isMineInbox(raw.senderInboxId as string, _myInboxId)) {
                (async () => {
                  try {
                    if (profile.bananaBalance != null) {
                      const newBal = await mergeBananaBalance(profile.bananaBalance);
                      useAppStore.getState().setBananaBalance(newBal);
                    }
                    if (profile.shopOwned?.length) {
                      const changed = await mergeOwnedItems(profile.shopOwned, profile.pfpBindings);
                      if (changed) {
                        const styles = await getEquippedStyles();
                        useAppStore.getState().setShopStyles(styles);
                      }
                    }
                  } catch { /* non-critical */ }
                })();
              }
            }
          }
          return;
        }

        // ── GIFT_ITEM — admin grants a shop item to a specific user ────────
        if (typeof content === "string" && content.startsWith("GIFT_ITEM:")) {
          try {
            const payload = JSON.parse(content.slice("GIFT_ITEM:".length));
            const { recipientInboxId, itemId, from } = payload as { recipientInboxId: string; itemId: string; from?: string };
            const giftSender = raw.senderInboxId as string;
            const trusted = isAdminSender(giftSender, _adminInboxId) || isBotSender(giftSender);
            if (trusted && recipientInboxId === _myInboxId && findShopItem(itemId)) {
              const { addOwnedItem, equipItem: equipShopItem, getEquippedStyles: getStyles, findShopItem } = await import("@/lib/bananaShop");
              const { applyThemeFromShop } = await import("@/lib/shopTheme");
              await addOwnedItem(itemId);
              await equipShopItem(itemId);
              const styles = await getStyles();
              useAppStore.getState().setShopStyles(styles);
              applyThemeFromShop(styles);
              const catalogItem = findShopItem(itemId);
              const fallbackName = itemId.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase());
              const itemName = catalogItem
                ? t(`shopItems.${catalogItem.id}.name`, { defaultValue: catalogItem.name })
                : fallbackName;
              showGlassAlert(t("useXmtp.giftReceived"), t("useXmtp.giftReceivedBody", { from: from ?? t("useXmtp.admin"), itemName }));
              if (__DEV__) console.log(`[GIFT] Received ${itemId} from ${from ?? "unknown"}`);
            }
          } catch (e) { if (__DEV__) console.warn("[GIFT] Failed to process gift:", e); }
          return;
        }

        if (typeof content === "string" && content.startsWith("LOCATION_SYNC:")) {
          if (!isBotSender(raw.senderInboxId as string)) return;
          try {
            const locs = JSON.parse(content.slice("LOCATION_SYNC:".length));
            applyLocationSync(locs as Record<string, { u?: string; loc?: string; ni?: string }>);
          } catch { /* ignore */ }
          return;
        }

        if (typeof content === "string" && content.startsWith("EVENT:")) {
          try {
            const event = parseEventMessage(content);
            if (event) {
              await saveEvent(event);
              useAppStore.getState().addCalendarEvent(event);
              useAppStore.getState().incrementCommunityBadge('events');
            }
          } catch { /* ignore */ }
          return;
        }

        // ── Deleted messages ──────────────────────────────────────────────────
        // Authorize on the RECEIVING end too — the sending client's UI only
        // shows the Delete button for own/admin messages, but that's not
        // enforceable on a decentralized log, so a raw DELETE: request must
        // still prove the requester is either the app admin or the target's
        // original sender before we honor it.
        if (typeof content === "string" && content.startsWith("DELETE:")) {
          const targetId = parseDeleteMessage(content);
          if (targetId && !isMessageDeleted(targetId)) {
            const requester = raw.senderInboxId as string;
            const target = useChatStore.getState().messages.find(m => m.id === targetId);
            const authorized = requester === _adminInboxId || (!!target && target.senderAddress === requester);
            if (authorized) {
              await markMessageDeleted(targetId);
              useChatStore.getState().removeMessage(targetId);
            }
          }
          return;
        }

        // ── Pinned messages ──────────────────────────────────────────────────
        if (typeof content === "string" && content.startsWith("PIN:")) {
          const pin = parsePinMessage(content);
          if (pin && isAdminSender(raw.senderInboxId as string, _adminInboxId)) {
            if (pin.action === 'pin') {
              const { messages } = useChatStore.getState();
              const target = messages.find(m => m.id === pin.messageId);
              if (target) {
                await pinMessage(target, raw.senderInboxId as string);
              }
            } else {
              await unpinMessage(pin.messageId);
            }
          }
          return;
        }

        // ── Presence heartbeat ──────────────────────────────────────────────
        if (typeof content === "string" && content.startsWith("PRESENCE:")) {
          const presence = parsePresenceMessage(content);
          if (presence && presence.inboxId === raw.senderInboxId) updatePresence(presence.inboxId, presence.timestamp);
          return;
        }

        // ── Banana grant (bot → users, deduped) ────────────────────────────
        if (typeof content === "string" && content.startsWith("BANANA_GRANT:")) {
          processBananaGrant(raw.id as string, content, raw.senderInboxId as string, _myInboxId, true).catch(() => {});
          return;
        }

        // ── Badge grant (bot → specific user, e.g. top_trader_recruit) ─────
        // Format: BADGE_GRANT:<badgeId>:<targetInboxId>
        if (typeof content === "string" && content.startsWith("BADGE_GRANT:")) {
          const parts = content.slice("BADGE_GRANT:".length).split(":");
          const badgeId = parts[0]?.trim();
          const targetInbox = parts[1]?.trim();
          if (isBotSender(raw.senderInboxId as string) && badgeId && targetInbox && _myInboxId && targetInbox === _myInboxId) {
            const earned = grantSpecialBadge(badgeId);
            if (earned) {
              toast.success(t("useXmtp.badgeEarned", { emoji: earned.emoji, name: earned.name }));
              // Mirror onto profile so others see it on next PROFILE_UPDATE
              try {
                const prev = getCachedProfile(_myInboxId);
                const badges = Array.from(new Set([...(prev?.badges ?? []), badgeId]));
                cacheProfile(_myInboxId, { badges });
              } catch { /* non-fatal */ }
            }
          }
          return;
        }

        // ── Event RSVP ──────────────────────────────────────────────────────
        if (typeof content === "string" && content.startsWith("RSVP:")) {
          processRsvpMessage(content).catch(() => {});
          return;
        }

        // ── Thread replies ──────────────────────────────────────────────────
        if (typeof content === "string" && content.startsWith("THREAD:")) {
          const thread = parseThreadMessage(content);
          if (thread) {
            const { messages, addThreadMessage } = useChatStore.getState();
            const parent = messages.find(m => m.id === thread.parentMessageId);
            trackThreadReply(
              thread.parentMessageId,
              raw.senderInboxId as string,
              parent?.content,
              parent?.senderUsername,
            );
            // Store thread reply as a ChatMessage so ThreadScreen can display it
            const threadMsg: ChatMessage = {
              id: raw.id as string,
              senderAddress: raw.senderInboxId as string,
              senderUsername: thread.username,
              content: thread.content,
              sentAt: raw.sentAtNs ? new Date(Number(raw.sentAtNs) / 1_000_000) : new Date(),
              reactions: {},
              status: 'sent',
            };
            addThreadMessage(thread.parentMessageId, threadMsg);
          }
          return;
        }

        // ── NFT Marketplace messages (public ones only) ─────────────────────
        // 2026-09-13: bid/bid_cancel/offer/accept/swap/complete moved to private DMs (see
        // sendRawToDm call sites in MarketplaceScreen.tsx + the streamAllMessages handler
        // above for the off-screen DM case) — every bid amount, wallet address, and the signed
        // swap transaction itself used to be broadcast here to the whole group, contradicting
        // marketplace.ts's own doc comment ("PRIVATE (DM to seller)"). Only NFT_LIST and
        // NFT_DELIST are actually meant to be public (everyone should see what's for sale).
        if (typeof content === "string" && (
          content.startsWith("NFT_LIST:") || content.startsWith("NFT_DELIST:")
        )) {
          const market = parseMarketplaceMessage(content);
          if (market) {
            const from = raw.senderInboxId as string;
            switch (market.type) {
              case 'list': addListing({ ...market.data, sellerInboxId: from }); break;
              case 'delist': delistFrom(market.data.listingId, from); break;
            }
          }
          return;
        }

        // ── Video room signaling ────────────────────────────────────────────
        if (typeof content === "string" && content.startsWith("VIDEO_ROOM:")) {
          try {
            const data = parseVideoRoomMessage(content);
            if (data) {
              if (data.active) {
                useAppStore.getState().setActiveVideoRoom(data);
                // Inject a visible pill message so users see who started the call
                const pillMsg: ChatMessage = {
                  id: `videopill-${data.id}`,
                  senderAddress: raw.senderInboxId as string,
                  senderUsername: data.host,
                  content: `LIVE_PILL:video:${data.host}:${data.id}`,
                  sentAt: new Date(raw.sentNs / 1_000_000),
                  reactions: {},
                  status: "sent",
                };
                mergeMessage(enrichWithNft(pillMsg));
              } else {
                const current = useAppStore.getState().activeVideoRoom;
                if (current?.id === data.id) useAppStore.getState().setActiveVideoRoom(null);
              }
            }
          } catch { /* ignore */ }
          return;
        }

        if (typeof content === "string" && content.startsWith("AVATAR_ROOM:")) {
          try {
            const parsedRoom = parseAvatarRoomMessage(content);
            const data = parsedRoom && parsedRoom.hostId === raw.senderInboxId
              ? { ...parsedRoom, host: displayNameFor(raw.senderInboxId as string, parsedRoom.host) }
              : null;
            if (data) {
              if (data.active) {
                useAppStore.getState().setActiveAvatarRoom(data);
                const pillMsg: ChatMessage = {
                  id: `avatarpill-${data.id}`,
                  senderAddress: raw.senderInboxId as string,
                  senderUsername: data.host,
                  content: `LIVE_PILL:avatar:${data.host}:${data.id}`,
                  sentAt: new Date(raw.sentNs / 1_000_000),
                  reactions: {},
                  status: "sent",
                };
                mergeMessage(enrichWithNft(pillMsg));
                // 2026-07-23: recipients previously got nothing but the pill
                // above (invisible unless Main Chat was already open) — a
                // real notification with a Join action for everyone except
                // the host, who already knows they started it.
                if (raw.senderInboxId !== _myInboxId) {
                  showLocalNotificationWithJoinAction(
                    t("useXmtp.avatarRoomStarted"),
                    t("useXmtp.hostIsLive", { host: data.host }),
                    CH_LIVE,
                    "avatar",
                    data.id,
                  ).catch(() => { /* non-fatal */ });
                }
              } else {
                const current = useAppStore.getState().activeAvatarRoom;
                if (current?.id === data.id && current.hostId === data.hostId) useAppStore.getState().setActiveAvatarRoom(null);
              }
            }
          } catch { /* ignore */ }
          return;
        }

        if (typeof content === "string" && content.startsWith("BANANA_BET_OPEN:")) {
          // 2026-09-15: BananaBetting was fully removed bot-side 2026-09-02
          // (no more generator, no more /bet, per CLAUDE.md) — the bot can
          // never send a NEW BANANA_BET_OPEN broadcast again, so any message
          // reaching this branch is necessarily a pre-removal leftover
          // (live reconnect replay or history resync, e.g. after a chat
          // identity reset). Popup-trigger disabled so a stale broadcast
          // can't surface BananaBetPopup for a feature that no longer
          // exists; `return` below still filters the raw prefix out of
          // chat content, unchanged.
          return;
        }

        if (typeof content === "string" && content.startsWith("BANANA_BET_SETTLED:")) {
          // 2026-09-15: same reasoning as BANANA_BET_OPEN above — BananaBetting
          // was fully removed bot-side 2026-09-02, so any BANANA_BET_SETTLED
          // reaching this branch is a pre-removal leftover, not a real settle
          // event. Popup-trigger disabled (BananaBetResultPopup can no longer
          // fire); `return` below still filters the raw prefix out of chat.
          return;
        }

        if (typeof content === "string" && content.startsWith("POLL_OPEN:")) {
          if (!isBotSender(raw.senderInboxId as string)) return;
          try {
            const { parsePollOpen, markPollSeenIfFirstTime, getMyVote } = await import("@/lib/poll");
            const data = parsePollOpen(content);
            // The pop-up shows once; the Main Chat bar keeps the vote reachable until it closes.
            if (data && data.resolvesAt > Date.now() && !(await getMyVote(data.id))) useAppStore.getState().rememberOpenPoll(data);
            // Same reasoning as BANANA_BET_OPEN: only fires from the live
            // stream (never history replay), gated on markPollSeenIfFirstTime
            // so a reconnect-replay of this broadcast is a no-op.
            if (data && await markPollSeenIfFirstTime(`open-${data.id}`)) {
              useAppStore.getState().setActivePoll(data);
            }
          } catch { /* ignore */ }
          return;
        }

        if (typeof content === "string" && content.startsWith("POLL_RESULT:")) {
          if (!isBotSender(raw.senderInboxId as string)) return;
          try {
            const { parsePollResult, markPollSeenIfFirstTime, getMyVote } = await import("@/lib/poll");
            const data = parsePollResult(content);
            if (data) useAppStore.getState().forgetOpenPoll(data.pollId);
            if (data && await markPollSeenIfFirstTime(`result-${data.pollId}`)) {
              const myVote = await getMyVote(data.pollId);
              useAppStore.getState().setActivePollResult({ ...data, myVote });
            }
          } catch { /* ignore */ }
          return;
        }

        if (typeof content === "string" && content.startsWith("LIVE_ROOM:")) {
          try {
            const data = parseLiveRoomMessage(content);
            if (data) {
              if (data.active) {
                useAppStore.getState().setActiveLiveRoom({ ...data, participantCount: 1 });
                // Inject a visible pill message so users see who started the room
                const pillMsg: ChatMessage = {
                  id: `livepill-${data.id}`,
                  senderAddress: raw.senderInboxId as string,
                  senderUsername: data.host,
                  content: `LIVE_PILL:audio:${data.host}:${data.id}`,
                  sentAt: new Date(raw.sentNs / 1_000_000),
                  reactions: {},
                  status: "sent",
                };
                mergeMessage(enrichWithNft(pillMsg));
              } else {
                const current = useAppStore.getState().activeLiveRoom;
                if (current?.id === data.id) useAppStore.getState().setActiveLiveRoom(null);
              }
            }
          } catch { /* ignore */ }
          return;
        }

        const msg = decodeMessage(raw, _myInboxId);
        if (!msg) return;

        // Resolve native reply target from existing messages in store
        if (msg.replyTo?.id && !msg.replyTo.content) {
          const { messages: existing } = useChatStore.getState();
          const target = existing.find(m => m.id === msg.replyTo!.id);
          if (target) {
            msg.replyTo = {
              ...msg.replyTo,
              senderAddress: target.senderAddress,
              senderUsername: target.senderUsername,
              content: target.content,
            };
          }
        }

        // Record every sender in the all-time registry + activity
        trackUser(msg.senderAddress, msg.senderUsername);
        trackActivity(msg.senderAddress, 'sent');

        // Own messages: swap the optimistic bubble for the real one right away
        // (never appends — upgradeOwnMessage only replaces a matching opt-*).
        // Skipping them left the opt-* until a resync matched it within the
        // window; a slow send missed it and a later history load showed both.
        if (msg.senderAddress === _myInboxId) {
          upgradeOwnMessage(enrichWithNft(msg));
          return;
        }

        const enrichedMsg = enrichWithNft(msg);
        mergeMessage(enrichedMsg);

        // Increment links badge if message contains a URL
        if (/https?:\/\/[^\s"'<>)]+/.test(msg.content)) {
          useAppStore.getState().incrementCommunityBadge('links');
        }

        // Persist to cache for Shared Images/Links
        appendCachedMessage("main_chat", enrichedMsg).catch(e => { if (__DEV__) console.warn("[XMTP] cache append failed:", e); });

        const { notificationsEnabled, mentionsOnly, botNotificationsEnabled, username } =
          useAppStore.getState();

        const senderLabel = msg.senderUsername ?? msg.senderAddress.slice(0, 6);
        const isBotMessage = isBotSender(msg.senderAddress);

        // Show heads-up notification for all incoming messages.
        // DirectNotif native module posts directly to the Android channel,
        // bypassing expo's groupKey=silent interception — works in foreground.
        if (isBotMessage) {
          // Bot messages get FCM push from the server — no local notification needed.
          // Local was causing duplicate pushes (FCM + local for same message).
          return;
        }

        if (!notificationsEnabled) return;

        const isMention = detectMention(msg.content, username ?? "");
        if (mentionsOnly && !isMention) return;

        const channelId = isMention ? CH_MENTIONS : CH_ALL;
        const title = isMention
          ? t("useXmtp.mentionedYou", { name: senderLabel })
          : t("useXmtp.senderInApp", { name: senderLabel });

        const mainGroupId = (_group as any)?.id;
        if (mainGroupId && msg.id) {
          const avatar = getCachedProfile(msg.senderAddress)?.nftImage ?? msg.senderNft?.image ?? null;
          await showLocalNotificationWithReactions(
            title,
            msg.content,
            channelId,
            msg.id,
            mainGroupId,
            senderLabel,
            typeof avatar === "string" ? avatar : null,
          );
        } else {
          // Fallback — shouldn't happen once connected, but never block the
          // notification itself on missing reaction metadata.
          await showLocalNotification(title, msg.content, channelId);
        }
        } catch (streamErr) {
          if (__DEV__) console.warn("[XMTP] Stream handler error:", (streamErr as Error).message);
        }
      });

      _streamAlive = true;
      _lastStreamEvent = Date.now();
      _unsubscribeStream = () => { _streamAlive = false; unsub(); };

      // ── 5b. Start presence heartbeat ─────────────────────────────────────
      const { startHeartbeat } = require("@/lib/presence");
      startHeartbeat(() => {
        if (_group && _myInboxId) {
          const msg = buildPresenceMessage(_myInboxId);
          (_group as any).send(msg).catch((e: any) => { if (__DEV__) console.warn("[XMTP] presence send failed:", e); });
        }
      });

      // ── 6. Auto-broadcast own profile once per session ─────────────────────
      // Ensures every user's PFP is visible in the cache of everyone in the chat,
      // even if they never manually updated their profile settings.
      if (!_profileBroadcastDone) {
        _profileBroadcastDone = true;
        (async () => {
          try {
            const { username, bio, xAccount, wallet, tipWallet, verifiedNft, isLegendary,
              notificationsEnabled, mentionsOnly, botNotificationsEnabled,
              dmNotificationsEnabled, liveRoomNotificationsEnabled,
              mutedBotChannels, mutedSports, shopStyles: currentShopStyles,
              location,
            } = useAppStore.getState();
            // Wait up to 8s for FCM token — on first launch, registerForPushNotifications()
            // in _layout.tsx runs concurrently with XMTP init, causing a race condition
            // where the token isn't in SecureStore yet when we broadcast.
            let pushToken: string | null = await getCachedPushToken();
            if (!pushToken) {
              for (let i = 0; i < 8 && !pushToken; i++) {
                await new Promise(r => setTimeout(r, 1000));
                pushToken = await getCachedPushToken();
              }
            }
            // Also fetch Expo push token for client-side DM relay
            let expoPushToken: string | null = await registerForExpoPushToken();
            if (expoPushToken) useAppStore.getState().setExpoPushToken(expoPushToken);
            if (__DEV__) console.log('[XMTP] Profile broadcast, FCM token:', pushToken ? pushToken.slice(0, 30) + '…' : 'none',
              'Expo token:', expoPushToken ? expoPushToken.slice(0, 40) + '…' : 'none');
            const [bananaState, shopState] = await Promise.all([loadBananaState(), loadShopState()]);
            await sendProfileUpdate(
              group as XmtpGroup,
              client.inboxId,
              username,
              bio,
              xAccount,
              wallet?.address ?? null,
              tipWallet ?? null,
              verifiedNft?.image ?? null,
              verifiedNft?.mint ?? null,
              isLegendary,
              pushToken,
              {
                all: notificationsEnabled,
                mentions: mentionsOnly,
                bot: botNotificationsEnabled,
                dm: dmNotificationsEnabled,
                live: liveRoomNotificationsEnabled,
                mutedChannels: mutedBotChannels,
                mutedSports,
              },
              expoPushToken,
              location ?? undefined,
              getEarnedBadges(),
              Object.keys(currentShopStyles).length > 0 ? currentShopStyles : null,
              bananaState.balance,
              shopState.owned.length > 0 ? shopState.owned : null,
              shopState.pfpBindings ?? null,
              getMarketplaceHistory(),
            );
            void registerPushTokensWithBot(pushToken, expoPushToken);
            void ensureBridgeTag(client as any, useAppStore.getState().wallet?.address);
            cacheProfile(client.inboxId, {
              username: username ?? undefined,
              nftImage: verifiedNft?.image ?? null,
            });
          } catch { /* non-critical */ }
        })();
      }

      // ── 7. Fetch bot channel unread counts (using last-read timestamps) ──
      (async () => {
        try {
          const channelIds = useAppStore.getState().botChannelIds;
          if (!channelIds) return;
          const counts = { trades: 0 };
          for (const key of ['trades'] as const) {
            const chId = channelIds[key];
            if (!chId) continue;
            try {
              const ch = await client.conversations.findGroup(chId as any);
              if (ch) {
                await (ch as any).sync();
                const msgs: any[] = await (ch as any).messages({ limit: 100 });
                // Decode and cache fresh messages
                const decoded = msgs
                  .map((m: any) => decodeMessage(m, client.inboxId))
                  .filter(Boolean) as ChatMessage[];
                const freshMessages = decoded.reverse();
                await saveCachedMessages(key, freshMessages);
                // Count only messages newer than last-read timestamp
                const lastRead = await getLastReadTimestamp(key);
                counts[key] = freshMessages.filter((m) =>
                  m.sentAt.getTime() > lastRead
                ).length;
              }
            } catch { /* skip */ }
          }
          useAppStore.getState().setBotChannelCounts(counts);
          if (__DEV__) console.log('[XMTP] Bot channel unread counts:', counts);
        } catch { /* non-critical */ }
      })();

      // ── 8. Stream bot channels for real-time badge counts ──────────────────
      (async () => {
        try {
          const channelIds = useAppStore.getState().botChannelIds;
          if (!channelIds) return;
          const channelMap = new Map<string, 'trades'>();
          for (const key of ['trades'] as const) {
            const chId = channelIds[key];
            if (chId) channelMap.set(chId, key);
          }
          for (const [chId, key] of channelMap) {
            try {
              const ch = await client.conversations.findGroup(chId as any);
              if (!ch) continue;
              const unsub = await (ch as any).streamMessages(async (raw: any) => {
                let content: unknown;
                try { content = raw.content(); } catch { return; }
                // Skip native reactions
                if (isReactionContent(content)) return;
                if (typeof content !== 'string') return;
                // Skip typing signals, own messages
                if (content.startsWith('TYPING:')) return;
                const senderInboxId = raw.senderInboxId ?? '';
                if (senderInboxId === client.inboxId) return;
                useAppStore.getState().incrementBotChannelCount(key);
                noteWidgetTrades(content);
                // Bot channel notifications handled by FCM push from the bot server.
                // Local notification removed — was causing duplicate pushes.
              });
              _botChannelUnsubs.push(unsub);
              if (__DEV__) console.log(`[XMTP] Streaming bot channel: ${key}`);
            } catch { /* skip individual channel */ }
          }
        } catch { /* non-critical */ }
      })();

      // ── 9. Stream DMs for community badge count ──────────────────────────────
      (async () => {
        try {
          if (_dmAllStreamInbox === client.inboxId) return;
          _dmAllStreamInbox = client.inboxId;
          await client.conversations.sync();
          // 2026-07-23: streamAllDmMessages() doesn't exist in this SDK
          // version (@xmtp/react-native-sdk 5.7) — it silently threw
          // "is not a function" every launch, meaning DM badge counting and
          // the "DM'd you" notification below were completely dead. Correct
          // current API: streamAllMessages(callback, filterType) — but
          // unlike streamMessages()/stream(), this one resolves to void, not
          // an unsubscribe function (confirmed against the SDK's own type
          // signature). Pushing its return value into _botChannelUnsubs like
          // the other streams below caused a real regression: undefined
          // landed in that array, and the NEXT initialize() call's cleanup
          // pass (_botChannelUnsubs.forEach(u => u())) threw trying to
          // invoke it, killing the client and forcing an endless reconnect
          // loop. Nothing to push here — this stream has no handle to clean
          // up the same way.
          await (client.conversations as any).streamAllMessages(async (raw: any) => {
            try {
              if (alreadySawDm(raw) || isStaleStreamMsg(raw)) return;
              // Skip native reactions before text extraction
              try {
                let probe: unknown;
                try { probe = raw.content(); } catch { probe = null; }
                if (isReactionContent(probe)) return;
              } catch { /* continue */ }

              // 2026-08-06: bare `typeof content !== 'string'` dropped
              // object-wrapped text (`{ text }`) — confirmed for
              // IMAGE_CAPTION_RESPONSE. 2026-08-06 (follow-up): also fall
              // back to nativeContent.text / fallback and parse captions via
              // substring match (see imageCaption.extractXmtpText /
              // parseImageCaptionResponse) so envelope drift can't strand
              // PhotoReviewModal on "Monke is thinking…".
              const { extractXmtpText, parseImageCaptionResponse, deliverCaptionResponse } =
                await import('@/lib/imageCaption');
              const content = extractXmtpText(raw);
              if (!content) return;
              const senderInboxId: string = raw.senderInboxId ?? '';
              if (senderInboxId === client.inboxId) return;

              // 2026-09-13: shared signal for the bot-command reply-timeout
              // fallback (see botCommand.ts) — this global stream is what
              // actually catches AUTOMONKE_STATUS/etc. replies while the
              // user is on any screen other than the bot's own DM thread
              // (useDm.ts's scoped stream only runs while that screen is
              // mounted). Dual-wired the same way every other bot-reply
              // prefix handler in this codebase already is.
              try {
                const { BOT_INBOX_IDS: _botIds } = await import('@/lib/constants');
                if (_botIds.includes(senderInboxId)) {
                  const { noteBotActivity } = await import('@/lib/botCommand');
                  noteBotActivity();
                }
              } catch { /* non-fatal */ }

              // Strip the bot's `MSG:<name>:` envelope so prefix checks below
              // match both wrapped and bare structured payloads.
              const inner: string = content.startsWith('MSG:')
                ? content.slice(4).split(':').slice(1).join(':')
                : content;

              // Caption responses: prefer robust substring parse (handles
              // envelope variants stream startsWith would miss).
              {
                const captionParsed = parseImageCaptionResponse(content);
                if (captionParsed) {
                  try {
                    const { BOT_INBOX_IDS } = await import('@/lib/constants');
                    if (BOT_INBOX_IDS.includes(senderInboxId)) {
                      await deliverCaptionResponse(captionParsed.messageId, captionParsed.caption);
                    }
                  } catch { /* swallow */ }
                  return;
                }
              }

              // TRADE_CLOSED: structured close payload from the bot.
              // Only honor messages from a known bot inbox to prevent spoofing.
              if (inner.startsWith('TRADE_CLOSED:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { parseTradeClosed } = await import('@/lib/xmtp');
                const parsed = parseTradeClosed(inner);
                if (!parsed) return;
                const { useTradesStore } = await import('@/store/tradesStore');
                useTradesStore.getState().addClosedTrade({
                  id: `${parsed.mint}-${parsed.ts}`,
                  source: parsed.source,
                  token: parsed.token,
                  mint: parsed.mint,
                  entrySolAmount: parsed.entrySolAmount,
                  exitSolAmount: parsed.exitSolAmount,
                  pnlSol: parsed.pnlSol,
                  pnlPct: parsed.pnlPct,
                  durationMs: parsed.durationMs,
                  openedAt: parsed.ts - parsed.durationMs,
                  closedAt: parsed.ts,
                  reason: parsed.reason,
                  signature: parsed.signature,
                  // v2.38 multi-base fields — undefined for pre-v2.38 bot builds.
                  baseMint: parsed.baseMint,
                  baseSymbol: parsed.baseSymbol,
                  entryBaseAmount: parsed.entryBaseAmount,
                  exitBaseAmount: parsed.exitBaseAmount,
                  pnlBase: parsed.pnlBase,
                  copySourceLabel: parsed.copySourceLabel,
                });
                return;
              }

              // PROFILE_SNAPSHOT: wallet-keyed bananas / shop / marketplace
              // restore from the bot (silent auto-restore or /reclaim).
              if (inner.startsWith('PROFILE_SNAPSHOT:') || content.startsWith('PROFILE_SNAPSHOT:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                try {
                  const { parseProfileSnapshot } = await import('@/lib/xmtp');
                  const parsed = parseProfileSnapshot(inner.startsWith('PROFILE_SNAPSHOT:') ? inner : content);
                  if (!parsed) return;
                  const { applyProfileSnapshot } = await import('@/lib/reclaim');
                  await applyProfileSnapshot(parsed);
                } catch { /* non-fatal — local wallet-keyed storage still stands */ }
                return;
              }

              // AUTOMONKE_STATUS: ground truth for AutonoMonke enrollment,
              // sent by the bot after every /autonomonke command. Corrects
              // BotChannelScreen's AsyncStorage-only flag, which has no link
              // back to real bot state and can read as OFF on a fresh app
              // install/build even though the bot never stopped trading.
              if (inner.startsWith('AUTOMONKE_STATUS:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { parseAutomonkeStatus } = await import('@/lib/xmtp');
                const parsed = parseAutomonkeStatus(inner);
                if (!parsed) return;
                useAppStore.getState().setAutomonkeStatus(parsed);
                const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
                await AsyncStorage.setItem('automonke_enrolled', parsed.enrolled ? '1' : '0').catch(() => {});
                await AsyncStorage.setItem('autonomonke_limit_orders_v1', parsed.limitOrdersEnabled ? '1' : '0').catch(() => {});
                return;
              }

              // COPY_TRADE_STATUS: ground truth for copy-trade slot bindings,
              // sent by the bot after every /copy enable|disable and after a
              // weekly rebind. Reconciles the app's optimistic toggle state.
              if (inner.startsWith('COPY_TRADE_STATUS:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { parseCopyTradeStatus } = await import('@/lib/xmtp');
                const parsed = parseCopyTradeStatus(inner);
                if (!parsed) return;
                for (const s of parsed.slots) {
                  useAppStore.getState().setCopyTradeSlot(s.slot, {
                    enabled: s.enabled,
                    perTradeSOL: s.perTradeSOL,
                    boundAt: Date.now(),
                  });
                }
                return;
              }

              // IMAGE_CAPTION_RESPONSE handled above via parseImageCaptionResponse.

              // STREAK_CAPTION_RESPONSE: bot-generated (Ollama) Banana
              // Streak Day-7 tweet caption — same "may arrive while off the
              // bot's DM screen" reasoning as IMAGE_CAPTION_RESPONSE above.
              if (inner.startsWith('STREAK_CAPTION_RESPONSE:')) {
                try {
                  const { BOT_INBOX_IDS } = await import('@/lib/constants');
                  if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                  const caption = inner.slice('STREAK_CAPTION_RESPONSE:'.length);
                  if (!caption) return;
                  const { storeStreakCaptionResponse } = await import('@/lib/imageCaption');
                  await storeStreakCaptionResponse(caption);
                } catch { /* swallow */ }
                return;
              }

              // QUICK_TRADE_RESULT: a one-tap MonkeTrades buy/sell finished (lib/trading/quickTrade.ts).
              if (inner.startsWith('QUICK_TRADE_RESULT:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { handleQuickTradeResult } = await import('@/lib/trading/quickTrade');
                handleQuickTradeResult(inner);
                return;
              }

              // PORTFOLIO_RESPONSE: single composite payload from /portfolio.
              // This branch handles the case where the user is NOT on the
              // bot's DM screen when the response arrives (per-DM stream in
              // useDm.ts owns the conversation when the screen is mounted).
              if (inner.startsWith('PORTFOLIO_RESPONSE:')) {
                try {
                  const { BOT_INBOX_IDS } = await import('@/lib/constants');
                  if (!BOT_INBOX_IDS.includes(senderInboxId)) {
                    // 2026-08-03: was toast.error — visible to real users
                    // chasing an investigation that's still open. Dev-only
                    // console log keeps the diagnostic value without the
                    // user-facing noise.
                    if (__DEV__) console.warn(`[diag] portfolio(global) sender mismatch: "${senderInboxId}"`);
                    return;
                  }
                  const { parsePortfolioResponse } = await import('@/lib/xmtp');
                  const parsed = parsePortfolioResponse(inner);
                  if (!parsed) {
                    if (__DEV__) console.warn(`[diag] portfolio(global) parse returned null, len=${inner.length}`);
                    return;
                  }
                  const { useTradesStore } = await import('@/store/tradesStore');
                  useTradesStore.getState().setPortfolioResponse(parsed);
                } catch (err) {
                  if (__DEV__) console.warn(`[diag] portfolio(global) handler threw: ${(err as Error)?.message?.slice(0, 100)}`);
                }
                return;
              }

              // PORTFOLIO_CARD: live snapshot of an open position, sent one
              // per position when user DMs /portfolio. Same spoof guard.
              if (inner.startsWith('PORTFOLIO_CARD:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { parsePortfolioCard } = await import('@/lib/xmtp');
                const parsed = parsePortfolioCard(inner);
                if (!parsed) return;
                const { useTradesStore } = await import('@/store/tradesStore');
                useTradesStore.getState().addPortfolioCard(parsed);
                return;
              }

              // MonkeMarkets private handshake — bid/offer/accept/swap/complete moved off the
              // group broadcast (2026-09-13, see marketplace.ts's doc comment) and now arrive as
              // DMs. This is the off-screen case (per-DM stream in useDm.ts owns it while that
              // exact DM is mounted, same split as PORTFOLIO_RESPONSE above). Each case checks
              // senderInboxId against the identity the payload claims to be FROM (or, for
              // NFT_ACCEPT which carries no seller field of its own, against this device's own
              // locally-held listing record) — same spoofing defense already used for
              // PROFILE_UPDATE elsewhere in this file: a DM's sender is cryptographically real,
              // but the JSON payload's own claimed fields are not, so don't trust them blind.
              if (
                inner.startsWith("NFT_BID:") || inner.startsWith("NFT_BID_CANCEL:") ||
                inner.startsWith("NFT_OFFER:") || inner.startsWith("NFT_ACCEPT:") ||
                inner.startsWith("NFT_SWAP:") || inner.startsWith("NFT_COMPLETE:")
              ) {
                try {
                  // All already imported at the top of this file — no need for a dynamic import.
                  const market = parseMarketplaceMessage(inner);
                  if (!market) return;
                  switch (market.type) {
                    case 'bid': {
                      if (senderInboxId !== market.data.bidderInboxId) return;
                      addBid(market.data);
                      const bidListing = getListingById(market.data.listingId);
                      if (bidListing && bidListing.sellerInboxId === client.inboxId) {
                        showLocalNotification(
                          t('useXmtp.newBid'),
                          t('useXmtp.newBidBody', { name: market.data.bidderUsername ?? t('useXmtp.someone'), price: market.data.bidPrice, listing: bidListing.name }),
                          CH_MARKET,
                        );
                      }
                      break;
                    }
                    case 'bid_cancel': {
                      if (senderInboxId !== market.data.bidderInboxId) return;
                      cancelBid(market.data.listingId, market.data.bidderInboxId);
                      break;
                    }
                    case 'offer': {
                      if (senderInboxId !== market.data.offererInboxId) return;
                      addSwapOffer(market.data);
                      const offerListing = getListingById(market.data.listingId);
                      if (offerListing && offerListing.sellerInboxId === client.inboxId) {
                        showLocalNotification(
                          t('useXmtp.monkeSwapOffer'),
                          t('useXmtp.monkeSwapOfferBody', { name: market.data.offererUsername ?? t('useXmtp.someone'), offered: market.data.offeredName ?? t('useXmtp.aMonke'), listing: offerListing.name }),
                          CH_MARKET,
                        );
                      }
                      break;
                    }
                    case 'accept': {
                      const acceptListing = getListingById(market.data.listingId);
                      if (!acceptListing || senderInboxId !== acceptListing.sellerInboxId) return;
                      const bids = getBidsForListing(market.data.listingId);
                      const acceptedBid = bids.find((b) => b.bidderInboxId === market.data.bidderInboxId);
                      if (acceptedBid) markPendingSwap(market.data.listingId, acceptedBid);
                      break;
                    }
                    case 'swap': {
                      const swap = market.data as NftSwapMessage;
                      if (!swapMatchesMyBid(swap, senderInboxId, client.inboxId, useAppStore.getState().wallet?.address)) return;
                      useAppStore.getState().setPendingNftSwap(swap);
                      const swapListing = getListingById(swap.listingId);
                      showLocalNotification(
                        t('useXmtp.nftSwapReady'),
                        t('useXmtp.nftSwapReadyBody', { name: swapListing?.sellerUsername ?? t('useXmtp.seller'), item: swapListing?.name ?? t('useXmtp.nft'), price: swap.skrPrice }),
                        CH_MARKET,
                      );
                      break;
                    }
                    case 'complete': {
                      if (senderInboxId !== market.data.buyerInboxId) return;
                      const soldListing = getListingById(market.data.listingId);
                      if (soldListing?.acceptedBid?.bidderInboxId !== senderInboxId) return;
                      markSold(market.data.listingId);
                      if (soldListing && soldListing.sellerInboxId === client.inboxId) {
                        recordHistoryEntry({
                          type: 'sell',
                          nftName: soldListing.name,
                          price: market.data.skrPrice ?? soldListing.askPrice,
                          timestamp: Date.now(),
                          counterparty: market.data.buyerUsername ?? 'anon',
                          mint: soldListing.mint,
                          txSignature: market.data.signature,
                        });
                      }
                      break;
                    }
                  }
                } catch { /* non-fatal — worst case this device's local marketplace state lags */ }
                return;
              }

              // TRADE_OPENED: AutonoMonke just opened a position with the user's
              // hot wallet. Spoof guard same as TRADE_CLOSED.
              if (inner.startsWith('TRADE_OPENED:')) {
                const { BOT_INBOX_IDS } = await import('@/lib/constants');
                if (!BOT_INBOX_IDS.includes(senderInboxId)) return;
                const { parseTradeOpened } = await import('@/lib/xmtp');
                const parsed = parseTradeOpened(inner);
                if (!parsed) return;
                const { useTradesStore } = await import('@/store/tradesStore');
                useTradesStore.getState().addOpenTrade({
                  id: parsed.positionId,
                  source: parsed.source,
                  token: parsed.token,
                  mint: parsed.mint,
                  entryPriceUsd: parsed.entryPriceUsd,
                  entrySolAmount: parsed.entrySolAmount,
                  tokenAmount: parsed.tokenAmount,
                  stopPrice: parsed.stopPrice,
                  stopPct: parsed.stopPct,
                  target1: parsed.target1,
                  target2: parsed.target2,
                  taComposite: parsed.taComposite,
                  openClawConfidence: parsed.openClawConfidence,
                  txHash: parsed.txHash,
                  openedAt: parsed.ts,
                  baseSymbol: parsed.baseSymbol,
                  copySourceLabel: parsed.copySourceLabel,
                });
                return;
              }

              // Skip protocol messages
              if (content.startsWith('TYPING:') || content.startsWith('PROFILE_UPDATE:') || content.startsWith('PROFILE_SNAPSHOT:') || content.startsWith('READ:') || content.startsWith('GIFT_ITEM:')) return;
              useAppStore.getState().incrementCommunityBadge('dms');
              // Per-DM unread — sender IS the peer in a 1:1 DM
              useAppStore.getState().incrementDmUnread(senderInboxId);
              noteWidgetDm(getCachedProfile(senderInboxId)?.username ?? senderInboxId.slice(0, 8), content);

              // Local notification for the incoming DM. Was previously silent —
              // user only saw the badge, no system-level alert. Strip the MSG:
              // <username>: prefix from the display body so the notification
              // body shows the actual message content. Respects the global
              // notificationsEnabled toggle.
              const { notificationsEnabled: _dmNotifEnabled } = useAppStore.getState();
              // Bot DMs get a push from the bot (it reaches killed apps too), so no local banner — same as Main Chat.
              if (_dmNotifEnabled && !isBotSender(senderInboxId)) {
                const senderProfile = getCachedProfile(senderInboxId);
                const senderName = senderProfile?.username ?? senderInboxId.slice(0, 8);
                let displayBody = content;
                if (content.startsWith('MSG:')) {
                  // MSG:<username>:<content> — drop prefix + username
                  const afterPrefix = content.slice('MSG:'.length);
                  const colonIdx = afterPrefix.indexOf(':');
                  if (colonIdx >= 0) displayBody = afterPrefix.slice(colonIdx + 1);
                }
                if (
                  displayBody.startsWith("PORTFOLIO_RESPONSE:") ||
                  displayBody.startsWith("TRADE_CLOSED:") ||
                  displayBody.startsWith("TRADE_OPENED:") ||
                  displayBody.startsWith("AUTOMONKE_STATUS:") ||
                  displayBody.startsWith("COPY_TRADE_STATUS:") ||
                  displayBody.startsWith("QUICK_TRADE") ||
                  displayBody.startsWith("IMAGE_CAPTION_")
                ) {
                  return;
                }
                showLocalNotification(
                  t('useXmtp.dmdYou', { name: senderName }),
                  displayBody.slice(0, 100),
                  CH_ALL,
                ).catch(() => {});
              }
            } catch { /* ignore per-message errors */ }
          }, 'dms');
          if (__DEV__) console.log('[XMTP] Streaming DMs for badge count');
        } catch (err) {
          if (__DEV__) console.warn('[XMTP] DM badge stream failed:', err);
        }
      })();
    } catch (err) {
      const raw = err instanceof Error ? err.message : "XMTP initialization failed";
      // The SDK hides why our credential callback threw; show the reason we recorded (e.g. wrong wallet account).
      const message = /credential ?callback/i.test(raw) ? (lastXmtpCredentialFailure() ?? raw) : raw;
      if (__DEV__) console.error("[XMTP] initialize() failed:", message, err);
      // Needing a fresh wallet signature is expected (the chat shows "Sign and retry"), not a bug.
      // A declined/wrong-account wallet prompt is the user's answer, already reported once by
      // xmtpCredential — only real init failures go to Sentry, once per reason per hour (ONLYMONKES-1B).
      if (message !== XMTP_SIGNATURE_REQUIRED_ERROR && !isUserAnswerFailure(message)) {
        const report = err instanceof Error ? err : new Error(message);
        void shouldReport(reportKey("xmtpInit", message), 3600_000).then((ok) => {
          if (ok) Sentry.captureException(report, { extra: { ...marks, area: "xmtpInit", reason: message.slice(0, 200) } });
        }).catch(() => {});
      }
      setError(message);
      toast.error(t(message === XMTP_SIGNATURE_REQUIRED_ERROR ? "useXmtp.signNeeded" : "useXmtp.connectionLost"));
    } finally {
      _initRunning = false;
      setLoading(false);
    }
  }, [
    setXmtpClient,
    setMyInboxId,
    setLoading,
    setError,
    setMessages,
    addMessage,
    mergeMessage,
    upgradeOwnMessage,
    applyReactionUpdate,
    setLoadingHistory,
    setIsGroupMember,
    setIsGroupAdmin,
    setJoinRequests,
    setRemoteGroupId,
  ]);

  const disconnect = useCallback(() => {
    _unsubscribeStream?.();
    _unsubscribeStream = null;
    _botChannelUnsubs.forEach(u => u());
    _botChannelUnsubs = [];
    // Clear all typing indicator timeouts to prevent leaks
    for (const timer of _typingTimeouts.values()) clearTimeout(timer);
    _typingTimeouts.clear();
  }, []);

  const streamAlive = useCallback(() => _streamAlive, []);

  const logout = useCallback(async () => {
    // Close the native client too: left open, it kept asking for a credential after sign-out.
    try { await (_client as { close?: () => Promise<void> } | null)?.close?.(); } catch { /* already closed */ }
    allowXmtpCredentialPrompt();
    _unsubscribeStream?.();
    _unsubscribeStream = null;
    _botChannelUnsubs.forEach(u => u());
    _botChannelUnsubs = [];
    _streamAlive = false;
    _group = null;
    _client = null;
    _myInboxId = "";
    _profileBroadcastDone = false;
    await clearSession();
    await clearMatricaSession();
    await clearVerifiedNft();
    await clearGenesisFlag();
    await AsyncStorage.removeItem(AK_JOIN_REQUEST_SENT);
    useAppStore.getState().reset();
  }, []);

  const send = useCallback(async (content: string) => {
    if (!_group) await initialize();
    if (!_group) throw new Error("Not connected to chat");
    const { username } = useAppStore.getState();
    await sendMessage(_group, content, username);
    incrementProgress('messages_sent');
    tryMintBadge();
  }, [initialize]);

  const reply = useCallback(async (target: ChatMessage, content: string) => {
    if (!_group) await initialize();
    if (!_group) throw new Error("Not connected to chat");
    const { username } = useAppStore.getState();
    await sendReply(_group, target, content, username);
    incrementProgress('messages_sent');
    tryMintBadge();
  }, [initialize]);

  const react = useCallback(
    async (emoji: ReactionEmoji, targetMessageId: string) => {
      if (!_group) {
        if (__DEV__) console.log("[XMTP] react() _group null — calling initialize() first");
        await initialize();
      }
      if (!_group) throw new Error("Not connected to chat");

      // Apply optimistically — XMTP does not echo own messages back in the stream.
      const fakeRaw = {
        content: () => ({
          reaction: {
            reference: targetMessageId,
            action: "added",
            schema: "unicode",
            content: emoji,
          },
        }),
        senderInboxId: _myInboxId,
      };
      const { messages } = useChatStore.getState();
      applyReactionUpdate(applyReaction(messages, fakeRaw, _myInboxId));

      await sendReaction(_group, emoji, targetMessageId);
      // 2026-07-09: defer the toast until after the ReactionPicker Modal's
      // fade-out completes — sendReaction() often resolves before that
      // ~300ms animation finishes, so firing the toast overlay immediately
      // raced the Modal dismiss and left a stuck grey screen on Android
      // (same class of bug fixed for Copy in MessageBubble on 2026-06-12).
      setTimeout(() => toast.success(t("useXmtp.reactionSent")), 350);
      incrementProgress('reactions_given');
      tryMintBadge();
    },
    [initialize, applyReactionUpdate]
  );

  const stickerReact = useCallback(
    async (url: string, targetMessageId: string) => {
      if (!_group) await initialize();
      if (!_group) throw new Error("Not connected to chat");

      // Apply optimistically — XMTP does not echo own messages back in the stream.
      const fakeRaw = {
        content: () => `STICKER_REACT:${url}:${targetMessageId}`,
        senderInboxId: _myInboxId,
      };
      const { messages } = useChatStore.getState();
      applyReactionUpdate(applyStickerReaction(messages, fakeRaw, _myInboxId));

      markOwnStickerPending(url, targetMessageId);
      try {
        await sendStickerReaction(_group, url, targetMessageId);
      } catch (err) {
        clearOwnStickerPending(url, targetMessageId);
        throw err;
      }
    },
    [initialize, applyReactionUpdate]
  );

  const edit = useCallback(
    async (originalMessageId: string, newContent: string) => {
      if (!_group) await initialize();
      if (!_group) throw new Error("Not connected to chat");
      const { username } = useAppStore.getState();

      // Apply optimistically
      useChatStore.getState().updateMessageContent(originalMessageId, newContent);

      await sendEdit(_group, originalMessageId, newContent, username);
    },
    [initialize],
  );

  // 2026-07-09: was a bare call to the native SDK's deleteMessage(), which
  // only tombstones the message in THIS device's local XMTP store — other
  // devices never learn about it, and this device's own next history resync
  // (background reconnect, loadOlderMessages) re-fetches the untouched
  // network copy and resurrects it. Broadcasting DELETE: (same pattern as
  // PIN:/EDIT:) makes the removal durable and propagates it to everyone.
  const deleteMessage = useCallback(
    async (messageId: string, originalSenderAddress: string) => {
      const authorized = _myInboxId === originalSenderAddress || _myInboxId === _adminInboxId;
      if (!authorized) throw new Error("You can only delete your own messages.");
      if (!_group) await initialize();
      if (!_group) throw new Error("Not connected to chat");
      await markMessageDeleted(messageId);
      useChatStore.getState().removeMessage(messageId);
      const { username } = useAppStore.getState();
      await sendMessage(_group, buildDeleteMessage(messageId), username);
    },
    [initialize],
  );

  // Throttled typing signal — max one broadcast per 2.5 s
  const sendTyping = useCallback(async () => {
    if (!_group) return;
    const now = Date.now();
    if (now - _lastTypingSent < 2500) return;
    _lastTypingSent = now;
    const { username, myInboxId: id } = useAppStore.getState();
    try {
      await sendTypingIndicator(_group, id ?? _myInboxId, username);
    } catch { /* ignore — typing is best-effort */ }
  }, []);

  const addMember = useCallback(async (inboxId: string) => {
    if (!_group) throw new Error("Not in a group");
    await addMemberToGroup(_group, inboxId.trim());
  }, []);

  // ── Admin: load pending join requests from DMs ─────────────────────────────
  const loadJoinRequests = useCallback(async () => {
    if (!_client) return;
    try {
      const requests = await fetchJoinRequests(_client);
      // Filter out already-approved IDs so the list only shows genuinely pending users
      const approvedRaw = await AsyncStorage.getItem(AK_APPROVED_IDS);
      const approvedSet = new Set<string>(approvedRaw ? JSON.parse(approvedRaw) : []);
      const pending = requests.filter((r) => !approvedSet.has(r.inboxId));
      setJoinRequests(pending);
      if (__DEV__) console.log(`[XMTP] ${pending.length} pending join request(s).`);
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] loadJoinRequests failed:", err);
    }
  }, [setJoinRequests]);

  // ── Admin: approve a join request ─────────────────────────────────────────
  const approveJoinRequest = useCallback(
    async (inboxId: string) => {
      if (!_group) throw new Error("Not in a group");
      await addMemberToGroup(_group, inboxId);
      useAppStore.getState().removeJoinRequest(inboxId);
      if (__DEV__) console.log("[XMTP] Added", inboxId, "to the group.");
    },
    []
  );

  // ── Broadcast own profile to the group ────────────────────────────────────
  const broadcastProfile = useCallback(async () => {
    if (!_group || !_myInboxId) return;
    const { username, bio, xAccount, wallet, tipWallet, location, verifiedNft, isLegendary,
      notificationsEnabled, mentionsOnly, botNotificationsEnabled,
      dmNotificationsEnabled, liveRoomNotificationsEnabled,
      mutedBotChannels, mutedSports, shopStyles: currentShopStyles,
    } = useAppStore.getState();
    try {
      const pushToken = await getCachedPushToken();
      const expoPushToken = useAppStore.getState().expoPushToken ?? await registerForExpoPushToken();
      const [bananaState, shopState] = await Promise.all([loadBananaState(), loadShopState()]);
      await sendProfileUpdate(
        _group, _myInboxId,
        username, bio, xAccount,
        wallet?.address ?? null,
        tipWallet ?? null,
        verifiedNft?.image ?? null,
        verifiedNft?.mint ?? null,
        isLegendary,
        pushToken,
        {
          all: notificationsEnabled,
          mentions: mentionsOnly,
          bot: botNotificationsEnabled,
          dm: dmNotificationsEnabled,
          live: liveRoomNotificationsEnabled,
          mutedChannels: mutedBotChannels,
          mutedSports,
        },
        expoPushToken,
        location,
        getEarnedBadges(),
        Object.keys(currentShopStyles).length > 0 ? currentShopStyles : null,
        bananaState.balance,
        shopState.owned.length > 0 ? shopState.owned : null,
        shopState.pfpBindings ?? null,
        getMarketplaceHistory(),
      );
      // Keep own cache entry current so PFP is always available locally
      cacheProfile(_myInboxId, {
        username: username ?? undefined,
        nftImage: verifiedNft?.image ?? null,
        location: location ?? undefined,
      });
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] broadcastProfile failed:", err);
    }
  }, []);

  // ── Lightweight stream liveness check (call from in-foreground heartbeat) ──
  // Cheap: just date math + a possible throw. Does NOT sync the main group or
  // fetch any bot-channel history — that's `syncMessages` below. The heartbeat
  // calls this every minute, so it MUST stay non-blocking to keep scroll smooth.
  const checkStreamLiveness = useCallback(() => {
    if (!_group) return;
    // 2026-07-09: was 90s, calibrated assuming another member's 60s PRESENCE
    // heartbeat always arrives to refresh this — but a client's own presence
    // sends never echo back through its own stream, so a quiet room (or just
    // this device online) legitimately goes minutes without any stream event.
    // That was tripping a false "stream dead" reconnect every ~90-150s,
    // forcing a full history re-sync (isLoadingHistory flash) for no reason.
    const STREAM_STALE_MS = 10 * 60_000;
    if (_lastStreamEvent > 0 && Date.now() - _lastStreamEvent > STREAM_STALE_MS) {
      if (__DEV__) console.warn("[XMTP] Stream appears dead (no events in 10min) — forcing reconnect");
      _streamAlive = false;
      _streamHealth.staleReconnects++;
      _streamHealth.lastStaleAt = Date.now();
      throw new Error("Stream stale — reconnect needed");
    }
  }, []);

  // ── Sync recent messages (call when app returns to foreground) ────────────
  // `quick` (2026-10-27): the in-foreground poll for networks that let normal
  // requests through but cut the live stream (a work wifi: chat loaded, nothing
  // new arrived until wifi was off). Main group only, last 15 min, no stale
  // check and no bot-channel refresh.
  const syncMessagesOnce = useCallback(async (opts?: { quick?: boolean }) => {
    if (!_group) return;
    const quick = opts?.quick === true;

    // Stream liveness check: if no stream event in 10min, treat the stream as
    // dead and force a full re-initialize. The `_streamAlive` flag is not a
    // reliable signal on its own — on Android the SDK never fires our unsub
    // when the OS suspends the WebSocket, so the flag stays `true` while
    // messages silently stop arriving. The no-events window is the actual
    // liveness signal; the alive flag is only used as a fast-path bypass when
    // we've already torn the stream down ourselves. See checkStreamLiveness
    // above for why this was bumped from 90s (false positives in quiet rooms).
    const STREAM_STALE_MS = 10 * 60_000;
    if (!quick && _lastStreamEvent > 0 && Date.now() - _lastStreamEvent > STREAM_STALE_MS) {
      if (__DEV__) console.warn("[XMTP] Stream appears dead (no events in 10min) — forcing reconnect");
      _streamAlive = false;
      _streamHealth.staleReconnects++;
      _streamHealth.lastStaleAt = Date.now();
      throw new Error("Stream stale — reconnect needed");
    }

    try {
      if (quick) await withTimeout((_group as any).sync(), 8_000, "quickSync");
      else await (_group as any).sync();
      // Use time-based window instead of count limit — PRESENCE heartbeats
      // flood the history (one per user per 3 min), so { limit: 50 } can miss
      // all real chat messages if the group has active presence.
      const WINDOW_NS = (quick ? 15 * 60 : 2 * 60 * 60) * 1_000_000_000;
      const afterNs = (Date.now() * 1_000_000) - WINDOW_NS;
      const rawHistory: any[] = await (_group as any).messages({ afterNs });

      // Replay any DELETE: requests this device missed while offline/backgrounded
      // (e.g. the live stream event fired while the app wasn't running) so the
      // deletion still lands instead of silently re-showing the message.
      // senderById covers targets that arrived in this same resync batch (not
      // yet in the store) so a delete landing right after its target isn't
      // wrongly treated as unauthorized.
      const senderById = new Map<string, string>(rawHistory.map((raw: any) => [raw.id, raw.senderInboxId as string]));
      for (const raw of rawHistory) {
        try {
          const content = raw.content();
          if (typeof content !== "string" || !content.startsWith("DELETE:")) continue;
          const targetId = parseDeleteMessage(content);
          if (!targetId || isMessageDeleted(targetId)) continue;
          const requester = raw.senderInboxId as string;
          const targetSender =
            useChatStore.getState().messages.find(m => m.id === targetId)?.senderAddress
            ?? senderById.get(targetId);
          const authorized = requester === _adminInboxId || targetSender === requester;
          if (authorized) {
            await markMessageDeleted(targetId);
            useChatStore.getState().removeMessage(targetId);
          }
        } catch { /* skip */ }
      }

      const { messages: existing } = useChatStore.getState();
      const existingIds = new Set(existing.map((m) => m.id));

      const newMsgs: ChatMessage[] = filterDeleted(resolveReplyTargets(
        rawHistory
          .map((m) => decodeMessage(m, _myInboxId))
          .filter((m): m is ChatMessage => !!m && !existingIds.has(m.id))
      )).reverse(); // oldest-first within the batch

      for (const msg of newMsgs) {
        if (msg.senderAddress === _myInboxId) {
          // Own messages: only upgrade an existing opt-* bubble — never append.
          // This eliminates the duplicate where heartbeat sync adds a second copy.
          upgradeOwnMessage(enrichWithNft(msg));
        } else {
          mergeMessage(enrichWithNft(msg));
        }
      }
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] syncMessages failed:", err);
    }
    if (quick) return;

    // ── Refresh bot channel + DM unread counts on every sync ─────────────
    // Authoritative recalculation from last-read timestamps — replaces
    // whatever the stream incremented, eliminating double-count races.
    // Also catches messages missed when streams silently die.
    if (_client) {
      try {
        // Bot channel counts
        const channelIds = useAppStore.getState().botChannelIds;
        if (channelIds) {
          const counts = { trades: 0 };
          for (const key of ['trades'] as const) {
            const chId = channelIds[key];
            if (!chId) continue;
            try {
              const ch = await _client.conversations.findGroup(chId as any);
              if (ch) {
                await (ch as any).sync();
                const msgs: any[] = await (ch as any).messages({ limit: 100 });
                const decoded = msgs
                  .map((m: any) => decodeMessage(m, _client!.inboxId))
                  .filter(Boolean) as ChatMessage[];
                const freshMessages = decoded.reverse();
                await saveCachedMessages(key, freshMessages);
                const lastRead = await getLastReadTimestamp(key);
                counts[key] = freshMessages.filter((m) =>
                  m.sentAt.getTime() > lastRead
                ).length;
              }
            } catch { /* skip */ }
          }
          useAppStore.getState().setBotChannelCounts(counts);
        }

        // DM unread count — use the existing streamAllDmMessages listener
        // (step 9) for real-time increments. The markChannelRead('dms')
        // call in DmInboxScreen resets the baseline for accurate counts.
      } catch { /* non-critical */ }
    }
  }, [mergeMessage, upgradeOwnMessage]);

  // 2026-11-27 (owner: "messages showing up late, a failed send"): a phone that bounces to the background
  // and back (wallet sheet, Device Integrity, update check — 4 resumes in 4 s on a Seeker) started a full
  // resync on every resume with no overlap guard; they piled up and a send waited ~1.5 min behind them.
  // One full sync at a time: a second caller shares the one already running.
  const syncMessages = useCallback((opts?: { quick?: boolean }): Promise<void> => {
    if (opts?.quick) return syncMessagesOnce(opts);
    if (!_fullSync) _fullSync = syncMessagesOnce(opts).finally(() => { _fullSync = null; });
    return _fullSync;
  }, [syncMessagesOnce]);

  // ── Broadcast a calendar event to the group ───────────────────────────────
  const broadcastEvent = useCallback(async (eventJson: string) => {
    if (!_group) return;
    try {
      await sendEventMessage(_group, eventJson);
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] broadcastEvent failed:", err);
    }
  }, []);

  // ── Broadcast a live room signal (start / end) ─────────────────────────────
  const broadcastLiveRoom = useCallback(async (data: LiveRoomData) => {
    if (!_group) return;
    try {
      await sendLiveRoomMessage(_group, JSON.stringify(data));
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] broadcastLiveRoom failed:", err);
    }
  }, []);

  // ── Broadcast a video room signal (start / end) ───────────────────────────
  const broadcastVideoRoom = useCallback(async (data: VideoRoomData) => {
    if (!_group) return;
    try {
      await sendVideoRoomMessage(_group, JSON.stringify(data));
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] broadcastVideoRoom failed:", err);
    }
  }, []);

  // ── Broadcast an avatar room signal (start / end) ─────────────────────────
  const broadcastAvatarRoom = useCallback(async (data: AvatarRoomData) => {
    if (!_group) return;
    try {
      await sendAvatarRoomMessage(_group, JSON.stringify(data));
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] broadcastAvatarRoom failed:", err);
    }
  }, []);

  // ── Admin: publish group ID to remote config (wallet-signed, via worker) ───
  const publishGroupId = useCallback(async (
    wallet: string,
    signMessage: (bytes: Uint8Array) => Promise<Uint8Array>,
  ) => {
    if (!_client) throw new Error("XMTP client not ready");
    const groupId = (_group as any)?.id;
    if (!groupId) throw new Error("No group created yet — initialize the app first.");

    await publishAppConfig({ globalGroupId: groupId, adminInboxId: _client.inboxId }, wallet, signMessage);
    if (__DEV__) console.log("[XMTP] Group config published.");
  }, []);

  // ── Admin recovery: minting is disabled. Join the published rooms only. ─────
  const forceAdminInit = useCallback(async (_githubPat: string) => {
    throw new Error(
      "Minting new Main/Trades rooms is disabled. Send a join request and wait to be added to the published group IDs."
    );
  }, []);

  const sendFile = useCallback(async (url: string, filename: string, size: number) => {
    if (!_group) await initialize();
    if (!_group) throw new Error("Not connected to chat");
    await sendRemoteAttachment(_group, url, filename, size);
  }, [initialize]);

  // ── Load older messages (pagination on scroll-to-top) ─────────────────────
  const loadOlderMessages = useCallback(async () => {
    if (!_group) return;
    const { messages: existing, isLoadingHistory } = useChatStore.getState();
    if (isLoadingHistory || existing.length === 0) return;

    useChatStore.getState().setLoadingHistory(true);
    try {
      // Oldest message timestamp → fetch before it
      const oldest = existing[existing.length - 1]; // store is newest-first
      const beforeNs = BigInt(oldest.sentAt.getTime()) * 1_000_000n;
      // Fetch a 24-hour window before the oldest message
      const ONE_DAY_NS = BigInt(24 * 60 * 60) * 1_000_000_000n;
      const afterNs = beforeNs - ONE_DAY_NS;

      await (_group as any).sync();
      const rawHistory: any[] = await (_group as any).messages({
        afterNs: Number(afterNs),
        beforeNs: Number(beforeNs),
      });

      if (rawHistory.length === 0) {
        useChatStore.getState().setLoadingHistory(false);
        return;
      }

      const existingIds = new Set(existing.map(m => m.id));
      const decoded = filterDeleted(resolveReplyTargets(
        rawHistory
          .map(m => decodeMessage(m, _myInboxId))
          .filter((m): m is ChatMessage => !!m && !existingIds.has(m.id))
      ));

      if (decoded.length === 0) {
        useChatStore.getState().setLoadingHistory(false);
        return;
      }

      // Older page: newest-first so prependMessages can append at the tail
      decoded.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
      // Enrich with NFT data
      const enriched = decoded.map(msg => enrichWithNft(msg));
      useChatStore.getState().prependMessages(enriched);
    } catch (err) {
      if (__DEV__) console.warn("[XMTP] loadOlderMessages failed:", err);
    } finally {
      useChatStore.getState().setLoadingHistory(false);
    }
  }, []);

  return {
    initialize,
    disconnect,
    logout,
    streamAlive,
    send,
    reply,
    react,
    edit,
    deleteMessage,
    stickerReact,
    sendFile,
    sendTyping,
    addMember,
    loadJoinRequests,
    approveJoinRequest,
    publishGroupId,
    forceAdminInit,
    broadcastProfile,
    broadcastEvent,
    broadcastLiveRoom,
    broadcastVideoRoom,
    broadcastAvatarRoom,
    syncMessages,
    checkStreamLiveness,
    loadOlderMessages,
  };
}
