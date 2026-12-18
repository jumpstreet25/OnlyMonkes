/**
 * MonkeGames page (2026-12-18): the website sidebar's one "MonkeGames" entry. Lists every game with
 * its logo (same cards as the Banana Menu tab). MonkeCaves and MonkeKart keep their config gates.
 */
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { MonkeGamesView } from "@/components/MonkeGamesView";
import { getMonkeCavesConfig, monkeCavesVisible, type MonkeCavesConfig } from "@/lib/monkeCaves/config";
import { getRacerConfig, racerVisible, type RacerConfig } from "@/lib/racer/config";

export default function MonkeGamesRoute() {
  const insets = useSafeAreaInsets();
  const isGroupAdmin = useAppStore((s) => s.isGroupAdmin);
  const wallet = useAppStore((s) => s.wallet?.address ?? null);
  const [cavesCfg, setCavesCfg] = useState<MonkeCavesConfig | null>(null);
  useEffect(() => { getMonkeCavesConfig().then(setCavesCfg).catch(() => {}); }, []);
  const [racerCfg, setRacerCfg] = useState<RacerConfig | null>(null);
  useEffect(() => { getRacerConfig().then(setRacerCfg).catch(() => {}); }, []);
  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>MonkeGames</Text>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <MonkeGamesView
          showCaves={monkeCavesVisible(cavesCfg, isGroupAdmin, wallet)}
          showRacer={racerVisible(racerCfg, isGroupAdmin, wallet)}
          open={(route) => router.push(route as any)}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: THEME.bg },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  back: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: THEME.accent },
  title: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  content: { padding: 16, maxWidth: 640, width: "100%", alignSelf: "center" },
});
