import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Platform } from "react-native";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { toast } from "sonner-native";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { entryNote, fmtAge, fmtPct, fmtUsd, isOpen, pctFrom, whyParts, type Signal } from "@/lib/trading/feed";
import { frameForAge, type Level } from "@/lib/trading/candles";
import { ChartPanel } from "./CandleChart";
import { BookChip, LevelRail, LineChart, StatusPill, STATUS_COLOR, T, TokenLogo, BANANA } from "./parts";

interface Props {
  s: Signal;
  buySol: number;
  cardStyle: object;
  onBuy: (s: Signal) => void;
  onBotBuy: (s: Signal) => void;
  onChart: (s: Signal) => void;
  /** false on web: the website can't DM the bot (different chat network until the phones move). */
  showBotBuy?: boolean;
  /** The user has an AutonoMonke hot wallet: Buy trades from it in one tap, the second button buys in the own wallet. */
  hotWallet?: boolean;
  onOwnBuy?: (s: Signal) => void;
}

const bandColor = (s: Signal) =>
  s.band === "legendary" ? T.gold : s.band === "high_quality" ? T.up : s.kind === "bounce" ? BANANA : MONKE_BLUE;
/** A card this new opens with its candles showing, so a tapped alert lands on the chart. */
const FRESH_MS = 30 * 60_000;
const NOTE_COLOR = { under: T.up, near: T.up, over: "#F59E0B", chasing: T.down } as const;

function SignalCardInner({ s, buySol, cardStyle, onBuy, onBotBuy, onChart, showBotBuy = true, hotWallet = false, onOwnBuy }: Props) {
  const { t } = useTranslation();
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const [sharing, setSharing] = useState(false);
  const open = isOpen(s);
  const [chartOpen, setChartOpen] = useState(() => isOpen(s) && Date.now() - s.ts < FRESH_MS);
  const toggleChart = () => setChartOpen((v) => !v);
  const [frame] = useState(() => frameForAge(s.ts));
  const levels = useMemo<Level[]>(() => [
    { price: s.stop, color: T.down, label: "Stop" },
    { price: s.entry, color: "#E5E7EB", label: t("trading.chart.entry") },
    { price: s.t1, color: T.up, label: "T1" },
    { price: s.t2, color: T.gold, label: "T2" },
  ], [s.stop, s.entry, s.t1, s.t2, t]);
  const nowPct = s.last ? pctFrom(s.last, s.entry) : 0;
  const shown = open ? nowPct : s.resultPct ?? nowPct;
  const accent = STATUS_COLOR[s.status];
  const note = entryNote(s);
  const why = whyParts(s);
  const won = !open && (s.resultPct ?? 0) > 0;
  const canShare = won && Platform.OS !== "web";

  const share = useCallback(async () => {
    if (sharing) return;
    setSharing(true);
    try {
      const { captureRef } = await import("react-native-view-shot");
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const uri = await captureRef(ref as never, { format: "png", quality: 1, result: "tmpfile" });
      const { shareImageToX } = await import("@/lib/shareToX");
      const { saved } = await shareImageToX(uri, t("trading.share.caption", { symbol: s.symbol, pct: fmtPct(s.resultPct, 0) }));
      if (saved) toast.success(t("trading.share.saved"));
    } catch {
      toast.error(t("trading.share.failed"));
    } finally {
      setSharing(false);
    }
  }, [sharing, s.symbol, s.resultPct, t]);

  const buy = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onBuy(s);
  };

  return (
    <View ref={ref} collapsable={false} style={[styles.card, cardStyle]}>
      <View style={[styles.accent, { backgroundColor: accent }]} />
      <View style={styles.head}>
        <TokenLogo mint={s.mint} symbol={s.symbol} ring={bandColor(s)} />
        <View style={styles.title}>
          <Text style={styles.symbol} numberOfLines={1}>${s.symbol}</Text>
          <View style={styles.sub}>
            <Text style={[styles.score, { color: bandColor(s) }]}>🧠 {s.score}</Text>
            <BookChip s={s} />
            <Text style={styles.meta}>{fmtAge(s.ts)}</Text>
          </View>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text style={[styles.big, { color: shown >= 0 ? T.up : T.down }]}>{fmtPct(shown)}</Text>
          <StatusPill s={s} />
        </View>
      </View>

      {chartOpen ? (
        <View style={styles.spark}>
          <ChartPanel mint={s.mint} initial={frame} levels={levels} onFull={() => onChart(s)} />
        </View>
      ) : s.spark && s.spark.length >= 2 ? (
        <Pressable onPress={toggleChart} style={styles.spark} accessibilityRole="button" accessibilityLabel={t("trading.bags.chartA11y", { symbol: s.symbol })}>
          <LineChart values={s.spark} base={s.entry} color={shown >= 0 ? T.up : T.down} height={34} />
        </Pressable>
      ) : null}

      {why.length ? (
        <Text style={styles.why} numberOfLines={2}>
          {why.map((w) => t(`trading.why.${w.key}`, w.params)).join(" · ")}
        </Text>
      ) : null}

      <View style={styles.numbers}>
        <Text style={styles.meta}>{t("trading.card.mcap")} {fmtUsd(s.mcapUsd)} · {t("trading.card.liq")} {fmtUsd(s.liqUsd)}</Text>
        {note ? (
          <Text style={[styles.note, { color: NOTE_COLOR[note.kind] }]}>{t(`trading.entry.${note.kind}`, { pct: fmtPct(note.pct, 0) })}</Text>
        ) : null}
      </View>

      <LevelRail s={s} />

      {open && s.kind === "bounce" ? (
        // 2026-12-26 (owner): Bounce cards are watch-only — their record is measured on card levels, real bounce bags lost.
        <View style={styles.closedRow}>
          <Text style={styles.watchOnly}>{t("trading.watch.watchOnly")}</Text>
          <Pressable onPress={toggleChart} hitSlop={8}>
            <Text style={styles.link}>{t("trading.card.chart")}</Text>
          </Pressable>
        </View>
      ) : open ? (
        <View style={styles.actions}>
          <Pressable onPress={buy} style={({ pressed }) => [styles.btn, styles.buy, note?.kind === "chasing" && styles.buyWarn, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.buyText}>{t(hotWallet ? "trading.card.buyHot" : "trading.card.buy", { sol: buySol })}</Text>
          </Pressable>
          {hotWallet && onOwnBuy ? (
            <Pressable onPress={() => onOwnBuy(s)} style={({ pressed }) => [styles.btn, styles.ghost, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.ghostText}>{t("trading.card.ownWallet")}</Text>
            </Pressable>
          ) : showBotBuy ? (
            <Pressable onPress={() => onBotBuy(s)} style={({ pressed }) => [styles.btn, styles.ghost, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.ghostText}>{t("trading.card.botBuy")}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={toggleChart} style={({ pressed }) => [styles.btn, styles.icon, pressed && styles.pressed]} accessibilityRole="button" accessibilityState={{ expanded: chartOpen }} accessibilityLabel={t("trading.card.chart")}>
            <Text style={styles.ghostText}>📈</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.closedRow}>
          <Text style={styles.meta}>{s.peakPct !== undefined ? t("trading.card.peak", { pct: fmtPct(s.peakPct) }) : ""}</Text>
          <View style={{ flexDirection: "row", gap: 16 }}>
            {canShare ? (
              <Pressable onPress={share} hitSlop={8} disabled={sharing}>
                <Text style={[styles.link, sharing && { opacity: 0.5 }]}>↗ {t("trading.share.button")}</Text>
              </Pressable>
            ) : null}
            <Pressable onPress={toggleChart} hitSlop={8}>
              <Text style={styles.link}>{t("trading.card.chart")}</Text>
            </Pressable>
          </View>
        </View>
      )}
      {won ? <Text style={styles.watermark}>onlymonkes.app · MonkeTrades</Text> : null}
    </View>
  );
}

export const SignalCard = memo(SignalCardInner);

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 0.75, padding: 14, paddingLeft: 17, overflow: "hidden" },
  accent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, minWidth: 0 },
  symbol: { fontFamily: FONTS.display, fontSize: 19, color: "#FFD700" },
  sub: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  score: { fontFamily: FONTS.mono, fontSize: 11 },
  big: { fontFamily: FONTS.display, fontSize: 22, letterSpacing: -0.3 },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  spark: { marginTop: 10 },
  why: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, marginTop: 8, lineHeight: 16 },
  numbers: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 8 },
  note: { fontFamily: FONTS.bodySemi, fontSize: 12 },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: { height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  buy: { flex: 1.4, backgroundColor: MONKE_BLUE },
  buyWarn: { backgroundColor: "#F59E0B" },
  buyText: { fontFamily: FONTS.bodySemi, fontSize: 14, color: "#06121F" },
  ghost: { flex: 1, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  ghostText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.text },
  icon: { width: 46, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  closedRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  link: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
  watchOnly: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textFaint, letterSpacing: 0.4 },
  watermark: { fontFamily: FONTS.mono, fontSize: 9, color: THEME.textFaint, marginTop: 8, textAlign: "right", letterSpacing: 0.6 },
});
