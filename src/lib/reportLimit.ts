/**
 * Sentry report limiter (2026-11-24). The XMTP credential paths reported every failure: a Saga sat
 * on a declined wallet prompt and sent ~4 init reports an hour (ONLYMONKES-1B), 293 credential
 * reports in total (1D). One report per key per window, remembered across app restarts and OTA
 * reloads, so a phone stuck on the same failure reports it once instead of all day.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

const STORE_KEY = "om_report_limit_v1";
const MAX_KEYS = 50;

let _seen: Record<string, number> | null = null;

async function seen(): Promise<Record<string, number>> {
  if (_seen) return _seen;
  try {
    const raw = await AsyncStorage.getItem(STORE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    _seen = parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    _seen = {};
  }
  return _seen;
}

/** Pure check for tests: may `key` report at `now`, and the map to keep afterwards. */
export function decideReport(map: Record<string, number>, key: string, windowMs: number, now: number): { report: boolean; next: Record<string, number> } {
  const last = map[key];
  if (typeof last === "number" && now - last < windowMs && now >= last) return { report: false, next: map };
  const next = { ...map, [key]: now };
  const keys = Object.keys(next);
  if (keys.length > MAX_KEYS) {
    keys.sort((a, b) => next[a] - next[b]).slice(0, keys.length - MAX_KEYS).forEach((k) => delete next[k]);
  }
  return { report: true, next };
}

/** True at most once per `windowMs` for `key` on this phone. Never throws. */
export async function shouldReport(key: string, windowMs: number): Promise<boolean> {
  try {
    const { report, next } = decideReport(await seen(), key, windowMs, Date.now());
    if (report) {
      _seen = next;
      AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)).catch(() => {});
    }
    return report;
  } catch {
    return false;
  }
}

/** Groups messages that differ only in numbers (seconds, counts, ids) under one key. */
export function reportKey(prefix: string, message: string): string {
  return `${prefix}:${message.replace(/\d+/g, "#").slice(0, 80)}`;
}
