import React, { memo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtAge, fmtPct, fmtUsd, isOpen, pctFrom, type Signal } from "@/lib/trading/feed";
import { BookChip, LevelRail, ScoreBadge, StatusPill, T } from "./parts";

interface Props {
  s: Signal;
  buySol: number;
  cardStyle: object;
  onBuy: (s: Signal) => void;
  onBotBuy: (s: Signal) => void;
  onChart: (s: Signal) => void;
  /** false on web: the website can't DM the bot (different chat network until the phones move). */
  showBotBuy?: boolean;
}

function SignalCardInner({ s, buySol, cardStyle, onBuy, onBotBuy, onChart, showBotBuy = true }: Props) {
  const { t } = useTranslation();
  const open = isOpen(s);
  const nowPct = s.last ? pctFrom(s.last, s.entry) : 0;
  const shown = open ? nowPct : s.resultPct ?? nowPct;
  return (
    <View style={[styles.card, cardStyle]}>
      <View style={styles.head}>
        <ScoreBadge s={s} />
        <View style={styles.title}>
          <Text style={styles.symbol} numberOfLines={1}>${s.symbol}</Text>
          <View style={styles.sub}>
            <BookChip s={s} />
            <Text style={styles.meta}>{fmtAge(s.ts)}</Text>
          </View>
        </View>
        <StatusPill s={s} />
      </View>

      <View style={styles.numbers}>
        <Text style={styles.meta}>{t("trading.card.mcap")} {fmtUsd(s.mcapUsd)} · {t("trading.card.liq")} {fmtUsd(s.liqUsd)}</Text>
        <Text style={[styles.move, { color: shown >= 0 ? T.up : T.down }]}>
          {open ? t("trading.card.now") : t("trading.card.result")} {fmtPct(shown)}
        </Text>
      </View>

      <LevelRail s={s} />

      {open ? (
        <View style={styles.actions}>
          <Pressable onPress={() => onBuy(s)} style={({ pressed }) => [styles.btn, styles.buy, pressed && styles.pressed]} accessibilityRole="button">
            <Text style={styles.buyText}>{t("trading.card.buy", { sol: buySol })}</Text>
          </Pressable>
          {showBotBuy ? (
            <Pressable onPress={() => onBotBuy(s)} style={({ pressed }) => [styles.btn, styles.ghost, pressed && styles.pressed]} accessibilityRole="button">
              <Text style={styles.ghostText}>{t("trading.card.botBuy")}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={() => onChart(s)} style={({ pressed }) => [styles.btn, styles.icon, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={t("trading.card.chart")}>
            <Text style={styles.ghostText}>📈</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.closedRow}>
          <Text style={styles.meta}>{s.peakPct !== undefined ? t("trading.card.peak", { pct: fmtPct(s.peakPct) }) : ""}</Text>
          <Pressable onPress={() => onChart(s)} hitSlop={8}>
            <Text style={styles.link}>{t("trading.card.chart")}</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

export const SignalCard = memo(SignalCardInner);

const styles = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 0.75, padding: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, minWidth: 0 },
  symbol: { fontFamily: FONTS.display, fontSize: 19, color: "#FFD700" },
  sub: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  numbers: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, gap: 8 },
  move: { fontFamily: FONTS.bodySemi, fontSize: 13 },
  actions: { flexDirection: "row", gap: 8, marginTop: 14 },
  btn: { height: 42, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  buy: { flex: 1.4, backgroundColor: MONKE_BLUE },
  buyText: { fontFamily: FONTS.bodySemi, fontSize: 14, color: "#06121F" },
  ghost: { flex: 1, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  ghostText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.text },
  icon: { width: 46, backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  closedRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  link: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
});
