/**
 * Paper tab (2026-12-29, owner: "looks crowded with the text at the top"): filter, one line of numbers for what's
 * filtered, then the trades. The explanation and the top-trader study are a tap away.
 */
import React, { useMemo, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { combineRecords, fmtPct, walletFor, type CopySet, type Feed, type PaperCard as Paper } from "@/lib/trading/feed";
import { FilterChips, InfoToggle, SectionLabel, StatRow, T } from "./parts";
import { PaperCard } from "./PaperCard";
import { TopTraders } from "./TopTraders";

type PaperFilter = "all" | "shadow" | CopySet;

export function PaperTab({ feed, cardStyle, refreshing, onRefresh, onBuy, onChart }: {
  feed: Feed | null; cardStyle: object; refreshing: boolean; onRefresh: () => void;
  onBuy: (p: Paper, sol: number) => void; onChart: (symbol: string, mint: string) => void;
}) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<PaperFilter>("all");
  const all = useMemo(() => feed?.paper ?? [], [feed]);
  const inFilter = (kind: "shadow" | "copy", set?: CopySet) => filter === "all" || (filter === "shadow" ? kind === "shadow" : kind === "copy" && (set ?? "A") === filter);
  const list = all.filter((p) => inFilter(p.kind, p.set)).sort((a, b) => Number(b.open) - Number(a.open) || b.ts - a.ts);
  const open = list.filter((p) => p.open).length;
  const sum = combineRecords((feed?.paperRecord ?? []).filter((r) => inFilter(r.kind, r.set)));
  const sets = (["A", "B", "C", "D"] as const).filter((x) => all.some((p) => p.kind === "copy" && (p.set ?? "A") === x));
  const openN = (f: (p: Paper) => boolean) => all.filter((p) => p.open && f(p)).length;
  return (
    <FlatList
      removeClippedSubviews={false}
      data={list}
      keyExtractor={(p) => p.id}
      contentContainerStyle={s.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MONKE_BLUE} />}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 10 }}>
          <FilterChips<PaperFilter>
            value={filter}
            onChange={setFilter}
            items={[
              { key: "all", label: t("trading.filter.all"), n: openN(() => true) },
              { key: "shadow", label: t("trading.paper.shadow"), n: openN((p) => p.kind === "shadow") },
              ...sets.map((x) => ({ key: x as PaperFilter, label: t("trading.paper.copySet", { set: x }), n: openN((p) => p.kind === "copy" && (p.set ?? "A") === x) })),
            ]}
          />
          <StatRow style={cardStyle} items={[
            { big: String(open), small: t("trading.paper.openN") },
            { big: String(sum.closed), small: t("trading.paper.closed7") },
            { big: sum.winRate === null ? "—" : `${Math.round(sum.winRate * 100)}%`, small: t("trading.paper.won") },
            { big: fmtPct(sum.avgPct), small: t("trading.record.avg"), color: sum.avgPct === null ? undefined : sum.avgPct >= 0 ? T.up : T.down },
          ]} />
          <InfoToggle label={t("trading.paper.how")}><Text style={s.note}>{t("trading.paper.intro")}</Text></InfoToggle>
          {filter === "all" && feed?.traders ? <InfoToggle label={t("trading.paper.traders.title")}><TopTraders traders={feed.traders} cardStyle={cardStyle} /></InfoToggle> : null}
          {open ? <SectionLabel text={t("trading.liveNow", { n: open })} /> : null}
        </View>
      }
      ListEmptyComponent={<Text style={s.empty}>{t("trading.paper.empty")}</Text>}
      renderItem={({ item, index }) => (
        <View>
          {!item.open && index === open ? <SectionLabel text={t("trading.finished")} /> : null}
          <PaperCard p={item} cardStyle={cardStyle} wallet={walletFor(feed?.wallets, item)} onBuy={onBuy} onChart={onChart} />
        </View>
      )}
      ItemSeparatorComponent={({ leadingItem }) => <View style={{ height: leadingItem?.open ? 10 : 0 }} />}
    />
  );
}

const s = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, paddingBottom: 48 },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  empty: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", paddingVertical: 40, lineHeight: 20 },
});
