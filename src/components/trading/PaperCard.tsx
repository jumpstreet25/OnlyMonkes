/**
 * A paper trade on the Paper tab (2026-12-02, owner: "no buy-now button. Include a chart link, and a
 * summary.. MonkeScore and all"). Research only: TA shadow (classic TA would buy, MonkeBrain passed)
 * and the copy study (what copying a tracked wallet would have done, at 0/3/10/30 s behind).
 */
import React, { memo } from "react";
import { View, Text, StyleSheet, Pressable, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtAge, fmtPct, fmtUsd, type PaperCard as Paper, type Signal } from "@/lib/trading/feed";
import { BookChip, LevelRail, StatusPill, T } from "./parts";

const PURPLE = "#A78BFA";

function asSignal(p: Paper): Signal | null {
  if (p.kind !== "shadow" || !p.entry || !p.t1 || !p.t2 || !p.stop || !p.status) return null;
  return {
    id: p.id, kind: "brain", symbol: p.symbol, mint: p.mint, ts: p.ts, book: p.book, score: p.monkeScore ?? 0, band: p.band,
    entry: p.entry, t1: p.t1, t2: p.t2, stop: p.stop, status: p.status, last: p.last, peakPct: p.peakPct, resultPct: p.resultPct,
    resolvedTs: p.closedAt,
  };
}

export const chartUrl = (mint: string) => `https://dexscreener.com/solana/${mint}`;

function PaperCardInner({ p, cardStyle }: { p: Paper; cardStyle: object }) {
  const { t } = useTranslation();
  const sig = asSignal(p);
  const pct = p.open ? p.nowPct : p.resultPct;
  const scoreLine = p.monkeScore !== undefined
    ? t("trading.paper.score", { score: p.monkeScore, band: (p.band ?? "").replace(/_/g, " ") })
    : t("trading.paper.notScored");
  const ta = p.taScore !== undefined
    ? t("trading.paper.ta", { ta: p.taScore, rsi: p.rsi1h !== undefined ? Math.round(p.rsi1h) : "—", aligned: p.aligned ?? "—" })
    : p.rsi1h !== undefined ? t("trading.paper.rsi", { rsi: Math.round(p.rsi1h) }) : "";
  const summary = p.kind === "shadow"
    ? t("trading.paper.shadowSummary")
    : t("trading.paper.copySummary", { wallet: (p.walletLabels ?? []).join(", ") || "#?", sol: (p.walletBuySol ?? 0).toFixed(2) });

  return (
    <View style={[s.card, cardStyle]}>
      <View style={s.head}>
        <View style={[s.paper, { borderColor: PURPLE }]}><Text style={s.paperText}>{t("trading.paper.badge")}</Text></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.symbol} numberOfLines={1}>${p.symbol}</Text>
          <View style={s.sub}>
            <Text style={[s.kind, { color: PURPLE }]}>{p.kind === "shadow" ? t("trading.paper.shadow") : t("trading.paper.copy")}</Text>
            {p.book && sig ? <BookChip s={sig} /> : null}
            <Text style={s.meta}>{fmtAge(p.ts)}</Text>
          </View>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[s.pct, { color: (pct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(pct)}</Text>
          <Text style={s.meta}>{p.open ? t("trading.paper.open") : p.exitReason ?? t("trading.paper.closed")}</Text>
        </View>
      </View>

      <Text style={s.summary}>{summary}</Text>
      <View style={s.facts}>
        <Text style={[s.fact, p.monkeScore !== undefined && { color: MONKE_BLUE }]}>{scoreLine}</Text>
        {ta ? <Text style={s.fact}>{ta}</Text> : null}
        <Text style={s.fact}>{t("trading.card.mcap")} {fmtUsd(p.mcapUsd)}{p.liqUsd ? ` · ${t("trading.card.liq")} ${fmtUsd(p.liqUsd)}` : ""}</Text>
        {p.peakPct !== undefined ? <Text style={s.fact}>{t("trading.card.peak", { pct: fmtPct(p.peakPct) })}</Text> : null}
      </View>

      {sig ? (
        <View style={{ marginTop: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: -4 }}><StatusPill s={sig} /></View>
          <LevelRail s={sig} />
        </View>
      ) : null}

      {p.legs?.length ? (
        <View style={s.legs}>
          {p.legs.map((l) => (
            <View key={l.delayS} style={s.leg}>
              <Text style={s.legLabel}>{l.delayS === 0 ? t("trading.paper.theirPrice") : `+${l.delayS}s`}</Text>
              <Text style={[s.legPct, l.pct !== null && { color: l.pct >= 0 ? T.up : T.down }]}>{l.pct === null ? t("trading.paper.missed") : fmtPct(l.pct)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={s.foot}>
        <Text style={s.fine}>{t("trading.paper.researchOnly")}</Text>
        <Pressable onPress={() => Linking.openURL(chartUrl(p.mint)).catch(() => {})} hitSlop={8} accessibilityRole="link">
          <Text style={s.link}>📈 {t("trading.card.chart")}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const PaperCard = memo(PaperCardInner);

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 0.75, padding: 14, gap: 8 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  paper: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 6, paddingVertical: 3, borderStyle: "dashed" },
  paperText: { fontFamily: FONTS.mono, fontSize: 9, color: PURPLE, letterSpacing: 0.8 },
  symbol: { fontFamily: FONTS.display, fontSize: 17, color: THEME.text },
  sub: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  kind: { fontFamily: FONTS.bodySemi, fontSize: 11 },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  pct: { fontFamily: FONTS.display, fontSize: 17 },
  summary: { fontFamily: FONTS.body, fontSize: 13, color: THEME.text, lineHeight: 18 },
  facts: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 },
  fact: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  legs: { flexDirection: "row", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", paddingVertical: 8 },
  leg: { flex: 1, alignItems: "center" },
  legLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim },
  legPct: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textFaint },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
});
