/**
 * A paper trade (Paper tab and Signals → Wallets). Research: TA shadow (classic TA would buy, MonkeBrain passed) and the
 * copy study (what copying a tracked wallet would have done, at 0/3/10/30 s behind).
 * 2026-12-23 (owner): open ones have .03/.05/.1 SOL buy buttons, red/yellow/green by whether MonkeBrain would buy
 * (lib/trading/paperBuy.ts). A bought live copy trade is followed: the bot sells 100% when that wallet has sold 100%
 * (bot lib/trading/copyFollow.ts).
 * 2026-12-29 (owner: "looks crowded"): who bought, that wallet's own record and the buy buttons stay up front; Hermes
 * facts, indicators and the delay results are behind Details. Finished trades are one line until tapped.
 */
import React, { memo, useState } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtAge, fmtMins, fmtPct, fmtSolSigned, fmtUsd, SMALL_SAMPLE, type PaperCard as Paper, type Signal, type WalletStat } from "@/lib/trading/feed";
import { BookChip, DoneRow, LevelRail, StatusPill, T, TokenLogo } from "./parts";
import { botWouldBuy, PAPER_BUY_SIZES, type BuyVerdict } from "@/lib/trading/paperBuy";

const PURPLE = "#A78BFA";
const VERDICT_COLOR: Record<BuyVerdict, string> = { yes: "#22C55E", close: "#F5C542", no: "#EF4444" };

function asSignal(p: Paper): Signal | null {
  if (p.kind !== "shadow" || !p.entry || !p.t1 || !p.t2 || !p.stop || !p.status) return null;
  return {
    id: p.id, kind: "brain", symbol: p.symbol, mint: p.mint, ts: p.ts, book: p.book, score: p.monkeScore ?? 0, band: p.band,
    entry: p.entry, t1: p.t1, t2: p.t2, stop: p.stop, status: p.status, last: p.last, peakPct: p.peakPct, resultPct: p.resultPct,
    resolvedTs: p.closedAt,
  };
}

const BAND_COLOR: Record<string, string> = { legendary: "#F5C542", high_quality: "#34D399", conditional: MONKE_BLUE, watchlist: "#9CA3AF", no_trade: "#F87171" };
const xText = (x: number) => `${x >= 10 ? x.toFixed(0) : x.toFixed(1)}×`;

function Chip({ text, color }: { text: string; color?: string }) {
  return <View style={[s.chip, color ? { borderColor: color + "66", backgroundColor: color + "14" } : null]}><Text style={[s.chipText, color ? { color } : null]}>{text}</Text></View>;
}

interface Props {
  p: Paper;
  cardStyle: object;
  /** The wallet that bought it, when its results are known. */
  wallet?: WalletStat;
  onBuy?: (p: Paper, sol: number) => void;
  onChart?: (symbol: string, mint: string) => void;
}

function PaperCardInner({ p, cardStyle, wallet, onBuy, onChart }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const labels = (p.walletLabels ?? []).join(", ") || "#?";
  const who = p.kind === "shadow" ? t("trading.paper.shadow") : `👛 ${labels}`;

  // The peak is from 1-minute checks, the result from our simulated fills: a peak under the result says nothing.
  const showPeak = p.peakPct !== undefined && p.peakPct > Math.max(0, p.resultPct ?? 0);

  if (!p.open && !open) {
    return (
      <DoneRow
        mint={p.mint} symbol={p.symbol} onPress={() => setOpen(true)} pct={p.resultPct} right={p.exitReason ?? t("trading.paper.closed")}
        tag={<Text style={s.kind} numberOfLines={1}>{who}</Text>}
        sub={`${fmtAge(p.ts)}${showPeak ? ` · ${t("trading.card.peak", { pct: fmtPct(p.peakPct, 0) })}` : ""}`}
      />
    );
  }

  const sig = asSignal(p);
  const pct = p.open ? p.nowPct : p.resultPct;
  const h = p.hermes;
  const chips: { text: string; color?: string }[] = [];
  if (p.monkeScore !== undefined) chips.push({ text: `🧠 ${p.monkeScore}`, color: BAND_COLOR[p.band ?? ""] ?? MONKE_BLUE });
  if (p.confluence && p.confluence >= 2) chips.push({ text: t("trading.paper.confluence", { n: p.confluence }), color: T.up });
  if (p.walletHold === "fast") chips.push({ text: t("trading.paper.holdFast"), color: "#F5C542" });
  if (h?.dead) chips.push({ text: t("trading.paper.h.dead"), color: T.down });

  const facts: string[] = [];
  if (p.monkeScore !== undefined) facts.push(t(`trading.paper.verdict.${p.band ?? "watchlist"}`, { defaultValue: (p.band ?? "").replace(/_/g, " ") }));
  else facts.push(p.scoreNote === "curve" ? t("trading.paper.onCurve") : p.scoreNote === "nochart" ? t("trading.paper.noChart") : t("trading.paper.scoring"));
  if (p.taScore !== undefined) facts.push(t("trading.paper.ta", { ta: p.taScore, rsi: p.rsi1h !== undefined ? Math.round(p.rsi1h) : "—", aligned: p.aligned ?? "—" }));
  else if (p.rsi1h !== undefined) facts.push(t("trading.paper.rsi", { rsi: Math.round(p.rsi1h) }));
  if (p.walletHold === "slow") facts.push(t("trading.paper.holdSlow"));
  if (h) {
    if (h.ageMin !== undefined) facts.push(t("trading.paper.h.age", { age: fmtMins(h.ageMin) }));
    if (h.buyers && h.buyers > 1) facts.push(t("trading.paper.h.buyers", { n: h.buyers }));
    if (h.buys1h !== undefined && h.sells1h !== undefined) facts.push(t("trading.paper.h.flow", { b: h.buys1h, s: h.sells1h }));
    if (h.peakX !== undefined && h.peakX >= 1.05) facts.push(t("trading.paper.h.peak", { peak: xText(h.peakX), now: h.nowX !== undefined ? xText(h.nowX) : "—" }));
    if (h.devBuySol !== undefined) facts.push(t("trading.paper.h.dev", { sol: h.devBuySol.toFixed(1) }));
  }
  const meta = [
    fmtAge(p.ts), p.mcapUsd ? `${t("trading.card.mcap")} ${fmtUsd(p.mcapUsd)}` : "", p.liqUsd ? `${t("trading.card.liq")} ${fmtUsd(p.liqUsd)}` : "",
  ].filter(Boolean).join(" · ");
  const v = botWouldBuy(p);

  return (
    <View style={[s.card, cardStyle]}>
      <View style={s.head}>
        <TokenLogo mint={p.mint} symbol={p.symbol} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.sub}>
            <Text style={s.symbol} numberOfLines={1}>${p.symbol}</Text>
            {p.book && sig ? <BookChip s={sig} /> : null}
          </View>
          <Text style={s.meta} numberOfLines={1}>{meta}</Text>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <Text style={[s.pct, { color: (pct ?? 0) >= 0 ? T.up : T.down }]}>{fmtPct(pct)}</Text>
          <Text style={s.meta}>{p.open ? t("trading.paper.open") : p.exitReason ?? t("trading.paper.closed")}</Text>
        </View>
      </View>

      {p.kind === "copy" ? (
        <View style={s.who}>
          <Text style={s.whoText}>👛 {t("trading.paper.boughtBy", { wallet: labels, sol: (p.walletBuySol ?? 0).toFixed(2) })}</Text>
          {wallet && wallet.closed > 0 ? (
            <Text style={s.whoStat}>
              {t("trading.wallets.wins", { wr: Math.round((wallet.winRate ?? 0) * 100) })} · <Text style={{ color: wallet.pnlSol >= 0 ? T.up : T.down }}>{fmtSolSigned(wallet.pnlSol)} SOL</Text>
              {wallet.closed < SMALL_SAMPLE ? ` · ${t("trading.wallets.few", { n: wallet.closed })}` : ""}
            </Text>
          ) : null}
        </View>
      ) : <Text style={s.summary}>{t("trading.paper.shadowSummary")}</Text>}

      {chips.length ? <View style={s.chips}>{chips.map((c) => <Chip key={c.text} text={c.text} color={c.color} />)}</View> : null}

      {sig ? (
        <View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: -4 }}><StatusPill s={sig} /></View>
          <LevelRail s={sig} />
        </View>
      ) : null}

      {onBuy && p.open ? (
        <View style={s.buyBlock}>
          <View style={s.buyRow}>
            {PAPER_BUY_SIZES.map((sol) => (
              <Pressable
                key={sol}
                onPress={() => onBuy(p, sol)}
                style={({ pressed }) => [s.buyBtn, { backgroundColor: VERDICT_COLOR[v] }, pressed && { opacity: 0.7 }]}
                accessibilityRole="button"
                accessibilityLabel={t("trading.paper.buyA11y", { sol, verdict: t(`trading.paper.buyHint.${v}`) })}
              >
                <Text style={[s.buyBtnText, v === "no" && { color: "#FFFFFF" }]}>{sol} SOL</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[s.buyHint, { color: VERDICT_COLOR[v] }]}>
            {t(`trading.paper.buyHint.${v}`)}{p.kind === "copy" ? ` · ${t("trading.paper.followNote")}` : ""}
          </Text>
        </View>
      ) : null}

      {open ? (
        <View style={s.details}>
          {facts.map((f) => <Text key={f} style={s.fact}>{f}</Text>)}
          {showPeak ? <Text style={s.fact}>{t("trading.card.peak", { pct: fmtPct(p.peakPct) })}</Text> : null}
          {p.legs?.length ? (
            <>
              <Text style={s.fine}>{t("trading.paper.legsNote")}</Text>
              <View style={s.legs}>
                {p.legs.map((l) => (
                  <View key={l.delayS} style={s.leg}>
                    <Text style={s.legLabel}>{l.delayS === 0 ? t("trading.paper.theirPrice") : `+${l.delayS}s`}</Text>
                    <Text style={[s.legPct, l.pct !== null && { color: l.pct >= 0 ? T.up : T.down }]}>{l.pct === null ? t("trading.paper.missed") : fmtPct(l.pct)}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      <View style={s.foot}>
        <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8} accessibilityRole="button" accessibilityState={{ expanded: open }}>
          <Text style={s.more}>{t(open ? "trading.paper.less" : "trading.paper.details")} {open ? "▴" : "▾"}</Text>
        </Pressable>
        {onChart ? (
          <Pressable onPress={() => onChart(p.symbol, p.mint)} hitSlop={8} accessibilityRole="button">
            <Text style={s.link}>📈 {t("trading.card.chart")}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export const PaperCard = memo(PaperCardInner);

const s = StyleSheet.create({
  buyBlock: { gap: 5 },
  buyRow: { flexDirection: "row", gap: 8 },
  buyBtn: { flex: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  buyBtnText: { color: "#0A0A0F", fontFamily: FONTS.bodySemi, fontSize: 13 },
  buyHint: { fontFamily: FONTS.body, fontSize: 11, lineHeight: 15 },
  card: { borderRadius: 18, borderWidth: 0.75, padding: 14, gap: 10 },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  symbol: { fontFamily: FONTS.display, fontSize: 17, color: "#FFD700", flexShrink: 1 },
  sub: { flexDirection: "row", alignItems: "center", gap: 8 },
  kind: { fontFamily: FONTS.bodySemi, fontSize: 11, color: PURPLE, flexShrink: 1 },
  meta: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, marginTop: 2 },
  pct: { fontFamily: FONTS.display, fontSize: 20 },
  summary: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  who: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, rowGap: 2, alignItems: "center", justifyContent: "space-between" },
  whoText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: PURPLE },
  whoStat: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  chip: { borderWidth: 0.75, borderColor: "rgba(255,255,255,0.14)", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  details: { gap: 5, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.10)" },
  fact: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, lineHeight: 16 },
  legs: { flexDirection: "row", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", paddingVertical: 8 },
  leg: { flex: 1, alignItems: "center" },
  legLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim },
  legPct: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textDim, lineHeight: 15, marginTop: 2 },
  more: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.textMuted },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
});
