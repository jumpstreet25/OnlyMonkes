/**
 * Asked once, right after the first login: English or Español. The pick is stored for good
 * (appStore.setLanguage → om_language_v1) and only changes in Settings. Until then the app is English.
 * Holders who already picked in Settings never see it.
 */
import React, { useMemo } from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { usePathname } from "expo-router";
import { GlassModal } from "@/components/GlassModal";
import { useAppStore } from "@/store/appStore";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { suggestLanguage } from "@/lib/languageDetect";
import type { SupportedLanguage } from "@/lib/i18n";

const OPTIONS: { code: SupportedLanguage; label: string; sub: string }[] = [
  { code: "en", label: "English", sub: "Use OnlyMonkes in English" },
  { code: "es", label: "Español", sub: "Usar OnlyMonkes en español" },
];

export function LanguageFirstRun() {
  const pathname = usePathname();
  const wallet = useAppStore((s) => s.wallet);
  const verified = useAppStore((s) => s.verified);
  const chosen = useAppStore((s) => s.languageChosen);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const suggested = useMemo(() => suggestLanguage(), []);

  const show = chosen === false && !!wallet && verified && (pathname === "/chat" || pathname === "/genesis-chat");
  if (!show) return null;
  const ordered = suggested === "es" ? [OPTIONS[1], OPTIONS[0]] : OPTIONS;

  return (
    <GlassModal visible onClose={() => {}}>
      <Text style={s.title}>Choose your language</Text>
      <Text style={s.titleEs}>Elige tu idioma</Text>
      <View style={s.list}>
        {ordered.map((o) => (
          <Pressable
            key={o.code}
            onPress={() => setLanguage(o.code)}
            style={({ pressed }) => [s.opt, o.code === suggested && s.optOn, pressed && { opacity: 0.8 }]}
            accessibilityRole="button"
          >
            <Text style={[s.label, o.code === suggested && { color: MONKE_BLUE }]}>{o.label}</Text>
            <Text style={s.sub}>{o.sub}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.fine}>Change it any time in Settings · Puedes cambiarlo en Ajustes</Text>
    </GlassModal>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: FONTS.display, fontSize: 21, color: THEME.text, textAlign: "center" },
  titleEs: { fontFamily: FONTS.bodyMed, fontSize: 15, color: THEME.textMuted, textAlign: "center", marginTop: 2 },
  list: { gap: 10, marginTop: 18 },
  opt: { borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  optOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1A" },
  label: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  sub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textDim, textAlign: "center", marginTop: 14 },
});
