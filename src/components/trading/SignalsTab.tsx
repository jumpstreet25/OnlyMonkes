/**
 * Signals tab: chips that stay put, live cards first, finished ones as single lines (tap to open). "Wallets" is the
 * tracked wallets' tab, MEME / NEW add the bot's watch cards (no buy).
 */
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { fmtAge, fmtPct, filterSignals, isOpen, sortSignals, type Feed, type PaperCard as Paper, type Signal, type SignalFilter } from "@/lib/trading/feed";
import { isWatchBook, watchFor } from "@/lib/trading/watch";
import { BookChip, DoneRow, FilterChips, SectionLabel } from "./parts";
import { SignalCard } from "./SignalCard";
import { WalletsTab } from "./WalletsTab";
import { WatchSection } from "./WatchCard";

type CardProps = Omit<React.ComponentProps<typeof SignalCard>, "s" | "cardStyle">;

function QuietCard({ feed, cardStyle }: { feed: Feed | null; cardStyle: object }) {
  const { t } = useTranslation();
  const st = feed?.status;
  const mood = st?.mood;
  const moodKey = mood === undefined ? null : mood < 25 ? "extremeFear" : mood < 45 ? "fear" : mood <= 55 ? "neutral" : mood <= 75 ? "greed" : "extremeGreed";
  return (
    <View style={[s.quiet, cardStyle]}>
      <Text style={s.quietTitle}>🌙 {t("trading.quiet.title")}</Text>
      <Text style={s.quietText}>{t("trading.quiet.short")}</Text>
      <View style={s.quietFacts}>
        {st?.lastSignalTs ? <Text style={s.quietFact}>{t("trading.quiet.last", { ago: fmtAge(st.lastSignalTs) })}</Text> : null}
        {st?.watching !== undefined ? <Text style={s.quietFact}>{t("trading.quiet.watching", { count: st.watching })}</Text> : null}
        {moodKey ? <Text style={s.quietFact}>{t("trading.quiet.mood", { n: mood, label: t(`trading.quiet.moods.${moodKey}`) })}</Text> : null}
      </View>
    </View>
  );
}

function Row({ item, card, cardStyle }: { item: Signal; card: CardProps; cardStyle: object }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (isOpen(item) || open) return <View style={!isOpen(item) && { paddingVertical: 6 }}><SignalCard s={item} cardStyle={cardStyle} {...card} /></View>;
  const word = item.status === "t2" ? "T2 ✓" : item.status === "t1" ? "T1 ✓" : t(`trading.status.${item.status}`);
  return (
    <DoneRow
      mint={item.mint} symbol={item.symbol} pct={item.resultPct} right={word} onPress={() => setOpen(true)} tag={<BookChip s={item} />}
      sub={`🧠 ${item.score} · ${fmtAge(item.ts)}${item.peakPct !== undefined ? ` · ${t("trading.card.peak", { pct: fmtPct(item.peakPct, 0) })}` : ""}`}
    />
  );
}

export function SignalsTab({ feed, filter, onFilter, sizes, sizeIdx, onSize, card, cardStyle, refreshing, onRefresh, onPaperBuy, onChart }: {
  feed: Feed | null; filter: SignalFilter; onFilter: (f: SignalFilter) => void;
  sizes: readonly number[]; sizeIdx: number; onSize: (i: 0 | 1 | 2) => void;
  card: CardProps; cardStyle: object; refreshing: boolean; onRefresh: () => void;
  onPaperBuy: (p: Paper, sol: number) => void; onChart: (symbol: string, mint: string) => void;
}) {
  const { t } = useTranslation();
  const all = useMemo(() => feed?.signals ?? [], [feed]);
  const signals = useMemo(() => sortSignals(filterSignals(all, filter)), [all, filter]);
  const live = signals.filter(isOpen).length;
  const book = isWatchBook(filter) ? filter : null;
  const watch = useMemo(() => (book ? watchFor(feed?.watch, book) : null), [feed, book]);
  const n = (f: SignalFilter) => filterSignals(all, f).filter(isOpen).length;
  const buyable = signals.some((x) => isOpen(x) && x.kind !== "bounce");

  return (
    <View style={{ flex: 1 }}>
      <View style={s.chips}>
        <FilterChips
          value={filter}
          onChange={onFilter}
          items={[
            { key: "all", label: t("trading.filter.all") },
            { key: "open", label: t("trading.filter.open"), n: n("open") },
            { key: "wallets", label: `👛 ${t("trading.filter.wallets")}`, n: (feed?.paper ?? []).filter((p) => p.kind === "copy" && p.open).length },
            { key: "established", label: t("trading.book.established"), n: n("established") },
            { key: "meme", label: t("trading.book.meme"), n: n("meme") },
            { key: "newToken", label: t("trading.book.newToken"), n: n("newToken") },
            { key: "bounce", label: t("trading.book.bounce"), n: n("bounce") },
          ]}
        />
      </View>
      {filter === "wallets" ? (
        <WalletsTab feed={feed} cardStyle={cardStyle} refreshing={refreshing} onRefresh={onRefresh} onBuy={onPaperBuy} onChart={onChart} />
      ) : (
        <FlatList
          // ONLYMONKES-1S: Android's default subview clipping crashed an overscroll while cards updated live.
          removeClippedSubviews={false}
          data={signals}
          keyExtractor={(x) => x.id}
          contentContainerStyle={s.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MONKE_BLUE} />}
          ListHeaderComponent={
            <View style={{ gap: 10, marginBottom: 10 }}>
              {!live && !book ? <QuietCard feed={feed} cardStyle={cardStyle} /> : null}
              {live ? <SectionLabel text={t("trading.liveNow", { n: live })} /> : null}
              {buyable ? (
                <View style={s.sizeRow}>
                  <Text style={s.sizeLabel}>{t("trading.quickBuy")}</Text>
                  {sizes.map((v, i) => (
                    <Pressable key={i} onPress={() => onSize(i as 0 | 1 | 2)} style={[s.size, i === sizeIdx && s.sizeOn]} accessibilityRole="button" accessibilityState={{ selected: i === sizeIdx }}>
                      <Text style={[s.sizeText, i === sizeIdx && { color: MONKE_BLUE }]}>{v}</Text>
                    </Pressable>
                  ))}
                  <Text style={s.sizeLabel}>SOL</Text>
                </View>
              ) : null}
            </View>
          }
          ListEmptyComponent={watch || filter === "open" ? undefined : <Text style={s.empty}>{t("trading.empty.signals")}</Text>}
          ListFooterComponent={watch && book ? (
            <View style={{ marginTop: signals.length ? 10 : 0 }}>
              <WatchSection book={book} live={watch.live} done={watch.done} record={watch.record} cardStyle={cardStyle} />
            </View>
          ) : undefined}
          renderItem={({ item, index }) => (
            <View>
              {!isOpen(item) && index === live ? <SectionLabel text={t("trading.finished")} /> : null}
              <Row item={item} card={card} cardStyle={cardStyle} />
            </View>
          )}
          ItemSeparatorComponent={({ leadingItem }) => <View style={{ height: leadingItem && isOpen(leadingItem) ? 10 : 0 }} />}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  chips: { paddingHorizontal: 16, paddingTop: 10 },
  list: { padding: 16, paddingTop: 12, paddingBottom: 48 },
  quiet: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 6 },
  quietTitle: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  quietText: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, lineHeight: 17 },
  quietFacts: { flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2, marginTop: 2 },
  quietFact: { fontFamily: FONTS.mono, fontSize: 11, color: MONKE_BLUE },
  sizeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  sizeLabel: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.6 },
  size: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "transparent" },
  sizeOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1F" },
  sizeText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.textMuted },
  empty: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", paddingVertical: 40, lineHeight: 20 },
});
