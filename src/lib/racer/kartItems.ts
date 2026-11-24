/**
 * MonkeKart garage (2026-11-23): kart looks — wheels, trails, horns. Looks only, never speed.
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
};

export const isKartItem = (id: unknown): id is string => typeof id === "string" && Object.prototype.hasOwnProperty.call(KART_ITEMS, id);

/** Dollar part of every look's price (owner 2026-11-24). */
export const KART_USD = 2;
