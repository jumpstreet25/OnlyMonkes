/**
 * Meme / New watch cards on the Signals tab (2026-12-26, owner: "add what we are watching and the results
 * (no buy buttons)"). Runner-cohort coins inside the bot's gate ($100k–$3M market cap, $40k+ liquidity;
 * New = under 7 days old). Moves count from when the coin passed the gate. No buy, no Blink: a DexScreener
 * chart link only (by mint, so a look-alike symbol can never open the wrong coin).
 */
import React, { memo, useState } from "react";
import { View, Text, StyleSheet, Pressable, Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { fmtAge, fmtPct, fmtUsd } from "@/lib/trading/feed";
import { ageShort, xPct, type WatchBook, type WatchCard as Card, type WatchRecord } from "@/lib/trading/watch";
import { DoneRow, InfoToggle, T, TokenLogo } from "./parts";

const BOOK_COLOR: Record<WatchBook, string> = { meme: "#A78BFA", newToken: "#F472B6" };
const chartUrl = (mint: string) => `https://dexscreener.com/solana/${mint}`;
const tone = (pct: number | undefined) => (pct === undefined ? THEME.textMuted : pct >= 0 ? T.up : T.down);

function Pill({ text, color, dot }: { text: string; color: string; dot?: boolean }) {
  return (
    <View style={[s.pill, { borderColor: color + "66", backgroundColor: color + "1A" }]}>
      {dot ? <View style={[s.dot, { backgroundColor: color }]} /> : null}
      <Text style={[s.pillText, { color }]}>{text}</Text>
    </View>
  );
}

function WatchCardInner({ c, cardStyle }: { c: Card; cardStyle: object }) {
  const { t } = useTranslation();
  const color = BOOK_COLOR[c.book];
  const nowPct = xPct(c.nowX);
  const big = c.open ? nowPct : xPct(c.x24) ?? nowPct;
  const status = c.open
    ? { text: t("trading.watch.status.watching"), color: MONKE_BLUE, dot: true }
    : c.dead ? { text: t("trading.watch.status.died"), color: T.down }
    : c.lostTrack ? { text: t("trading.watch.status.lost"), color: THEME.textMuted }
    : { text: t("trading.watch.status.done"), color: THEME.textDim };
  const results = ([["24h", c.x24], ["48h", c.x48], ["7d", c.x7d]] as const).filter(([, x]) => x !== undefined);
  const flows = c.buys1h !== undefined && c.sells1h !== undefined;

  return (
    <View style={[s.card, cardStyle]}>
      <View style={[s.accent, { backgroundColor: c.open ? color : status.color }]} />
      <View style={s.head}>
        <TokenLogo mint={c.mint} symbol={c.symbol} ring={color} />
        <View style={s.title}>
          <Text style={s.symbol} numberOfLines={1}>${c.symbol}</Text>
          <View style={s.sub}>
            <View style={[s.chip, { backgroundColor: color + "1F" }]}>
              <Text style={[s.chipText, { color }]}>{t(`trading.book.${c.book}`)}</Text>
            </View>
            <Text style={s.meta}>{t("trading.watch.age", { age: ageShort(c.ageMin) })}</Text>
            {c.monkeScore !== undefined ? <Text style={s.meta}>🧠 {c.monkeScore}</Text> : null}
          </View>
        </View>
        <View style={{ alignItems: "flex-end", gap: 4 }}>
          <Text style={[s.big, { color: tone(big) }]}>{big === undefined ? "—" : fmtPct(big)}</Text>
          <Pill {...status} />
        </View>
      </View>

      <Text style={s.line} numberOfLines={2}>
        {c.open ? t("trading.watch.since", { ago: fmtAge(c.ts) }) : t("trading.watch.sinceDone", { ago: fmtAge(c.ts) })}
        {c.peakX !== undefined && c.peakX > 1.005 ? ` · ${t("trading.watch.peak", { pct: fmtPct(xPct(c.peakX), 0) })}` : ""}
        {!c.open && nowPct !== undefined ? ` · ${t("trading.watch.last", { pct: fmtPct(nowPct, 0) })}` : ""}
      </Text>

      <View style={s.numbers}>
        <Text style={s.meta}>{t("trading.card.mcap")} {fmtUsd(c.mcapUsd)} · {t("trading.card.liq")} {fmtUsd(c.liqUsd)}</Text>
        {flows ? (
          <Text style={[s.meta, { color: c.buys1h! >= c.sells1h! ? T.up : T.down }]}>{t("trading.watch.flow", { b: c.buys1h, s: c.sells1h })}</Text>
        ) : null}
      </View>

      {results.length ? (
        <View style={s.results}>
          {results.map(([k, x]) => (
            <View key={k} style={s.result}>
              <Text style={s.resultLabel}>{k}</Text>
              <Text style={[s.resultVal, { color: tone(xPct(x)) }]}>{fmtPct(xPct(x), 0)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <View style={s.foot}>
        <Text style={s.watchOnly}>{t("trading.watch.watchOnly")}</Text>
        <Pressable onPress={() => Linking.openURL(chartUrl(c.mint)).catch(() => {})} hitSlop={8} accessibilityRole="link">
          <Text style={s.link}>{t("trading.watch.chart")} ↗</Text>
        </Pressable>
      </View>
    </View>
  );
}

export const WatchCard = memo(WatchCardInner);

/** A finished watch as one line; a tap opens its card. */
function WatchDone({ c, cardStyle }: { c: Card; cardStyle: object }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (open) return <View style={{ paddingVertical: 6 }}><WatchCard c={c} cardStyle={cardStyle} /></View>;
  const word = c.dead ? t("trading.watch.status.died") : c.lostTrack ? t("trading.watch.status.lost") : t("trading.watch.status.done");
  return (
    <DoneRow mint={c.mint} symbol={c.symbol} pct={xPct(c.x24) ?? xPct(c.nowX)} right={word} onPress={() => setOpen(true)}
      sub={`${fmtAge(c.ts)}${c.peakX !== undefined && c.peakX > 1.005 ? ` · ${t("trading.watch.peak", { pct: fmtPct(xPct(c.peakX), 0) })}` : ""}`} />
  );
}

/** Header + cards for the MEME / New filter: what the gate is, the 30-day record, watching now, finished. */
export function WatchSection({ book, live, done, record, cardStyle }: { book: WatchBook; live: Card[]; done: Card[]; record: WatchRecord | null; cardStyle: object }) {
  const { t } = useTranslation();
  const med = record?.med24 ?? null;
  return (
    <View style={{ gap: 10 }}>
      <View style={[s.intro, cardStyle, book === "newToken" && s.introRisk]}>
        <Text style={s.introTitle}>{book === "meme" ? t("trading.watch.memeTitle") : t("trading.watch.newTitle")}</Text>
        {book === "meme"
          ? <InfoToggle label={t("trading.watch.how")}><Text style={s.introText}>{t("trading.watch.memeIntro")}</Text></InfoToggle>
          : <Text style={s.introText}>{t("trading.watch.newIntro")}</Text>}
        {record && record.n > 0 ? (
          <Text style={s.recordText}>
            {t("trading.watch.record", { days: record.days, n: record.n, ran2x: record.ran2x, died: record.died })}
            {med !== null ? ` · ${t("trading.watch.med24", { pct: fmtPct(xPct(med), 0) })}` : ""}
            {record.lostTrack > 0 ? ` · ${t("trading.watch.lostN", { n: record.lostTrack })}` : ""}
          </Text>
        ) : null}
      </View>
      <Text style={s.section}>{t("trading.watch.watchingNow", { n: live.length })}</Text>
      {live.length ? live.map((c) => <WatchCard key={c.id} c={c} cardStyle={cardStyle} />) : <Text style={s.empty}>{t("trading.watch.emptyLive")}</Text>}
      {done.length ? (
        <>
          <Text style={s.section}>{t("trading.watch.finished")}</Text>
          {done.map((c) => <WatchDone key={c.id} c={c} cardStyle={cardStyle} />)}
        </>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 18, borderWidth: 0.75, padding: 14, paddingLeft: 17, overflow: "hidden" },
  accent: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1, minWidth: 0 },
  symbol: { fontFamily: FONTS.display, fontSize: 19, color: "#FFD700" },
  sub: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 3 },
  chip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
  chipText: { fontFamily: FONTS.mono, fontSize: 10, letterSpacing: 0.8 },
  big: { fontFamily: FONTS.display, fontSize: 22, letterSpacing: -0.3 },
  pill: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pillText: { fontFamily: FONTS.bodySemi, fontSize: 11, letterSpacing: 0.3 },
  meta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  line: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, marginTop: 8, lineHeight: 16 },
  numbers: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 8 },
  results: { flexDirection: "row", gap: 8, marginTop: 10 },
  result: { flex: 1, paddingVertical: 6, borderRadius: 10, alignItems: "center", backgroundColor: "rgba(255,255,255,0.05)" },
  resultLabel: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted },
  resultVal: { fontFamily: FONTS.bodySemi, fontSize: 13, marginTop: 2 },
  foot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 },
  watchOnly: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textFaint, letterSpacing: 0.4 },
  link: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
  intro: { borderRadius: 16, borderWidth: 0.75, padding: 12, gap: 6 },
  introRisk: { borderColor: "#F59E0B66" },
  introTitle: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  introText: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  recordText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, lineHeight: 16 },
  section: { fontFamily: FONTS.bodySemi, fontSize: 12, color: THEME.textMuted, letterSpacing: 0.6, marginTop: 4 },
  empty: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, textAlign: "center", paddingVertical: 16 },
});
