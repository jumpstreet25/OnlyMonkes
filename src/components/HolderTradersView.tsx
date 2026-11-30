/**
 * On-chain tab of the Leaderboard (2026-11-30, owner): every Saga Monke holder who trades often,
 * ranked by realized P&L over the last 30 days, worked out by the bot from the chain
 * (Monke_Eliza lib/walletPnl) and served by worker-actions/src/traders.ts. Shown only as
 * "Trader #n" — no wallet, name or monke. Read-only.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { FONTS, THEME } from "@/lib/constants";
import { useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { cleanTraders, fmtHold, type HolderTrader } from "@/lib/holderTraders";

const BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";
const MEDALS = ["🥇", "🥈", "🥉"];

const sol = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(2)} SOL`;

export function HolderTradersView() {
  const cardStyle = useWorldGlassCardStyle();
  const [rows, setRows] = useState<HolderTrader[]>([]);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}/api/traders`);
      const d = res.ok ? await res.json() : null;
      setRows(cleanTraders(d?.traders));
      if (typeof d?.days === "number") setDays(d.days);
    } catch { /* keep what we have */ }
    setLoading(false);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={THEME.textMuted} />}
    >
      <Text style={styles.header}>HOLDER TRADERS</Text>
      <Text style={styles.subheader}>Saga Monke holders who trade often · profit actually taken, last {days} days · read from the chain, shown by number only</Text>
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : rows.length === 0 ? <Text style={styles.empty}>Reading holders' trades. The board fills in over the next day.</Text>
        : rows.map((r, i) => (
          <View key={r.n} style={[styles.row, cardStyle]}>
            <Text style={styles.rank}>{i < 3 ? MEDALS[i] : `${i + 1}.`}</Text>
            <View style={styles.mid}>
              <Text style={styles.name}>Trader #{r.n}{r.bot ? " 🤖" : ""}</Text>
              <Text style={styles.meta}>{r.closed} closed · {Math.round(r.winRate * 100)}% wins · hold {fmtHold(r.medianHoldS)}</Text>
            </View>
            <Text style={[styles.pnl, { color: r.realizedSol >= 0 ? "#44DDBB" : "#FF6B6B" }]}>{sol(r.realizedSol)}</Text>
          </View>
        ))}
      {rows.some((r) => r.bot) ? <Text style={styles.note}>🤖 trades like a bot (very fast or very many coins)</Text> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingBottom: 16 },
  header: { fontFamily: FONTS.mono, fontSize: 12, color: "#FFD54F", fontWeight: "700", letterSpacing: 2, textAlign: "center", marginBottom: 4 },
  subheader: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, textAlign: "center", marginBottom: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, marginBottom: 6, overflow: "hidden" },
  rank: { fontFamily: FONTS.display, fontSize: 16, width: 28, color: THEME.text, textAlign: "center" },
  mid: { flex: 1 },
  name: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  meta: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, marginTop: 2 },
  pnl: { fontFamily: FONTS.mono, fontSize: 13, fontWeight: "700" },
  empty: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, textAlign: "center", paddingVertical: 10 },
  note: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, textAlign: "center", marginTop: 8 },
});
