import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ClosedTrade, OpenTrade } from '@/lib/positions';
import type { ParsedPortfolioCard, ParsedPortfolioResponse } from '@/lib/xmtp';

const AK_CLOSED_TRADES = 'om_closed_trades_v1';
const AK_OPEN_TRADES = 'om_open_trades_v1';
const AK_PORTFOLIO = 'om_portfolio_response_v1';
const MAX_TRADES = 200;
const MAX_OPEN = 50;

/** Live portfolio card — refreshed on every /portfolio response from the bot.
 *  Distinct from openTrades: openTrades come from push events (TRADE_OPENED:),
 *  portfolioCards come from on-demand snapshots when user DMs /portfolio.
 *  Auto-pruned after PORTFOLIO_CARD_TTL_MS to avoid stale displays. */
export type PortfolioCard = ParsedPortfolioCard;
const PORTFOLIO_CARD_TTL_MS = 60 * 60 * 1000; // 1h
const MAX_PORTFOLIO_CARDS = 30;

/** Latest /portfolio response — single composite snapshot. Replaces the
 *  previous portfolioCards[] array (which fragmented the UI into separate
 *  bubbles). The new flow renders one composite bubble from this object. */
export type PortfolioResponse = ParsedPortfolioResponse;

interface TradesState {
  closedTrades: ClosedTrade[];
  openTrades: OpenTrade[];
  /** @deprecated 2026-05-08 — replaced by portfolioResponse. Kept briefly
   *  for any in-flight bot messages still using PORTFOLIO_CARD: format. */
  portfolioCards: PortfolioCard[];
  /** Latest /portfolio response, null if user hasn't requested one. */
  portfolioResponse: PortfolioResponse | null;
  hydrated: boolean;
  hydrate: () => Promise<void>;
  addClosedTrade: (trade: ClosedTrade) => void;
  /** Add a new active position. If one with the same id already exists, replaced (idempotent). */
  addOpenTrade: (trade: OpenTrade) => void;
  /** Remove an active position by positionId or mint when its TRADE_CLOSED counterpart arrives. */
  removeOpenTrade: (idOrMint: string) => void;
  addPortfolioCard: (card: PortfolioCard) => void;
  /** Replace the latest /portfolio response. Triggered on every PORTFOLIO_RESPONSE: DM. */
  setPortfolioResponse: (response: PortfolioResponse) => void;
  getRecentTrades: (limit?: number) => ClosedTrade[];
  getOpenTrades: () => OpenTrade[];
}

/** Opens the bot no longer holds per a /portfolio snapshot are dropped. Opens newer than the
 *  snapshot are kept (a buy that landed after it was taken). */
export function reconcileOpens(opens: OpenTrade[], portfolio: PortfolioResponse): OpenTrade[] {
  const held = new Set(portfolio.positions.map((p) => p.mint));
  return opens.filter((o) => held.has(o.mint) || (o.openedAt ?? 0) > portfolio.ts);
}

export const useTradesStore = create<TradesState>((set, get) => ({
  closedTrades: [],
  openTrades: [],
  portfolioCards: [],
  portfolioResponse: null,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const [closedRaw, openRaw, portfolioRaw] = await Promise.all([
        AsyncStorage.getItem(AK_CLOSED_TRADES),
        AsyncStorage.getItem(AK_OPEN_TRADES),
        AsyncStorage.getItem(AK_PORTFOLIO),
      ]);
      const closed = closedRaw ? (JSON.parse(closedRaw) as ClosedTrade[]) : [];
      const open = openRaw ? (JSON.parse(openRaw) as OpenTrade[]) : [];
      const portfolio = portfolioRaw ? (JSON.parse(portfolioRaw) as PortfolioResponse) : null;
      set({
        closedTrades: closed,
        openTrades: portfolio ? reconcileOpens(open, portfolio) : open,
        portfolioResponse: get().portfolioResponse ?? portfolio,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  addClosedTrade: (trade) => {
    // Dedup by id — reconcileStructuredHistory() (xmtp.ts) can reprocess the
    // same historical TRADE_CLOSED across overlapping windows (every DM
    // reopen / foreground resume), and without this it would duplicate the
    // entry each time. Mirrors addOpenTrade's existing dedup below.
    if (get().closedTrades.some((t) => t.id === trade.id)) return;
    const next = [trade, ...get().closedTrades].slice(0, MAX_TRADES);
    // Auto-prune the matching open position (by mint) if present — the bot
    // restarts could orphan opens that never get a close DM, so this keeps
    // the list honest. Match by mint since positionId isn't carried on close.
    const nextOpens = get().openTrades.filter((p) => p.mint !== trade.mint);
    set({ closedTrades: next, openTrades: nextOpens });
    AsyncStorage.setItem(AK_CLOSED_TRADES, JSON.stringify(next)).catch(() => {});
    AsyncStorage.setItem(AK_OPEN_TRADES, JSON.stringify(nextOpens)).catch(() => {});
  },

  addOpenTrade: (trade) => {
    const filtered = get().openTrades.filter((p) => p.id !== trade.id);
    const next = [trade, ...filtered].slice(0, MAX_OPEN);
    set({ openTrades: next });
    AsyncStorage.setItem(AK_OPEN_TRADES, JSON.stringify(next)).catch(() => {});
  },

  removeOpenTrade: (idOrMint) => {
    const next = get().openTrades.filter((p) => p.id !== idOrMint && p.mint !== idOrMint);
    if (next.length === get().openTrades.length) return;
    set({ openTrades: next });
    AsyncStorage.setItem(AK_OPEN_TRADES, JSON.stringify(next)).catch(() => {});
  },

  setPortfolioResponse: (response) => {
    // 2026-12-02: the bot's /portfolio is the truth about what it holds. openTrades only ever
    // dropped a bag on a TRADE_CLOSED DM, so any missed close (bot restart, positions restore)
    // left a ghost bag forever — MonkeTrades "Sell 100%" on NOS/AntFun closed weeks earlier
    // got "No balance in your hot wallet". Drop opens the snapshot doesn't hold.
    const nextOpens = reconcileOpens(get().openTrades, response);
    set({ portfolioResponse: response, openTrades: nextOpens });
    AsyncStorage.setItem(AK_PORTFOLIO, JSON.stringify(response)).catch(() => {});
    AsyncStorage.setItem(AK_OPEN_TRADES, JSON.stringify(nextOpens)).catch(() => {});
  },

  addPortfolioCard: (card) => {
    const cutoff = Date.now() - PORTFOLIO_CARD_TTL_MS;
    // Replace existing card for same positionId, prune old, cap at MAX
    const filtered = get().portfolioCards.filter(
      (c) => c.positionId !== card.positionId && c.ts >= cutoff,
    );
    const next = [card, ...filtered].slice(0, MAX_PORTFOLIO_CARDS);
    set({ portfolioCards: next });
    // Not persisted — these are transient snapshots; users get fresh ones each /portfolio
  },

  getRecentTrades: (limit = 50) => get().closedTrades.slice(0, limit),
  getOpenTrades: () => get().openTrades,
}));
