// Maths that gives the same bits on every phone, browser and server (2026-12-30, fair-play referee).
// Browsers round Math.sin/exp/hypot/… differently in the last digit, so a run ridden on an iPhone could
// drift when the referee rides it again. Only + − × ÷ and Math.sqrt/floor/abs are exact everywhere, so
// the rules files use these instead. Changing a digit here changes every game's rules: bump their versions.
const PI = Math.PI, HALF_PI = PI / 2, TWO_PI = PI * 2, LN2 = 0.6931471805599453;
const sinCore = (x) => { const y = x * x; return x * (1 + y * (-1 / 6 + y * (1 / 120 + y * (-1 / 5040 + y * (1 / 362880 + y * (-1 / 39916800 + y * (1 / 6227020800 + y * (-1 / 1307674368000)))))))); };
const cosCore = (x) => { const y = x * x; return 1 + y * (-1 / 2 + y * (1 / 24 + y * (-1 / 720 + y * (1 / 40320 + y * (-1 / 3628800 + y * (1 / 479001600 + y * (-1 / 87178291200))))))); };
/** Nearest quarter turn, then a short series, so sin(0) is exactly 0 and cos(0) exactly 1. */
export function sin(x) {
  const q = Math.floor(x / HALF_PI + 0.5), r = x - q * HALF_PI;
  switch (((q % 4) + 4) % 4) { case 0: return sinCore(r); case 1: return cosCore(r); case 2: return -sinCore(r); default: return -cosCore(r); }
}
export function cos(x) {
  const q = Math.floor(x / HALF_PI + 0.5), r = x - q * HALF_PI;
  switch (((q % 4) + 4) % 4) { case 0: return cosCore(r); case 1: return -sinCore(r); case 2: return -cosCore(r); default: return sinCore(r); }
}
function atanCore(z) { // |z| ≤ 1
  if (z > 0.4142135623730951) return PI / 4 + atanCore((z - 1) / (z + 1));
  if (z < -0.4142135623730951) return -PI / 4 + atanCore((z + 1) / (1 - z));
  const y = z * z; let t = 0;
  for (let n = 41; n >= 1; n -= 2) t = 1 / n - y * t;
  return z * t;
}
export function atan2(y, x) {
  if (x === 0 && y === 0) return 0;
  if (Math.abs(x) >= Math.abs(y)) { const a = atanCore(y / x); return x > 0 ? a : y >= 0 ? a + PI : a - PI; }
  const a = atanCore(x / y); return y > 0 ? HALF_PI - a : -HALF_PI - a;
}
export const hypot = (x, y) => Math.sqrt(x * x + y * y);
export function exp(x) {
  const k = Math.floor(x / LN2 + 0.5), r = x - k * LN2; let t = 1;
  for (let n = 18; n >= 1; n--) t = 1 + (r * t) / n;
  for (let i = Math.abs(k); i > 0; i--) t = k > 0 ? t * 2 : t / 2;
  return t;
}
/** Natural log, x > 0. */
export function log(x) {
  let k = 0; while (x > 1.4142135623730951) { x /= 2; k++; } while (x < 0.7071067811865476) { x *= 2; k--; }
  const z = (x - 1) / (x + 1), y = z * z; let t = 0;
  for (let n = 35; n >= 1; n -= 2) t = 1 / n + y * t;
  return 2 * z * t + k * LN2;
}
/** x to the power p, x > 0. */
export const pow = (x, p) => exp(p * log(x));
