/**
 * MonkeTrades dashboard (2026-12-02). Replaces scrolling the MonkeTrades channel for trading:
 *   Signals — every MonkeTrades card with live status, its stop→T2 rail, Quick Buy (own wallet)
 *             and Bot buy (AutonoMonke DM, YES in the DM still required).
 *   My bags — the bot's open positions for this user (tradesStore, from the bot's DMs), sell
 *             25/50/100% and targets as buttons.
 *   History — this user's closed trades.
 *   Record  — how the cards did, 7d/30d and per book, from each card's own levels.
 * Presets (buy sizes, slippage, tab, filter) persist (lib/trading/prefs.ts).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Platform } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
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
import { quickTrade } from "@/lib/trading/quickTrade";
import { useTradesStore } from "@/store/tradesStore";
import { useAppStore } from "@/store/appStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import AutonoMonkeSetupWizard from "@/components/AutonoMonkeSetupWizard";

const REFRESH_MS = 60_000;
/** Switch day 2026-12-09: the trading bot moved to the website's chat network, so My bags / Bot buy / sells work here too. */
const BOT_DM_OK = true;
/** The AutonoMonke walkthrough funds the hot wallet through the phone wallet (MWA): phones only. */
const WIZARD_OK = Platform.OS !== "web";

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
  const [wizard, setWizard] = useState(false);
  // Every tap on My bags (and every return to the screen on that tab) asks the bot for a fresh /portfolio.
  const [bagsTick, setBagsTick] = useState(0);
  const tabRef = useRef(prefs.tab);
  tabRef.current = prefs.tab;
  const [, setClock] = useState(0);
  useEffect(() => { const id = setInterval(() => setClock((n) => n + 1), 5000); return () => clearInterval(id); }, []);
  const automonkeStatus = useAppStore((s) => s.automonkeStatus);
  const [enrolledLocal, setEnrolledLocal] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem("automonke_enrolled").then((v) => setEnrolledLocal(v === "1")).catch(() => {});
  }, [wizard]);
  const enrolled = automonkeStatus ? automonkeStatus.enrolled : enrolledLocal;
  const paused = !!automonkeStatus?.enrolled && !automonkeStatus.active;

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

  const runBot = useCallback(async (text: string, mode: "open" | "quiet") => {
    if (mode !== "quiet") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await sendBotCommand(text);
      if (mode === "open") {
        router.push(botDmRoute() as any);
      }
    } catch (e) {
      toast.error((e as Error)?.message || t("trading.bot.failed"));
    }
  }, [t]);

  // One tap, as in the app: the bot trades from the hot wallet and the result is a toast here (no DM, no YES).
  const quickCap = Math.max(...prefs.buySizes);
  const refreshBags = useCallback(() => { forcePortfolioRefresh(); setBagsTick((n) => n + 1); }, []);
  const botBuy = useCallback((mint: string, sol: number, symbol: string) => {
    quickTrade({ side: "buy", mint, sol, symbol }, quickCap, (r) => { if (r?.ok) refreshBags(); });
  }, [quickCap, refreshBags]);
  const onBotBuy = useCallback((s: Signal) => botBuy(s.mint, buySol, s.symbol), [botBuy, buySol]);
  // 2026-12-23 (owner): Paper trades get .03/.05/.1 SOL buy buttons; the token is the card's own mint.
  const onPaperBuy = useCallback((p: PaperCardT, sol: number) => botBuy(p.mint, sol, p.symbol), [botBuy]);
  const onBuy = useCallback((s: Signal) => setBuying(s), []);
  const openChart = useCallback((symbol: string, mint: string) => setChart({ symbol, mint }), []);
  const onChart = useCallback((s: Signal) => openChart(s.symbol, s.mint), [openChart]);
  const bagsRun = useCallback<BagBotRun>((text, mode) => runBot(text, mode === "quiet" ? "quiet" : "open"), [runBot]);
  const focused = useIsFocused();
  const card = useMemo(() => ({ buySol, onBuy, onBotBuy, onChart, showBotBuy: BOT_DM_OK }), [buySol, onBuy, onBotBuy, onChart]);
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
              <Pressable
                onPress={() => {
                  if (!enrolled) { if (WIZARD_OK) setWizard(true); else router.push(botDmRoute() as any); return; }
                  if (paused) { runBot("/autonomonke resume", "open"); return; }
                  router.push(botDmRoute() as any);
                }}
                onLongPress={() => { if (!WIZARD_OK) return; Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setWizard(true); }}
                delayLongPress={400}
                style={[styles.autoPill, enrolled && styles.autoPillOn]}
                accessibilityRole="button"
              >
                <Text style={[styles.autoText, enrolled && { color: MONKE_BLUE }]}>
                  {enrolled && !paused ? "✓ " : ""}AutonoMonke · {!enrolled ? t("trading.auto.off") : paused ? t("trading.auto.paused") : t("trading.auto.on")}
                </Text>
                <Text style={styles.autoHint}>{!enrolled ? t("trading.auto.setup") : paused ? t("trading.auto.resume") : t("trading.auto.manage")}</Text>
              </Pressable>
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
              tick={bagsTick} focused={focused} enabled={BOT_DM_OK} offText={t("trading.bags.phoneOnly")} cardStyle={cardStyle}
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
      {wizard ? <AutonoMonkeSetupWizard visible onClose={() => setWizard(false)} /> : null}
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
