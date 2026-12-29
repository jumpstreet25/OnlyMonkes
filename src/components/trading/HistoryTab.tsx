/** The user's own closed trades: totals, then one line each; a tap opens that coin's chart. */
import React, { useMemo } from "react";
import { FlatList, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";
import { useTradesStore } from "@/store/tradesStore";
import { fmtAge, fmtMins, fmtPct, fmtSolSigned } from "@/lib/trading/feed";
import { DoneRow, StatRow, T } from "./parts";

export function HistoryTab({ cardStyle, onChart }: { cardStyle: object; onChart: (symbol: string, mint: string) => void }) {
  const { t } = useTranslation();
  const closed = useTradesStore((st) => st.closedTrades);
  const sum = useMemo(() => {
    const sol = closed.filter((c) => (c.baseSymbol ?? "SOL") === "SOL");
    return {
      n: closed.length, wr: closed.length ? closed.filter((c) => c.pnlPct > 0).length / closed.length : null,
      pnl: sol.reduce((a, c) => a + c.pnlSol, 0), best: closed.length ? Math.max(...closed.map((c) => c.pnlPct)) : null,
    };
  }, [closed]);
  return (
    <FlatList
      removeClippedSubviews={false}
      data={closed.slice(0, 100)}
      keyExtractor={(c) => c.id}
      contentContainerStyle={s.list}
      ListHeaderComponent={sum.n ? (
        <StatRow style={{ ...cardStyle, marginBottom: 6 }} items={[
          { big: String(sum.n), small: t("trading.history.trades") },
          { big: sum.wr === null ? "—" : `${Math.round(sum.wr * 100)}%`, small: t("trading.history.winRate") },
          { big: fmtSolSigned(sum.pnl, 3), small: t("trading.history.pnlSol"), color: sum.pnl >= 0 ? T.up : T.down },
          { big: fmtPct(sum.best, 0), small: t("trading.record.best") },
        ]} />
      ) : undefined}
      ListEmptyComponent={<View><Text style={s.empty}>{t("trading.empty.history")}</Text></View>}
      renderItem={({ item: c }) => (
        <DoneRow
          mint={c.mint} symbol={c.token} pct={c.pnlPct} right={`${fmtSolSigned(c.pnlSol, 3)} ${c.baseSymbol ?? "SOL"}`} onPress={() => onChart(c.token, c.mint)}
          sub={[fmtAge(c.closedAt), c.durationMs > 0 ? t("trading.history.held", { time: fmtMins(c.durationMs / 60_000) }) : "", c.reason ?? (c.source === "manual" ? t("trading.history.manual") : "AutonoMonke")].filter(Boolean).join(" · ")}
        />
      )}
    />
  );
}

const s = StyleSheet.create({
  list: { padding: 16, paddingTop: 12, paddingBottom: 48 },
  empty: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, textAlign: "center", paddingVertical: 40, lineHeight: 20 },
});
