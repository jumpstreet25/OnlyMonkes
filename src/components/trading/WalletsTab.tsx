/**
 * Signals → Wallets (2026-12-29, owner: "a tab in Signals with buy buttons, combined with wallet #31 so I can see and
 * show the wallet # and its PnL / win rate so far"). Tiles for the tracked wallets, the picked one's record, and its live
 * buys with the bot's buy buttons. The record is the WALLET's; what our own late copy of it made is shown next to it,
 * and so are the coins it hasn't sold, because those two decide whether following it is worth anything.
 */
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { fmtAge, fmtMins, fmtPct, fmtSolSigned, plainLabel, SMALL_SAMPLE, walletFor, walletTrades, type Feed, type PaperCard as Paper, type WalletStat } from "@/lib/trading/feed";
import { InfoToggle, LineChart, SectionLabel, StatRow, T } from "./parts";
import { PaperCard } from "./PaperCard";

const wr = (w: { winRate: number | null }) => (w.winRate === null ? "—" : `${Math.round(w.winRate * 100)}%`);
const tone = (v: number) => (v >= 0 ? T.up : T.down);

function Tile({ w, on, live, onPress }: { w: WalletStat; on: boolean; live: number; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={onPress} style={[s.tile, on && s.tileOn]} accessibilityRole="button" accessibilityState={{ selected: on }}>
      <View style={s.tileTop}>
        <Text style={[s.tileName, w.featured && { color: T.gold }]}>{w.featured ? "⭐ " : ""}{w.label}</Text>
        {live ? <Text style={s.tileLive}>● {live}</Text> : null}
      </View>
      <Text style={[s.tilePnl, { color: tone(w.pnlSol) }]}>{fmtSolSigned(w.pnlSol)} SOL</Text>
      <Text style={s.tileSub}>{w.closed ? t("trading.wallets.wins", { wr: Math.round((w.winRate ?? 0) * 100) }) : t("trading.wallets.noSells")}</Text>
      {w.unsoldCoins ? <Text style={[s.tileSub, { color: "#F5C542" }]}>{t("trading.wallets.tileUnsold", { n: w.unsoldCoins })}</Text> : null}
    </Pressable>
  );
}

function Detail({ w, cardStyle }: { w: WalletStat; cardStyle: object }) {
  const { t } = useTranslation();
  return (
    <View style={[s.detail, cardStyle]}>
      <View style={s.detailHead}>
        <Text style={s.detailName}>{t("trading.wallets.wallet", { label: w.label })}</Text>
        <Text style={s.meta}>{t("trading.wallets.since", { ago: fmtAge(w.sinceTs) })}</Text>
      </View>
      <StatRow style={s.bare} items={[
        { big: wr(w), small: t("trading.wallets.winRate"), color: w.winRate !== null && w.winRate >= 0.5 ? T.up : undefined },
        { big: fmtSolSigned(w.pnlSol), small: t("trading.wallets.pnl"), color: tone(w.pnlSol) },
        { big: String(w.closed), small: t("trading.wallets.sold") },
        { big: fmtMins(w.medHoldMin), small: t("trading.wallets.hold") },
      ]} />
      {w.curve ? <LineChart values={w.curve} base={0} color={tone(w.pnlSol)} height={44} /> : null}
      {w.unsoldCoins ? <Text style={s.warn}>{t("trading.wallets.unsold", { count: w.unsoldCoins, sol: w.unsoldCostSol.toFixed(2) })}</Text> : null}
      <Text style={s.line}>
        {w.copy ? (
          <>{t("trading.wallets.copy", { n: w.copy.closed, wr: wr(w.copy) })} <Text style={{ color: tone(w.copy.avgPct ?? 0) }}>{fmtPct(w.copy.avgPct)}</Text></>
        ) : t("trading.wallets.copyNone")}
      </Text>
      {w.closed < SMALL_SAMPLE ? <Text style={s.meta}>{t("trading.wallets.small", { n: w.closed })}</Text> : null}
    </View>
  );
}

export function WalletsTab({ feed, cardStyle, refreshing, onRefresh, onBuy, onChart }: {
  feed: Feed | null; cardStyle: object; refreshing: boolean; onRefresh: () => void;
  onBuy: (p: Paper, sol: number) => void; onChart: (symbol: string, mint: string) => void;
}) {
  const { t } = useTranslation();
  const wallets = feed?.wallets ?? [];
  const [pick, setPick] = useState<string | null>(null);
  const picked = pick ? wallets.find((w) => plainLabel(w.label) === pick) : undefined;
  const label = picked ? pick : null;
  const list = useMemo(() => walletTrades(feed?.paper, label), [feed, label]);
  const live = list.filter((p) => p.open).length;
  const liveOf = (w: WalletStat) => (feed?.paper ?? []).filter((p) => p.kind === "copy" && p.open && (p.walletLabels ?? []).some((l) => plainLabel(l) === plainLabel(w.label))).length;
  // With no pick, the featured wallet's record is the one on show; the list holds everyone's buys.
  const shown = picked ?? wallets.find((w) => w.featured);

  return (
    <FlatList
      removeClippedSubviews={false}
      data={list}
      keyExtractor={(p) => p.id}
      contentContainerStyle={s.list}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={MONKE_BLUE} />}
      ListHeaderComponent={
        <View style={{ gap: 10, marginBottom: 10 }}>
          {wallets.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tiles} contentContainerStyle={s.tilesIn}>
              <Pressable onPress={() => setPick(null)} style={[s.tile, s.tileAll, !label && s.tileOn]} accessibilityRole="button" accessibilityState={{ selected: !label }}>
                <Text style={s.tileName}>{t("trading.filter.all")}</Text>
                <Text style={s.tileSub}>{t("trading.wallets.count", { count: wallets.length })}</Text>
              </Pressable>
              {wallets.map((w) => <Tile key={w.label} w={w} on={label === plainLabel(w.label)} live={liveOf(w)} onPress={() => setPick(label === plainLabel(w.label) ? null : plainLabel(w.label))} />)}
            </ScrollView>
          ) : null}
          {shown ? <Detail w={shown} cardStyle={cardStyle} /> : null}
          <InfoToggle label={t("trading.wallets.how")}><Text style={s.line}>{t("trading.wallets.intro")}</Text></InfoToggle>
          <SectionLabel text={live ? t("trading.wallets.live", { n: live }) : t("trading.wallets.liveNone")} right={label ? <Text style={s.for}>{picked!.label}</Text> : undefined} />
          {!live ? <Text style={s.line}>{t(label ? "trading.wallets.emptyOne" : "trading.wallets.empty", { label: picked?.label })}</Text> : null}
        </View>
      }
      renderItem={({ item, index }) => (
        <View>
          {!item.open && index === live ? <SectionLabel text={t("trading.finished")} /> : null}
          <PaperCard p={item} cardStyle={cardStyle} wallet={walletFor(wallets, item)} onBuy={onBuy} onChart={onChart} />
        </View>
      )}
      ItemSeparatorComponent={({ leadingItem }) => <View style={{ height: leadingItem?.open ? 10 : 0 }} />}
    />
  );
}

const s = StyleSheet.create({
  list: { padding: 16, paddingBottom: 48 },
  tiles: { flexGrow: 0, marginHorizontal: -16 },
  tilesIn: { gap: 8, paddingHorizontal: 16 },
  tile: { width: 112, padding: 10, borderRadius: 14, gap: 2, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  tileAll: { width: 84, justifyContent: "center" },
  tileOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1A" },
  tileTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tileName: { fontFamily: FONTS.display, fontSize: 15, color: THEME.text },
  tileLive: { fontFamily: FONTS.mono, fontSize: 10, color: T.up },
  tilePnl: { fontFamily: FONTS.bodySemi, fontSize: 13 },
  tileSub: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted },
  detail: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 8 },
  detailHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailName: { fontFamily: FONTS.display, fontSize: 17, color: THEME.text },
  bare: { paddingHorizontal: 0, paddingVertical: 0, borderWidth: 0 },
  warn: { fontFamily: FONTS.body, fontSize: 12, color: "#F5C542", lineHeight: 17 },
  line: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  meta: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted },
  for: { fontFamily: FONTS.bodySemi, fontSize: 12, color: MONKE_BLUE },
});
