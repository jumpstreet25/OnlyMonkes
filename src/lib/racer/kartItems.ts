/**
 * MonkeKart garage (2026-11-23): kart looks bought with bananas — wheels, trails, horns.
 * Looks only, never speed. The game page (racer.js KART) draws them; this file owns the ids and
 * prices. Owned ids live in the Banana Shop state (`owned`), so they sync like shop items.
 */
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
