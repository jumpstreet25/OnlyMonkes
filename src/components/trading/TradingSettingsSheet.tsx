import React, { useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, TextInput } from "react-native";
import { useTranslation } from "react-i18next";
import { GlassModal } from "@/components/GlassModal";
import { THEME, FONTS, MONKE_BLUE } from "@/lib/constants";
import { MAX_QUICK_BUY_SOL, SLIPPAGE_CHOICES, parseBuySize, useTradingPrefs } from "@/lib/trading/prefs";

export function TradingSettingsSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { buySizes, slippageBps, set } = useTradingPrefs();
  const [draft, setDraft] = useState(buySizes.map(String));
  const [slip, setSlip] = useState(slippageBps);

  useEffect(() => {
    if (visible) { setDraft(buySizes.map(String)); setSlip(slippageBps); }
  }, [visible, buySizes, slippageBps]);

  const parsed = draft.map(parseBuySize);
  const valid = parsed.every((v) => v !== null);

  const save = () => {
    if (!valid) return;
    set({ buySizes: parsed as [number, number, number], slippageBps: slip });
    onClose();
  };

  return (
    <GlassModal visible={visible} onClose={onClose} position="bottom">
      <Text style={s.title}>{t("trading.settings.title")}</Text>

      <Text style={s.label}>{t("trading.settings.sizes")}</Text>
      <View style={s.row}>
        {draft.map((v, i) => (
          <View key={i} style={[s.inputWrap, parsed[i] === null && s.bad]}>
            <TextInput
              nativeID={`trading-size-${i}`}
              value={v}
              onChangeText={(x) => setDraft((d) => d.map((old, j) => (j === i ? x : old)))}
              keyboardType="decimal-pad"
              style={s.input}
              maxLength={6}
              selectTextOnFocus
            />
            <Text style={s.unit}>SOL</Text>
          </View>
        ))}
      </View>
      <Text style={s.hint}>{t("trading.settings.sizesHint", { max: MAX_QUICK_BUY_SOL })}</Text>

      <Text style={s.label}>{t("trading.settings.slippage")}</Text>
      <View style={s.row}>
        {SLIPPAGE_CHOICES.map((bps) => (
          <Pressable key={bps} onPress={() => setSlip(bps)} style={[s.chip, slip === bps && s.chipOn]}>
            <Text style={[s.chipText, slip === bps && s.chipTextOn]}>{bps / 100}%</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.hint}>{t("trading.settings.slippageHint")}</Text>

      <Pressable onPress={save} disabled={!valid} style={[s.save, !valid && { opacity: 0.5 }]}>
        <Text style={s.saveText}>{t("trading.settings.save")}</Text>
      </Pressable>
    </GlassModal>
  );
}

const s = StyleSheet.create({
  title: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text, marginBottom: 6 },
  label: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 0.8, marginTop: 16, marginBottom: 8, textTransform: "uppercase" },
  row: { flexDirection: "row", gap: 8 },
  inputWrap: { flex: 1, flexDirection: "row", alignItems: "center", borderRadius: 12, backgroundColor: "rgba(255,255,255,0.06)", paddingHorizontal: 12, borderWidth: 1, borderColor: "transparent" },
  bad: { borderColor: "#EF4444" },
  input: { flex: 1, fontFamily: FONTS.display, fontSize: 18, color: THEME.text, paddingVertical: 10, minWidth: 0 },
  unit: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted },
  hint: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, marginTop: 6 },
  chip: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "transparent" },
  chipOn: { borderColor: MONKE_BLUE, backgroundColor: MONKE_BLUE + "1F" },
  chipText: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.textMuted },
  chipTextOn: { color: MONKE_BLUE },
  save: { marginTop: 20, height: 48, borderRadius: 14, backgroundColor: MONKE_BLUE, alignItems: "center", justifyContent: "center" },
  saveText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#06121F" },
});
