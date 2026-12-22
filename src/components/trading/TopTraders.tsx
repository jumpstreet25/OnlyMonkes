import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";
import type { TradersFeed } from "@/lib/trading/feed";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(n) >= 1000 ? `${(Math.abs(n) / 1000).toFixed(1)}k` : Math.round(Math.abs(n))}`;

/** Paper tab: wallets that kept profiting on different coins (bot daily log). Watch only: no buy, no copy button, no full address. */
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
          <View key={c.id} style={s.row}>
            <Text style={s.id}>{c.label ? `${c.label} · ` : ""}{c.id}</Text>
            <Text style={s.stat}>{t("trading.paper.traders.stat", { green: c.green, coins: c.coins, pnl: usd(c.pnlUsd), days: c.days })}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const s = StyleSheet.create({
  box: { padding: 12, gap: 6 },
  title: { fontFamily: FONTS.body, fontSize: 14, fontWeight: "700", color: THEME.text },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, lineHeight: 17 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  id: { fontFamily: FONTS.mono, fontSize: 12, color: "#A78BFA" },
  stat: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textDim, flexShrink: 1, textAlign: "right" },
});
