/**
 * Candles from plain Views (no SVG/Skia), so the phone and the website draw the same chart. Entry, targets and stop are
 * dashed lines; a level far outside the candles is left off instead of flattening them (lib/trading/candles.ts).
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { CANDLE_FRAMES, chartRange, fetchCandles, isCandleError, type CandleFrame, type CandleResult, type CandleSet, type Level } from "@/lib/trading/candles";
import { fmtSol } from "@/lib/trading/feed";
import { LineChart, T } from "./parts";

const priceText = (v: number, unit: "SOL" | "USD") => (unit === "SOL" ? fmtSol(v) : `$${fmtSol(v)}`);

export const Candles = memo(function Candles({ set, levels = [], height = 170 }: { set: CandleSet; levels?: Level[]; height?: number }) {
  const [w, setW] = useState(0);
  const { lo, hi, shown } = useMemo(() => chartRange(set.candles, set.unit === "SOL" ? levels : []), [set, levels]);
  const y = (v: number) => ((hi - v) / (hi - lo || 1)) * height;
  const step = w / set.candles.length;
  const body = Math.max(1, Math.min(9, step * 0.64));
  return (
    <View style={{ height, overflow: "hidden" }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? set.candles.map((c, i) => {
        const color = c.c >= c.o ? T.up : T.down, x = i * step + step / 2;
        const top = y(Math.max(c.o, c.c));
        return (
          <React.Fragment key={c.t}>
            <View style={{ position: "absolute", left: x - 0.5, width: 1, top: y(c.h), height: Math.max(1, y(c.l) - y(c.h)), backgroundColor: color, opacity: 0.75 }} />
            <View style={{ position: "absolute", left: x - body / 2, width: body, top, height: Math.max(1, y(Math.min(c.o, c.c)) - top), backgroundColor: color, borderRadius: 1 }} />
          </React.Fragment>
        );
      }) : null}
      {w > 0 ? shown.map((l) => (
        <View key={l.label} style={[s.level, { top: y(l.price), borderColor: l.color }]}>
          <Text style={[s.levelText, { color: l.color }, y(l.price) < 14 && { top: 1 }]}>{l.label}</Text>
        </View>
      )) : null}
    </View>
  );
});

/** Loads candles while `active`; keeps the last good set on screen when a refresh is refused. */
export function useCandles(mint: string, frame: CandleFrame, active = true) {
  const [res, setRes] = useState<{ key: string; r: CandleResult } | null>(null);
  const key = `${mint}:${frame}`;
  const load = useCallback(() => {
    let alive = true;
    fetchCandles(mint, frame).then((r) => { if (alive) setRes({ key: `${mint}:${frame}`, r }); });
    return () => { alive = false; };
  }, [mint, frame]);
  useEffect(() => (active ? load() : undefined), [active, load]);
  const result = res?.key === key ? res.r : null;
  // Refused (about 10 calls a minute per device): ask again by itself once the pause is over.
  const busy = !!result && isCandleError(result) && result.error === "busy";
  useEffect(() => {
    if (!active || !busy) return;
    const id = setTimeout(load, 50_000);
    return () => clearTimeout(id);
  }, [active, busy, load, res]);
  return { result, retry: load };
}

/** Small line of closes for a row; tap handling belongs to the row. Nothing at all when there is no real data. */
export function MiniChart({ mint, frame, entry }: { mint: string; frame: CandleFrame; entry?: number }) {
  const { result } = useCandles(mint, frame);
  if (!result || (isCandleError(result) && result.error === "busy")) return <View style={s.miniWait} />;
  if (isCandleError(result)) return null;
  const v = result.candles.map((c) => c.c);
  return <LineChart values={v} base={result.unit === "SOL" ? entry : undefined} color={v[v.length - 1] >= (result.unit === "SOL" && entry ? entry : v[0]) ? T.up : T.down} height={34} />;
}

export function ChartPanel({ mint, initial, levels, onFull }: { mint: string; initial: CandleFrame; levels: Level[]; onFull?: () => void }) {
  const { t } = useTranslation();
  const [frame, setFrame] = useState<CandleFrame>(initial);
  const { result, retry } = useCandles(mint, frame);
  const set = result && !isCandleError(result) ? result : null;
  const error = result && isCandleError(result) ? result.error : null;
  const last = set?.candles[set.candles.length - 1];
  const first = set?.candles[0];
  return (
    <View style={{ gap: 8 }}>
      <View style={s.bar}>
        {CANDLE_FRAMES.map((f) => (
          <Pressable key={f} onPress={() => setFrame(f)} hitSlop={4} style={[s.frame, f === frame && s.frameOn]} accessibilityRole="button" accessibilityState={{ selected: f === frame }}>
            <Text style={[s.frameText, f === frame && { color: MONKE_BLUE }]}>{f}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        {last && set ? <Text style={s.price}>{priceText(last.c, set.unit)} {set.unit === "SOL" ? "SOL" : ""}</Text> : null}
        {onFull ? <Pressable onPress={onFull} hitSlop={8} accessibilityRole="button" accessibilityLabel={t("trading.chart.full")}><Text style={s.full}>⤢</Text></Pressable> : null}
      </View>
      {set ? <Candles set={set} levels={levels} /> : (
        <View style={s.wait}>
          {!result ? <ActivityIndicator color={MONKE_BLUE} /> : (
            <>
              <Text style={s.none}>{t(error === "busy" ? "trading.chart.busy" : "trading.chart.none")}</Text>
              {error === "busy" ? <Pressable onPress={retry} hitSlop={8}><Text style={s.retry}>{t("trading.chart.retry")}</Text></Pressable> : null}
            </>
          )}
        </View>
      )}
      {first && set ? (
        <View style={s.dates}>
          <Text style={s.date}>{stamp(first.t)}</Text>
          {set.unit === "USD" ? <Text style={s.date}>{t("trading.chart.usd")}</Text> : null}
          <Text style={s.date}>{stamp(last!.t)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const two = (n: number) => String(n).padStart(2, "0");
const stamp = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${two(d.getHours())}:${two(d.getMinutes())}`; };

const s = StyleSheet.create({
  level: { position: "absolute", left: 0, right: 0, height: 0, borderTopWidth: 1, borderStyle: "dashed", opacity: 0.85 },
  levelText: { position: "absolute", right: 0, top: -13, fontFamily: FONTS.mono, fontSize: 9, backgroundColor: "rgba(10,10,15,0.72)", paddingHorizontal: 3, borderRadius: 3 },
  miniWait: { height: 34, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.03)" },
  bar: { flexDirection: "row", alignItems: "center", gap: 4 },
  frame: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8 },
  frameOn: { backgroundColor: MONKE_BLUE + "1F" },
  frameText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  price: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.text },
  full: { fontFamily: FONTS.bodySemi, fontSize: 18, color: MONKE_BLUE, paddingLeft: 6 },
  wait: { height: 170, alignItems: "center", justifyContent: "center", gap: 8 },
  none: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, textAlign: "center" },
  retry: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
  dates: { flexDirection: "row", justifyContent: "space-between" },
  date: { fontFamily: FONTS.mono, fontSize: 9, color: THEME.textDim },
});
