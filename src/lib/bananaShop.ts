/**
 * bananaShop.ts — Banana Shop catalog, ownership, and purchase logic.
 *
 * Users need bananas (engagement) + crypto ($SKR or $SOL) to buy items.
 * Bananas are deducted on purchase. Crypto goes to Dev wallet via MWA.
 * Purchases are one-time, permanent. Users can own multiple, equip one per category.
 */

import { isKartItem } from '@/lib/racer/kartItems';
import AsyncStorage from "@react-native-async-storage/async-storage";
import { safeStorageSet } from "@/lib/storageRescue";
import { remoteSeasonalItems } from "@/lib/shopSeasonal";

const AK_SHOP_BASE = "banana_shop_v1";

// Wallet-scoped storage: shop ownership belongs to the wallet, not the device.
// Reinstalling + reconnecting the same wallet must restore owned items.
let _walletCtx: string | null = null;
export function setShopWalletContext(addr: string | null): void { _walletCtx = addr; }
function shopKey(): string {
  return _walletCtx ? `${AK_SHOP_BASE}:${_walletCtx}` : AK_SHOP_BASE;
}

// ─── Item Categories ─────────────────────────────────────────────────────────

export type ShopCategory = "bubble" | "text" | "pfp" | "theme" | "world";

export interface ShopItem {
  id: string;
  name: string;
  description: string;
  category: ShopCategory;
  tier: 1 | 2 | 3 | 4 | 5;
  bananaCost: number;      // Bananas deducted from balance
  usdCost: number;         // $1-4.99 paid in SKR / SOL / USDC
  preview: string;         // Emoji or short visual hint shown in shop
  // Style overrides applied when equipped
  style: Record<string, string | number | boolean>;
  /** No longer sold (near-duplicate); owners keep it and can still wear it. */
  retired?: boolean;
  /** World kit this piece belongs to (the World's item id). */
  kit?: string;
  // Limited/seasonal availability
  seasonal?: {
    name: string;          // e.g. "Breakpoint 2026"
    availableFrom: number; // epoch ms
    availableUntil: number;
  };
}

// ─── Shop Catalog ────────────────────────────────────────────────────────────

export const SHOP_ITEMS: ShopItem[] = [
  // ── Tier 1: Chat Bubble Styles (25-50 🍌, $1) ──────────────────────────
  {
    id: "bubble_neon_blue",
    name: "Neon Blue Glow",
    description: "Your bubbles glow with a bright neon blue edge",
    category: "bubble", tier: 1, bananaCost: 25, usdCost: 0,
    preview: "💎",
    style: { glowColor: "#00d4ff", glowOpacity: 0.8, glowRadius: 20 },
  },
  {
    id: "bubble_neon_pink",
    name: "Neon Pink Glow",
    description: "Hot pink neon glow around your messages",
    category: "bubble", tier: 1, bananaCost: 25, usdCost: 0,
    preview: "🩷",
    style: { glowColor: "#ff69b4", glowOpacity: 0.8, glowRadius: 20 },
  },
  {
    id: "bubble_neon_green", retired: true,
    name: "Neon Green Glow",
    description: "Electric green glow — matrix vibes",
    category: "bubble", tier: 1, bananaCost: 30, usdCost: 0,
    preview: "🟢",
    style: { glowColor: "#39ff14", glowOpacity: 0.8, glowRadius: 20 },
  },
  {
    id: "bubble_gold_glow",
    name: "Gold Glow",
    description: "Premium gold glow for the distinguished monke",
    category: "bubble", tier: 1, bananaCost: 35, usdCost: 0,
    preview: "✨",
    style: { glowColor: "#FFDC6B", glowOpacity: 0.95, glowRadius: 22 },
  },
  {
    id: "bubble_frosted",
    name: "Frosted Ice",
    description: "Ice-blue frosted glass — ultra-transparent premium look",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0,
    preview: "🧊",
    style: { glowColor: "#a8d8ff", glowOpacity: 0.7, glowRadius: 18, glassOpacity: 0.55 },
  },
  {
    id: "bubble_dark_ember",
    name: "Dark Ember",
    description: "Ultra-dark with a subtle red ember glow",
    category: "bubble", tier: 1, bananaCost: 50, usdCost: 0,
    preview: "🔥",
    style: { glowColor: "#ff4500", glowOpacity: 0.6, bgColor: "rgba(40,10,10,0.7)" },
  },
  {
    id: "bubble_sunset", retired: true,
    name: "Sunset Glow",
    description: "Warm orange-pink glow — golden hour vibes",
    category: "bubble", tier: 1, bananaCost: 35, usdCost: 0,
    preview: "🌅",
    style: { glowColor: "#FF6B35", glowOpacity: 0.8, glowRadius: 20 },
  },
  {
    id: "bubble_diamond", retired: true,
    name: "Diamond Ice",
    description: "Crisp white-blue sparkle — clean and cold",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0,
    preview: "💠",
    style: { glowColor: "#E0F0FF", glowOpacity: 0.85, glowRadius: 18 },
  },
  {
    id: "bubble_phantom",
    name: "Phantom Purple",
    description: "Deep purple aura with a ghostly edge",
    category: "bubble", tier: 1, bananaCost: 30, usdCost: 0,
    preview: "👻",
    style: { glowColor: "#8B5CF6", glowOpacity: 0.75, glowRadius: 20 },
  },
  {
    id: "bubble_arctic_violet", retired: true,
    name: "Arctic Violet",
    description: "Cool violet-blue glow with a frosty edge",
    category: "bubble", tier: 1, bananaCost: 35, usdCost: 0,
    preview: "🩵",
    style: { glowColor: "#7B9FFF", glowOpacity: 0.8, glowRadius: 20 },
  },
  {
    id: "bubble_emerald_frost", retired: true,
    name: "Emerald Frost",
    description: "Cool mint-emerald glow — crisp and clean",
    category: "bubble", tier: 1, bananaCost: 35, usdCost: 0,
    preview: "🍏",
    style: { glowColor: "#2ED9C3", glowOpacity: 0.8, glowRadius: 20 },
  },

  // ── Tier 2: Text & Name Styles (50-100 🍌, $2) ─────────────────────────
  {
    id: "text_gold_name",
    name: "Gold Name",
    description: "Your username shines gold in the chat",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "👑",
    style: { nameColor: "#FFD700" },
  },
  {
    id: "text_neon_cyan",
    name: "Neon Cyan Name",
    description: "Cyberpunk cyan username",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "🌊",
    style: { nameColor: "#00ffff" },
  },
  {
    id: "text_neon_pink_name",
    name: "Neon Pink Name",
    description: "Hot pink username that pops",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "💖",
    style: { nameColor: "#ff69b4" },
  },
  {
    id: "text_custom_color",
    name: "Custom Text Color",
    description: "Pick any color for your message text",
    category: "text", tier: 2, bananaCost: 75, usdCost: 0,
    preview: "🎨",
    style: { customTextColor: true },
  },
  {
    id: "text_bold",
    name: "Bold Messages",
    description: "Your messages render in bold",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "🅱️",
    style: { fontWeight: "bold" },
  },
  {
    id: "text_mono",
    name: "Monospace Mode",
    description: "Messages in monospace — coder aesthetic",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "⌨️",
    style: { fontFamily: "mono" },
  },
  {
    id: "text_glow",
    name: "Text Glow",
    description: "Your message text has a soft luminous glow",
    category: "text", tier: 2, bananaCost: 60, usdCost: 0,
    preview: "💡",
    style: { textGlow: true },
  },
  {
    id: "text_fire_name",
    name: "Fire Name",
    description: "Blazing orange-red username — hot entrance",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "🔥",
    style: { nameColor: "#FF4500" },
  },
  {
    id: "text_emerald_name",
    name: "Emerald Name",
    description: "Rich emerald green username — money vibes",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "💚",
    style: { nameColor: "#10B981" },
  },
  {
    id: "text_ice_blue_name",
    name: "Ice Blue Name",
    description: "Cool ice-blue username — sharp and clean",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0,
    preview: "🧊",
    style: { nameColor: "#5FC8F2" },
  },

  // ── Tier 3: PFP Styles (100-200 🍌, $3) ────────────────────────────────
  {
    id: "pfp_theme",
    name: "PFP Color Theme",
    description: "Your NFT's dominant color becomes your bubble + glow color",
    category: "pfp", tier: 3, bananaCost: 150, usdCost: 3,
    preview: "🎭",
    style: { pfpThemeEnabled: true },
  },
  {
    id: "pfp_aura",
    name: "PFP Aura",
    description: "Your PFP glow uses your NFT's color instead of purple",
    category: "pfp", tier: 3, bananaCost: 100, usdCost: 3,
    preview: "🔮",
    style: { pfpAuraEnabled: true },
  },
  {
    id: "pfp_frame_pulse",
    name: "Pulse Frame",
    description: "Animated pulsing ring around your PFP",
    category: "pfp", tier: 3, bananaCost: 100, usdCost: 3,
    preview: "💫",
    style: { pfpFrame: "pulse" },
  },
  {
    id: "pfp_glow_ring",
    name: "Glow Ring",
    description: "Soft constant glow ring using your NFT's color",
    category: "pfp", tier: 3, bananaCost: 80, usdCost: 3,
    preview: "🔆",
    style: { pfpFrame: "glow" },
  },

  // ── Tier 4: App Themes (200-500 🍌, $4) ────────────────────────────────
  {
    id: "theme_midnight",
    name: "Midnight Blue",
    description: "Deep navy tint across the entire app",
    category: "theme", tier: 4, bananaCost: 200, usdCost: 4,
    preview: "🌙",
    style: { themeBg: "#050a18", themeSurface: "#0a1225", themeAccent: "#4a90d9" },
  },
  {
    id: "theme_solana_purple",
    name: "Solana Purple",
    description: "Purple-dominant Solana brand theme",
    category: "theme", tier: 4, bananaCost: 200, usdCost: 4,
    preview: "💜",
    style: { themeBg: "#0a0515", themeSurface: "#120a22", themeAccent: "#9945FF" },
  },
  {
    id: "theme_banana",
    name: "Banana Yellow",
    description: "Gold/yellow accent — for true banana enthusiasts",
    category: "theme", tier: 4, bananaCost: 250, usdCost: 4,
    preview: "🍌",
    style: { themeBg: "#0f0d05", themeSurface: "#1a1608", themeAccent: "#FFD54F" },
  },
  {
    id: "theme_matrix",
    name: "Matrix Green",
    description: "Green-on-black hacker aesthetic",
    category: "theme", tier: 4, bananaCost: 250, usdCost: 4,
    preview: "🟩",
    style: { themeBg: "#000a00", themeSurface: "#001a00", themeAccent: "#00ff41" },
  },
  {
    id: "theme_pfp_full",
    name: "PFP Full Theme",
    description: "Your NFT's palette becomes the entire app. The ultimate flex.",
    category: "theme", tier: 4, bananaCost: 500, usdCost: 4,
    preview: "👑",
    style: { pfpFullTheme: true },
  },
  {
    id: "theme_ember",
    name: "Ember Dark",
    description: "Warm dark red — like embers in the dark",
    category: "theme", tier: 4, bananaCost: 200, usdCost: 4,
    preview: "🔥",
    style: { themeBg: "#0f0505", themeSurface: "#1a0a0a", themeAccent: "#EF4444" },
  },
  {
    id: "theme_ocean",
    name: "Deep Ocean",
    description: "Teal blue depths — calm and focused",
    category: "theme", tier: 4, bananaCost: 200, usdCost: 4,
    preview: "🌊",
    style: { themeBg: "#020f0f", themeSurface: "#051a1a", themeAccent: "#14B8A6" },
  },

  // ── Tier 5: Chat Worlds (750 🍌, $4.99 — pay in SOL/USDC/SKR, 10% off in SKR) ──
  {
    id: "world_banana_grove",
    name: "Banana Grove",
    description: "Lush green-to-gold canopy with bananas drifting down across your chat",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "🍌",
    style: { worldId: "world_banana_grove" },
  },
  {
    id: "world_solana_cyberpunk",
    name: "Solana Cyberpunk",
    description: "Purple-to-teal neon grid — Saga skyline at night",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "🌆",
    style: { worldId: "world_solana_cyberpunk" },
  },
  {
    id: "world_trading_floor",
    name: "Trading Floor",
    description: "Dark room with a faint candlestick chart drifting behind your chat",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "📈",
    style: { worldId: "world_trading_floor" },
  },
  {
    id: "world_tech_noir",
    name: "Tech Noir",
    description: "Street-level wet avenue at night. Neon skyscrapers, Saga Monke tower at the vanishing point.",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "🌃",
    style: { worldId: "world_tech_noir" },
  },
  {
    id: "world_deep_space",
    name: "Deep Space",
    description: "NFT deep space — 3D OnlyMonkes logo planet in Solana blue oceans & purple land, nebulae behind your chat",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "🌌",
    style: { worldId: "world_deep_space" },
  },
  {
    id: "world_frost_grove",
    name: "Frost Grove",
    description: "Moonlit pine silhouettes and drifting snowflakes across your chat",
    category: "world", tier: 5, bananaCost: 750, usdCost: 4.99,
    preview: "❄️",
    style: { worldId: "world_frost_grove" },
  },

  // ── World kits: a bubble + name color matching each World (2026-11-04) ──
  {
    id: "kit_banana_grove_bubble",
    name: "Banana Grove Bubble",
    description: "Bubbles that match the Banana Grove world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_banana_grove",
    preview: "🍯",
    style: { bgColor: "rgba(230,184,112,0.10)", borderColor: "#E6B870", glowColor: "#E6B870", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_banana_grove_name",
    name: "Banana Grove Name",
    description: "Your name in the Banana Grove color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_banana_grove",
    preview: "🍯",
    style: { nameColor: "#E6B870" },
  },
  {
    id: "kit_solana_cyberpunk_bubble",
    name: "Solana Cyberpunk Bubble",
    description: "Bubbles that match the Solana Cyberpunk world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_solana_cyberpunk",
    preview: "🌆",
    style: { bgColor: "rgba(20,241,149,0.10)", borderColor: "#14F195", glowColor: "#14F195", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_solana_cyberpunk_name",
    name: "Solana Cyberpunk Name",
    description: "Your name in the Solana Cyberpunk color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_solana_cyberpunk",
    preview: "🌆",
    style: { nameColor: "#14F195" },
  },
  {
    id: "kit_trading_floor_bubble",
    name: "Trading Floor Bubble",
    description: "Bubbles that match the Trading Floor world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_trading_floor",
    preview: "📈",
    style: { bgColor: "rgba(47,143,106,0.10)", borderColor: "#2F8F6A", glowColor: "#2F8F6A", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_trading_floor_name",
    name: "Trading Floor Name",
    description: "Your name in the Trading Floor color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_trading_floor",
    preview: "📈",
    style: { nameColor: "#2F8F6A" },
  },
  {
    id: "kit_tech_noir_bubble",
    name: "Tech Noir Bubble",
    description: "Bubbles that match the Tech Noir world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_tech_noir",
    preview: "🌃",
    style: { bgColor: "rgba(79,216,255,0.10)", borderColor: "#4FD8FF", glowColor: "#4FD8FF", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_tech_noir_name",
    name: "Tech Noir Name",
    description: "Your name in the Tech Noir color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_tech_noir",
    preview: "🌃",
    style: { nameColor: "#4FD8FF" },
  },
  {
    id: "kit_deep_space_bubble",
    name: "Deep Space Bubble",
    description: "Bubbles that match the Deep Space world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_deep_space",
    preview: "🌌",
    style: { bgColor: "rgba(155,112,255,0.10)", borderColor: "#9B70FF", glowColor: "#9B70FF", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_deep_space_name",
    name: "Deep Space Name",
    description: "Your name in the Deep Space color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_deep_space",
    preview: "🌌",
    style: { nameColor: "#9B70FF" },
  },
  {
    id: "kit_frost_grove_bubble",
    name: "Frost Grove Bubble",
    description: "Bubbles that match the Frost Grove world",
    category: "bubble", tier: 1, bananaCost: 40, usdCost: 0, kit: "world_frost_grove",
    preview: "❄️",
    style: { bgColor: "rgba(143,216,255,0.10)", borderColor: "#8FD8FF", glowColor: "#8FD8FF", glowOpacity: 0.85, glowRadius: 20 },
  },
  {
    id: "kit_frost_grove_name",
    name: "Frost Grove Name",
    description: "Your name in the Frost Grove color",
    category: "text", tier: 2, bananaCost: 50, usdCost: 0, kit: "world_frost_grove",
    preview: "❄️",
    style: { nameColor: "#8FD8FF" },
  },
];

// ─── Seasonal / Limited Items ────────────────────────────────────────────────

export const SEASONAL_ITEMS: ShopItem[] = [
  {
    id: "bubble_breakpoint_2026",
    name: "Breakpoint 2026",
    description: "Exclusive bubble style — only during Solana Breakpoint",
    category: "bubble", tier: 2, bananaCost: 50, usdCost: 2,
    preview: "🏟️",
    style: { glowColor: "#14F195", glowOpacity: 0.9, glowRadius: 22, borderColor: "rgba(20,241,149,0.3)" },
    seasonal: {
      name: "Breakpoint 2026",
      availableFrom: new Date("2026-09-18").getTime(),
      availableUntil: new Date("2026-09-22").getTime(),
    },
  },
];

/**
 * Display-only translated name/description for a shop item.
 *
 * item.name/item.description stay canonical English — they're the values
 * that get minted into on-chain purchase-receipt metadata (cnftReceipts.ts)
 * whenever that feature is eventually activated, so a receipt's content
 * must never depend on the buyer's UI language at purchase time. These
 * helpers are for on-screen display ONLY; never pass their output into
 * mintPurchaseReceipt's metadata builder.
 *
 * Falls back to the canonical English string via i18next's defaultValue
 * when a key is missing (e.g. a newly-added seasonal item not yet
 * translated), so nothing ever renders a raw translation key.
 */
export function getItemDisplayName(item: ShopItem, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return t(`shopItems.${item.id}.name`, { defaultValue: item.name });
}

export function getItemDisplayDescription(item: ShopItem, t: (key: string, opts?: Record<string, unknown>) => string): string {
  return t(`shopItems.${item.id}.description`, { defaultValue: item.description });
}

/** Won only from the Banana Chest — never for sale. */
export const LOOT_ITEMS: ShopItem[] = [
  {
    id: "bubble_holographic_loot",
    name: "Holographic Bubble",
    description: "Ultra-rare shimmer. Only from the Banana Chest.",
    category: "bubble", tier: 2, bananaCost: 0, usdCost: 0,
    preview: "🌈",
    style: { bgColor: "rgba(190,150,255,0.16)", borderColor: "#9EF0FF", glowColor: "#FF9EF5", glowOpacity: 0.9, glowRadius: 24 },
  },
];

/** Every item an owner might have equipped: shop, seasonal (in season or not), loot. */
export function allKnownItems(): ShopItem[] {
  return [...SHOP_ITEMS, ...SEASONAL_ITEMS, ...remoteSeasonalItems(), ...LOOT_ITEMS];
}

export function findShopItem(id: string): ShopItem | undefined {
  return allKnownItems().find((i) => i.id === id);
}

/** Get items available right now (including in-season limited items). */
export function getAvailableItems(): ShopItem[] {
  const now = Date.now();
  const seasonal = [...SEASONAL_ITEMS, ...remoteSeasonalItems()].filter(i =>
    i.seasonal && now >= i.seasonal.availableFrom && now <= i.seasonal.availableUntil
  );
  return [...SHOP_ITEMS.filter((i) => !i.retired), ...seasonal];
}

/** Tiers 1–2 (bubbles, name styles, seasonal drops): bananas only, no wallet payment. */
export function isBananasOnly(item: ShopItem): boolean {
  return item.usdCost === 0;
}

/** A kit costs this much less than its pieces bought one by one (on what's still unowned). */
export const KIT_DISCOUNT = 0.2;

/** Each World with its matching bubble + name color. */
export function getWorldKits(): { world: ShopItem; pieces: ShopItem[] }[] {
  return SHOP_ITEMS.filter((i) => i.category === "world" && !i.retired).map((world) => ({
    world,
    pieces: [world, ...SHOP_ITEMS.filter((i) => i.kit === world.id)],
  }));
}

/** Price of the pieces still to buy, with the kit discount when two or more are left. */
export function kitPrice(pieces: ShopItem[], owned: string[]): { toBuy: ShopItem[]; bananas: number; usd: number } {
  const toBuy = pieces.filter((p) => !owned.includes(p.id));
  const off = toBuy.length >= 2 ? 1 - KIT_DISCOUNT : 1;
  const bananas = Math.round(toBuy.reduce((n, p) => n + p.bananaCost, 0) * off);
  const usd = Math.round(toBuy.reduce((n, p) => n + p.usdCost, 0) * off * 100) / 100;
  return { toBuy, bananas, usd };
}

// ─── Ownership & Equipped State ──────────────────────────────────────────────

export interface ShopState {
  owned: string[];              // item IDs the user owns — permanent, never removed
  equipped: Record<ShopCategory, string | string[] | null>; // one or multiple equipped per category (stackable)
  customTextColor?: string;     // hex color if text_custom_color is equipped
  pfpBindings?: Record<string, string[]>; // nftMint → array of PFP-category item IDs bound to that NFT
}

/** Purchase disclaimer shown before first purchase. */
export function getPurchaseDisclaimer(t: (key: string) => string): string {
  return [
    t("bananaShop.disclaimer1"),
    t("bananaShop.disclaimer2"),
    t("bananaShop.disclaimer3"),
    t("bananaShop.disclaimer4"),
    t("bananaShop.disclaimer5"),
    t("bananaShop.disclaimer6"),
  ].join("\n");
}

const DEFAULT_SHOP_STATE: ShopState = {
  owned: [],
  equipped: { bubble: null, text: null, pfp: null, theme: null, world: null },
};

export async function loadShopState(): Promise<ShopState> {
  try {
    const raw = await AsyncStorage.getItem(shopKey());
    if (!raw) return { ...DEFAULT_SHOP_STATE };
    return { ...DEFAULT_SHOP_STATE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SHOP_STATE };
  }
}

export async function saveShopState(state: ShopState): Promise<void> {
  // safeStorageSet auto-recovers from SQLITE_FULL by trimming the bloated
  // profile cache (avatar base64 URIs) and retrying the write. Without this,
  // a full Android AsyncStorage SQLite DB blocks any new purchase from being
  // recorded with a "Database or disk is full" error.
  await safeStorageSet(shopKey(), JSON.stringify(state));
}

/** Mark an item as owned after successful purchase. */
export async function addOwnedItem(itemId: string): Promise<ShopState> {
  const state = await loadShopState();
  if (!state.owned.includes(itemId)) {
    state.owned.push(itemId);
  }
  await saveShopState(state);
  return state;
}

/** Equip an owned item (one per category). */
// Categories where multiple items can be equipped at once (styles merge)
const STACKABLE_CATEGORIES: ShopCategory[] = ["text"];

export async function equipItem(itemId: string): Promise<ShopState> {
  const state = await loadShopState();
  if (!state.owned.includes(itemId)) return state; // must own it
  const item = findShopItem(itemId);
  if (!item) return state;

  if (STACKABLE_CATEGORIES.includes(item.category)) {
    // Stackable: add to array (or create one)
    const current = state.equipped[item.category];
    const arr = Array.isArray(current) ? [...current] : current ? [current] : [];
    if (!arr.includes(itemId)) arr.push(itemId);
    state.equipped[item.category] = arr;
  } else {
    // Single-select: replace
    state.equipped[item.category] = itemId;
  }

  await saveShopState(state);
  return state;
}

/** Unequip item in a category. */
export async function unequipCategory(category: ShopCategory): Promise<ShopState> {
  const state = await loadShopState();
  state.equipped[category] = null;
  await saveShopState(state);
  return state;
}

/** Unequip a single item from a stackable category (removes from array). */
export async function unequipItem(itemId: string): Promise<ShopState> {
  const state = await loadShopState();
  const item = findShopItem(itemId);
  if (!item) return state;
  const current = state.equipped[item.category];
  if (Array.isArray(current)) {
    const filtered = current.filter(id => id !== itemId);
    state.equipped[item.category] = filtered.length > 0 ? filtered : null;
  } else if (current === itemId) {
    state.equipped[item.category] = null;
  }
  await saveShopState(state);
  return state;
}

/**
 * Bind a PFP-category item to a specific NFT mint.
 * Called after purchasing a PFP item — ties it to the currently equipped NFT.
 */
export async function bindPfpItemToNft(itemId: string, nftMint: string): Promise<void> {
  const state = await loadShopState();
  if (!state.pfpBindings) state.pfpBindings = {};
  if (!state.pfpBindings[nftMint]) state.pfpBindings[nftMint] = [];
  if (!state.pfpBindings[nftMint].includes(itemId)) {
    state.pfpBindings[nftMint].push(itemId);
  }
  await saveShopState(state);
}

/**
 * Check PFP bindings when NFT changes.
 * If the new NFT has bound PFP items → auto-equip them.
 * If the new NFT has NO bound PFP items → unequip PFP category.
 * Returns updated shop state.
 */
export async function syncPfpBindings(currentNftMint: string | null): Promise<ShopState> {
  const state = await loadShopState();
  if (!state.pfpBindings || !currentNftMint) {
    // No bindings exist or no NFT — unequip PFP items
    if (state.equipped.pfp) {
      state.equipped.pfp = null;
      await saveShopState(state);
    }
    return state;
  }

  const boundItems = state.pfpBindings[currentNftMint] ?? [];
  if (boundItems.length > 0) {
    // Auto-equip the first bound PFP item for this NFT
    const itemToEquip = boundItems[0];
    if (state.owned.includes(itemToEquip) && state.equipped.pfp !== itemToEquip) {
      state.equipped.pfp = itemToEquip;
      await saveShopState(state);
    }
  } else {
    // No PFP items bound to this NFT — unequip
    if (state.equipped.pfp) {
      state.equipped.pfp = null;
      await saveShopState(state);
    }
  }
  return state;
}

/** Get the style overrides for currently equipped items. */
export async function getEquippedStyles(): Promise<Record<string, any>> {
  const state = await loadShopState();
  const allItems = allKnownItems();
  const styles: Record<string, any> = {};

  // Anyone who has purchased any item gets the banana badge next to their name
  if (state.owned.length > 0) styles.isShopCustomer = true;

  for (const category of ["bubble", "text", "pfp", "theme", "world"] as ShopCategory[]) {
    const raw = state.equipped[category];
    if (!raw) continue;
    // Support both single string (legacy) and array (stackable)
    const ids = Array.isArray(raw) ? raw : [raw];
    for (const equippedId of ids) {
      const item = allItems.find(i => i.id === equippedId);
      if (!item) continue;
      Object.assign(styles, item.style);
      if (category === "bubble") styles.hasBubbleCosmetic = true;
    }
  }

  if (state.customTextColor) {
    styles.customTextColorValue = state.customTextColor;
  }

  return styles;
}

/** Get tier label and color. `t` optional — falls back to English (e.g. for non-component callers). */
export function getTierInfo(tier: number, t?: (key: string) => string): { label: string; color: string } {
  switch (tier) {
    case 1: return { label: t ? t("bananaShop.tier1") : "TIER 1", color: "#6CB4EE" };
    case 2: return { label: t ? t("bananaShop.tier2") : "TIER 2", color: "#9945FF" };
    case 3: return { label: t ? t("bananaShop.tier3") : "TIER 3", color: "#FFD54F" };
    case 4: return { label: t ? t("bananaShop.tier4") : "TIER 4", color: "#FF6B6B" };
    case 5: return { label: t ? t("bananaShop.tier5") : "TIER 5", color: "#14F195" };
    default: return { label: t ? t("bananaShop.tierUnknown") : "TIER ?", color: "#888" };
  }
}

/** Get category display name. `t` optional — falls back to English (e.g. for non-component callers). */
export function getCategoryName(cat: ShopCategory, t?: (key: string) => string): string {
  if (!t) {
    switch (cat) {
      case "bubble": return "Chat Bubbles";
      case "text": return "Text & Names";
      case "pfp": return "PFP Styles";
      case "theme": return "App Themes";
      case "world": return "Chat World";
    }
  }
  switch (cat) {
    case "bubble": return t("bananaShop.catBubble");
    case "text": return t("bananaShop.catText");
    case "pfp": return t("bananaShop.catPfp");
    case "theme": return t("bananaShop.catTheme");
    case "world": return t("bananaShop.catWorld");
  }
}

/** Merge owned items + PFP bindings from another device (same wallet). Union merge. */
export async function mergeOwnedItems(
  remoteOwned: string[],
  remotePfpBindings?: Record<string, string[]>,
): Promise<boolean> {
  const state = await loadShopState();
  let changed = false;
  // Catalog items (and MonkeKart garage items) only — a merge never adds an id nobody sells.
  const known = (id: unknown): id is string => typeof id === 'string' && (!!findShopItem(id) || isKartItem(id));
  for (const itemId of Array.isArray(remoteOwned) ? remoteOwned : []) {
    if (!known(itemId)) continue;
    if (!state.owned.includes(itemId)) {
      state.owned.push(itemId);
      changed = true;
    }
  }
  if (remotePfpBindings) {
    if (!state.pfpBindings) state.pfpBindings = {};
    for (const [mint, items] of Object.entries(remotePfpBindings)) {
      if (!Array.isArray(items)) continue;
      if (!state.pfpBindings[mint]) state.pfpBindings[mint] = [];
      for (const itemId of items) {
        if (!known(itemId)) continue;
        if (!state.pfpBindings[mint].includes(itemId)) {
          state.pfpBindings[mint].push(itemId);
          changed = true;
        }
      }
    }
  }
  if (changed) await saveShopState(state);
  return changed;
}
