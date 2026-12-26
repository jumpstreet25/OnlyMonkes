/**
 * One-tap hot-wallet trades from MonkeTrades (owner 2026-12-17).
 *
 * A Buy / Sell tap sends the bot a hidden DM `QUICK_TRADE:{id, side, mint, sol|pct, cap}`; the bot
 * trades from the user's AutonoMonke hot wallet straight away (the tap is the confirmation) and
 * answers with a hidden `QUICK_TRADE_RESULT:{…}`. Both are in xmtp.ts STRUCTURED_PREFIXES so neither
 * shows in the bot DM; the result becomes a toast here. No jump to the DM, no YES.
 * Bot side: Monke_Eliza lib/trading/quickTrade.ts (same shapes, ≤5 SOL, mints only, price-impact
 * limits). `cap` = the user's largest Quick Buy size: the bot lets typed DM /buy run without a YES up
 * to it.
 */
import { toast } from "sonner-native";
import i18n from "@/lib/i18n";
import { sendBotCommand } from "./botActions";
import { MAX_QUICK_BUY_SOL } from "./prefs";

export const QUICK_PREFIX = "QUICK_TRADE:";
export const QUICK_RESULT_PREFIX = "QUICK_TRADE_RESULT:";
const WAIT_MS = 90_000;

export type QuickOrder =
  | { side: "buy"; mint: string; sol: number; symbol: string }
  | { side: "sell"; mint: string; pct: 25 | 50 | 100; symbol: string };

export type QuickResult = { id: string; ok: boolean; side: "buy" | "sell"; mint: string; symbol?: string; sol?: number; tokens?: number; pct?: number; sig?: string; error?: string };

/** Pure: the hidden DM for one order. */
export function quickTradeText(o: QuickOrder, id: string, cap: number): string {
  const body = o.side === "buy" ? { id, side: "buy", mint: o.mint, sol: +o.sol.toFixed(3), cap: +cap.toFixed(3) } : { id, side: "sell", mint: o.mint, pct: o.pct, cap: +cap.toFixed(3) };
  return QUICK_PREFIX + JSON.stringify(body);
}

/** Pure: a bot reply → result, or null when it isn't one (or is off-shape). */
export function parseQuickResult(inner: string): QuickResult | null {
  if (!inner.startsWith(QUICK_RESULT_PREFIX)) return null;
  try {
    const d = JSON.parse(inner.slice(QUICK_RESULT_PREFIX.length));
    if (!d || typeof d.id !== "string" || typeof d.ok !== "boolean" || (d.side !== "buy" && d.side !== "sell") || typeof d.mint !== "string") return null;
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
    const str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : undefined);
    return { id: d.id, ok: d.ok, side: d.side, mint: d.mint, symbol: str(d.symbol, 20), sol: num(d.sol), tokens: num(d.tokens), pct: num(d.pct), sig: str(d.sig, 120), error: str(d.error, 240) };
  } catch {
    return null;
  }
}

type Pending = { order: QuickOrder; toastId: string | number; timer: ReturnType<typeof setTimeout>; onDone?: (r: QuickResult | null) => void };
const pending = new Map<string, Pending>();
const newId = () => `q${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const fmtTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : n.toFixed(2));

/**
 * Sends one order and shows its progress as a toast. onDone gets the result (null on timeout) so the
 * screen can refresh My bags. cap: the largest Quick Buy size.
 */
export async function quickTrade(order: QuickOrder, cap: number, onDone?: (r: QuickResult | null) => void): Promise<void> {
  const t = i18n.t.bind(i18n);
  if (order.side === "buy" && !(order.sol > 0 && order.sol <= MAX_QUICK_BUY_SOL)) return;
  // A second tap while the first is still waiting does nothing.
  for (const p of pending.values()) if (p.order.side === order.side && p.order.mint === order.mint) return;
  const id = newId();
  const toastId = toast.loading(order.side === "buy" ? t("trading.quick.buying", { sol: order.sol, symbol: order.symbol }) : t("trading.quick.selling", { pct: order.pct, symbol: order.symbol }), { duration: WAIT_MS + 5000 });
  const timer = setTimeout(() => {
    if (!pending.delete(id)) return;
    toast.error(t("trading.quick.timeout"), { id: toastId });
    onDone?.(null);
  }, WAIT_MS);
  pending.set(id, { order, toastId, timer, onDone });
  try {
    await sendBotCommand(quickTradeText(order, id, cap));
  } catch (e) {
    clearTimeout(timer); pending.delete(id);
    toast.error((e as Error)?.message || t("trading.bot.failed"), { id: toastId });
  }
}

/** Called from the DM streams (useDm / useXmtp) for every bot message; true when it was a result. */
export function handleQuickTradeResult(inner: string): boolean {
  const r = parseQuickResult(inner);
  if (!r) return false;
  const p = pending.get(r.id);
  if (!p) return true; // an old result from history: nothing waiting for it
  clearTimeout(p.timer); pending.delete(r.id);
  const t = i18n.t.bind(i18n);
  const symbol = r.symbol || p.order.symbol;
  if (r.ok) {
    toast.success(r.side === "buy"
      ? t("trading.quick.bought", { sol: r.sol ?? (p.order.side === "buy" ? p.order.sol : 0), symbol, tokens: r.tokens ? fmtTokens(r.tokens) : "" })
      : t("trading.quick.sold", { pct: r.pct ?? (p.order.side === "sell" ? p.order.pct : 0), symbol, sol: (r.sol ?? 0).toFixed(4) }), { id: p.toastId });
  } else {
    toast.error(r.error === "no-hot-wallet" ? t("trading.auto.needSetup") : t("trading.quick.failed", { symbol, error: r.error || "?" }), { id: p.toastId, duration: 8000 });
  }
  p.onDone?.(r);
  return true;
}
