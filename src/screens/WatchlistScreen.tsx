/**
 * WatchlistScreen — Personal token watchlist.
 *
 * Shows the user's watched tokens with live prices and sparklines.
 * Tokens are managed via bot DM commands (/watch, /unwatch).
 * Tap a token row to open ChartModal with full candlestick view.
 */
import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { THEME, FONTS } from "@/lib/constants";
import { fetchWithTimeout } from "@/lib/fetchWithTimeout";
import { pickSolPair, solMarkFromPair, usdToSolScale, formatSolPx, type DexScreenerPair } from "@/lib/solQuote";
import { ChartModal } from "@/components/ChartModal";
import { MiniChart } from "@/components/MiniChart";
import { showGlassAlert } from "@/lib/glassAlert";
import { useTranslation } from "react-i18next";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";

// ─── Types ──────────────────────────────────────────────────────────────────

interface WatchlistToken {
  symbol: string;
  address: string;
  price?: number;
  change24h?: number;
  sparkline?: number[];
}

// ─── Price fetching ─────────────────────────────────────────────────────────

async function fetchPrices(tokens: WatchlistToken[]): Promise<WatchlistToken[]> {
  if (!tokens.length) return tokens;
  const ids = tokens.map(t => t.address).join(",");
  try {
    const res = await fetchWithTimeout(
      `https://api.dexscreener.com/tokens/v1/solana/${ids}`,
      { timeoutMs: 8000 },
    );
    if (!res.ok) return tokens;
    const pairs = (await res.json()) as Array<{
      baseToken?: { address?: string };
      quoteToken?: { symbol?: string };
      priceNative?: string;
      liquidity?: { usd?: number };
    }>;
    if (!Array.isArray(pairs)) return tokens;
    const byMint = new Map<string, typeof pairs>();
    for (const p of pairs) {
      const mint = p.baseToken?.address;
      if (!mint) continue;
      const list = byMint.get(mint) ?? [];
      list.push(p);
      byMint.set(mint, list);
    }
    return tokens.map(t => {
      const best = pickSolPair(byMint.get(t.address) ?? []);
      const px = solMarkFromPair(best);
      return { ...t, price: px > 0 ? px : undefined };
    });
  } catch {
    return tokens;
  }
}

async function fetchSparkline(address: string): Promise<number[]> {
  try {
    // DexScreener search → pool → DexPaprika 24h OHLCV
    const searchRes = await fetchWithTimeout(
      `https://api.dexscreener.com/latest/dex/tokens/${address}`,
      { timeoutMs: 6000 },
    );
    if (!searchRes.ok) return [];
    const searchData = (await searchRes.json()) as { pairs?: DexScreenerPair[] };
    const pair = pickSolPair((searchData?.pairs ?? []).filter((p) => p.chainId === 'solana'));
    if (!pair?.pairAddress) return [];
    const scale = usdToSolScale(pair);

    const start = Math.floor((Date.now() - 24 * 3600000) / 1000);
    const dpRes = await fetchWithTimeout(
      `https://api.dexpaprika.com/networks/solana/pools/${pair.pairAddress}/ohlcv?start=${start}&limit=24&interval=1h`,
      { timeoutMs: 6000 },
    );
    if (!dpRes.ok) return [];
    const dpData = await dpRes.json();
    if (!Array.isArray(dpData)) return [];
    return dpData.map((c: any) => parseFloat(c.close) * scale).filter(n => !isNaN(n) && n > 0);
  } catch {
    return [];
  }
}

// ─── Component ──────────────────────────────────────────────────────────────

// The real watchlist lives per-user in the bot's local storage (added via
// DM `/watch $TOKEN`) — there's no live read API for it yet (would need a
// new authenticated bot/worker endpoint, out of scope for this fix). This
// screen used to seed itself with hardcoded SOL/BONK/WIF "demo" entries
// that were never actually the user's real list — confirmed misleading
// 2026-08-27 when a user's real `/unwatch $WIF` correctly reported "not on
// your watchlist" while this screen kept showing WIF regardless. Starting
// empty is honest; the hint text below already points at the real DM flow.
export default function WatchlistScreen() {
  const { t } = useTranslation();
  const [tokens, setTokens] = useState<WatchlistToken[]>([]);
  const [loading, setLoading] = useState(false);
  const [addText, setAddText] = useState("");
  const [chartSymbol, setChartSymbol] = useState("");
  const [chartMint, setChartMint] = useState<string | undefined>();
  const cardStyle = useWorldGlassCardStyle();

  // Fetch prices on mount — no-op while the list is empty (nothing real to
  // sync until there's a live watchlist-read API; see the doc comment above).
  useEffect(() => {
    if (!tokens.length) return;
    (async () => {
      setLoading(true);
      const withPrices = await fetchPrices(tokens);
      // Fetch sparklines in parallel
      const withSparklines = await Promise.all(
        withPrices.map(async t => ({
          ...t,
          sparkline: await fetchSparkline(t.address),
        })),
      );
      setTokens(withSparklines);
      setLoading(false);
    })();
  }, []);

  const handleAdd = useCallback(() => {
    const sym = addText.replace(/^\$/, "").trim().toUpperCase();
    if (!sym) return;
    if (tokens.some(tk => tk.symbol === sym)) {
      showGlassAlert(t("watchlist.alreadyWatching"), t("watchlist.alreadyWatchingBody", { sym }));
      setAddText("");
      return;
    }
    // TODO: In production, send /watch $SYM via DM to bot and parse response
    // For now, just add locally with placeholder address
    showGlassAlert(t("watchlist.dmTheBot"), t("watchlist.dmTheBotAddBody", { sym }));
    setAddText("");
  }, [addText, tokens, t]);

  const handleRemove = useCallback((symbol: string) => {
    showGlassAlert(
      t("watchlist.removeTitle", { symbol }),
      t("watchlist.removeBody", { symbol }),
      [{ text: t("watchlist.ok") }],
    );
  }, [t]);

  const formatPrice = (price?: number) => formatSolPx(price ?? 0);

  const renderToken = useCallback(({ item }: { item: WatchlistToken }) => {
    const hasSparkline = item.sparkline && item.sparkline.length > 2;
    const isUp = hasSparkline ? item.sparkline![item.sparkline!.length - 1] > item.sparkline![0] : undefined;

    return (
      <Pressable style={[styles.tokenRow, cardStyle]} onPress={() => { setChartSymbol(item.symbol); setChartMint(item.address); }}>
        <View style={styles.tokenInfo}>
          <Text style={styles.tokenSymbol}>${item.symbol}</Text>
          <Text style={styles.tokenPrice}>{formatPrice(item.price)}</Text>
        </View>
        <View style={styles.sparklineWrap}>
          {hasSparkline ? (
            <MiniChart
              data={item.sparkline!}
              color={isUp ? "#22c55e" : "#ef4444"}
              height={36}
            />
          ) : (
            <Text style={styles.noData}>—</Text>
          )}
        </View>
        <Pressable
          style={styles.removeBtn}
          onPress={() => handleRemove(item.symbol)}
          hitSlop={8}
        >
          <Text style={styles.removeBtnText}>✕</Text>
        </Pressable>
      </Pressable>
    );
  }, [handleRemove, cardStyle]);

  return (
    <WorldScreenShell
      title={t("watchlist.title")}
      onBack={() => router.back()}
      headerRight={<Text style={styles.count}>{t("watchlist.tokenCount", { count: tokens.length })}</Text>}
    >
      {/* Add token input */}
      <View style={styles.addRow}>
        <TextInput
          style={[styles.addInput, cardStyle]}
          value={addText}
          onChangeText={setAddText}
          placeholder={t("watchlist.addPlaceholder")}
          placeholderTextColor={THEME.textDim}
          autoCapitalize="characters"
          returnKeyType="done"
          onSubmitEditing={handleAdd}
        />
        <Pressable style={styles.addBtn} onPress={handleAdd}>
          <Text style={styles.addBtnText}>+</Text>
        </Pressable>
      </View>

      <Text style={styles.hint}>
        {t("watchlist.manageHint")}
      </Text>

      {/* Token list */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={THEME.accent} />
          <Text style={styles.loadingText}>{t("watchlist.fetchingPrices")}</Text>
        </View>
      ) : (
        <FlashList
          data={tokens}
          renderItem={renderToken}
          keyExtractor={item => item.symbol}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {t("watchlist.emptyLine1")}{"\n"}
              {t("watchlist.emptyLine2")}
            </Text>
          }
        />
      )}

      {/* Chart modal */}
      <ChartModal
        visible={!!chartSymbol}
        symbol={chartSymbol}
        mint={chartMint}
        onClose={() => setChartSymbol("")}
      />
    </WorldScreenShell>
  );
}

const styles = StyleSheet.create({
  count: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  addRow: {
    flexDirection: "row", alignItems: "center",
    paddingHorizontal: 14, paddingVertical: 10, gap: 8,
  },
  addInput: {
    flex: 1, height: 40, borderRadius: 10,
    paddingHorizontal: 12,
    fontFamily: FONTS.mono, fontSize: 14, color: THEME.text,
    borderWidth: 1,
  },
  addBtn: {
    width: 40, height: 40, borderRadius: 10,
    backgroundColor: THEME.accent, alignItems: "center", justifyContent: "center",
  },
  addBtnText: { fontSize: 22, color: "#fff", fontWeight: "700" },
  hint: {
    fontFamily: FONTS.mono, fontSize: 10, color: THEME.textDim,
    paddingHorizontal: 14, paddingBottom: 8,
  },
  list: { paddingHorizontal: 8 },
  tokenRow: {
    flexDirection: "row", alignItems: "center",
    marginVertical: 3,
    marginHorizontal: 6, borderRadius: 12, padding: 12,
    borderWidth: 1,
  },
  tokenInfo: { width: 90 },
  tokenSymbol: {
    fontFamily: FONTS.mono, fontSize: 15, fontWeight: "700", color: "#FFD700",
  },
  tokenPrice: {
    fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 2,
  },
  sparklineWrap: { flex: 1, height: 36, marginHorizontal: 8 },
  noData: {
    fontFamily: FONTS.mono, fontSize: 11, color: THEME.textDim, textAlign: "center",
    lineHeight: 36,
  },
  removeBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(239,68,68,0.15)", alignItems: "center", justifyContent: "center",
  },
  removeBtnText: { fontSize: 12, color: "#ef4444" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: {
    fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted, marginTop: 8,
  },
  emptyText: {
    fontFamily: FONTS.mono, fontSize: 13, color: THEME.textMuted,
    textAlign: "center", paddingVertical: 60, lineHeight: 22,
  },
});
