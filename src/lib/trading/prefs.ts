/**
 * Trading dashboard presets that stick between visits (2026-12-02, owner: "buttons, tabs and
 * persistent values"): three quick-buy sizes, the selected one, slippage, last tab and filter.
 * Nothing secret — plain AsyncStorage.
 */
import { create } from "zustand";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { SignalFilter } from "./feed";

const KEY = "om_trading_prefs_v1";

export type TradingTab = "signals" | "paper" | "bags" | "history" | "record";
export const SLIPPAGE_CHOICES = [50, 100, 200, 500] as const;
export const MAX_QUICK_BUY_SOL = 5;

export interface TradingPrefs {
  buySizes: [number, number, number];
  sizeIdx: 0 | 1 | 2;
  slippageBps: number;
  tab: TradingTab;
  filter: SignalFilter;
  recordWindow: "d7" | "d30";
}

const DEFAULTS: TradingPrefs = {
  buySizes: [0.05, 0.1, 0.25],
  sizeIdx: 1,
  slippageBps: 100,
  tab: "signals",
  filter: "all",
  recordWindow: "d7",
};

/** Pure: a typed buy size → a safe number, or null when it isn't one. */
export function parseBuySize(text: string): number | null {
  const v = parseFloat(text.replace(",", "."));
  if (!Number.isFinite(v) || v <= 0 || v > MAX_QUICK_BUY_SOL) return null;
  return Math.round(v * 1000) / 1000;
}

function clean(raw: Partial<TradingPrefs>): TradingPrefs {
  const p = { ...DEFAULTS, ...raw };
  const sizes = Array.isArray(p.buySizes) && p.buySizes.length === 3 && p.buySizes.every((v) => typeof v === "number" && v > 0 && v <= MAX_QUICK_BUY_SOL)
    ? (p.buySizes as TradingPrefs["buySizes"]) : DEFAULTS.buySizes;
  return {
    buySizes: sizes,
    sizeIdx: p.sizeIdx === 0 || p.sizeIdx === 1 || p.sizeIdx === 2 ? p.sizeIdx : DEFAULTS.sizeIdx,
    slippageBps: (SLIPPAGE_CHOICES as readonly number[]).includes(p.slippageBps) ? p.slippageBps : DEFAULTS.slippageBps,
    tab: ["signals", "paper", "bags", "history", "record"].includes(p.tab) ? p.tab : DEFAULTS.tab,
    filter: ["all", "open", "wallets", "established", "meme", "newToken", "bounce"].includes(p.filter) ? p.filter : DEFAULTS.filter,
    recordWindow: p.recordWindow === "d30" ? "d30" : "d7",
  };
}

interface PrefsState extends TradingPrefs {
  hydrated: boolean;
  hydrate: () => Promise<void>;
  set: (patch: Partial<TradingPrefs>) => void;
}

export const useTradingPrefs = create<PrefsState>((set, get) => ({
  ...DEFAULTS,
  hydrated: false,
  hydrate: async () => {
    if (get().hydrated) return;
    try {
      const raw = await AsyncStorage.getItem(KEY);
      set({ ...clean(raw ? JSON.parse(raw) : {}), hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
  set: (patch) => {
    const next = clean({ ...get(), ...patch });
    set(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  },
}));

export const selectedBuySize = (p: Pick<TradingPrefs, "buySizes" | "sizeIdx">) => p.buySizes[p.sizeIdx];
