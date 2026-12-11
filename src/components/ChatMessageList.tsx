import React, { useCallback, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import Swipeable, { type SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import * as Haptics from "expo-haptics";
import { THEME, FONTS } from "@/lib/constants";
import { MessageBubble } from "@/components/MessageBubble";
import type { ChatMessage, ReactionEmoji } from "@/types";
import { isMineInbox } from "@/lib/inboxLinking";
import { useBridgeTag } from "@/lib/bridgeTag";
import type { ProfileTarget } from "@/components/UserProfileModal";

/** Swipe-to-reply wrapper — swipe right reveals reply arrow, triggers onReply */
function SwipeReplyAction() {
  return (
    <View style={{ width: 50, justifyContent: "center", alignItems: "center" }}>
      <Text style={{ fontSize: 18, color: THEME.textDim ?? "#888" }}>↩</Text>
    </View>
  );
}

export interface ChatMessageListProps {
  messages: ChatMessage[];
  /**
   * Bumped every time applyReactionUpdate fires (emoji react / sticker react /
   * edit). Passed to FlashList as `extraData` so the recycler invalidates
   * visible cells and re-runs renderItem. React.memo on MessageBubble still
   * bails per cell on message-ref equality, so unaffected cells are cheap
   * no-ops; only the cell whose message actually changed re-paints.
   */
  reactionVersion: number;
  myAddress: string;
  isGroupAdmin: boolean;
  isLoadingHistory: boolean;
  refreshingChat: boolean;
  initialMsgIdsRef: React.MutableRefObject<Set<string>>;
  flatListRef: React.RefObject<FlashListRef<ChatMessage> | null>;

  // Callbacks
  handleReact: (emoji: ReactionEmoji, messageId: string) => void;
  setReplyingTo: (msg: ChatMessage | null) => void;
  handlePressUser: (target: ProfileTarget) => void;
  handleTip: (msg: ChatMessage) => void;
  handleStickerReact: (url: string, messageId: string) => void;
  setLightboxUrl: (url: string | null) => void;
  setVideoLightboxUrl: (url: string | null) => void;
  setChartSymbol: (symbol: string | null) => void;
  handleEditMessage: (msg: ChatMessage) => void;
  handleDelete: (msg: ChatMessage) => void;
  handlePin: ((msg: ChatMessage) => void) | undefined;
  handleThread: (msg: ChatMessage) => void;
  onOpenActions: (msg: ChatMessage) => void;
  handleRefreshChat: () => void;
  loadOlderMessages: () => void;

  // Scroll state
  setShowScrollFab: (v: boolean) => void;
  setUnreadWhileScrolled: (v: number) => void;
  isNearBottomRef: React.MutableRefObject<boolean>;

  /**
   * 2026-07-24: extra scroll-content padding so messages can pass BEHIND
   * the header/bottom-toolbar glass overlays (ChatScreen positions this
   * list full-bleed, absolute, top:0/bottom:0) instead of stopping short
   * of them. Without this, the overlays would have nothing real to blur.
   */
  topInset?: number;
  bottomInset?: number;
}

const SCROLL_THRESHOLD = 270; // ~3 message heights
const SCROLL_REPLY_GUARD_MS = 500;

/**
 * Bucket each message into a coarse content type so FlashList only recycles
 * cells of the same shape. Without this, the recycler reuses a tall video
 * cell for a one-line text message (or vice-versa) and items can render at
 * the wrong position or get skipped — which is what was making other users'
 * messages "go missing" on FlashList specifically.
 */
export function getMessageType(item: ChatMessage): string {
  const c = item.content;
  if (c.startsWith("LIVE_PILL:")) return "pill";
  if (c.startsWith("BANANA_BET_PILL:")) return "bananabet";
  if (c.startsWith("BANANA_BET_SETTLED_PILL:")) return "bananabetsettled";
  if (c.startsWith("VIDEO:")) return "video";
  if (c.startsWith("IMAGE:")) return "image";
  if (c.startsWith("SHOUT_CARD:")) return "shoutcard";
  if (c.startsWith("GIF:")) return "gif";
  if (c.startsWith("STICKER:")) return "sticker";
  if (c.startsWith("ATTACHMENT:")) return "attachment";
  if (c.startsWith("TIPLINK:")) return "tiplink";
  if (c.startsWith("NFT_LIST:")) return "nftlist";
  // 2026-09-04: plain text messages were ALL bucketed as one "text" type
  // regardless of length — a bot alert can be anywhere from a 1-line
  // reply to a 10+-line MonkeBrain alert. Recycling a cell sized for a
  // short message into a much taller message's slot (or vice versa) is
  // exactly the failure mode the comment above already describes for
  // video-vs-text, just not covered for text-vs-text — confirmed real bug
  // (MonkeTrades alert bubbles losing their last line to visual overlap
  // from the next recycled item, reproduced on-device; unrelated to
  // MessageBubble's own render logic — a static maxHeight/overflow fix
  // there had zero effect on the on-device repro, which is what pointed
  // at recycling instead). Bucket by rough line count so short and long
  // text messages never share a recycling pool.
  //
  // 2026-09-27: raw `\n` count still undercounts real rendered height for
  // messages with one very long unbroken "line" (a dexscreener/Tensor URL,
  // 70-90+ chars) that word-wraps into 2-3 extra visual lines the newline
  // count never sees — e.g. a 4-newline-segment MonkeScore alert bucketed
  // as "text-m" that actually renders ~7 visual lines, sized (and
  // recycled) like a much shorter message and clipping its last line.
  // Same diagnostic signature as the 2026-09-04 bug (list/bubble-level
  // padding fixes had zero effect on-device) — estimate wrapped lines per
  // segment instead of counting raw newlines.
  const CHARS_PER_VISUAL_LINE = 40;
  const estimatedLines = c
    .split("\n")
    .reduce((sum, seg) => sum + Math.max(1, Math.ceil(seg.length / CHARS_PER_VISUAL_LINE)), 0);
  if (estimatedLines > 6) return "text-xl";
  if (estimatedLines > 3) return "text-l";
  if (estimatedLines > 1) return "text-m";
  return "text-s";
}

const ChatMessageListInner = React.forwardRef<FlashListRef<ChatMessage>, ChatMessageListProps>(function ChatMessageListInner(props, _ref) {
  const {
    messages,
    reactionVersion,
    myAddress,
    isGroupAdmin,
    isLoadingHistory,
    refreshingChat,
    initialMsgIdsRef,
    flatListRef,
    handleReact,
    setReplyingTo,
    handlePressUser,
    handleTip,
    handleStickerReact,
    setLightboxUrl,
    setVideoLightboxUrl,
    setChartSymbol,
    handleEditMessage,
    handleDelete,
    handlePin,
    handleThread,
    onOpenActions,
    handleRefreshChat,
    loadOlderMessages,
    setShowScrollFab,
    setUnreadWhileScrolled,
    isNearBottomRef,
    topInset = 0,
    bottomInset = 0,
  } = props;
  const bridgeTag = useBridgeTag((st) => st.tag);

  const swipeableRefs = useRef<Map<string, SwipeableMethods>>(new Map());
  // Last time the list scrolled. A swipe that "opens" while the list is moving is a scroll
  // with sideways drift, not a reply (gesture-handler 3 has no vertical fail offset).
  const lastScrollAtRef = useRef(0);

  const renderMessage = useCallback(
    ({ item, index }: { item: ChatMessage; index: number }) => {
      // A message is "new" only on its very first render in this session
      // — i.e. before the initialMsgIdsRef set has it. The set is pre-
      // seeded after history loads, so historical messages are never
      // flagged new. Used by MessageBubble to drive the float-in entry.
      const isNew = !initialMsgIdsRef.current.has(item.id);
      if (isNew) initialMsgIdsRef.current.add(item.id);
      // FlashList is `inverted` with newest-first data, so index === 0 is the
      // bottommost (newest) message visually. Banana Grove world reads the
      // latest bubble's measured height to decide when its growing pile
      // should reset (so the pile never visually overlaps this message).
      const isLatest = index === 0;
      return (
        <Swipeable
          ref={(ref) => {
            if (ref) swipeableRefs.current.set(item.id, ref);
            else swipeableRefs.current.delete(item.id);
          }}
          renderLeftActions={() => <SwipeReplyAction />}
          // Only left (reply) actions exist, so any open is a reply (decided at release, before the
          // open animation, so the scroll guard sees the gesture's own timing). ReanimatedSwipeable
          // (gesture-handler 3) reports the swipe direction, not the side opened.
          onSwipeableWillOpen={() => {
            const ref = swipeableRefs.current.get(item.id);
            ref?.close();
            if (Date.now() - lastScrollAtRef.current < SCROLL_REPLY_GUARD_MS) return;
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setReplyingTo(item);
          }}
          // Leftward drags never start the swipe (no right actions), and a reply needs a
          // clear rightward pull: 3.0's swipeable lost the touch to the list scroll, this one doesn't.
          dragOffsetFromLeft={24}
          dragOffsetFromRight={-10000}
          overshootLeft={false}
          leftThreshold={56}
          friction={2}
          containerStyle={{ overflow: "visible" }}
        >
          <View>
            <MessageBubble
              message={item}
              isOwn={isMineInbox(item.senderAddress, myAddress) || (!!item.bridgedTag && item.bridgedTag === bridgeTag)}
              isLatest={isLatest}
              isNew={isNew}
              onReact={handleReact}
              onReply={setReplyingTo}
              onOpenActions={onOpenActions}
              onPressUser={handlePressUser}
              onTip={handleTip}
              onStickerReact={handleStickerReact}
              onPressImage={setLightboxUrl}
              onPressVideo={setVideoLightboxUrl}
              onTokenPress={setChartSymbol}
              onEdit={handleEditMessage}
              onDelete={handleDelete}
              onPin={isGroupAdmin ? handlePin : undefined}
              onThread={handleThread}
              isGroupAdmin={isGroupAdmin}
            />
          </View>
        </Swipeable>
      );
    },
    [myAddress, bridgeTag, isGroupAdmin, handleReact, setReplyingTo, onOpenActions, handlePressUser, handleTip, handleStickerReact, setVideoLightboxUrl, handleEditMessage, handleDelete, handlePin, handleThread, initialMsgIdsRef, setLightboxUrl, setChartSymbol]
  );

  const keyExtractor = useCallback((item: ChatMessage) => item.id, []);
  const getItemType = useCallback((item: ChatMessage) => getMessageType(item), []);

  const markScrolling = useCallback(() => { lastScrollAtRef.current = Date.now(); }, []);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      lastScrollAtRef.current = Date.now();
      // Inverted: contentOffset.y === 0 means parked at the visual bottom
      // (newest messages). Distance from bottom is just contentOffset.y.
      const nearBottom = e.nativeEvent.contentOffset.y <= SCROLL_THRESHOLD;
      isNearBottomRef.current = nearBottom;
      setShowScrollFab(!nearBottom);
      if (nearBottom) setUnreadWhileScrolled(0);
    },
    [isNearBottomRef, setShowScrollFab, setUnreadWhileScrolled]
  );

  return (
    // flex:1 + minHeight:0 give FlashList v2 a constrained parent to
    // virtualize against — without it the list collapses to ~0 height.
    <View style={{ flex: 1, minHeight: 0 }}>
      <FlashList
        ref={flatListRef}
        data={messages}
        extraData={`${reactionVersion}:${bridgeTag ?? ""}`}
        renderItem={renderMessage as any}
        keyExtractor={keyExtractor}
        getItemType={getItemType as any}
        contentContainerStyle={[
          styles.listContent,
          // 2026-08-05: topInset/bottomInset were declared props that were
          // never actually applied anywhere — the chat header and bottom
          // input bar (both absolute-positioned overlays, see ChatScreen.tsx)
          // had no corresponding reserved space in the list's own content,
          // so the newest messages rendered underneath the input bar's blur
          // instead of above it. This is `inverted`, so the visual bottom
          // (bottomInset, the input bar) maps to paddingTop, and the visual
          // top (topInset, the header) maps to paddingBottom.
          { paddingTop: 8 + bottomInset, paddingBottom: 8 + topInset },
        ]}
        inverted
        refreshing={refreshingChat}
        onRefresh={handleRefreshChat}
        onEndReached={loadOlderMessages}
        onEndReachedThreshold={0.3}
        onScroll={handleScroll}
        onScrollBeginDrag={markScrolling}
        onMomentumScrollEnd={markScrolling}
        scrollEventThrottle={200}
        ListFooterComponent={isLoadingHistory ? (
          <View style={{ paddingVertical: 16, alignItems: 'center' }}>
            <ActivityIndicator color={THEME.accent} size="small" />
            <Text style={{ fontFamily: FONTS.mono, fontSize: 10, color: THEME.textFaint, marginTop: 4 }}>Loading older messages…</Text>
          </View>
        ) : null}
      />
    </View>
  );
});

export const ChatMessageList = React.memo(ChatMessageListInner);

const styles = StyleSheet.create({
  listContent: {
    paddingVertical: 8,
  },
});
