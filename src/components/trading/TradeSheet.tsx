/**
 * Quick Buy from a signal: the card's own plan (stop / entry / T1 / T2) next to a live Jupiter
 * quote, sized from the saved presets, signed in the user's own wallet (executeSwap → MWA).
 * No Blink round trip: the quote comes straight from Jupiter like chat's /buy.
 */
import React, { useEffect, useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";
import { toast } from "sonner-native";
import { GlassModal } from "@/components/GlassModal";
import { TransferHookNotice } from "@/components/TransferHookNotice";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtPct, fmtSol, pctFrom, type Signal } from "@/lib/trading/feed";
import { useTradingPrefs } from "@/lib/trading/prefs";
import type { SwapQuote } from "@/lib/jupiterSwap";
import { T } from "./parts";

const SOL_MINT = "So11111111111111111111111111111111111111112";

export function TradeSheet({ signal, onClose }: { signal: Signal | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { buySizes, sizeIdx, slippageBps, set } = useTradingPrefs();
  const sol = buySizes[sizeIdx];
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!signal) return;
    let live = true;
    setQuote(null);
    setErr(null);
    setQuoting(true);
    (async () => {
      try {
        const { resolveToken, getSmartQuote } = await import("@/lib/jupiterSwap");
        const tok = await resolveToken(signal.mint);
        const q = await getSmartQuote(SOL_MINT, signal.mint, String(Math.floor(sol * 1e9)), 9, tok?.decimals ?? 9, "SOL", signal.symbol, slippageBps);
        if (live) setQuote(q);
      } catch (e) {
        if (live) setErr((e as Error)?.message || t("trading.sheet.quoteFailed"));
      } finally {
        if (live) setQuoting(false);
      }
    })();
    return () => { live = false; };
  }, [signal, sol, slippageBps, t]);

  const confirm = useCallback(async () => {
    if (!quote || !signal) return;
    setBusy(true);
    try {
      const { executeSwap } = await import("@/lib/jupiterSwap");
      const r = await executeSwap(quote);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(t("trading.sheet.bought", { amount: r.outputAmount.toFixed(2), symbol: signal.symbol }));
      onClose();
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setErr((e as Error)?.message || t("trading.sheet.swapFailed"));
    } finally {
      setBusy(false);
    }
  }, [quote, signal, onClose, t]);

  if (!signal) return null;
  const now = signal.last ? pctFrom(signal.last, signal.entry) : 0;
  const late = signal.last !== undefined && signal.last >= signal.t1;
  const impact = quote?.priceImpactPct ?? 0;
  const impactColor = impact > 3 ? T.down : impact > 1 ? T.gold : T.up;

  return (
    <GlassModal visible onClose={busy ? () => {} : onClose} position="bottom">
      <Text style={s.title}>{t("trading.sheet.title", { symbol: signal.symbol })}</Text>
      <Text style={s.subtitle}>{t("trading.sheet.subtitle", { now: fmtPct(now) })}</Text>

      <View style={s.plan}>
        <PlanCell label="Stop" value={fmtSol(signal.stop)} pct={fmtPct(pctFrom(signal.stop, signal.entry), 0)} color={T.down} />
        <PlanCell label="Entry" value={fmtSol(signal.entry)} />
        <PlanCell label="T1" value={fmtSol(signal.t1)} pct={fmtPct(pctFrom(signal.t1, signal.entry), 0)} color={T.up} />
        <PlanCell label="T2" value={fmtSol(signal.t2)} pct={fmtPct(pctFrom(signal.t2, signal.entry), 0)} color={T.gold} />
      </View>
      <Text style={s.note}>{t("trading.sheet.planNote")}</Text>

      {late ? <View style={s.warn}><Text style={s.warnText}>{t("trading.sheet.late")}</Text></View> : null}

      <View style={s.sizes}>
        {buySizes.map((v, i) => (
          <Pressable key={i} onPress={() => set({ sizeIdx: i as 0 | 1 | 2 })} disabled={busy} style={[s.size, i === sizeIdx && s.sizeOn]}>
            <Text style={[s.sizeText, i === sizeIdx && s.sizeTextOn]}>{v} SOL</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.quote}>
        {quoting ? (
          <ActivityIndicator color={MONKE_BLUE} />
        ) : quote ? (
          <>
            <Text style={s.quoteMain}>≈ {quote.outAmountUi.toLocaleString(undefined, { maximumFractionDigits: 2 })} {signal.symbol}</Text>
            <Text style={s.quoteSub}>
              {t("trading.sheet.impact")} <Text style={{ color: impactColor }}>{impact.toFixed(2)}%</Text>
              {"  ·  "}{t("trading.sheet.slippage")} {(quote.slippageBps / 100).toFixed(1)}%
              {quote.gasless ? `  ·  ${t("trading.sheet.gasless")}` : ""}
            </Text>
          </>
        ) : err ? <Text style={s.errText}>{err}</Text> : null}
      </View>

      <TransferHookNotice mint={signal.mint} />

      <View style={s.row}>
        <Pressable onPress={onClose} disabled={busy} style={[s.btn, s.cancel]}>
          <Text style={s.cancelText}>{t("trading.sheet.cancel")}</Text>
        </Pressable>
        <Pressable onPress={confirm} disabled={!quote || busy || impact > 15} style={[s.btn, s.go, (!quote || busy || impact > 15) && { opacity: 0.5 }]}>
          {busy ? <ActivityIndicator color="#06121F" /> : <Text style={s.goText}>{t("trading.sheet.confirm", { sol })}</Text>}
        </Pressable>
      </View>
      <Text style={s.fine}>{t("trading.sheet.fine")}</Text>
    </GlassModal>
  );
}

function PlanCell({ label, value, pct, color }: { label: string; value: string; pct?: string; color?: string }) {
  return (
    <View style={s.cell}>
      <Text style={s.cellLabel}>{label}</Text>
      <Text style={s.cellValue} numberOfLines={1}>{value}</Text>
      {pct ? <Text style={[s.cellPct, { color }]}>{pct}</Text> : <Text style={s.cellPct}> </Text>}
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text },
  subtitle: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 4 },
  plan: { flexDirection: "row", marginTop: 16, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.04)", paddingVertical: 10 },
  cell: { flex: 1, alignItems: "center", minWidth: 0 },
  cellLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim, letterSpacing: 0.6 },
  cellValue: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.text, marginTop: 3 },
  cellPct: { fontFamily: FONTS.mono, fontSize: 11, marginTop: 2, color: THEME.textMuted },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, marginTop: 8, lineHeight: 17 },
  warn: { marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: "rgba(245,158,11,0.12)" },
  warnText: { fontFamily: FONTS.bodyMed, fontSize: 12, color: "#F59E0B" },
  sizes: { flexDirection: "row", gap: 8, marginTop: 16 },
  size: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "transparent" },
  sizeOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1F" },
  sizeText: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.textMuted },
  sizeTextOn: { color: MONKE_BLUE },
  quote: { minHeight: 52, alignItems: "center", justifyContent: "center", marginTop: 14 },
  quoteMain: { fontFamily: FONTS.display, fontSize: 22, color: THEME.text },
  quoteSub: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, marginTop: 4 },
  errText: { fontFamily: FONTS.body, fontSize: 13, color: T.down, textAlign: "center" },
  row: { flexDirection: "row", gap: 10, marginTop: 14 },
  btn: { flex: 1, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cancel: { backgroundColor: "rgba(255,255,255,0.06)" },
  cancelText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: THEME.text },
  go: { flex: 1.6, backgroundColor: MONKE_BLUE },
  goText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#06121F" },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textFaint, textAlign: "center", marginTop: 10 },
});
