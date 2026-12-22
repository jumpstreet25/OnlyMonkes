/**
 * MonkeCaves chips on the profile card (2026-12-22): one small chip per cave you've beaten, the
 * latest one lit, and a gold LEGENDARY chip for beating cave 10 (BIG TECH HQ). Read from the same
 * server progress the game saves (no cNFTs, nothing self-reported), no wallet prompt.
 */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";

import { cavesBeaten, isCaveLegend } from "@/lib/caveChips";

export const LEGEND_GOLD = "#FFD23F";

export function CaveChips({ max }: { max: number }) {
  const { t } = useTranslation();
  const n = cavesBeaten(max);
  if (n === 0) return null;
  return (
    <View style={styles.wrap}>
      <Text style={styles.head}>{t("caveChips.title")}</Text>
      <View style={styles.row}>
        {isCaveLegend(n) && (
          <View style={[styles.chip, styles.legend]}>
            <Text style={[styles.text, { color: LEGEND_GOLD }]}>{t("caveChips.legendary")}</Text>
          </View>
        )}
        {Array.from({ length: n }, (_, i) => i + 1).map((c) => (
          <View key={c} style={[styles.chip, c === n && !isCaveLegend(n) && styles.latest]}>
            <Text style={[styles.text, c === n && !isCaveLegend(n) && { color: "#FFE9A0" }]}>{t("caveChips.cave", { n: c })}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, gap: 6 },
  head: { fontFamily: FONTS.bodyMed, fontSize: 11, color: THEME.textMuted },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: { backgroundColor: "rgba(0,0,0,0.18)", borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 0.5, borderColor: "rgba(255,255,255,0.12)" },
  latest: { borderColor: "rgba(255,210,63,0.7)", backgroundColor: "rgba(255,210,63,0.12)" },
  legend: { borderColor: LEGEND_GOLD, borderWidth: 1, backgroundColor: "rgba(255,210,63,0.16)" },
  text: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted },
});
