/**
 * LeaderboardView — one page, no tabs (owner 2026-11-30):
 *
 *   1. AI Agent #9385 — Actual trades + Monitored (Hermes TA) books
 *   2. Traders — community traders and on-chain holder traders (Trader #n) in ONE list, best % first,
 *      top 8 + "See all" (lib/holderTraders mergeTraders)
 *   3. Top lifetime — top 3 + "See all"
 *   4. MonkeKart (today + yesterday) and MonkeCaves (all-time) — components/GamesBoardView
 *
 * Top Trader copy-book is NOT shown here (separate pipeline).
 */

import React, { useEffect, useState, useCallback, useMemo } from "react";
import { View, Text, StyleSheet, RefreshControl, ScrollView, Image, Pressable, Linking, Platform } from "react-native";
import { THEME, FONTS } from "@/lib/constants";
import { cleanTraders, fmtHold, mergeTraders, type HolderTrader } from "@/lib/holderTraders";
import {
  fetchTopTraders,
  fetchLifetimeTopTraders,
  isBotTrader,
  BOT_LEADERBOARD_PFP,
  BOT_LEADERBOARD_NAME,
  type TopTrader,
} from "@/lib/topTraders";
import { useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { WorldGlassFill } from "@/components/WorldGlassFill";
import { useAppStore } from "@/store/appStore";
import { CopyTradeToggle } from "@/components/CopyTradeToggle";
import { GamesSections, SeeAll } from "@/components/GamesBoardView";
import { toast } from "sonner-native";

/** -1 = fewer than 3 measured trades (the bot doesn't guess). */
const winRateLabel = (pct: number) => (pct < 0 ? "—" : `${pct}%`);

const TRADERS_SHOWN = 8;
const LIFETIME_SHOWN = 3;
const BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";

async function fetchHolderTraders(): Promise<HolderTrader[]> {
  try {
    const res = await fetch(`${BASE}/api/traders`);
    return res.ok ? cleanTraders((await res.json())?.traders) : [];
  } catch {
    return [];
  }
}

const TENSOR_SAGA_URL = "https://www.tensor.trade/trade/sagamonkes";

/** Genesis-only holders (no Saga Monke → `verified` false) can view the
 *  leaderboard but can't copy-trade or run AutonoMonke — those require a
 *  live Saga Monke ownership check the bot enforces server-side too.
 *  Explain the gate + link out rather than silently hiding the toggle. */
function explainCopyTradeGate() {
  toast(
    "Copy-Trades & AutonoMonke (MonkeBrain) require a Saga Monkes NFT — tap to get one on Tensor",
    {
      action: {
        label: "Open Tensor",
        onClick: () => Linking.openURL(TENSOR_SAGA_URL).catch(() => {}),
      },
      duration: 6000,
    },
  );
}

const MEDALS = ["🥇", "🥈", "🥉"];
const PODIUM_BORDER = ["#FFD700", "#C0C0C0", "#CD7F32"]; // gold, silver, bronze
/** Shared green for both bot books (Actual + Monitored). */
const BOT_ACCENT = "#44DDBB";

function botBookTitle(t: TopTrader): string {
  if (t.kind === "bot_entered") return "Actual trades";
  if (t.kind === "bot_monitored") return "Monitored book";
  return "Bot book";
}

function botBookDetail(t: TopTrader): string {
  if (t.kind === "bot_entered") {
    return "AutonoMonke positions the bot opened & closed";
  }
  if (t.kind === "bot_monitored") {
    return "Hermes TA-alert outcomes the bot tracked (not Top Trader buys)";
  }
  return "";
}

function BotBookCard({
  t,
  worldId,
  cardStyle,
}: {
  t: TopTrader;
  worldId?: string;
  cardStyle: object;
}) {
  const isEntered = t.kind === "bot_entered";
  const badge = isEntered ? "ACTUAL" : "WATCH";
  const pfp = t.nftImage && t.nftImage.startsWith("http") ? t.nftImage : BOT_LEADERBOARD_PFP;

  return (
    <View style={[styles.row, styles.botRow, cardStyle, { borderColor: `${BOT_ACCENT}99` }]}>
      {worldId ? <WorldGlassFill worldId={worldId} blur={false} showHighlight={false} /> : null}
      <View style={[styles.botBadge, { backgroundColor: `${BOT_ACCENT}33` }]}>
        <Text style={[styles.botBadgeText, { color: BOT_ACCENT }]}>{badge}</Text>
      </View>
      <Image
        source={{ uri: pfp }}
        style={[styles.pfp, styles.botPfp, { borderColor: BOT_ACCENT }]}
      />
      <View style={styles.info}>
        <Text style={styles.username} numberOfLines={1}>
          {BOT_LEADERBOARD_NAME}
        </Text>
        <Text style={[styles.bookTitle, { color: BOT_ACCENT }]} numberOfLines={1}>
          {botBookTitle(t)}
        </Text>
        <Text style={styles.stats} numberOfLines={1}>
          {winRateLabel(t.winRatePct)} all-time win rate
        </Text>
      </View>
      <View style={styles.scoreCol}>
        <Text style={[styles.score, t.weeklyGainPct < 0 && styles.scoreNegative]}>
          {t.weeklyGainPct >= 0 ? "+" : ""}
          {t.weeklyGainPct}%
        </Text>
        <Text style={styles.scoreCaption}>this week</Text>
        {typeof t.lifetimeGainPct === "number" ? (
          <Text style={styles.lifetimeCaption}>
            {t.lifetimeGainPct >= 0 ? "+" : ""}
            {t.lifetimeGainPct}% lifetime
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function HolderRow({
  t,
  pos,
  worldId,
  cardStyle,
  copyTradeUnlocked,
}: {
  t: TopTrader;
  /** Place in the merged Traders list (1-based). Copy-trade slots stay bound to t.rank. */
  pos: number;
  worldId?: string;
  cardStyle: object;
  copyTradeUnlocked: boolean;
}) {
  const rankLabel = pos <= 3 ? MEDALS[pos - 1] : `${pos}.`;
  const podium = pos <= 3 ? PODIUM_BORDER[pos - 1] : undefined;
  const isCopySlot = t.rank === 1 || t.rank === 3;
  const copyEnabled = useAppStore((s) => s.copyTradeSlots?.[t.rank as 1 | 3]?.enabled ?? false);

  return (
    <View
      style={[
        styles.row,
        styles.communityRow,
        cardStyle,
        podium
          ? { borderWidth: 1.5, borderColor: podium }
          : { borderWidth: 0.75, borderColor: "transparent" },
      ]}
    >
      {worldId ? <WorldGlassFill worldId={worldId} blur={false} showHighlight={false} /> : null}
      <Text style={styles.rank}>{rankLabel}</Text>
      {t.nftImage ? (
        <Image source={{ uri: t.nftImage }} style={[styles.pfp, styles.communityPfp]} />
      ) : (
        <View style={[styles.pfp, styles.communityPfp, styles.pfpFallback]}>
          <Text style={{ fontSize: 18 }}>🐒</Text>
        </View>
      )}
      <View style={styles.info}>
        <Text style={styles.username} numberOfLines={1}>
          {t.monkeName?.trim() || `Trader #${t.rank}`}
        </Text>
        <Text style={styles.stats}>{winRateLabel(t.winRatePct)} win rate</Text>
      </View>
      <View style={styles.scoreCol}>
        <Text style={[styles.score, t.weeklyGainPct < 0 && styles.scoreNegative]}>
          {t.weeklyGainPct >= 0 ? "+" : ""}
          {t.weeklyGainPct}%
        </Text>
        {typeof t.lifetimeGainPct === "number" ? (
          <Text style={styles.lifetimeCaption}>
            {t.lifetimeGainPct >= 0 ? "+" : ""}
            {t.lifetimeGainPct}% lifetime
          </Text>
        ) : null}
      </View>
      {isCopySlot ? (
        <View style={styles.copyToggleCol}>
          {copyTradeUnlocked ? (
            <CopyTradeToggle slot={t.rank as 1 | 3} enabled={copyEnabled} />
          ) : (
            <Pressable onPress={explainCopyTradeGate} hitSlop={8}>
              <Text style={styles.lockIcon}>🔒</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </View>
  );
}

/** An on-chain holder trader (Monke_Eliza lib/walletPnl): number only — no wallet, name or monke. */
function ChainTraderRow({ h, pos, worldId, cardStyle }: { h: HolderTrader; pos: number; worldId?: string; cardStyle: object }) {
  const podium = pos <= 3 ? PODIUM_BORDER[pos - 1] : undefined;
  return (
    <View
      style={[
        styles.row,
        styles.communityRow,
        cardStyle,
        podium ? { borderWidth: 1.5, borderColor: podium } : { borderWidth: 0.75, borderColor: "transparent" },
      ]}
    >
      {worldId ? <WorldGlassFill worldId={worldId} blur={false} showHighlight={false} /> : null}
      <Text style={styles.rank}>{pos <= 3 ? MEDALS[pos - 1] : `${pos}.`}</Text>
      <View style={[styles.pfp, styles.communityPfp, styles.pfpFallback]}>
        <Text style={{ fontSize: 16 }}>⛓️</Text>
      </View>
      <View style={styles.info}>
        <Text style={styles.username} numberOfLines={1}>Trader #{h.n}{h.bot ? " 🤖" : ""}</Text>
        <Text style={styles.stats} numberOfLines={1}>
          {Math.round(h.winRate * 100)}% win rate · {h.closed} closed · hold {fmtHold(h.medianHoldS)}
        </Text>
      </View>
      <View style={styles.scoreCol}>
        <Text style={[styles.score, h.medianPnlPct < 0 && styles.scoreNegative]}>
          {h.medianPnlPct >= 0 ? "+" : ""}
          {Math.round(h.medianPnlPct * 10) / 10}%
        </Text>
        <Text style={[styles.lifetimeCaption, { color: h.realizedSol >= 0 ? "#44DDBB" : "#FF6B6B" }]}>
          {h.realizedSol >= 0 ? "+" : ""}
          {h.realizedSol.toFixed(2)} SOL
        </Text>
      </View>
    </View>
  );
}

/**
 * Lifetime "hall of fame" row — separate ranking from HolderRow's weekly
 * board (see topTraders.ts's fetchLifetimeTopTraders). Read-only: never a
 * copy-trade toggle here — slots 1/3 are bound to the weekly board
 * specifically, not this list.
 */
function LifetimeTraderRow({
  t,
  worldId,
  cardStyle,
}: {
  t: TopTrader;
  worldId?: string;
  cardStyle: object;
}) {
  const rankLabel = t.rank >= 1 && t.rank <= 3 ? MEDALS[t.rank - 1] : `${t.rank}.`;
  const podium = t.rank >= 1 && t.rank <= 3 ? PODIUM_BORDER[t.rank - 1] : undefined;
  const lifetime = t.lifetimeGainPct ?? 0;

  return (
    <View
      style={[
        styles.row,
        styles.communityRow,
        cardStyle,
        podium
          ? { borderWidth: 1.5, borderColor: podium }
          : { borderWidth: 0.75, borderColor: "transparent" },
      ]}
    >
      {worldId ? <WorldGlassFill worldId={worldId} blur={false} showHighlight={false} /> : null}
      <Text style={styles.rank}>{rankLabel}</Text>
      {t.nftImage ? (
        <Image source={{ uri: t.nftImage }} style={[styles.pfp, styles.communityPfp]} />
      ) : (
        <View style={[styles.pfp, styles.communityPfp, styles.pfpFallback]}>
          <Text style={{ fontSize: 18 }}>🐒</Text>
        </View>
      )}
      <View style={styles.info}>
        <Text style={styles.username} numberOfLines={1}>
          {t.monkeName?.trim() || `Trader #${t.rank}`}
        </Text>
        <Text style={styles.stats}>{winRateLabel(t.winRatePct)} win rate</Text>
      </View>
      <View style={styles.scoreCol}>
        <Text style={[styles.score, lifetime < 0 && styles.scoreNegative]}>
          {lifetime >= 0 ? "+" : ""}
          {lifetime}%
        </Text>
        <Text style={styles.scoreCaption}>lifetime avg</Text>
      </View>
    </View>
  );
}

function TradersBoard() {
  const [traders, setTraders] = useState<TopTrader[]>([]);
  const [lifetimeTraders, setLifetimeTraders] = useState<TopTrader[]>([]);
  const [chainTraders, setChainTraders] = useState<HolderTrader[]>([]);
  const [showAllTraders, setShowAllTraders] = useState(false);
  const [showAllLifetime, setShowAllLifetime] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const cardStyle = useWorldGlassCardStyle();
  const worldId = useAppStore((s) => s.shopStyles?.worldId) as string | undefined;
  // Genesis-only holders (no Saga Monke) can view this leaderboard but
  // can't copy-trade or run AutonoMonke — the bot's own gates enforce this
  // server-side too, this is just making the gate visible + actionable.
  const copyTradeUnlocked = useAppStore((s) => s.verified);

  const load = useCallback(async (forceRefresh = false) => {
    const [entries, lifetimeEntries, chain] = await Promise.all([
      fetchTopTraders(forceRefresh),
      fetchLifetimeTopTraders(forceRefresh),
      fetchHolderTraders(),
    ]);
    setTraders(entries);
    setLifetimeTraders(lifetimeEntries);
    setChainTraders(chain);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await load(true);
    setRefreshing(false);
  };

  const { botRows, holderRows } = useMemo(() => {
    const bots = traders.filter(isBotTrader);
    const entered = bots.filter((t) => t.kind === "bot_entered");
    const monitored = bots.filter((t) => t.kind === "bot_monitored");
    const otherBots = bots.filter((t) => t.kind !== "bot_entered" && t.kind !== "bot_monitored");
    const orderedBots = [...entered, ...monitored, ...otherBots];
    const holders = traders.filter((t) => !isBotTrader(t) && t.rank > 0);
    return { botRows: orderedBots, holderRows: mergeTraders(holders, chainTraders) };
  }, [traders, chainTraders]);
  const shownTraders = showAllTraders ? holderRows : holderRows.slice(0, TRADERS_SHOWN);
  const shownLifetime = showAllLifetime ? lifetimeTraders : lifetimeTraders.slice(0, LIFETIME_SHOWN);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={THEME.textMuted} />}
    >
      {/* Single title bar — no duplicate "Leaderboard" */}
      <Text style={styles.header}>LEADERBOARD</Text>
      <Text style={styles.subheader}>
        Bot books · traders · MonkeKart · MonkeCaves
      </Text>

      {!copyTradeUnlocked ? (
        <Pressable
          style={styles.gateBanner}
          onPress={() => Linking.openURL(TENSOR_SAGA_URL).catch(() => {})}
        >
          <Text style={styles.gateBannerText}>
            🔒 To activate Copy-Trades or AutonoMonke trades via MonkeBrain, you'll need a Saga Monkes NFT.{" "}
            <Text style={styles.gateBannerLink}>Get one on Tensor →</Text>
          </Text>
        </Pressable>
      ) : null}

      {loading ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Loading…</Text>
        </View>
      ) : traders.length === 0 && chainTraders.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyText}>
            No active traders this week yet — check back after the next refresh 🐒
          </Text>
        </View>
      ) : (
        <>
          {botRows.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>AI AGENT #9385</Text>
              {botRows.map((t, i) => (
                <View key={t.kind ?? `bot-${i}`}>
                  <BotBookCard t={t} worldId={worldId} cardStyle={cardStyle} />
                  <Text style={styles.botHint}>{botBookDetail(t)}</Text>
                </View>
              ))}
            </>
          ) : null}

          {holderRows.length > 0 ? (
            <>
              <Text style={[styles.sectionLabel, botRows.length > 0 && styles.sectionLabelSpaced]}>
                TRADERS
              </Text>
              {shownTraders.map((r, i) =>
                r.kind === "community" ? (
                  <HolderRow
                    key={`h-${r.t.rank}-${r.t.monkeName ?? ""}`}
                    t={r.t}
                    pos={i + 1}
                    worldId={worldId}
                    cardStyle={cardStyle}
                    copyTradeUnlocked={copyTradeUnlocked}
                  />
                ) : (
                  <ChainTraderRow key={`c-${r.h.n}`} h={r.h} pos={i + 1} worldId={worldId} cardStyle={cardStyle} />
                ),
              )}
              <SeeAll open={showAllTraders} total={holderRows.length} shown={TRADERS_SHOWN} onPress={() => setShowAllTraders((v) => !v)} />
              <Text style={styles.botHint}>
                Ranked by % per closed trade · 🐒 this week · ⛓️ Trader #n: holders read from the chain, last 30 days, number only
              </Text>
            </>
          ) : botRows.length > 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                No community traders with closed trades this week yet
              </Text>
            </View>
          ) : null}

          {lifetimeTraders.length > 0 ? (
            <>
              <Text style={[styles.sectionLabel, styles.sectionLabelSpaced]}>
                TOP LIFETIME
              </Text>
              {shownLifetime.map((t) => (
                <LifetimeTraderRow
                  key={`lt-${t.rank}-${t.monkeName ?? ""}`}
                  t={t}
                  worldId={worldId}
                  cardStyle={cardStyle}
                />
              ))}
              <SeeAll open={showAllLifetime} total={lifetimeTraders.length} shown={LIFETIME_SHOWN} onPress={() => setShowAllLifetime((v) => !v)} />
              <Text style={styles.botHint}>
                Ranked by average PnL% across every closed trade tracked for that wallet (min. sample required)
              </Text>
            </>
          ) : null}

          <Text style={styles.formula}>
            Actual = AutonoMonke · Monitored = Hermes TA alerts · Top Trader buys are a separate copy-book
          </Text>
        </>
      )}

      <GamesSections refreshKey={refreshKey} />
    </ScrollView>
  );
}

/** Leaderboard: one scrolling page — bot books, traders, then the game boards. */
export function LeaderboardView() {
  return <TradersBoard />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingTop: 0, paddingBottom: 16, gap: 0 },

  header: {
    fontFamily: FONTS.mono,
    fontSize: 12,
    color: "#FFD54F",
    fontWeight: "700",
    letterSpacing: 2,
    textAlign: "center",
    marginBottom: 4,
    marginTop: 0,
  },
  subheader: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: THEME.textMuted,
    textAlign: "center",
    marginBottom: 12,
  },

  sectionLabel: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    color: THEME.textMuted,
    letterSpacing: 1.5,
    fontWeight: "700",
    marginBottom: 8,
    marginTop: 2,
  },
  sectionLabelSpaced: {
    marginTop: 14,
  },
  botHint: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: THEME.textFaint,
    textAlign: "left",
    marginBottom: 10,
    marginTop: -4,
    marginLeft: 4,
    paddingHorizontal: 8,
  },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 0.75,
    marginBottom: 8,
    overflow: "hidden",
    minHeight: 64,
  },
  botRow: {
    borderWidth: 1.25,
  },
  communityRow: {
    minHeight: 64,
  },
  botBadge: {
    position: "absolute",
    top: 6,
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    zIndex: 2,
  },
  botBadgeText: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  rank: {
    fontFamily: FONTS.display,
    fontSize: 16,
    width: 28,
    textAlign: "center",
    color: THEME.text,
  },
  pfp: { width: 34, height: 34, borderRadius: 17 },
  botPfp: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
  },
  communityPfp: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  pfpFallback: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(153,69,255,0.15)",
  },
  info: { flex: 1, paddingRight: 4 },
  username: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.text },
  bookTitle: {
    fontFamily: FONTS.mono,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 1,
    letterSpacing: 0.3,
  },
  stats: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 1 },
  scoreCol: { alignItems: "flex-end", minWidth: 56 },
  score: {
    fontFamily: FONTS.display,
    fontSize: 16,
    color: "#44ff88",
    minWidth: 52,
    textAlign: "right",
  },
  scoreCaption: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: THEME.textFaint,
    marginTop: 1,
  },
  scoreNegative: { color: "#FF6B6B" },
  lifetimeCaption: {
    fontFamily: FONTS.mono,
    fontSize: 8,
    color: THEME.textFaint,
    marginTop: 1,
    textAlign: "right",
  },
  copyToggleCol: {
    marginLeft: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  lockIcon: {
    fontSize: 16,
    opacity: 0.6,
  },
  gateBanner: {
    marginHorizontal: 4,
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,213,79,0.35)",
    backgroundColor: "rgba(255,213,79,0.08)",
  },
  gateBannerText: {
    fontFamily: FONTS.body,
    fontSize: 11.5,
    color: THEME.textMuted,
    lineHeight: 16,
  },
  gateBannerLink: {
    color: "#FFD54F",
    fontFamily: FONTS.bodySemi,
  },
  formula: {
    fontFamily: FONTS.mono,
    fontSize: 9,
    color: THEME.textFaint,
    textAlign: "center",
    marginTop: 6,
  },

  empty: { padding: 20, alignItems: "center" },
  emptyText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: THEME.textMuted,
    textAlign: "center",
  },
});
