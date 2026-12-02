/**
 * Small building blocks for the Trading screen. View-only (no SVG), brand colors from constants.
 */
import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtPct, fmtSol, pctFrom, railPos, type Signal, type SignalStatus, type RecordWindow } from "@/lib/trading/feed";

export const BANANA = "#FFD54F";
export const T = {
  up: "#22C55E",
  down: "#EF4444",
  live: MONKE_BLUE,
  gold: "#FFD700",
  ink: THEME.text,
  muted: THEME.textMuted,
  dim: THEME.textDim,
  line: "rgba(255,255,255,0.08)",
  chip: "rgba(255,255,255,0.06)",
};

export const STATUS_COLOR: Record<SignalStatus, string> = {
  live: T.live,
  t1: T.up,
  t2: T.gold,
  stop: T.down,
  expired: T.dim,
};

export function StatusPill({ s }: { s: Signal }) {
  const { t } = useTranslation();
  const c = STATUS_COLOR[s.status];
  const closed = s.resolvedTs !== undefined;
  const label =
    s.status === "live" ? t("trading.status.live")
    : s.status === "t1" ? (closed ? t("trading.status.t1Closed") : t("trading.status.t1"))
    : s.status === "t2" ? t("trading.status.t2")
    : s.status === "stop" ? t("trading.status.stop")
    : t("trading.status.expired");
  return (
    <View style={[st.pill, { borderColor: c + "66", backgroundColor: c + "1A" }]}>
      {s.status === "live" ? <View style={[st.dot, { backgroundColor: c }]} /> : null}
      <Text style={[st.pillText, { color: c }]}>{label}</Text>
    </View>
  );
}

export function BookChip({ s }: { s: Signal }) {
  const { t } = useTranslation();
  const key = s.kind === "bounce" ? "bounce" : s.book ?? "meme";
  const color = key === "bounce" ? BANANA : key === "established" ? MONKE_BLUE : key === "newToken" ? "#F472B6" : "#A78BFA";
  return (
    <View style={[st.chip, { backgroundColor: color + "1F" }]}>
      <Text style={[st.chipText, { color }]}>{t(`trading.book.${key}`)}</Text>
    </View>
  );
}

export function ScoreBadge({ s }: { s: Signal }) {
  const color = s.band === "legendary" ? T.gold : s.band === "high_quality" ? T.up : s.kind === "bounce" ? BANANA : MONKE_BLUE;
  return (
    <View style={[st.score, { borderColor: color }]}>
      <Text style={[st.scoreNum, { color }]}>{s.score}</Text>
    </View>
  );
}

/** Stop → T2 rail: red until entry, neutral to T1, green to T2, with a marker at the latest price. */
export function LevelRail({ s }: { s: Signal }) {
  const span = s.t2 - s.stop;
  const at = (p: number) => `${railPos(p, s) * 100}%` as const;
  const entryW = ((s.entry - s.stop) / span) * 100;
  const t1W = ((s.t1 - s.entry) / span) * 100;
  const price = s.last ?? s.entry;
  const now = pctFrom(price, s.entry);
  const markerColor = now >= 0 ? T.up : T.down;
  return (
    <View style={st.railWrap}>
      <View style={st.rail}>
        <View style={{ width: `${entryW}%`, backgroundColor: T.down + "55" }} />
        <View style={{ width: `${t1W}%`, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <View style={{ flex: 1, backgroundColor: T.up + "55" }} />
      </View>
      <View style={[st.tick, { left: at(s.entry) }]} />
      <View style={[st.tick, { left: at(s.t1), backgroundColor: T.up }]} />
      <View style={[st.marker, { left: at(price), backgroundColor: markerColor, shadowColor: markerColor }]} />
      <View style={st.railLabels}>
        <Level label="Stop" value={s.stop} pct={pctFrom(s.stop, s.entry)} color={T.down} />
        <Level label="Entry" value={s.entry} />
        <Level label="T1" value={s.t1} pct={pctFrom(s.t1, s.entry)} color={T.up} />
        <Level label="T2" value={s.t2} pct={pctFrom(s.t2, s.entry)} color={T.gold} align="right" />
      </View>
    </View>
  );
}

function Level({ label, value, pct, color, align }: { label: string; value: number; pct?: number; color?: string; align?: "right" }) {
  return (
    <View style={{ alignItems: align === "right" ? "flex-end" : "flex-start", minWidth: 0, flexShrink: 1 }}>
      <Text style={st.levelLabel}>{label}{pct !== undefined ? <Text style={{ color }}> {fmtPct(pct, 0)}</Text> : null}</Text>
      <Text style={st.levelValue} numberOfLines={1}>{fmtSol(value)}</Text>
    </View>
  );
}

export function SegTabs<K extends string>({ value, items, onChange }: { value: K; items: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={st.seg}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} style={[st.segItem, on && st.segOn]} accessibilityRole="tab" accessibilityState={{ selected: on }}>
            <Text style={[st.segText, on && st.segTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function FilterChips<K extends string>({ value, items, onChange }: { value: K; items: { key: K; label: string }[]; onChange: (k: K) => void }) {
  return (
    <View style={st.filters}>
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} style={[st.filter, on && st.filterOn]}>
            <Text style={[st.filterText, on && st.filterTextOn]}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The card-record headline: hit rate, average result, how many cards. */
export function RecordStrip({ w, label, onToggle }: { w: RecordWindow | undefined; label: string; onToggle: () => void }) {
  const { t } = useTranslation();
  const rate = w?.winRate;
  return (
    <Pressable onPress={onToggle} style={st.record} accessibilityHint={t("trading.record.toggleHint")}>
      <Stat big={rate === null || rate === undefined ? "—" : `${Math.round(rate * 100)}%`} small={t("trading.record.hitRate")} color={rate !== null && rate !== undefined && rate >= 0.5 ? T.up : T.ink} />
      <Stat big={fmtPct(w?.avgPct ?? null)} small={t("trading.record.avg")} color={(w?.avgPct ?? 0) >= 0 ? T.up : T.down} />
      <Stat big={String(w?.signals ?? 0)} small={t("trading.record.cards")} />
      <View style={st.recordWin}><Text style={st.recordWinText}>{label} ⇄</Text></View>
    </Pressable>
  );
}

function Stat({ big, small, color }: { big: string; small: string; color?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={[st.statBig, color ? { color } : null]} numberOfLines={1}>{big}</Text>
      <Text style={st.statSmall} numberOfLines={1}>{small}</Text>
    </View>
  );
}

export const st = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: FONTS.bodySemi, fontSize: 11, letterSpacing: 0.3 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  chipText: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.8 },
  score: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  scoreNum: { fontFamily: FONTS.display, fontSize: 15 },
  railWrap: { marginTop: 12, paddingTop: 4 },
  rail: { height: 6, borderRadius: 3, overflow: "hidden", flexDirection: "row" },
  tick: { position: "absolute", top: 2, width: 2, height: 10, marginLeft: -1, borderRadius: 1, backgroundColor: "rgba(255,255,255,0.6)" },
  marker: { position: "absolute", top: 0, width: 14, height: 14, marginLeft: -7, borderRadius: 7, borderWidth: 2, borderColor: THEME.bg, shadowOpacity: 0.8, shadowRadius: 6, elevation: 4 },
  railLabels: { flexDirection: "row", justifyContent: "space-between", marginTop: 10, gap: 6 },
  levelLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim, letterSpacing: 0.5 },
  levelValue: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.text, marginTop: 2 },
  seg: { flexDirection: "row", backgroundColor: "rgba(255,255,255,0.05)", borderRadius: 12, padding: 3, gap: 3 },
  segItem: { flex: 1, paddingVertical: 8, paddingHorizontal: 2, borderRadius: 9, alignItems: "center" },
  segOn: { backgroundColor: "rgba(108,180,238,0.18)" },
  segText: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.textMuted },
  segTextOn: { color: MONKE_BLUE, fontFamily: FONTS.bodySemi },
  filters: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  filter: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "transparent" },
  filterOn: { borderColor: MONKE_BLUE + "88", backgroundColor: MONKE_BLUE + "1A" },
  filterText: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.textMuted },
  filterTextOn: { color: MONKE_BLUE },
  record: { flexDirection: "row", alignItems: "center", gap: 8, padding: 14, borderRadius: 16, backgroundColor: "rgba(108,180,238,0.07)", borderWidth: 1, borderColor: "rgba(108,180,238,0.16)" },
  statBig: { fontFamily: FONTS.display, fontSize: 22, color: THEME.text },
  statSmall: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, letterSpacing: 0.6, marginTop: 1 },
  recordWin: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.06)" },
  recordWinText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
});
