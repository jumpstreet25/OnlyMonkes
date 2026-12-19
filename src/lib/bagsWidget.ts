/**
 * My Bags home-screen widget feed (3.1, OmWidget.updateBags → BagsWidgetProvider.kt): every open
 * bag's % from its average buy price, from the bot's last /portfolio snapshot the app already
 * keeps. Percentages only, never amounts; nothing at all while the app lock is on.
 */
import { NativeModules, Platform } from "react-native";
import { bagsWidgetSnapshot } from "@/lib/bagsWidgetSnapshot";
import { useTradesStore } from "@/store/tradesStore";
import { useAppLock } from "@/lib/appLock";

const Widget: { updateBags?(json: string): void } | undefined = Platform.OS === "android" ? NativeModules.OmWidget : undefined;
const PUSH_GAP_MS = 3_000;

let _timer: ReturnType<typeof setTimeout> | null = null;

function push(): void {
  _timer = null;
  try {
    Widget?.updateBags?.(JSON.stringify(bagsWidgetSnapshot(useTradesStore.getState().portfolioResponse, useAppLock.getState().enabled)));
  } catch { /* widget not placed / module missing */ }
}

export function refreshBagsWidget(): void {
  if (typeof Widget?.updateBags !== "function" || _timer) return;
  _timer = setTimeout(push, PUSH_GAP_MS);
}

/** Once at startup (from startHomeWidget): follow the portfolio snapshot and the app lock. */
export function startBagsWidget(): void {
  if (typeof Widget?.updateBags !== "function") return;
  useTradesStore.subscribe((s, prev) => { if (s.portfolioResponse !== prev.portfolioResponse) refreshBagsWidget(); });
  useAppLock.subscribe(refreshBagsWidget);
  refreshBagsWidget();
}
