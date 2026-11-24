/**
 * MonkeKart garage (2026-11-23): kart looks — wheels, trails, horns; phase 1 (2026-11-24) adds paint
 * jobs, boost flame colours and underglow; phase 2 adds body kits and driver gear; phase 3 finish moves and matched sets (20% off). Looks only, never speed.
 * 2026-11-24 (owner): each look costs its bananas + KART_USD in SOL / USDC / SKR (SKR gets the shop's
 * SKR_DISCOUNT_PCT), paid with the Banana Shop's sendShopPaymentMulti. Looks bought for bananas only
 * on 2026-11-23 stay owned. The game page (racer.js KART) draws them; this file owns the ids and
 * prices. Owned ids live in the Banana Shop state (`owned`), so they sync like shop items.
 */
/** Banana part of each look's price. */
export const KART_ITEMS: Record<string, number> = {
  kart_wheels_gold: 150,
  kart_wheels_neon: 100,
  kart_wheels_chrome: 100,
  kart_trail_banana: 120,
  kart_trail_rainbow: 150,
  kart_trail_fire: 120,
  kart_horn_honk: 50,
  kart_horn_monke: 75,
  kart_horn_air: 75,
  // Garage phase 1 (2026-11-24): paint jobs, boost flame colours, underglow (racer.js KART draws them).
  kart_paint_flames: 200,
  kart_paint_checker: 150,
  kart_paint_camo: 150,
  kart_paint_solana: 200,
  kart_paint_banana: 150,
  kart_paint_holo: 250,
  kart_flame_blue: 100,
  kart_flame_purple: 100,
  kart_flame_green: 100,
  kart_flame_gold: 125,
  kart_glow_lime: 120,
  kart_glow_pink: 120,
  kart_glow_cyan: 120,
  kart_glow_solana: 150,
  // Garage phase 2 (2026-11-24): body kits and driver gear (racer.js applyBody / applyGear).
  kart_body_wings: 300,
  kart_body_cage: 250,
  kart_body_rocket: 400,
  kart_body_monster: 350,
  kart_body_hover: 400,
  kart_gear_helmet: 150,
  kart_gear_goggles: 150,
  kart_gear_crown: 250,
  kart_gear_cowboy: 200,
  // Garage phase 3 (2026-11-24): finish moves (racer.js tickFinishMove).
  kart_finish_confetti: 100,
  kart_finish_fireworks: 150,
  kart_finish_bananas: 150,
  kart_finish_donut: 200,
};

/** Matched sets: the pieces you don't own yet, together, at KART_SET_OFF off (bananas and $). */
export const KART_SET_OFF = 0.2;
export const KART_SETS: { id: string; name: string; pieces: string[] }[] = [
  { id: "solana", name: "Solana set", pieces: ["kart_paint_solana", "kart_glow_solana", "kart_flame_purple", "kart_trail_rainbow"] },
  { id: "banana", name: "Banana set", pieces: ["kart_paint_banana", "kart_trail_banana", "kart_horn_monke", "kart_finish_bananas"] },
  { id: "gold", name: "Gold set", pieces: ["kart_wheels_gold", "kart_flame_gold", "kart_gear_crown", "kart_finish_fireworks"] },
  { id: "racer", name: "Racer set", pieces: ["kart_paint_checker", "kart_body_wings", "kart_gear_helmet", "kart_finish_confetti"] },
  { id: "monster", name: "Monster set", pieces: ["kart_body_monster", "kart_paint_flames", "kart_trail_fire", "kart_finish_donut"] },
];

/** Price of the missing pieces of a set (null when fewer than 2 are missing — buy that one alone). */
export function kartSetQuote(setId: unknown, owned: string[]): { id: string; name: string; missing: string[]; bananas: number; usd: number } | null {
  const set = KART_SETS.find((s) => s.id === setId);
  if (!set) return null;
  const missing = set.pieces.filter((id) => !owned.includes(id));
  if (missing.length < 2) return null;
  const bananas = Math.round(missing.reduce((n, id) => n + KART_ITEMS[id], 0) * (1 - KART_SET_OFF));
  const usd = Math.round(missing.length * KART_USD * (1 - KART_SET_OFF) * 100) / 100;
  return { id: set.id, name: set.name, missing, bananas, usd };
}

export const isKartItem = (id: unknown): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(KART_ITEMS, id);

/** Dollar part of every look's price (owner 2026-11-24). */
export const KART_USD = 2;
