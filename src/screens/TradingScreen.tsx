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
import { View, Text, StyleSheet, Pressable, FlatList, ScrollView, RefreshControl, ActivityIndicator } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { toast } from "sonner-native";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { ChartModal } from "@/components/ChartModal";
import { SignalCard } from "@/components/trading/SignalCard";
import { PaperCard } from "@/components/trading/PaperCard";
import { TradeSheet } from "@/components/trading/TradeSheet";
import { TradingSettingsSheet } from "@/components/trading/TradingSettingsSheet";
import { FilterChips, RecordStrip, SegTabs, T, BANANA } from "@/components/trading/parts";
import {
  cachedFeed, fetchFeed, filterSignals, fmtAge, fmtPct, isFeedError, isOpen, sortSignals,
  type Feed, type FeedError, type RecordWindow, type Signal, type SignalFilter,
} from "@/lib/trading/feed";
import { useTradingPrefs, type TradingTab } from "@/lib/trading/prefs";
import { botCommand, botDmRoute, sendBotCommand } from "@/lib/trading/botActions";
import { useTradesStore } from "@/store/tradesStore";
import { useAppStore } from "@/store/appStore";
import AsyncStorage from "@react-native-async-storage/async-storage";
import AutonoMonkeSetupWizard from "@/components/AutonoMonkeSetupWizard";
import type { ClosedTrade } from "@/lib/positions";
import type { ParsedPortfolioPosition } from "@/lib/xmtp";

const REFRESH_MS = 60_000;
/** 3.1 is on the new chat network, where the bot is chat-only until switch day (BOT_CHAT_ONLY=1):
 *  Bot buy, sells, My bags and AutonoMonke stay hidden. Flip to true in the switch-day OTA. */
const BOT_DM_OK = false;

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
  const [wizard, setWizard] = useState(false);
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
    const id = setInterval(() => load(), REFRESH_MS);
    return () => clearInterval(id);
  }, [load]));

  const signals = useMemo(() => sortSignals(filterSignals(feed?.signals ?? [], prefs.filter)), [feed, prefs.filter]);
  const openCount = useMemo(() => (feed?.signals ?? []).filter(isOpen).length, [feed]);
  const buySol = prefs.buySizes[prefs.sizeIdx];

  const runBot = useCallback(async (text: string, mode: "yes" | "open" | "quiet") => {
    if (mode !== "quiet") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    try {
      await sendBotCommand(text);
      if (mode === "yes") {
        toast.success(t("trading.bot.sentConfirm"));
        router.push(botDmRoute() as any);
      } else if (mode === "open") {
        router.push(botDmRoute() as any);
      }
    } catch (e) {
      toast.error((e as Error)?.message || t("trading.bot.failed"));
    }
  }, [t]);

  const onBotBuy = useCallback((s: Signal) => runBot(botCommand.buy(s.mint, buySol), "yes"), [runBot, buySol]);
  const onBuy = useCallback((s: Signal) => setBuying(s), []);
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

  return (
    <WorldScreenShell title="MonkeTrades" onBack={() => router.back()} headerRight={headerRight}>
      {blocked ? (
        <Blocked err={err!} onRetry={() => load({ canPrompt: true })} />
      ) : loading && !feed ? (
        <View style={styles.center}><ActivityIndicator size="large" color={MONKE_BLUE} /></View>
      ) : (
        <View style={styles.body}>
          <View style={styles.top}>
            <RecordStrip
              w={feed?.record?.[prefs.recordWindow]}
              label={prefs.recordWindow === "d7" ? t("trading.record.d7") : t("trading.record.d30")}
              onToggle={() => prefs.set({ recordWindow: prefs.recordWindow === "d7" ? "d30" : "d7" })}
            />
            {BOT_DM_OK ? (
              <Pressable
                onPress={() => {
                  if (!enrolled) { setWizard(true); return; }
                  if (paused) { runBot("/autonomonke resume", "open"); return; }
                  router.push(botDmRoute() as any);
                }}
                onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setWizard(true); }}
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
            <SegTabs value={prefs.tab} items={tabs} onChange={(k) => prefs.set({ tab: k })} />
            {err && feed ? <Text style={styles.stale}>{err.error} · {t("trading.updated", { ago: fmtAge(feed.at) })}</Text> : null}
          </View>

          {prefs.tab === "signals" ? (
            <FlatList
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
                  <View style={styles.sizeRow}>
                    <Text style={styles.sizeLabel}>{t("trading.quickBuy")}</Text>
                    {prefs.buySizes.map((v, i) => (
                      <Pressable key={i} onPress={() => prefs.set({ sizeIdx: i as 0 | 1 | 2 })} style={[styles.size, i === prefs.sizeIdx && styles.sizeOn]}>
                        <Text style={[styles.sizeText, i === prefs.sizeIdx && styles.sizeTextOn]}>{v}</Text>
                      </Pressable>
                    ))}
                    <Text style={styles.sizeLabel}>SOL</Text>
                  </View>
                </View>
              }
              ListEmptyComponent={<Empty text={t("trading.empty.signals")} />}
              renderItem={({ item }) => (
                <SignalCard s={item} buySol={buySol} cardStyle={cardStyle} onBuy={onBuy} onBotBuy={onBotBuy} onChart={onChart} showBotBuy={BOT_DM_OK} />
              )}
              ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
            />
          ) : prefs.tab === "paper" ? (
            <PaperTab feed={feed} cardStyle={cardStyle} refreshing={refreshing} onRefresh={() => load({ pull: true, canPrompt: true })} />
          ) : prefs.tab === "bags" ? (
            <Bags cardStyle={cardStyle} runBot={runBot} onChart={(sym) => setChart(sym)} />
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
      {wizard ? <AutonoMonkeSetupWizard visible onClose={() => setWizard(false)} /> : null}
    </WorldScreenShell>
  );
}

function PaperTab({ feed, cardStyle, refreshing, onRefresh }: { feed: Feed | null; cardStyle: object; refreshing: boolean; onRefresh: () => void }) {
  const { t } = useTranslation();
  const list = feed?.paper ?? [];
  const recs = feed?.paperRecord ?? [];
  return (
    <FlatList
      data={list}
      keyExtractor={(p) => p.id}
      contentContainerStyle={styles.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MONKE_BLUE} />}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          <Text style={styles.sectionNote}>{t("trading.paper.intro")}</Text>
          {recs.filter((r) => r.closed > 0).map((r) => (
            <Text key={r.kind} style={styles.paperRec}>
              {r.kind === "shadow" ? t("trading.paper.shadow") : t("trading.paper.copy")} · 7d: {t("trading.paper.rec", {
                n: r.closed, wr: r.winRate === null ? "—" : `${Math.round(r.winRate * 100)}%`, avg: fmtPct(r.avgPct),
              })}
            </Text>
          ))}
        </View>
      }
      ListEmptyComponent={<Empty text={t("trading.paper.empty")} />}
      renderItem={({ item }) => <PaperCard p={item} cardStyle={cardStyle} />}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
    />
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

type BotRun = (text: string, mode: "yes" | "open" | "quiet") => void;

/** Ask the bot for a fresh /portfolio at most this often from this screen. */
const PORTFOLIO_REFRESH_MS = 5 * 60_000;
let lastPortfolioAsk = 0;

function Bags({ cardStyle, runBot, onChart }: { cardStyle: object; runBot: BotRun; onChart: (sym: string) => void }) {
  const { t } = useTranslation();
  // The bot's own /portfolio snapshot is the truth (the phone's TRADE_OPENED cache can hold ghosts).
  const portfolio = useTradesStore((s) => s.portfolioResponse);
  const [asking, setAsking] = useState(false);

  const ask = useCallback((force: boolean) => {
    if (!force && Date.now() - lastPortfolioAsk < PORTFOLIO_REFRESH_MS) return;
    lastPortfolioAsk = Date.now();
    setAsking(true);
    runBot(botCommand.portfolio(), "quiet");
    setTimeout(() => setAsking(false), 20_000);
  }, [runBot]);

  useEffect(() => {
    if (!BOT_DM_OK) return;
    if (!portfolio || Date.now() - portfolio.ts > PORTFOLIO_REFRESH_MS) ask(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAsking(false); }, [portfolio?.ts]);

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
          {portfolio ? `\n${t("trading.bags.asOf", { ago: fmtAge(portfolio.ts) })}` : ""}
        </Text>
        <Pressable onPress={() => ask(true)} disabled={asking} style={[styles.smallBtn, asking && { opacity: 0.6 }]}>
          {asking ? <ActivityIndicator size="small" color={MONKE_BLUE} /> : <Text style={styles.smallBtnText}>{t("trading.bags.refresh")}</Text>}
        </Pressable>
      </View>
      {!portfolio
        ? <Empty text={asking ? t("trading.bags.loading") : t("trading.bags.none")} />
        : bags.length === 0
          ? <Empty text={t("trading.empty.bags")} />
          : bags.map((p) => <BagRow key={p.positionId} p={p} cardStyle={cardStyle} runBot={runBot} onChart={onChart} />)}
      <Pressable onPress={() => router.push("/portfolio" as any)} style={styles.linkRow}>
        <Text style={styles.link}>{t("trading.bags.ownWallet")}</Text>
      </Pressable>
    </ScrollView>
  );
}

function BagRow({ p, cardStyle, runBot, onChart }: { p: ParsedPortfolioPosition; cardStyle: object; runBot: BotRun; onChart: (sym: string) => void }) {
  const { t } = useTranslation();
  const up = p.pnlPct >= 0;
  return (
    <View style={[styles.bag, cardStyle]}>
      <View style={styles.bagTop}>
        <Pressable onPress={() => onChart(p.token)} style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.bagSym} numberOfLines={1}>${p.token}</Text>
          <Text style={styles.meta}>{t("trading.bags.worth", { value: p.currentSolValue.toFixed(3), ago: fmtAge(p.openedAt) })}</Text>
        </Pressable>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[styles.histPct, { color: up ? T.up : T.down }]}>{fmtPct(p.pnlPct)}</Text>
          <Text style={styles.meta}>{p.pnlSol >= 0 ? "+" : ""}{p.pnlSol.toFixed(3)} SOL</Text>
        </View>
      </View>
      <View style={styles.bagBtns}>
        {([25, 50, 100] as const).map((pct) => (
          <Pressable key={pct} onPress={() => runBot(botCommand.sell(p.mint, pct), "yes")} style={({ pressed }) => [styles.sell, pct === 100 && styles.sellAll, pressed && { opacity: 0.7 }]}>
            <Text style={[styles.sellText, pct === 100 && { color: "#fff" }]}>{t("trading.bags.sell", { pct })}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => runBot(botCommand.targets(p.mint), "open")} style={({ pressed }) => [styles.sell, pressed && { opacity: 0.7 }]}>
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
  stale: { fontFamily: FONTS.mono, fontSize: 11, color: "#F59E0B" },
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
