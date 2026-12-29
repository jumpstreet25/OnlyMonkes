/** Record: the bot's real fills first (the honest number), then what the cards' own levels gave, then the paper books. */
import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { fmtAge, fmtPct, type Feed, type PaperRecord, type RecordWindow } from "@/lib/trading/feed";
import { BANANA, InfoToggle, LineChart, T } from "./parts";

const paperLabel = (t: TFunction, r: Pick<PaperRecord, "kind" | "set">) =>
  r.kind === "shadow" ? t("trading.paper.shadow") : t("trading.paper.copySet", { set: r.set ?? "A" });

export function RecordTab({ feed, cardStyle }: { feed: Feed | null; cardStyle: object }) {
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
    <ScrollView contentContainerStyle={s.list}>
      {fills ? (
        <>
          <Text style={s.recTitle}>{t("trading.record.fillsTitle")}</Text>
          <View style={[s.recTable, cardStyle]}>
            <View style={s.recRow}>
              <Text style={[s.recHead, { flex: 1.4 }]}> </Text>
              <Text style={s.recHead}>{t("trading.record.fills")}</Text>
              <Text style={s.recHead}>{t("trading.record.inProfit")}</Text>
              <Text style={s.recHead}>{t("trading.record.avg")}</Text>
              <Text style={s.recHead}>{t("trading.record.best")}</Text>
            </View>
            {fillRows.map((x) => (
              <View key={x.key} style={s.recRow}>
                <Text style={[s.recLabel, { color: T.gold }]} numberOfLines={1}>{x.label}</Text>
                <Text style={s.recCell}>{x.w.signals}</Text>
                <Text style={s.recCell}>{x.w.winRate === null ? "—" : `${Math.round(x.w.winRate * 100)}%`}</Text>
                <Text style={[s.recCell, x.w.avgPct !== null && { color: x.w.avgPct >= 0 ? T.up : T.down }]}>{fmtPct(x.w.avgPct)}</Text>
                <Text style={s.recCell}>{fmtPct(x.w.bestPct, 0)}</Text>
              </View>
            ))}
          </View>
          {fills.curve && fills.curve.length >= 2 ? (
            <View style={[s.curve, cardStyle]}>
              <View style={s.curveHead}>
                <Text style={[s.recHead, { textAlign: "left" }]}>{t("trading.record.curveTitle")}</Text>
                <Text style={[s.curveEnd, { color: fills.curve[fills.curve.length - 1] >= 0 ? T.up : T.down }]}>{fmtPct(fills.curve[fills.curve.length - 1], 0)}</Text>
              </View>
              <LineChart values={fills.curve} base={0} color={fills.curve[fills.curve.length - 1] >= 0 ? T.up : T.down} height={70} />
                          </View>
          ) : null}
          <InfoToggle label={t("trading.record.how")}><Text style={s.sectionNote}>{t("trading.record.fillsNote")}</Text></InfoToggle>
          <Text style={[s.recTitle, { marginTop: 8 }]}>{t("trading.record.cardsTitle")}</Text>
        </>
      ) : null}
      <View style={[s.recTable, cardStyle]}>
        <View style={s.recRow}>
          <Text style={[s.recHead, { flex: 1.4 }]}> </Text>
          <Text style={s.recHead}>{t("trading.record.cards")}</Text>
          <Text style={s.recHead}>{t("trading.record.hitRate")}</Text>
          <Text style={s.recHead}>{t("trading.record.avg")}</Text>
          <Text style={s.recHead}>{t("trading.record.best")}</Text>
        </View>
        {rows.filter((x) => x.w).map((x, i) => (
          <View key={x.key} style={[s.recRow, i === 2 && s.recSplit]}>
            <Text style={[s.recLabel, { color: x.color }]} numberOfLines={1}>{x.label}</Text>
            <Text style={s.recCell}>{x.w!.signals}</Text>
            <Text style={s.recCell}>{x.w!.winRate === null ? "—" : `${Math.round(x.w!.winRate * 100)}%`}</Text>
            <Text style={[s.recCell, { color: (x.w!.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(x.w!.avgPct)}</Text>
            <Text style={s.recCell}>{fmtPct(x.w!.bestPct, 0)}</Text>
          </View>
        ))}
      </View>
      <InfoToggle label={t("trading.record.how")}><Text style={s.sectionNote}>{t("trading.record.note")}</Text></InfoToggle>
      {(feed?.paperRecord ?? []).some((x) => x.closed > 0) ? (
        <>
          <Text style={[s.recTitle, { marginTop: 8 }]}>{t("trading.record.researchTitle")}</Text>
          <View style={[s.recTable, cardStyle]}>
            <View style={s.recRow}>
              <Text style={[s.recHead, { flex: 1.4 }]}> </Text>
              <Text style={s.recHead}>{t("trading.record.closed")}</Text>
              <Text style={s.recHead}>{t("trading.record.hitRate")}</Text>
              <Text style={s.recHead}>{t("trading.record.avg")}</Text>
            </View>
            {r?.d7 ? (
              <View style={s.recRow}>
                <Text style={[s.recLabel, { color: MONKE_BLUE }]} numberOfLines={1}>{t("trading.record.brainCards")}</Text>
                <Text style={s.recCell}>{r.d7.resolved}</Text>
                <Text style={s.recCell}>{r.d7.winRate === null ? "—" : `${Math.round(r.d7.winRate * 100)}%`}</Text>
                <Text style={[s.recCell, { color: (r.d7.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(r.d7.avgPct)}</Text>
              </View>
            ) : null}
            {(feed?.paperRecord ?? []).filter((x) => x.closed > 0).map((x) => (
              <View key={`${x.kind}${x.set ?? ""}`} style={s.recRow}>
                <Text style={[s.recLabel, { color: "#A78BFA" }]} numberOfLines={1}>{paperLabel(t, x)}</Text>
                <Text style={s.recCell}>{x.closed}</Text>
                <Text style={s.recCell}>{x.winRate === null ? "—" : `${Math.round(x.winRate * 100)}%`}</Text>
                <Text style={[s.recCell, { color: (x.avgPct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(x.avgPct)}</Text>
              </View>
            ))}
          </View>
          <InfoToggle label={t("trading.record.how")}><Text style={s.sectionNote}>{t("trading.record.researchNote")}</Text></InfoToggle>
        </>
      ) : null}
      {feed?.at ? <Text style={s.sectionNote}>{t("trading.updated", { ago: fmtAge(feed.at) })}</Text> : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  curve: { borderRadius: 16, borderWidth: 0.75, padding: 12, gap: 8 },
  curveEnd: { fontFamily: FONTS.display, fontSize: 18 },
  curveHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  list: { padding: 16, paddingBottom: 48, gap: 10 },
  recCell: { flex: 1, fontFamily: FONTS.mono, fontSize: 12, color: THEME.text, textAlign: "right" },
  recHead: { flex: 1, fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim, textAlign: "right", letterSpacing: 0.5 },
  recLabel: { flex: 1.4, fontFamily: FONTS.bodySemi, fontSize: 13 },
  recRow: { flexDirection: "row", gap: 8, alignItems: "center", paddingVertical: 9 },
  recSplit: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)", marginTop: 4, paddingTop: 13 },
  recTable: { borderRadius: 16, borderWidth: 0.75, padding: 12 },
  recTitle: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.8, textTransform: "uppercase" },
  sectionNote: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
});
