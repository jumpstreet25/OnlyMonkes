/**
 * A paper trade on the Paper tab (2026-12-02, owner: "no buy-now button. Include a chart link, and a
 * summary.. MonkeScore and all"). Research only: TA shadow (classic TA would buy, MonkeBrain passed)
 * and the copy study (what copying a tracked wallet would have done, at 0/3/10/30 s behind).
 * 2026-12-23 (owner): open paper trades have .03/.05/.1 SOL buy buttons, red/yellow/green by whether MonkeBrain
 * would buy (lib/trading/paperBuy.ts). A bought live copy trade is followed: the bot sells 100% when that wallet
 * has sold 100% (bot lib/trading/copyFollow.ts).
 */
import React, { memo } from "react";
import { View, Text, StyleSheet, Pressable, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtAge, fmtPct, fmtUsd, type PaperCard as Paper, type Signal } from "@/lib/trading/feed";
import { BookChip, LevelRail, StatusPill, T } from "./parts";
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

export const chartUrl = (mint: string) => `https://dexscreener.com/solana/${mint}`;

const BAND_COLOR: Record<string, string> = { legendary: "#F5C542", high_quality: "#34D399", conditional: MONKE_BLUE, watchlist: "#9CA3AF", no_trade: "#F87171" };
const ageText = (m: number) => (m < 60 ? `${Math.round(m)}m` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`);
const xText = (x: number) => `${x >= 10 ? x.toFixed(0) : x.toFixed(1)}×`;

function Chip({ text, color }: { text: string; color?: string }) {
  return <View style={[s.chip, color ? { borderColor: color + "66", backgroundColor: color + "14" } : null]}><Text style={[s.chipText, color ? { color } : null]}>{text}</Text></View>;
}

function PaperCardInner({ p, cardStyle, onBuy }: { p: Paper; cardStyle: object; onBuy?: (p: Paper, sol: number) => void }) {
  const { t } = useTranslation();
  const sig = asSignal(p);
  const pct = p.open ? p.nowPct : p.resultPct;
  const bandColor = BAND_COLOR[p.band ?? ""] ?? MONKE_BLUE;
  const scoreLine = p.monkeScore !== undefined
    ? `🧠 ${p.monkeScore} · ${t(`trading.paper.verdict.${p.band ?? "watchlist"}`, { defaultValue: (p.band ?? "").replace(/_/g, " ") })}`
    : p.scoreNote === "curve" ? t("trading.paper.onCurve") : p.scoreNote === "nochart" ? t("trading.paper.noChart") : t("trading.paper.scoring");
  const h = p.hermes;
  const hermesChips: { text: string; color?: string }[] = [];
  // Copy study (2026-12-23): several tracked wallets buying together is a signal; a fast wallet is hard to copy at our speed.
  if (p.confluence && p.confluence >= 2) hermesChips.push({ text: t("trading.paper.confluence", { n: p.confluence }), color: T.up });
  if (p.walletHold === "fast") hermesChips.push({ text: t("trading.paper.holdFast"), color: "#F5C542" });
  else if (p.walletHold === "slow") hermesChips.push({ text: t("trading.paper.holdSlow") });
  if (h) {
    if (h.buyers && h.buyers > 1) hermesChips.push({ text: t("trading.paper.h.buyers", { n: h.buyers }), color: "#F5C542" });
    if (h.buys1h !== undefined && h.sells1h !== undefined) {
      hermesChips.push({ text: t("trading.paper.h.flow", { b: h.buys1h, s: h.sells1h }), color: h.buys1h >= h.sells1h ? T.up : T.down });
    }
    if (h.ageMin !== undefined) hermesChips.push({ text: t("trading.paper.h.age", { age: ageText(h.ageMin) }) });
    if (h.dead) hermesChips.push({ text: t("trading.paper.h.dead"), color: T.down });
    else if (h.peakX !== undefined && h.peakX >= 1.05) {
      hermesChips.push({ text: t("trading.paper.h.peak", { peak: xText(h.peakX), now: h.nowX !== undefined ? xText(h.nowX) : "—" }), color: h.peakX >= 2 ? T.up : undefined });
    }
    if (h.devBuySol !== undefined) hermesChips.push({ text: t("trading.paper.h.dev", { sol: h.devBuySol.toFixed(1) }) });
  }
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
      <View style={s.chips}>
        <Chip text={scoreLine} color={p.monkeScore !== undefined ? bandColor : undefined} />
      </View>
      {hermesChips.length ? (
        <View style={s.chips}>
          <Text style={s.hermes}>{t("trading.paper.h.title")}</Text>
          {hermesChips.map((c) => <Chip key={c.text} text={c.text} color={c.color} />)}
        </View>
      ) : null}
      <View style={s.facts}>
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

      {onBuy && p.open ? (() => {
        const v = botWouldBuy(p);
        const c = VERDICT_COLOR[v];
        return (
          <View style={s.buyBlock}>
            <View style={s.buyRow}>
              {PAPER_BUY_SIZES.map((sol) => (
                <Pressable
                  key={sol}
                  onPress={() => onBuy(p, sol)}
                  style={({ pressed }) => [s.buyBtn, { backgroundColor: c }, pressed && { opacity: 0.7 }]}
                  accessibilityRole="button"
                  accessibilityLabel={t("trading.paper.buyA11y", { sol, verdict: t(`trading.paper.buyHint.${v}`) })}
                >
                  <Text style={[s.buyBtnText, v === "no" && { color: "#FFFFFF" }]}>{sol} SOL</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[s.buyHint, { color: c }]}>
              {t(`trading.paper.buyHint.${v}`)}{p.kind === "copy" ? ` · ${t("trading.paper.followNote")}` : ""}
            </Text>
          </View>
        );
      })() : null}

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
  buyBlock: { marginTop: 8, gap: 5 },
  buyRow: { flexDirection: "row", gap: 8 },
  buyBtn: { flex: 1, borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  buyBtnText: { color: "#0A0A0F", fontFamily: FONTS.bodySemi, fontSize: 13 },
  buyHint: { fontFamily: FONTS.body, fontSize: 11 },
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
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 },
  chip: { borderWidth: 0.75, borderColor: "rgba(255,255,255,0.14)", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  chipText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  hermes: { fontFamily: FONTS.bodySemi, fontSize: 11, color: THEME.textDim },
  legs: { flexDirection: "row", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.04)", paddingVertical: 8 },
  leg: { flex: 1, alignItems: "center" },
  legLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim },
  legPct: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textFaint },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
});
