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
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Platform } from "react-native";
import { router, useFocusEffect, useIsFocused } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { toast } from "sonner-native";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { ChartModal } from "@/components/ChartModal";
import { BagsTab, forcePortfolioRefresh, type BagBotRun } from "@/components/trading/BagsTab";
import { HistoryTab } from "@/components/trading/HistoryTab";
import { PaperTab } from "@/components/trading/PaperTab";
import { RecordTab } from "@/components/trading/RecordTab";
import { SignalsTab } from "@/components/trading/SignalsTab";
import { TradeSheet } from "@/components/trading/TradeSheet";
import { TradingSettingsSheet } from "@/components/trading/TradingSettingsSheet";
import { RecordStrip, SegTabs, Skeleton, T } from "@/components/trading/parts";
import {
  cachedFeed, fetchFeed, fmtAgoShort, isFeedError, isOpen,
  type Feed, type FeedError, type PaperCard as PaperCardT, type Signal,
} from "@/lib/trading/feed";
import { useTradingPrefs, type TradingTab } from "@/lib/trading/prefs";
import { botCommand, botDmRoute, sendBotCommand } from "@/lib/trading/botActions";
import { useTradesStore } from "@/store/tradesStore";
import { useAppStore } from "@/store/appStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { automonkeDmRoute, automonkeView, BOT_DM_OK } from "@/lib/automonkeView";
import { BOT_INBOX_IDS } from "@/lib/constants";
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
  const [chart, setChart] = useState<{ symbol: string; mint: string } | null>(null);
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

  const openCount = useMemo(() => (feed?.signals ?? []).filter(isOpen).length, [feed]);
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
  const refreshBags = useCallback(() => { forcePortfolioRefresh(); setBagsTick((n) => n + 1); }, []);
  const onBuy = useCallback((s: Signal) => {
    if (!hotWallet) { setBuying(s); return; }
    quickTrade({ side: "buy", mint: s.mint, sol: buySol, symbol: s.symbol }, quickCap, (r) => { if (r?.ok) { refreshBags(); } });
  }, [hotWallet, buySol, quickCap, refreshBags]);
  const onOwnBuy = useCallback((s: Signal) => setBuying(s), []);
  // 2026-12-23 (owner): buy a live copy trade through the bot. The token is the card's own mint; the bot starts
  // following that wallet on it and sells 100% once the wallet has sold 100%. Needs the AutonoMonke hot wallet.
  const onPaperBuy = useCallback((p: PaperCardT, sol: number) => {
    if (autoView === "off" || autoView === "pending") { toast(t("trading.auto.needSetup")); openAutonoMonke(); return; }
    if (hotWallet) quickTrade({ side: "buy", mint: p.mint, sol, symbol: p.symbol }, quickCap, (r) => { if (r?.ok) { refreshBags(); } });
    else runBot(botCommand.buy(p.mint, sol), "yes");
  }, [autoView, hotWallet, quickCap, runBot, openAutonoMonke, refreshBags, t]);
  const openChart = useCallback((symbol: string, mint: string) => setChart({ symbol, mint }), []);
  const onChart = useCallback((s: Signal) => openChart(s.symbol, s.mint), [openChart]);
  const bagsRun = useCallback<BagBotRun>((text, mode) => runBot(text, mode === "quiet" ? "quiet" : "sent"), [runBot]);
  const focused = useIsFocused();
  const card = useMemo(() => ({ buySol, onBuy, onBotBuy, onChart, showBotBuy: BOT_DM_OK, hotWallet, onOwnBuy }), [buySol, onBuy, onBotBuy, onChart, hotWallet, onOwnBuy]);
  const pull = useCallback(() => load({ pull: true, canPrompt: true }), [load]);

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
            <SegTabs value={prefs.tab} items={tabs} onChange={onTab} />
            {prefs.tab === "signals" && prefs.filter !== "wallets" ? (
              <RecordStrip
                w={feed?.record?.[prefs.recordWindow]}
                label={prefs.recordWindow === "d7" ? t("trading.record.d7") : t("trading.record.d30")}
                onToggle={() => prefs.set({ recordWindow: prefs.recordWindow === "d7" ? "d30" : "d7" })}
              />
            ) : null}
            {prefs.tab !== "signals" && prefs.tab !== "bags" ? null : BOT_DM_OK ? (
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
            {feed && prefs.tab !== "bags" && prefs.tab !== "history" ? (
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
            <SignalsTab
              feed={feed} filter={prefs.filter} onFilter={(filter) => prefs.set({ filter })}
              sizes={prefs.buySizes} sizeIdx={prefs.sizeIdx} onSize={(sizeIdx) => prefs.set({ sizeIdx })}
              card={card} cardStyle={cardStyle} refreshing={refreshing} onRefresh={pull} onPaperBuy={onPaperBuy} onChart={openChart}
            />
          ) : prefs.tab === "paper" ? (
            <PaperTab feed={feed} cardStyle={cardStyle} refreshing={refreshing} onRefresh={pull} onBuy={onPaperBuy} onChart={openChart} />
          ) : prefs.tab === "bags" ? (
            <BagsTab
              tick={bagsTick} focused={focused} enabled={BOT_DM_OK} offText={t("trading.bags.afterSwitch")} cardStyle={cardStyle}
              runBot={bagsRun} onChart={openChart} quickCap={quickCap} onSold={refreshBags}
            />
          ) : prefs.tab === "history" ? (
            <HistoryTab cardStyle={cardStyle} onChart={openChart} />
          ) : (
            <RecordTab feed={feed} cardStyle={cardStyle} />
          )}
        </View>
      )}

      <TradeSheet signal={buying} onClose={() => setBuying(null)} />
      <TradingSettingsSheet visible={settings} onClose={() => setSettings(false)} />
      <ChartModal visible={!!chart} symbol={chart?.symbol ?? ""} mint={chart?.mint} onClose={() => setChart(null)} />
      {fundOpen ? <AutonoMonkeFundModal visible onClose={() => setFundOpen(false)} /> : null}
    </WorldScreenShell>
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
  blockEmoji: { fontSize: 44 },
  blockTitle: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text, textAlign: "center" },
  blockText: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", lineHeight: 20 },
  blockBtn: { marginTop: 10, paddingHorizontal: 22, paddingVertical: 12, borderRadius: 14, backgroundColor: MONKE_BLUE },
  blockBtnText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#06121F" },
});
