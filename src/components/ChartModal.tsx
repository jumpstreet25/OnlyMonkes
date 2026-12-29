/**
 * ChartModal — Interactive candlestick chart for token prices.
 *
 * Uses react-native-wagmi-charts for 60fps Reanimated-powered charts.
 * Real candles by mint from lib/trading/candles.ts (2026-12-29: it used to search by ticker, which could open a
 * look-alike coin, and drew random candles when there was no data).
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Linking,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { CandlestickChart, type TCandle } from 'react-native-wagmi-charts';
import { THEME, FONTS } from '@/lib/constants';
import { GlassBottomSheet } from '@/components/GlassBottomSheet';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { fetchRugCheckSummary, type RugCheckSummary } from '@/lib/rugCheck';
import { TransferHookNotice } from '@/components/TransferHookNotice';
import { pickSolPair, type DexScreenerPair } from '@/lib/solQuote';
import { fetchCandles, isCandleError } from '@/lib/trading/candles';
import { recordTokenView, recordEngagementEnd } from '@/lib/sentimentSignal';

interface ChartModalProps {
  visible: boolean;
  symbol: string;
  /** Pass it whenever it's known: a ticker can match another coin. */
  mint?: string;
  onClose: () => void;
}

/** A ticker only names a coin loosely: take the SOL pair DexScreener ranks deepest. Callers that know the mint pass it. */
async function mintForSymbol(symbol: string): Promise<string | null> {
  const res = await fetchWithTimeout(
    `https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(symbol)}`,
    { timeoutMs: 8000 },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { pairs?: DexScreenerPair[] };
  const pairs = (data?.pairs ?? []).filter(
    (p) => p.chainId === 'solana' && p.baseToken?.symbol?.toUpperCase() === symbol.toUpperCase(),
  );
  return pickSolPair(pairs)?.baseToken?.address ?? null;
}

/** Real 1h candles, or 15m for a coin too new to have them (lib/trading/candles.ts). No data = no chart, never a made-up one. */
async function loadChart(symbol: string, known?: string): Promise<{ candles: TCandle[]; mint: string | null; unit: string }> {
  const mint = known || (await mintForSymbol(symbol));
  if (!mint) return { candles: [], mint: null, unit: 'SOL' };
  let r = await fetchCandles(mint, '1h');
  if (!isCandleError(r) && r.candles.length < 12) {
    const finer = await fetchCandles(mint, '15m');
    if (!isCandleError(finer) && finer.candles.length > r.candles.length) r = finer;
  }
  if (isCandleError(r)) return { candles: [], mint, unit: 'SOL' };
  return { candles: r.candles.map((c) => ({ timestamp: c.t, open: c.o, high: c.h, low: c.l, close: c.c })), mint, unit: r.unit };
}

export function ChartModal({ visible, symbol, mint: knownMint, onClose }: ChartModalProps) {
  const { width: SCREEN_W } = useWindowDimensions();
  const [candles, setCandles] = useState<TCandle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [rug, setRug] = useState<RugCheckSummary | null>(null);
  const [mint, setMint] = useState<string | null>(null);
  const [unit, setUnit] = useState('SOL');

  useEffect(() => {
    if (!visible || !symbol) return;
    let alive = true;
    setLoading(true);
    setError(false);
    setRug(null);
    setMint(null);

    loadChart(symbol, knownMint)
      .then(({ candles, mint, unit }) => {
        if (!alive) return;
        setCandles(candles);
        setUnit(unit);
        setMint(mint ?? null);
        if (candles.length === 0) setError(true);
        // Kick off RugCheck in parallel — don't block the chart on it
        if (mint) {
          fetchRugCheckSummary(mint).then(r => { if (alive) setRug(r); }).catch(() => {});
        }
      })
      .catch(() => { if (alive) setError(true); })
      .finally(() => { if (alive) setLoading(false); });

    return () => { alive = false; };
  }, [visible, symbol, knownMint]);

  // Data Oracle Phase 1 signal — only records while the user has opted in
  // (sentimentSignal.ts's own gate); this component doesn't need to know that state.
  useEffect(() => {
    if (!visible || !symbol) return;
    recordTokenView(symbol);
    return () => { void recordEngagementEnd(symbol); };
  }, [visible, symbol]);

  const chartWidth = SCREEN_W - 32;
  const chartHeight = 300;

  return (
    <GlassBottomSheet visible={visible} onClose={onClose} snapPoints={['70%', '95%']} glassBg="rgba(14,14,22,0.97)">
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.symbol}>${symbol}</Text>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={styles.closeBtn}>✕</Text>
        </Pressable>
      </View>

      {/* Anti-Rug Signal — RugCheck.xyz summary */}
      {rug && (
        <View style={[
          styles.rugRow,
          {
            borderColor:
              rug.verdict === 'safe'    ? '#22c55e44' :
              rug.verdict === 'caution' ? '#f59e0b44' :
                                          '#ef444466',
          },
        ]}>
          <Text style={[
            styles.rugBadge,
            {
              color:
                rug.verdict === 'safe'    ? '#22c55e' :
                rug.verdict === 'caution' ? '#f59e0b' :
                                            '#ef4444',
            },
          ]}>
            {rug.verdict === 'safe' ? '✓ SAFE' : rug.verdict === 'caution' ? '⚠ CAUTION' : '⛔ DANGER'}
          </Text>
          <Text style={styles.rugText} numberOfLines={2}>
            LP locked {rug.lpLockedPct.toFixed(0)}% · Risk {rug.scoreNormalised}/100
            {rug.topRisks[0] ? ` · ${rug.topRisks[0].name}` : ''}
          </Text>
        </View>
      )}

      {/* Token-2022 transfer hook (e.g. Hooked launch rules) — can block sells */}
      <TransferHookNotice mint={mint} style={styles.hookRow} />

      {/* Chart */}
      {loading && (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={THEME.accent} />
        </View>
      )}

      {error && !loading && (
        <View style={styles.center}>
          <Text style={styles.errorText}>No chart data for ${symbol} right now</Text>
          {mint ? (
            <Pressable onPress={() => Linking.openURL(`https://dexscreener.com/solana/${mint}`).catch(() => {})} hitSlop={10}>
              <Text style={styles.link}>Open on DexScreener ↗</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {!loading && !error && candles.length > 0 && (
        <View style={styles.chartContainer}>
          <CandlestickChart.Provider data={candles}>
            <CandlestickChart width={chartWidth} height={chartHeight}>
              <CandlestickChart.Candles
                positiveColor="#22c55e"
                negativeColor="#ef4444"
              />
              <CandlestickChart.Crosshair>
                <CandlestickChart.Tooltip />
              </CandlestickChart.Crosshair>
            </CandlestickChart>

            {/* Price + date readout */}
            <View style={styles.readout}>
              <CandlestickChart.PriceText
                type="crosshair"
                style={styles.priceText}
                format={({ value }) => {
                  'worklet';
                  const n = parseFloat(value);
                  if (isNaN(n)) return '';
                  if (n >= 1) return `${n.toFixed(4)} ${unit}`;
                  return `${n.toPrecision(6)} ${unit}`;
                }}
              />
              <CandlestickChart.DatetimeText
                style={styles.dateText}
                format={({ value }) => {
                  'worklet';
                  const d = new Date(value);
                  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
                }}
              />
            </View>
          </CandlestickChart.Provider>
        </View>
      )}
    </GlassBottomSheet>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  symbol: {
    fontFamily: FONTS.display,
    fontSize: 20,
    color: '#FFD700',
  },
  closeBtn: {
    fontSize: 20,
    color: THEME.textDim,
  },
  hookRow: {
    marginTop: 0,
    marginBottom: 10,
  },
  rugRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.02)',
    marginBottom: 10,
  },
  rugBadge: {
    fontFamily: FONTS.mono,
    fontSize: 10,
    letterSpacing: 0.8,
    fontWeight: '700',
  },
  rugText: {
    flex: 1,
    fontFamily: FONTS.body,
    fontSize: 11,
    color: THEME.textDim,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 300,
  },
  errorText: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: THEME.textDim,
  },
  link: {
    fontFamily: FONTS.bodySemi,
    fontSize: 13,
    color: '#6CB4EE',
    marginTop: 10,
  },
  chartContainer: {
    alignItems: 'center',
  },
  readout: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingHorizontal: 4,
  },
  priceText: {
    fontFamily: FONTS.mono,
    fontSize: 14,
    color: THEME.text,
  },
  dateText: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: THEME.textDim,
  },
});
