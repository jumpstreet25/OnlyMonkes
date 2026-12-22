export const CAVE_COUNT = 10;

/** Whole caves beaten, clamped to what exists; anything odd shows no chips. */
export const cavesBeaten = (max: unknown): number => (Number.isInteger(max) ? Math.max(0, Math.min(CAVE_COUNT, max as number)) : 0);
export const isCaveLegend = (max: unknown) => cavesBeaten(max) >= CAVE_COUNT;
