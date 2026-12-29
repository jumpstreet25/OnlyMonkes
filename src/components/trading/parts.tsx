/**
 * Small building blocks for the Trading screen. View-only (no SVG), brand colors from constants.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, Image, ScrollView, Animated, Easing, type LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtPct, fmtSol, pctFrom, railPos, tokenLogoUrl, type Signal, type SignalStatus, type RecordWindow } from "@/lib/trading/feed";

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
  // The marker glides to the new price on each refresh (native driver, measured width).
  const [w, setW] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const target = railPos(price, s) * w;
  useEffect(() => {
    if (!w) return;
    Animated.timing(x, { toValue: target, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [target, w, x]);
  return (
    <View style={st.railWrap} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      <View style={st.rail}>
        <View style={{ width: `${entryW}%`, backgroundColor: T.down + "55" }} />
        <View style={{ width: `${t1W}%`, backgroundColor: "rgba(255,255,255,0.14)" }} />
        <View style={{ flex: 1, backgroundColor: T.up + "55" }} />
      </View>
      <View style={[st.tick, { left: at(s.entry) }]} />
      <View style={[st.tick, { left: at(s.t1), backgroundColor: T.up }]} />
      <Animated.View style={[st.marker, { left: 0, backgroundColor: markerColor, shadowColor: markerColor, transform: [{ translateX: x }] }, !w && { opacity: 0 }]} />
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

/** Token logo from the mint, with a letter disc when there is none. */
export function TokenLogo({ mint, symbol, size = 40, ring }: { mint: string; symbol: string; size?: number; ring?: string }) {
  const [failed, setFailed] = useState(false);
  const box = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[box, st.logo, ring ? { borderColor: ring } : null]}>
      {failed ? (
        <Text style={[st.logoLetter, { fontSize: size * 0.42 }]}>{(symbol[0] ?? "?").toUpperCase()}</Text>
      ) : (
        <Image source={{ uri: tokenLogoUrl(mint) }} style={box} onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      )}
    </View>
  );
}

/**
 * A small line chart from plain Views (segments rotated into place) — no SVG/Skia, so it renders the same on
 * phones and the web. `base` draws a dashed reference line (entry price / zero).
 */
export function LineChart({ values, height = 36, color, base, fill = true }: { values: number[]; height?: number; color: string; base?: number; fill?: boolean }) {
  const [w, setW] = useState(0);
  const pts = values.filter((v) => Number.isFinite(v));
  if (pts.length < 2) return null;
  const lo = Math.min(...pts, base ?? Infinity), hi = Math.max(...pts, base ?? -Infinity);
  const span = hi - lo || 1;
  const y = (v: number) => height - 2 - ((v - lo) / span) * (height - 4);
  const step = w / (pts.length - 1);
  return (
    <View style={{ height }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && base !== undefined ? <View style={[st.base, { top: y(base) }]} /> : null}
      {w > 0 && fill ? pts.map((v, i) => (
        <View key={`f${i}`} style={{ position: "absolute", left: i * step - step / 2, width: Math.max(1, step), top: y(v), bottom: 0, backgroundColor: color + "14" }} />
      )) : null}
      {w > 0 ? pts.slice(1).map((v, i) => {
        const x1 = i * step, y1 = y(pts[i]), x2 = (i + 1) * step, y2 = y(v);
        const len = Math.hypot(x2 - x1, y2 - y1);
        const ang = Math.atan2(y2 - y1, x2 - x1);
        return (
          <View key={i} style={{
            position: "absolute", left: (x1 + x2) / 2 - len / 2, top: (y1 + y2) / 2 - 1, width: len, height: 2, borderRadius: 1,
            backgroundColor: color, transform: [{ rotate: `${ang}rad` }],
          }} />
        );
      }) : null}
      {w > 0 ? <View style={[st.endDot, { left: w - 3, top: y(pts[pts.length - 1]) - 3, backgroundColor: color }]} /> : null}
    </View>
  );
}

/** Pulsing grey block for loading states. */
export function Skeleton({ height, style }: { height: number; style?: object }) {
  const o = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(o, { toValue: 0.7, duration: 700, useNativeDriver: true }),
      Animated.timing(o, { toValue: 0.35, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [o]);
  return <Animated.View style={[{ height, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.08)", opacity: o }, style]} />;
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

/** One scrolling line of filters; `n` shows how many are behind a chip (0 = no badge). */
export function FilterChips<K extends string>({ value, items, onChange }: { value: K; items: { key: K; label: string; n?: number }[]; onChange: (k: K) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.filterScroll} contentContainerStyle={st.filters} keyboardShouldPersistTaps="handled">
      {items.map((it) => {
        const on = it.key === value;
        return (
          <Pressable key={it.key} onPress={() => onChange(it.key)} style={[st.filter, on && st.filterOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
            <Text style={[st.filterText, on && st.filterTextOn]}>{it.label}{it.n ? <Text style={st.filterN}>  {it.n}</Text> : null}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function SectionLabel({ text, right }: { text: string; right?: React.ReactNode }) {
  return <View style={st.section}><Text style={st.sectionText}>{text}</Text>{right}</View>;
}

/** Explanations stay one tap away instead of sitting on top of the list. */
export function InfoToggle({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} hitSlop={6} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Text style={st.info}>ⓘ {label} {open ? "▴" : "▾"}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/** Three or four numbers in a row: the summary at the top of a tab. */
export function StatRow({ items, style }: { items: { big: string; small: string; color?: string }[]; style?: object }) {
  return (
    <View style={[st.stats, style]}>
      {items.map((x) => <Stat key={x.small} {...x} />)}
    </View>
  );
}

/** A finished trade as one line; a tap opens the full card. */
export function DoneRow({ mint, symbol, tag, sub, pct, right, open, onPress }: { mint: string; symbol: string; tag?: React.ReactNode; sub: string; pct: number | null | undefined; right?: string; open?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [st.done, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityState={{ expanded: !!open }}>
      <TokenLogo mint={mint} symbol={symbol} size={28} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={st.doneSym} numberOfLines={1}>${symbol}</Text>
          {tag}
        </View>
        <Text style={st.doneSub} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <Text style={[st.donePct, { color: (pct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(pct)}</Text>
        {right ? <Text style={st.doneSub}>{right}</Text> : null}
      </View>
    </Pressable>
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

export function Stat({ big, small, color }: { big: string; small: string; color?: string }) {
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
  logo: { overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 2, borderColor: "transparent" },
  logoLetter: { fontFamily: FONTS.display, color: THEME.text },
  base: { position: "absolute", left: 0, right: 0, height: 0, borderTopWidth: 1, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.22)" },
  endDot: { position: "absolute", width: 6, height: 6, borderRadius: 3 },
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
  filterScroll: { flexGrow: 0, marginHorizontal: -16 },
  filters: { flexDirection: "row", gap: 6, paddingHorizontal: 16 },
  filterN: { fontFamily: FONTS.mono, fontSize: 10, color: T.up },
  section: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 },
  sectionText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.8 },
  info: { fontFamily: FONTS.bodyMed, fontSize: 12, color: MONKE_BLUE },
  stats: { flexDirection: "row", gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, borderWidth: 0.75 },
  done: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "rgba(255,255,255,0.08)" },
  doneSym: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text, flexShrink: 1 },
  doneSub: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 1 },
  donePct: { fontFamily: FONTS.bodySemi, fontSize: 14 },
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
