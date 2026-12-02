/**
 * Which language to suggest on the first-login question. Read from the phone's own locale
 * (I18nManager / Intl on native, navigator on web) — no expo-localization, OTA-safe.
 * Spanish only for a Spanish-speaking country or a phone already set to Spanish; English otherwise.
 * Nothing switches until the holder picks (stored for good in om_language_v1).
 */
import { I18nManager, Platform } from "react-native";
import type { SupportedLanguage } from "@/lib/i18n";

const SPANISH_REGIONS = new Set([
  "ES", "MX", "AR", "CO", "CL", "PE", "VE", "EC", "GT", "CU", "BO", "DO", "HN",
  "PY", "SV", "NI", "CR", "PA", "UY", "PR", "GQ",
]);

export function deviceLocale(): string {
  try {
    if (Platform.OS === "web" && typeof navigator !== "undefined") return navigator.language || "";
  } catch { /* no navigator */ }
  try {
    const id = (I18nManager as unknown as { getConstants?: () => { localeIdentifier?: string } }).getConstants?.().localeIdentifier;
    if (id) return String(id);
  } catch { /* not exposed */ }
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || "";
  } catch {
    return "";
  }
}

export function suggestLanguage(locale: string = deviceLocale()): SupportedLanguage {
  const parts = locale.replace(/_/g, "-").split("-");
  const lang = (parts[0] || "").toLowerCase();
  const region = parts.slice(1).find((p) => /^[A-Za-z]{2}$/.test(p))?.toUpperCase();
  if (region && SPANISH_REGIONS.has(region)) return "es";
  return lang === "es" ? "es" : "en";
}
