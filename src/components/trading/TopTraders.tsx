import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";
import type { TradersFeed } from "@/lib/trading/feed";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n) >= 1000 ? `${(Math.abs(n) / 1000).toFixed(1)}k` : Math.round(Math.abs(n))}`;
const pct = (n: number) => `${n >= 0 ? "+" : ""}${n.toFixed(1)}%`;

/** Paper tab: anonymous traders that kept winning (bot daily log) with our paper copy of them. Watch only: no buy, no copy button, no address. */
export function TopTraders({ traders, cardStyle }: { traders: TradersFeed; cardStyle: object }) {
  const { t } = useTranslation();
  const { cards, status } = traders;
  return (
    <View style={[s.box, cardStyle]}>
      <Text style={s.title}>{t("trading.paper.traders.title")}</Text>
      <Text style={s.note}>{t("trading.paper.traders.intro")}</Text>
      {cards.length === 0 ? (
        <Text style={s.note}>{t("trading.paper.traders.collecting", { days: status.days, wallets: status.wallets })}</Text>
      ) : (
        cards.map((c) => (
          <View key={c.name} style={s.row}>
            <Text style={s.name}>{c.name}</Text>
            <Text style={s.stat}>{t("trading.paper.traders.chain", { wr: c.wr, pnl: usd(c.pnlUsd), trades: c.trades, coins: c.coins })}</Text>
            <Text style={s.paper}>
              {c.paper && c.paper.wins + c.paper.losses > 0
                ? t("trading.paper.traders.paper", { w: c.paper.wins, l: c.paper.losses, avg: c.paper.avgPct === null ? "—" : pct(c.paper.avgPct), open: c.paper.open })
                : t("trading.paper.traders.paperNone", { open: c.paper?.open ?? 0 })}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: { padding: 12, gap: 8 },
  title: { fontFamily: FONTS.body, fontSize: 14, fontWeight: "700", color: THEME.text },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  row: { gap: 2 },
  name: { fontFamily: FONTS.body, fontSize: 13, fontWeight: "700", color: "#A78BFA" },
  stat: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textDim },
  paper: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.text },
});
