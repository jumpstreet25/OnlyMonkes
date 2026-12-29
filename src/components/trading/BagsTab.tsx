/**
 * My bags — what the bot holds in the user's hot wallet, from its own /portfolio answer (the phone's TRADE_OPENED cache
 * can hold ghosts), re-priced live between answers. 2026-12-29 (owner): totals on top, a real chart on every bag (tap for
 * candles with entry and targets), biggest bag first.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { useTradesStore } from "@/store/tradesStore";
import type { ParsedPortfolioPosition } from "@/lib/xmtp";
import { botCommand } from "@/lib/trading/botActions";
import { fmtAge, fmtPct, fmtSolSigned } from "@/lib/trading/feed";
import { frameForAge, type Level } from "@/lib/trading/candles";
import { liveBag, priceVsEntryPct, useLivePrices, type LiveBag } from "@/lib/trading/livePrices";
import { quickTrade } from "@/lib/trading/quickTrade";
import { ChartPanel, MiniChart } from "./CandleChart";
import { StatRow, T, TokenLogo } from "./parts";

export type BagBotRun = (text: string, mode: "quiet" | "targets") => void;

/** A tap on My bags asks for a fresh /portfolio, at most once per this window. Prices between
 * snapshots come live from the phone (lib/trading/livePrices.ts), so the bot is asked only for holdings. */
const PORTFOLIO_MIN_MS = 60_000;
let lastPortfolioAsk = 0;
/** After a trade the next look must ask the bot again at once. */
export const forcePortfolioRefresh = () => { lastPortfolioAsk = 0; };

/** One-tap T1/T2 presets as % from the bag's average entry → `/targets MINT +15% +40%` (bot checks + confirms). */
const TARGET_PRESETS: [number, number][] = [[10, 25], [15, 40], [25, 60], [50, 100]];

function TargetsSheet({ bag, onClose, runBot }: { bag: ParsedPortfolioPosition | null; onClose: () => void; runBot: BagBotRun }) {
  const { t } = useTranslation();
  if (!bag) return null;
  const send = (cmd: string) => { onClose(); runBot(cmd, "targets"); };
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.sheetBack} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <Text style={s.sheetTitle}>🎯 {t("trading.targets.title", { symbol: bag.token })}</Text>
          <Text style={s.note}>{t("trading.targets.note")}</Text>
          <View style={s.presetGrid}>
            {TARGET_PRESETS.map(([a, b]) => (
              <Pressable key={a} onPress={() => send(`/targets ${bag.mint} +${a}% +${b}%`)} style={({ pressed }) => [s.preset, pressed && { opacity: 0.7 }]}>
                <Text style={s.presetBig}>+{a}% / +{b}%</Text>
                <Text style={s.presetSmall}>T1 / T2</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => send(botCommand.targets(bag.mint))} style={s.linkRow}>
            <Text style={s.link}>{t("trading.targets.show")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function BagsTab({ tick, focused, enabled, offText, cardStyle, runBot, onChart, quickCap, onSold }: {
  tick: number; focused: boolean; enabled: boolean; offText: string; cardStyle: object; runBot: BagBotRun;
  onChart: (symbol: string, mint: string) => void; quickCap: number; onSold: () => void;
}) {
  const { t } = useTranslation();
  const portfolio = useTradesStore((st) => st.portfolioResponse);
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
    if (enabled) ask(false);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setAsking(false); }, [portfolio?.ts]);
  const live = useLivePrices((portfolio?.positions ?? []).map((p) => p.mint), enabled && focused, portfolio?.ts);
  const [, setNow] = useState(0);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(id); }, []);

  const rows = useMemo(() => (portfolio?.positions ?? [])
    .map((p) => { const lv = liveBag(p, live.quotes[p.mint]?.priceSol); return { p, lv, value: lv?.valueSol ?? p.currentSolValue, pnl: lv?.pnlSol ?? p.pnlSol }; })
    .sort((a, b) => b.value - a.value), [portfolio, live.quotes]);

  if (!enabled) return <ScrollView contentContainerStyle={s.list}><Text style={s.empty}>{offText}</Text></ScrollView>;
  const total = rows.reduce((a, r) => a + r.value, 0), pnl = rows.reduce((a, r) => a + r.pnl, 0);
  return (
    <ScrollView contentContainerStyle={s.list} removeClippedSubviews={false}>
      {rows.length ? (
        <StatRow style={cardStyle} items={[
          { big: total.toFixed(3), small: t("trading.bags.total") },
          { big: fmtSolSigned(pnl, 3), small: t("trading.bags.netSol"), color: pnl >= 0 ? T.up : T.down },
          { big: String(rows.length), small: t("trading.bags.count") },
        ]} />
      ) : null}
      <View style={s.head}>
        <Text style={[s.fresh, !!live.at && { color: T.up }]} numberOfLines={1}>
          {!portfolio ? "" : live.at ? t("trading.bags.liveShort", { s: Math.max(0, Math.round((Date.now() - live.at) / 1000)) }) : t("trading.bags.asOf", { ago: fmtAge(portfolio.ts) })}
        </Text>
        <Pressable onPress={() => ask(true)} disabled={asking} style={[s.smallBtn, asking && { opacity: 0.6 }]} accessibilityRole="button">
          {asking ? <ActivityIndicator size="small" color={MONKE_BLUE} /> : <Text style={s.smallBtnText}>{t("trading.bags.refresh")}</Text>}
        </Pressable>
      </View>
      {!portfolio
        ? <Text style={s.empty}>{asking ? t("trading.bags.loading") : t("trading.bags.none")}</Text>
        : rows.length === 0
          ? <Text style={s.empty}>{t("trading.empty.bags")}</Text>
          : rows.map(({ p, lv }) => <BagRow key={p.positionId} p={p} lv={lv} cardStyle={cardStyle} onChart={onChart} onTargets={setTargetsFor} quickCap={quickCap} onSold={onSold} />)}
      {rows.length ? <Text style={s.note}>{t("trading.bags.note")}</Text> : null}
      <Pressable onPress={() => router.push("/portfolio" as any)} style={s.linkRow}>
        <Text style={s.link}>{t("trading.bags.ownWallet")}</Text>
      </Pressable>
      <TargetsSheet bag={targetsFor} onClose={() => setTargetsFor(null)} runBot={runBot} />
    </ScrollView>
  );
}

function BagRow({ p, lv, cardStyle, onChart, onTargets, quickCap, onSold }: { p: ParsedPortfolioPosition; lv: LiveBag | null; cardStyle: object; onChart: (symbol: string, mint: string) => void; onTargets: (p: ParsedPortfolioPosition) => void; quickCap: number; onSold: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const pnlPct = lv?.pnlPct ?? p.pnlPct, pnlSol = lv?.pnlSol ?? p.pnlSol, value = lv?.valueSol ?? p.currentSolValue;
  const up = pnlPct >= 0;
  const entryMove = priceVsEntryPct(p, lv?.movePct ?? 0);
  const tp = (v: number | undefined) => (v && p.entryPriceUsd > 0 ? fmtPct(((v - p.entryPriceUsd) / p.entryPriceUsd) * 100, 0) : null);
  const t1 = tp(p.target1), t2 = tp(p.target2);
  // entryPriceUsd / target1 / target2 are SOL per token (legacy names, see livePrices.ts), the same unit as a SOL pool's candles.
  const levels = useMemo<Level[]>(() => [
    { price: p.entryPriceUsd, color: "#E5E7EB", label: t("trading.chart.entry") },
    ...(p.target1 && !p.t1Hit ? [{ price: p.target1, color: T.up, label: "T1" }] : []),
    ...(p.target2 && !p.t2Hit ? [{ price: p.target2, color: T.gold, label: "T2" }] : []),
  ], [p.entryPriceUsd, p.target1, p.target2, p.t1Hit, p.t2Hit, t]);
  const [frame] = useState(() => frameForAge(p.openedAt));
  const sold = (r: { ok?: boolean } | null) => { if (r?.ok) { forcePortfolioRefresh(); onSold(); } };
  const note = [p.houseMoney ? t("trading.bags.houseMoney") : "", p.tokensInSellOrders ? t("trading.bags.inOrders") : ""].filter(Boolean).join(" · ");
  return (
    <View style={[s.bag, cardStyle, { borderLeftWidth: 4, borderLeftColor: up ? T.up : T.down }]}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={t("trading.bags.chartA11y", { symbol: p.token })} style={{ gap: 10 }}>
        <View style={s.top}>
          <TokenLogo mint={p.mint} symbol={p.token} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.sym} numberOfLines={1}>${p.token}</Text>
            <Text style={s.meta} numberOfLines={1}>{value.toFixed(3)} SOL · {fmtAge(p.openedAt)}</Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <Text style={[s.pct, { color: up ? T.up : T.down }]}>{fmtPct(pnlPct)}</Text>
            <Text style={s.meta}>{fmtSolSigned(pnlSol, 3)} SOL</Text>
          </View>
        </View>
        {!open ? <MiniChart mint={p.mint} frame={frame} entry={p.entryPriceUsd} /> : null}
      </Pressable>
      {open ? <ChartPanel mint={p.mint} initial={frame} levels={levels} onFull={() => onChart(p.token, p.mint)} /> : null}
      <View style={s.facts}>
        {entryMove != null ? <Text style={[s.fact, { color: entryMove >= 0 ? T.up : T.down }]}>{t("trading.bags.vsEntry", { pct: fmtPct(entryMove, 1) })}</Text> : <View />}
        {t1 || t2 ? <Text style={s.fact}>T1 {t1 ?? "—"}{p.t1Hit ? " ✓" : ""} · T2 {t2 ?? "—"}{p.t2Hit ? " ✓" : ""}</Text> : null}
      </View>
      {note ? <Text style={s.fact}>{note}</Text> : null}
      <View style={s.btns}>
        {([25, 50, 100] as const).map((pct) => (
          <Pressable key={pct} onPress={() => quickTrade({ side: "sell", mint: p.mint, pct, symbol: p.token }, quickCap, sold)} style={({ pressed }) => [s.sell, pct === 100 && s.sellAll, pressed && { opacity: 0.7 }]} accessibilityRole="button">
            <Text style={[s.sellText, pct === 100 && { color: "#fff" }]}>{t("trading.bags.sell", { pct })}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => onTargets(p)} style={({ pressed }) => [s.sell, pressed && { opacity: 0.7 }]} accessibilityRole="button">
          <Text style={s.sellText}>{t("trading.bags.targets")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, paddingBottom: 48, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  fresh: { flex: 1, fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17, textAlign: "center" },
  empty: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", paddingVertical: 40, lineHeight: 20 },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(108,180,238,0.14)" },
  smallBtnText: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
  bag: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 10 },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  sym: { fontFamily: FONTS.display, fontSize: 17, color: "#FFD700" },
  pct: { fontFamily: FONTS.display, fontSize: 20 },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, marginTop: 2 },
  facts: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 6 },
  fact: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  btns: { flexDirection: "row", gap: 6 },
  sell: { flex: 1, height: 38, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  sellAll: { backgroundColor: "rgba(239,68,68,0.75)", borderColor: "transparent" },
  sellText: { fontFamily: FONTS.bodySemi, fontSize: 12, color: THEME.text },
  linkRow: { paddingVertical: 14, alignItems: "center" },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
  sheetBack: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "flex-end" },
  sheet: { backgroundColor: THEME.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 32, gap: 10, borderWidth: 0.75, borderColor: "rgba(255,255,255,0.10)" },
  sheetTitle: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  preset: { width: "48%", flexGrow: 1, paddingVertical: 12, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(108,180,238,0.10)", borderWidth: 1, borderColor: "rgba(108,180,238,0.25)" },
  presetBig: { fontFamily: FONTS.bodySemi, fontSize: 15, color: T.up },
  presetSmall: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 2 },
});
