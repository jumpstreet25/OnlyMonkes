/**
 * MonkeTrades dashboard (2026-12-02). Replaces scrolling the MonkeTrades channel for trading:
 *   Signals — every MonkeTrades card with live status and its stop→T2 rail. With an AutonoMonke
 *             hot wallet, Buy trades from it in one tap (lib/trading/quickTrade.ts, no DM, no YES)
 *             and "My wallet" buys in the user's own wallet; without one, Buy is the own wallet.
 *   My bags — the bot's open positions for this user (tradesStore, from the bot's DMs), sell
 *             25/50/100% in one tap and targets as buttons.
 *   History — this user's closed trades.
 *   Record  — how the cards did, 7d/30d and per book, from each card's own levels.
 * Presets (buy sizes, slippage, tab, filter) persist (lib/trading/prefs.ts).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, FlatList, ScrollView, RefreshControl, ActivityIndicator, Modal, Platform } from "react-native";
import { router, useFocusEffect, useIsFocused } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import * as Haptics from "expo-haptics";
import { toast } from "sonner-native";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { ChartModal } from "@/components/ChartModal";
import { SignalCard } from "@/components/trading/SignalCard";
import { PaperCard } from "@/components/trading/PaperCard";
import { TopTraders } from "@/components/trading/TopTraders";
import { WatchSection } from "@/components/trading/WatchCard";
import { isWatchBook, watchFor } from "@/lib/trading/watch";
import { TradeSheet } from "@/components/trading/TradeSheet";
import { TradingSettingsSheet } from "@/components/trading/TradingSettingsSheet";
import { FilterChips, LineChart, RecordStrip, SegTabs, Skeleton, T, BANANA, TokenLogo } from "@/components/trading/parts";
import {
  cachedFeed, fetchFeed, filterSignals, fmtAge, fmtAgoShort, fmtPct, isFeedError, isOpen, sortSignals,
  type CopySet, type Feed, type FeedError, type PaperCard as PaperCardT, type PaperRecord, type RecordWindow, type Signal, type SignalFilter,
} from "@/lib/trading/feed";
import { useTradingPrefs, type TradingTab } from "@/lib/trading/prefs";
import { botCommand, botDmRoute, sendBotCommand } from "@/lib/trading/botActions";
import { useTradesStore } from "@/store/tradesStore";
import { useAppStore } from "@/store/appStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { automonkeDmRoute, automonkeView, BOT_DM_OK } from "@/lib/automonkeView";
import { BOT_INBOX_IDS } from "@/lib/constants";
import type { ClosedTrade } from "@/lib/positions";
import type { ParsedPortfolioPosition } from "@/lib/xmtp";
import { liveBag, priceVsEntryPct, useLivePrices, type LiveBag } from "@/lib/trading/livePrices";
import { quickTrade } from "@/lib/trading/quickTrade";
import { useHotWalletBalance, needsFunding, minTradeSol, fmtSol } from "@/hooks/useHotWalletBalance";
import { AutonoMonkeFundModal } from "@/components/AutonoMonkeFundModal";

const REFRESH_MS = 60_000;
// BOT_DM_OK (automonkeView.ts): false on 3.1 until switch day — Bot buy, sells, My bags and AutonoMonke stay hidden.

export default function TradingScreen() {
  const { t } = useTranslation();
  const cardStyle = useWorldGlassCardStyle();
  const prefs = useTradingPrefs();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [err, setErr] = useState<FeedError | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [buying, setBuying] = useState<Signal | null>(null);
  const [chart, setChart] = useState("");
  const [settings, setSettings] = useState(false);
  const inflight = useRef(false);
  // Every tap on My bags (and every return to the screen on that tab) asks the bot for a fresh /portfolio.
  const [bagsTick, setBagsTick] = useState(0);
  const tabRef = useRef(prefs.tab);
  tabRef.current = prefs.tab;
  const [, setClock] = useState(0);
  useEffect(() => { const id = setInterval(() => setClock((n) => n + 1), 5000); return () => clearInterval(id); }, []);
  const automonkeStatus = useAppStore((s) => s.automonkeStatus);
  const [enrolledLocal, setEnrolledLocal] = useState(false);
  useFocusEffect(useCallback(() => {
    AsyncStorage.getItem("automonke_enrolled").then((v) => setEnrolledLocal(v === "1")).catch(() => {});
  }, []));
  const autoView = automonkeView(automonkeStatus, enrolledLocal);
  const hotSol = useHotWalletBalance(automonkeStatus?.hotWallet, BOT_DM_OK && autoView !== "off");
  const hotEmpty = (autoView === "on" || autoView === "paused") && !!automonkeStatus?.hotWallet && needsFunding(hotSol, automonkeStatus?.perTradeSOL);
  const [fundOpen, setFundOpen] = useState(false);
  // 2026-12-08: every AutonoMonke button → bot DM, where the switch opens the walkthrough.
  const openAutonoMonke = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push(automonkeDmRoute(BOT_INBOX_IDS[0]) as any);
  }, []);

  const load = useCallback(async (opts: { canPrompt?: boolean; pull?: boolean } = {}) => {
    if (inflight.current) return;
    inflight.current = true;
    if (opts.pull) setRefreshing(true);
    const r = await fetchFeed({ canPrompt: opts.canPrompt });
    if (isFeedError(r)) setErr(r);
    else { setFeed(r); setErr(null); }
    setLoading(false);
    setRefreshing(false);
    inflight.current = false;
  }, []);

  useEffect(() => {
    prefs.hydrate();
    useTradesStore.getState().hydrate();
    cachedFeed().then((c) => { if (c) { setFeed((f) => f ?? c); setLoading(false); } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useFocusEffect(useCallback(() => {
    load();
    if (tabRef.current === "bags") setBagsTick((n) => n + 1);
    const id = setInterval(() => load(), REFRESH_MS);
    return () => clearInterval(id);
  }, [load]));

  const signals = useMemo(() => sortSignals(filterSignals(feed?.signals ?? [], prefs.filter)), [feed, prefs.filter]);
  const openCount = useMemo(() => (feed?.signals ?? []).filter(isOpen).length, [feed]);
  // 2026-12-26: MEME / New also show the bot's watch cards (no buy) — those lanes post no buy cards while paused.
  const watchBook = isWatchBook(prefs.filter) ? prefs.filter : null;
  const watch = useMemo(() => (watchBook ? watchFor(feed?.watch, watchBook) : null), [feed, watchBook]);
  const buySol = prefs.buySizes[prefs.sizeIdx];

  const runBot = useCallback(async (text: string, mode: "yes" | "open" | "quiet" | "sent") => {
    if (mode !== "quiet") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await sendBotCommand(text);
      if (mode === "sent") toast.success(t("trading.bot.sent"));
      else if (mode === "yes") {
        toast.success(t("trading.bot.sentConfirm"));
        router.push(botDmRoute() as any);
      } else if (mode === "open") {
        router.push(botDmRoute() as any);
      }
    } catch (e) {
      toast.error((e as Error)?.message || t("trading.bot.failed"));
    }
  }, [t]);

  const onBotBuy = useCallback((s: Signal) => {
    // Bot buys spend the AutonoMonke hot wallet: no wallet yet → set it up first.
    if (autoView === "off" || autoView === "pending") { toast(t("trading.auto.needSetup")); openAutonoMonke(); return; }
    runBot(botCommand.buy(s.mint, buySol), "yes");
  }, [runBot, buySol, autoView, openAutonoMonke, t]);
  // 2026-12-17 (owner): with a hot wallet, Buy trades from it in one tap (no DM, no YES); the card's
  // second button buys in the user's own wallet instead. Without one, Buy is the own-wallet sheet.
  const hotWallet = BOT_DM_OK && (autoView === "on" || autoView === "paused");
  const quickCap = Math.max(...prefs.buySizes);
  const onBuy = useCallback((s: Signal) => {
    if (!hotWallet) { setBuying(s); return; }
    quickTrade({ side: "buy", mint: s.mint, sol: buySol, symbol: s.symbol }, quickCap, (r) => { if (r?.ok) { lastPortfolioAsk = 0; setBagsTick((n) => n + 1); } });
  }, [hotWallet, buySol, quickCap]);
  const onOwnBuy = useCallback((s: Signal) => setBuying(s), []);
  // 2026-12-23 (owner): buy a live copy trade through the bot. The token is the card's own mint; the bot starts
  // following that wallet on it and sells 100% once the wallet has sold 100%. Needs the AutonoMonke hot wallet.
  const onPaperBuy = useCallback((p: PaperCardT, sol: number) => {
    if (autoView === "off" || autoView === "pending") { toast(t("trading.auto.needSetup")); openAutonoMonke(); return; }
    if (hotWallet) quickTrade({ side: "buy", mint: p.mint, sol, symbol: p.symbol }, quickCap, (r) => { if (r?.ok) { lastPortfolioAsk = 0; setBagsTick((n) => n + 1); } });
    else runBot(botCommand.buy(p.mint, sol), "yes");
  }, [autoView, hotWallet, quickCap, runBot, openAutonoMonke, t]);
  const onChart = useCallback((s: Signal) => setChart(s.symbol), []);

  const tabs: { key: TradingTab; label: string }[] = [
    { key: "signals", label: openCount ? t("trading.tabs.signalsN", { n: openCount }) : t("trading.tabs.signals") },
    { key: "paper", label: t("trading.tabs.paper") },
    { key: "bags", label: t("trading.tabs.bags") },
    { key: "history", label: t("trading.tabs.history") },
    { key: "record", label: t("trading.tabs.record") },
  ];

  const headerRight = (
    <View style={styles.headerBtns}>
      <Pressable onPress={() => router.push("/bot-channel?channelId=trades" as any)} hitSlop={8} accessibilityLabel={t("trading.openChannel")}>
        <Text style={styles.headerIcon}>💬</Text>
      </Pressable>
      <Pressable onPress={() => setSettings(true)} hitSlop={8} accessibilityLabel={t("trading.settings.title")}>
        <Text style={styles.headerIcon}>⚙︎</Text>
      </Pressable>
    </View>
  );

  const blocked = !feed && err && (err.reason === "not_holder" || err.reason === "no_proof" || err.reason === "auth");
  const offline = !!(err && feed);
  const onTab = (k: TradingTab) => {
    if (k === "bags") setBagsTick((n) => n + 1);
    prefs.set({ tab: k });
  };

  return (
    <WorldScreenShell title="MonkeTrades" onBack={() => router.back()} headerRight={headerRight}>
      {blocked ? (
        <Blocked err={err!} onRetry={() => load({ canPrompt: true })} />
      ) : loading && !feed ? (
        <View style={[styles.list, { paddingTop: 12 }]}>
          <Skeleton height={64} />
          <Skeleton height={44} />
          {[0, 1, 2].map((i) => <Skeleton key={i} height={190} />)}
        </View>
      ) : (
        <View style={styles.body}>
          <View style={styles.top}>
            <RecordStrip
              w={feed?.record?.[prefs.recordWindow]}
              label={prefs.recordWindow === "d7" ? t("trading.record.d7") : t("trading.record.d30")}
              onToggle={() => prefs.set({ recordWindow: prefs.recordWindow === "d7" ? "d30" : "d7" })}
            />
            {BOT_DM_OK ? (
              hotEmpty ? (
                <Pressable onPress={() => setFundOpen(true)} style={({ pressed }) => [styles.autoCard, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Text style={styles.autoCardEmoji}>🪫</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.autoCardTitle}>{t("trading.auto.fundTitle", { amount: fmtSol(hotSol ?? 0) })}</Text>
                    <Text style={styles.autoCardSub} numberOfLines={2}>{t("trading.auto.fundSub", { min: minTradeSol(automonkeStatus?.perTradeSOL).toFixed(2) })}</Text>
                  </View>
                  <View style={styles.autoCardBtn}>
                    <Text style={styles.autoCardBtnText}>{t("trading.auto.fund")}</Text>
                  </View>
                </Pressable>
              ) : autoView === "on" ? (
                <Pressable onPress={openAutonoMonke} style={[styles.autoPill, styles.autoPillOn]} accessibilityRole="button">
                  <Text style={[styles.autoText, { color: MONKE_BLUE }]}>✓ AutonoMonke · {t("trading.auto.on")}{hotSol !== null ? ` · ${fmtSol(hotSol)} SOL` : ""}</Text>
                  <Text style={styles.autoHint}>{t("trading.auto.manage")}</Text>
                </Pressable>
              ) : (
                <Pressable onPress={openAutonoMonke} style={({ pressed }) => [styles.autoCard, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                  <Text style={styles.autoCardEmoji}>🤖</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.autoCardTitle}>
                      {autoView === "paused" ? t("trading.auto.pausedTitle") : autoView === "pending" ? t("trading.auto.pendingTitle") : t("trading.auto.offTitle")}
                    </Text>
                    <Text style={styles.autoCardSub} numberOfLines={2}>
                      {autoView === "paused" ? t("trading.auto.pausedSub") : autoView === "pending" ? t("trading.auto.pendingSub") : t("trading.auto.offSub")}
                    </Text>
                  </View>
                  <View style={styles.autoCardBtn}>
                    <Text style={styles.autoCardBtnText}>{autoView === "paused" ? t("trading.auto.resume") : autoView === "pending" ? t("trading.auto.finish") : t("trading.auto.setup")}</Text>
                  </View>
                </Pressable>
              )
            ) : Platform.OS === "web" ? (
              <Text style={styles.autoWeb}>🤖 {t("trading.auto.webNote")}</Text>
            ) : null}
            <SegTabs value={prefs.tab} items={tabs} onChange={onTab} />
            {feed ? (
              <View style={[styles.liveRow, offline && styles.offlineRow]}>
                <View style={[styles.liveDot, { backgroundColor: offline ? "#F59E0B" : T.up }]} />
                <Text style={[styles.liveText, offline && { color: "#F59E0B" }]} numberOfLines={1}>
                  {offline ? `${t("trading.offline")} · ` : ""}{t("trading.updatedShort", { ago: fmtAgoShort(feed.at) })}
                </Text>
                {refreshing ? <ActivityIndicator size="small" color={MONKE_BLUE} /> : null}
              </View>
            ) : null}
          </View>

          {prefs.tab === "signals" ? (
            <FlatList
              // ONLYMONKES-1S: Android's default subview clipping crashed an overscroll while cards updated live.
              removeClippedSubviews={false}
              data={signals}
              keyExtractor={(s) => s.id}
              contentContainerStyle={styles.list}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pull: true, canPrompt: true })} tintColor={MONKE_BLUE} />}
              ListHeaderComponent={
                <View style={{ gap: 10 }}>
                  <FilterChips
                    value={prefs.filter}
                    onChange={(k: SignalFilter) => prefs.set({ filter: k })}
                    items={[
                      { key: "all", label: t("trading.filter.all") },
                      { key: "open", label: t("trading.filter.open") },
                      { key: "established", label: t("trading.book.established") },
                      { key: "meme", label: t("trading.book.meme") },
                      { key: "newToken", label: t("trading.book.newToken") },
                      { key: "bounce", label: t("trading.book.bounce") },
                    ]}
                  />
                  {openCount === 0 && !watchBook ? <QuietCard feed={feed} cardStyle={cardStyle} /> : null}
                  {watchBook && !signals.length ? null : <View style={styles.sizeRow}>
                    <Text style={styles.sizeLabel}>{t("trading.quickBuy")}</Text>
                    {prefs.buySizes.map((v, i) => (
                      <Pressable key={i} onPress={() => prefs.set({ sizeIdx: i as 0 | 1 | 2 })} style={[styles.size, i === prefs.sizeIdx && styles.sizeOn]}>
                        <Text style={[styles.sizeText, i === prefs.sizeIdx && styles.sizeTextOn]}>{v}</Text>
                      </Pressable>
                    ))}
                    <Text style={styles.sizeLabel}>SOL</Text>
                  </View>}
                </View>
              }
              ListEmptyComponent={watch ? undefined : <Empty text={t("trading.empty.signals")} />}
              ListFooterComponent={watch && watchBook ? (
                <View style={{ marginTop: signals.length ? 10 : 0 }}>
                  <WatchSection book={watchBook} live={watch.live} done={watch.done} record={watch.record} cardStyle={cardStyle} />
                </View>
              ) : undefined}
              renderItem={({ item }) => (
                <SignalCard s={item} buySol={buySol} cardStyle={cardStyle} onBuy={onBuy} onBotBuy={onBotBuy} onChart={onChart} showBotBuy={BOT_DM_OK} hotWallet={hotWallet} onOwnBuy={onOwnBuy} />
              )}
              ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            />
          ) : prefs.tab === "paper" ? (
            <PaperTab feed={feed} cardStyle={cardStyle} refreshing={refreshing} onRefresh={() => load({ pull: true, canPrompt: true })} onBuy={onPaperBuy} />
          ) : prefs.tab === "bags" ? (
            <Bags tick={bagsTick} cardStyle={cardStyle} runBot={runBot} onChart={(sym) => setChart(sym)} quickCap={quickCap} onSold={() => setBagsTick((n) => n + 1)} />
          ) : prefs.tab === "history" ? (
            <History cardStyle={cardStyle} />
          ) : (
            <RecordTab feed={feed} cardStyle={cardStyle} />
          )}
        </View>
      )}

      <TradeSheet signal={buying} onClose={() => setBuying(null)} />
      <TradingSettingsSheet visible={settings} onClose={() => setSettings(false)} />
      <ChartModal visible={!!chart} symbol={chart} onClose={() => setChart("")} />
      {fundOpen ? <AutonoMonkeFundModal visible onClose={() => setFundOpen(false)} /> : null}
    </WorldScreenShell>
  );
}

type PaperFilter = "all" | "shadow" | CopySet;
const paperLabel = (t: TFunction, r: Pick<PaperRecord, "kind" | "set">) =>
  r.kind === "shadow" ? t("trading.paper.shadow") : t("trading.paper.copySet", { set: r.set ?? "A" });

function PaperTab({ feed, cardStyle, refreshing, onRefresh, onBuy }: { feed: Feed | null; cardStyle: object; refreshing: boolean; onRefresh: () => void; onBuy: (p: PaperCardT, sol: number) => void }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<PaperFilter>("all");
  const all = feed?.paper ?? [];
  const list = filter === "all" ? all : filter === "shadow" ? all.filter((p) => p.kind === "shadow") : all.filter((p) => p.kind === "copy" && (p.set ?? "A") === filter);
  const recs = feed?.paperRecord ?? [];
  const sets = (["A", "B", "C", "D"] as const).filter((x) => all.some((p) => p.kind === "copy" && (p.set ?? "A") === x));
  return (
    <FlatList
      removeClippedSubviews={false}
      data={list}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MONKE_BLUE} />}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          <Text style={styles.sectionNote}>{t("trading.paper.intro")}</Text>
          <FilterChips<PaperFilter>
            value={filter}
            onChange={setFilter}
            items={[
              { key: "all", label: t("trading.filter.all") },
              { key: "shadow", label: t("trading.paper.shadow") },
              ...sets.map((x) => ({ key: x as PaperFilter, label: t("trading.paper.copySet", { set: x }) })),
            ]}
          />
          {filter === "all" && feed?.traders ? <TopTraders traders={feed.traders} cardStyle={cardStyle} /> : null}
          {recs.filter((r) => r.closed > 0).map((r) => (
            <Text key={`${r.kind}${r.set ?? ""}`} style={styles.paperRec}>
              {paperLabel(t, r)} · 7d: {t("trading.paper.rec", {
                n: r.closed, wr: r.winRate === null ? "—" : `${Math.round(r.winRate * 100)}%`, avg: fmtPct(r.avgPct),
              })}
            </Text>
          ))}
        </View>
      }
      ListEmptyComponent={<Empty text={t("trading.paper.empty")} />}
      renderItem={({ item }) => <PaperCard p={item} cardStyle={cardStyle} onBuy={onBuy} />}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
    />
  );
}

function QuietCard({ feed, cardStyle }: { feed: Feed | null; cardStyle: object }) {
  const { t } = useTranslation();
  const st = feed?.status;
  const mood = st?.mood;
  const moodKey = mood === undefined ? null : mood < 25 ? "extremeFear" : mood < 45 ? "fear" : mood <= 55 ? "neutral" : mood <= 75 ? "greed" : "extremeGreed";
  return (
    <View style={[styles.quiet, cardStyle]}>
      <Text style={styles.quietTitle}>🌙 {t("trading.quiet.title")}</Text>
      <Text style={styles.quietText}>{t("trading.quiet.text")}</Text>
      <View style={styles.quietFacts}>
        {st?.lastSignalTs ? <Text style={styles.quietFact}>{t("trading.quiet.last", { ago: fmtAge(st.lastSignalTs) })}</Text> : null}
        {st?.watching !== undefined ? <Text style={styles.quietFact}>{t("trading.quiet.watching", { count: st.watching })}</Text> : null}
        {moodKey ? <Text style={styles.quietFact}>{t("trading.quiet.mood", { n: mood, label: t(`trading.quiet.moods.${moodKey}`) })}</Text> : null}
      </View>
    </View>
  );
}

/** One-tap T1/T2 presets as % from the bag's average entry → `/targets MINT +15% +40%` (bot checks + confirms). */
const TARGET_PRESETS: [number, number][] = [[10, 25], [15, 40], [25, 60], [50, 100]];

function TargetsSheet({ bag, onClose, runBot }: { bag: ParsedPortfolioPosition | null; onClose: () => void; runBot: BotRun }) {
  const { t } = useTranslation();
  if (!bag) return null;
  const send = (cmd: string) => { onClose(); runBot(cmd, "sent"); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBack} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.sheetTitle}>🎯 {t("trading.targets.title", { symbol: bag.token })}</Text>
          <Text style={styles.sectionNote}>{t("trading.targets.note")}</Text>
          <View style={styles.presetGrid}>
            {TARGET_PRESETS.map(([a, b]) => (
              <Pressable key={a} onPress={() => send(`/targets ${bag.mint} +${a}% +${b}%`)} style={({ pressed }) => [styles.preset, pressed && { opacity: 0.7 }]}>
                <Text style={styles.presetBig}>+{a}% / +{b}%</Text>
                <Text style={styles.presetSmall}>T1 / T2</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => send(botCommand.targets(bag.mint))} style={styles.linkRow}>
            <Text style={styles.link}>{t("trading.targets.show")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Blocked({ err, onRetry }: { err: FeedError; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.center}>
      <Text style={styles.blockEmoji}>🐒</Text>
      <Text style={styles.blockTitle}>{err.reason === "not_holder" ? t("trading.blocked.notHolderTitle") : t("trading.blocked.verifyTitle")}</Text>
      <Text style={styles.blockText}>{err.error}</Text>
      {err.reason !== "not_holder" ? (
        <Pressable onPress={onRetry} style={styles.blockBtn}><Text style={styles.blockBtnText}>{t("trading.blocked.retry")}</Text></Pressable>
      ) : null}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}

type BotRun = (text: string, mode: "yes" | "open" | "quiet" | "sent") => void;

/** A tap on My bags asks for a fresh /portfolio, at most once per this window. Prices between
 * snapshots come live from the phone (lib/trading/livePrices.ts), so the bot is asked only for holdings. */
const PORTFOLIO_MIN_MS = 60_000;
let lastPortfolioAsk = 0;

function Bags({ tick, cardStyle, runBot, onChart, quickCap, onSold }: { tick: number; cardStyle: object; runBot: BotRun; onChart: (sym: string) => void; quickCap: number; onSold: () => void }) {
  const { t } = useTranslation();
  // The bot's own /portfolio snapshot is the truth (the phone's TRADE_OPENED cache can hold ghosts).
  const portfolio = useTradesStore((s) => s.portfolioResponse);
  const [asking, setAsking] = useState(false);
  const [targetsFor, setTargetsFor] = useState<ParsedPortfolioPosition | null>(null);

  const ask = useCallback((force: boolean) => {
    if (!force && Date.now() - lastPortfolioAsk < PORTFOLIO_MIN_MS) return;
    lastPortfolioAsk = Date.now();
    setAsking(true);
    runBot(botCommand.portfolio(), "quiet");
    setTimeout(() => setAsking(false), 20_000);
  }, [runBot]);

  useEffect(() => {
    if (BOT_DM_OK) ask(false);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAsking(false); }, [portfolio?.ts]);
  const focused = useIsFocused();
  const live = useLivePrices((portfolio?.positions ?? []).map((p) => p.mint), BOT_DM_OK && focused, portfolio?.ts);
  const [, setNow] = useState(0);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  if (!BOT_DM_OK) {
    return (
      <ScrollView contentContainerStyle={styles.list}>
        <Empty text={t("trading.bags.afterSwitch")} />
      </ScrollView>
    );
  }
  const bags = portfolio?.positions ?? [];
  return (
    <ScrollView contentContainerStyle={styles.list}>
      <View style={styles.bagsHead}>
        <Text style={styles.sectionNote}>
          {t("trading.bags.note")}
          {portfolio ? `\n${live.at ? t("trading.bags.live", { s: Math.max(0, Math.round((Date.now() - live.at) / 1000)), ago: fmtAge(portfolio.ts) }) : t("trading.bags.asOf", { ago: fmtAge(portfolio.ts) })}` : ""}
        </Text>
        <Pressable onPress={() => ask(true)} disabled={asking} style={[styles.smallBtn, asking && { opacity: 0.6 }]}>
          {asking ? <ActivityIndicator size="small" color={MONKE_BLUE} /> : <Text style={styles.smallBtnText}>{t("trading.bags.refresh")}</Text>}
        </Pressable>
      </View>
      {!portfolio
        ? <Empty text={asking ? t("trading.bags.loading") : t("trading.bags.none")} />
        : bags.length === 0
          ? <Empty text={t("trading.empty.bags")} />
          : bags.map((p) => <BagRow key={p.positionId} p={p} lv={liveBag(p, live.quotes[p.mint]?.priceSol)} cardStyle={cardStyle} onChart={onChart} onTargets={setTargetsFor} quickCap={quickCap} onSold={onSold} />)}
      <Pressable onPress={() => router.push("/portfolio" as any)} style={styles.linkRow}>
        <Text style={styles.link}>{t("trading.bags.ownWallet")}</Text>
      </Pressable>
      <TargetsSheet bag={targetsFor} onClose={() => setTargetsFor(null)} runBot={runBot} />
    </ScrollView>
  );
}

function BagRow({ p, lv, cardStyle, onChart, onTargets, quickCap, onSold }: { p: ParsedPortfolioPosition; lv: LiveBag | null; cardStyle: object; onChart: (sym: string) => void; onTargets: (p: ParsedPortfolioPosition) => void; quickCap: number; onSold: () => void }) {
  const { t } = useTranslation();
  const pnlPct = lv?.pnlPct ?? p.pnlPct, pnlSol = lv?.pnlSol ?? p.pnlSol, value = lv?.valueSol ?? p.currentSolValue;
  const up = pnlPct >= 0;
  const entryMove = priceVsEntryPct(p, lv?.movePct ?? 0);
  const tp = (v: number | undefined) => (v && p.entryPriceUsd > 0 ? fmtPct(((v - p.entryPriceUsd) / p.entryPriceUsd) * 100, 0) : null);
  const t1 = tp(p.target1), t2 = tp(p.target2);
  return (
    <View style={[styles.bag, cardStyle, { borderLeftWidth: 4, borderLeftColor: up ? T.up : T.down }]}>
      <View style={styles.bagTop}>
        <TokenLogo mint={p.mint} symbol={p.token} size={34} />
        <Pressable onPress={() => onChart(p.token)} style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.bagSym} numberOfLines={1}>${p.token}</Text>
          <Text style={styles.meta}>{t("trading.bags.worth", { value: value.toFixed(3), ago: fmtAge(p.openedAt) })}</Text>
        </Pressable>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[styles.bagPct, { color: up ? T.up : T.down }]}>{fmtPct(pnlPct)}</Text>
          <Text style={styles.meta}>{t("trading.bags.net")} {pnlSol >= 0 ? "+" : ""}{pnlSol.toFixed(3)} SOL</Text>
          {entryMove != null ? (
            <Text style={[styles.meta, { color: entryMove >= 0 ? T.up : T.down }]}>{t("trading.bags.vsEntry", { pct: fmtPct(entryMove, 1) })}</Text>
          ) : null}
          {lv && Math.abs(lv.movePct) >= 0.05 ? (
            <Text style={[styles.meta, { color: lv.movePct >= 0 ? T.up : T.down }]}>{t("trading.bags.move", { pct: fmtPct(lv.movePct, 1) })}</Text>
          ) : null}
        </View>
      </View>
      {t1 || t2 || p.tokensInSellOrders ? (
        <Text style={styles.bagTargets}>
          T1 {t1 ?? "—"}{p.t1Hit ? " ✓" : ""} · T2 {t2 ?? "—"}{p.t2Hit ? " ✓" : ""}{p.houseMoney ? ` · ${t("trading.bags.houseMoney")}` : ""}{p.tokensInSellOrders ? ` · ${t("trading.bags.inOrders")}` : ""}
        </Text>
      ) : null}
      <View style={styles.bagBtns}>
        {([25, 50, 100] as const).map((pct) => (
          <Pressable key={pct} onPress={() => quickTrade({ side: "sell", mint: p.mint, pct, symbol: p.token }, quickCap, (r) => { if (r?.ok) { lastPortfolioAsk = 0; onSold(); } })} style={({ pressed }) => [styles.sell, pct === 100 && styles.sellAll, pressed && { opacity: 0.7 }]}>
            <Text style={[styles.sellText, pct === 100 && { color: "#fff" }]}>{t("trading.bags.sell", { pct })}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => onTargets(p)} style={({ pressed }) => [styles.sell, pressed && { opacity: 0.7 }]}>
          <Text style={styles.sellText}>{t("trading.bags.targets")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function History({ cardStyle }: { cardStyle: object }) {
  const { t } = useTranslation();
  const closed = useTradesStore((s) => s.closedTrades);
  const sum = useMemo(() => {
    const sol = closed.filter((c) => (c.baseSymbol ?? "SOL") === "SOL");
    const wins = closed.filter((c) => c.pnlPct > 0).length;
    return { n: closed.length, wr: closed.length ? wins / closed.length : null, pnl: sol.reduce((a, c) => a + c.pnlSol, 0) };
  }, [closed]);
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {closed.length ? (
        <View style={[styles.histSum, cardStyle]}>
          <SumCell big={String(sum.n)} small={t("trading.history.trades")} />
          <SumCell big={sum.wr === null ? "—" : `${Math.round(sum.wr * 100)}%`} small={t("trading.history.winRate")} />
          <SumCell big={`${sum.pnl >= 0 ? "+" : ""}${sum.pnl.toFixed(3)}`} small={t("trading.history.pnlSol")} color={sum.pnl >= 0 ? T.up : T.down} />
        </View>
      ) : null}
      {closed.length === 0 ? <Empty text={t("trading.empty.history")} /> : closed.slice(0, 100).map((c) => <HistRow key={c.id} c={c} />)}
    </ScrollView>
  );
}

function HistRow({ c }: { c: ClosedTrade }) {
  const up = c.pnlPct >= 0;
  return (
    <View style={styles.histRow}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.histSym} numberOfLines={1}>${c.token}</Text>
        <Text style={styles.meta} numberOfLines={1}>{fmtAge(c.closedAt)} · {c.reason ?? (c.source === "manual" ? "manual" : "AutonoMonke")}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[styles.histPct, { color: up ? T.up : T.down }]}>{fmtPct(c.pnlPct)}</Text>
        <Text style={styles.meta}>{c.pnlSol >= 0 ? "+" : ""}{c.pnlSol.toFixed(3)} {c.baseSymbol ?? "SOL"}</Text>
      </View>
    </View>
  );
}

function SumCell({ big, small, color }: { big: string; small: string; color?: string }) {
  return (
    <View style={{ flex: 1, alignItems: "center" }}>
      <Text style={[styles.sumBig, color ? { color } : null]}>{big}</Text>
      <Text style={styles.sumSmall}>{small}</Text>
    </View>
  );
}

function RecordTab({ feed, cardStyle }: { feed: Feed | null; cardStyle: object }) {
  const { t } = useTranslation();
  const r = feed?.record;
  const rows: { key: string; label: string; color: string; w?: RecordWindow }[] = [
    { key: "d7", label: t("trading.record.d7"), color: MONKE_BLUE, w: r?.d7 },
    { key: "d30", label: t("trading.record.d30"), color: MONKE_BLUE, w: r?.d30 },
    { key: "established", label: t("trading.book.established"), color: MONKE_BLUE, w: r?.byBook.established },
    { key: "meme", label: t("trading.book.meme"), color: "#A78BFA", w: r?.byBook.meme },
    { key: "newToken", label: t("trading.book.newToken"), color: "#F472B6", w: r?.byBook.newToken },
    { key: "bounce", label: t("trading.book.bounce"), color: BANANA, w: r?.byBook.bounce },
  ];
  const fills = r?.realFills;
  const fillRows = fills ? [
    { key: "f7", label: t("trading.record.d7"), w: fills.d7 },
    { key: "f30", label: t("trading.record.d30"), w: fills.d30 },
  ] : [];
  return (
    <ScrollView contentContainerStyle={styles.list}>
      {fills ? (
        <>
          <Text style={styles.recTitle}>{t("trading.record.fillsTitle")}</Text>
          <View style={[styles.recTable, cardStyle]}>
            <View style={styles.recRow}>
              <Text style={[styles.recHead, { flex: 1.4 }]}> </Text>
              <Text style={styles.recHead}>{t("trading.record.fills")}</Text>
              <Text style={styles.recHead}>{t("trading.record.inProfit")}</Text>
              <Text style={styles.recHead}>{t("trading.record.avg")}</Text>
              <Text style={styles.recHead}>{t("trading.record.best")}</Text>
            </View>
            {fillRows.map((x) => (
              <View key={x.key} style={styles.recRow}>
                <Text style={[styles.recLabel, { color: T.gold }]} numberOfLines={1}>{x.label}</Text>
                <Text style={styles.recCell}>{x.w.signals}</Text>
                <Text style={styles.recCell}>{x.w.winRate === null ? "—" : `${Math.round(x.w.winRate * 100)}%`}</Text>
                <Text style={[styles.recCell, x.w.avgPct !== null && { color: x.w.avgPct >= 0 ? T.up : T.down }]}>{fmtPct(x.w.avgPct)}</Text>
                <Text style={styles.recCell}>{fmtPct(x.w.bestPct, 0)}</Text>
              </View>
            ))}
          </View>
          {fills.curve && fills.curve.length >= 2 ? (
            <View style={[styles.curve, cardStyle]}>
              <View style={styles.curveHead}>
                <Text style={styles.recHead}>{t("trading.record.curveTitle")}</Text>
                <Text style={[styles.curveEnd, { color: fills.curve[fills.curve.length - 1] >= 0 ? T.up : T.down }]}>{fmtPct(fills.curve[fills.curve.length - 1], 0)}</Text>
              </View>
              <LineChart values={fills.curve} base={0} color={fills.curve[fills.curve.length - 1] >= 0 ? T.up : T.down} height={70} />
              <Text style={styles.sectionNote}>{t("trading.record.curveNote")}</Text>
            </View>
          ) : null}
          <Text style={styles.sectionNote}>{t("trading.record.fillsNote")}</Text>
          <Text style={[styles.recTitle, { marginTop: 8 }]}>{t("trading.record.cardsTitle")}</Text>
        </>
      ) : null}
      <View style={[styles.recTable, cardStyle]}>
        <View style={styles.recRow}>
          <Text style={[styles.recHead, { flex: 1.4 }]}> </Text>
          <Text style={styles.recHead}>{t("trading.record.cards")}</Text>
          <Text style={styles.recHead}>{t("trading.record.hitRate")}</Text>
          <Text style={styles.recHead}>{t("trading.record.avg")}</Text>
          <Text style={styles.recHead}>{t("trading.record.best")}</Text>
        </View>
        {rows.filter((x) => x.w).map((x, i) => (
          <View key={x.key} style={[styles.recRow, i === 2 && styles.recSplit]}>
            <Text style={[styles.recLabel, { color: x.color }]} numberOfLines={1}>{x.label}</Text>
            <Text style={styles.recCell}>{x.w!.signals}</Text>
            <Text style={styles.recCell}>{x.w!.winRate === null ? "—" : `${Math.round(x.w!.winRate * 100)}%`}</Text>
            <Text style={[styles.recCell, { color: (x.w!.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(x.w!.avgPct)}</Text>
            <Text style={styles.recCell}>{fmtPct(x.w!.bestPct, 0)}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.sectionNote}>{t("trading.record.note")}</Text>
      {(feed?.paperRecord ?? []).some((x) => x.closed > 0) ? (
        <>
          <Text style={[styles.recTitle, { marginTop: 8 }]}>{t("trading.record.researchTitle")}</Text>
          <View style={[styles.recTable, cardStyle]}>
            <View style={styles.recRow}>
              <Text style={[styles.recHead, { flex: 1.4 }]}> </Text>
              <Text style={styles.recHead}>{t("trading.record.closed")}</Text>
              <Text style={styles.recHead}>{t("trading.record.hitRate")}</Text>
              <Text style={styles.recHead}>{t("trading.record.avg")}</Text>
            </View>
            {r?.d7 ? (
              <View style={styles.recRow}>
                <Text style={[styles.recLabel, { color: MONKE_BLUE }]} numberOfLines={1}>{t("trading.record.brainCards")}</Text>
                <Text style={styles.recCell}>{r.d7.resolved}</Text>
                <Text style={styles.recCell}>{r.d7.winRate === null ? "—" : `${Math.round(r.d7.winRate * 100)}%`}</Text>
                <Text style={[styles.recCell, { color: (r.d7.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(r.d7.avgPct)}</Text>
              </View>
            ) : null}
            {(feed?.paperRecord ?? []).filter((x) => x.closed > 0).map((x) => (
              <View key={`${x.kind}${x.set ?? ""}`} style={styles.recRow}>
                <Text style={[styles.recLabel, { color: "#A78BFA" }]} numberOfLines={1}>{paperLabel(t, x)}</Text>
                <Text style={styles.recCell}>{x.closed}</Text>
                <Text style={styles.recCell}>{x.winRate === null ? "—" : `${Math.round(x.winRate * 100)}%`}</Text>
                <Text style={[styles.recCell, { color: (x.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(x.avgPct)}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.sectionNote}>{t("trading.record.researchNote")}</Text>
        </>
      ) : null}
      {feed?.at ? <Text style={styles.sectionNote}>{t("trading.updated", { ago: fmtAge(feed.at) })}</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  top: { paddingHorizontal: 16, paddingTop: 12, gap: 12 },
  list: { padding: 16, paddingBottom: 48, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32, gap: 10 },
  headerBtns: { flexDirection: "row", gap: 16, alignItems: "center" },
  headerIcon: { fontSize: 20, color: THEME.text },
  autoPill: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  autoPillOn: { borderColor: MONKE_BLUE + "66", backgroundColor: MONKE_BLUE + "14" },
  autoText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.text },
  autoHint: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  autoCard: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 14, backgroundColor: THEME.gold + "12", borderWidth: 1.5, borderColor: THEME.gold + "66" },
  autoCardEmoji: { fontSize: 28 },
  autoCardTitle: { fontFamily: FONTS.display, fontSize: 15, color: THEME.text },
  autoCardSub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, lineHeight: 16, marginTop: 2 },
  autoCardBtn: { paddingVertical: 9, paddingHorizontal: 14, borderRadius: 999, backgroundColor: THEME.gold },
  autoCardBtnText: { fontFamily: FONTS.display, fontSize: 13, color: THEME.bg },
  autoWeb: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, textAlign: "center" },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 2, minHeight: 18 },
  offlineRow: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(245,158,11,0.10)" },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveText: { flex: 1, fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  quiet: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 6 },
  quietTitle: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  quietText: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, lineHeight: 17 },
  quietFacts: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 2 },
  quietFact: { fontFamily: FONTS.mono, fontSize: 11, color: MONKE_BLUE },
  sheetBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: THEME.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 32, gap: 10, borderWidth: 0.75, borderColor: "rgba(255,255,255,0.10)" },
  sheetTitle: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  preset: { width: "48%", flexGrow: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(108,180,238,0.10)", borderWidth: 1, borderColor: "rgba(108,180,238,0.25)" },
  presetBig: { fontFamily: FONTS.bodySemi, fontSize: 15, color: T.up },
  presetSmall: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 2 },
  bagPct: { fontFamily: FONTS.display, fontSize: 19 },
  bagTargets: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  curve: { borderRadius: 16, borderWidth: 0.75, padding: 12, gap: 8 },
  curveHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  curveEnd: { fontFamily: FONTS.display, fontSize: 18 },
  sizeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sizeLabel: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.6 },
  size: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "transparent" },
  sizeOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1F" },
  sizeText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.textMuted },
  sizeTextOn: { color: MONKE_BLUE },
  empty: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", paddingVertical: 40, lineHeight: 20 },
  blockEmoji: { fontSize: 44 },
  blockTitle: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text, textAlign: "center" },
  blockText: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", lineHeight: 20 },
  blockBtn: { marginTop: 10, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, backgroundColor: MONKE_BLUE },
  blockBtnText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#06121F" },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, marginTop: 2 },
  sectionNote: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17, flex: 1 },
  bagsHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(108,180,238,0.14)" },
  smallBtnText: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
  bag: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 12 },
  bagTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  bagSym: { fontFamily: FONTS.display, fontSize: 17, color: "#FFD700" },
  bagBtns: { flexDirection: "row", gap: 6 },
  sell: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  sellAll: { backgroundColor: "rgba(239,68,68,0.75)", borderColor: "transparent" },
  sellText: { fontFamily: FONTS.bodySemi, fontSize: 12, color: THEME.text },
  linkRow: { paddingVertical: 14, alignItems: "center" },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
  histSum: { flexDirection: "row", borderRadius: 16, borderWidth: 0.75, paddingVertical: 14 },
  sumBig: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text },
  sumSmall: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 2, letterSpacing: 0.5 },
  histRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.08)", gap: 10 },
  histSym: { fontFamily: FONTS.bodySemi, fontSize: 14, color: "#FFD700" },
  histPct: { fontFamily: FONTS.bodySemi, fontSize: 14 },
  paperRec: { fontFamily: FONTS.mono, fontSize: 11, color: "#A78BFA" },
  recTitle: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.8, textTransform: "uppercase" },
  recTable: { borderRadius: 16, borderWidth: 0.75, padding: 12 },
  recRow: { flexDirection: "row", alignItems: "center", paddingVertical: 9 },
  recSplit: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)", marginTop: 4, paddingTop: 13 },
  recHead: { flex: 1, fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim, textAlign: "right", letterSpacing: 0.5 },
  recLabel: { flex: 1.4, fontFamily: FONTS.bodySemi, fontSize: 13 },
  recCell: { flex: 1, fontFamily: FONTS.mono, fontSize: 12, color: THEME.text, textAlign: "right" },
});
