/**
 * StuntMonke (2026-12-16, designed by Ashman) — the wheelie and stunt game page
 * (public/viewer/stunt.html) inside the web app, with the holder's own monke on the Banana Bike.
 * Website only for now (the Games tab lists it on the web only). Progress lives in the page
 * (localStorage). onlymonkes.app/stunt opens the game page directly.
 */
import React, { useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";

const GAME_URL = Platform.OS === "web" ? "/viewer/stunt" : "https://onlymonkes.app/viewer/stunt";

export default function StuntMonkeRoute() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const allNfts = useAppStore((s) => s.allNfts);
  const monkeN = useMemo(() => parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null, [verifiedNft, allNfts]);
  const uri = monkeN ? `${GAME_URL}?n=${monkeN}` : GAME_URL;
  const web = useRef<WebView>(null);
  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>← {t("menuDrawer.monkeCavesBack")}</Text>
        </Pressable>
        <Text style={styles.title}>{t("monkeGames.stunt")}</Text>
      </View>
      <WebView
        key={uri}
        ref={web}
        source={{ uri }}
        style={styles.viewer}
        bounces={false}
        overScrollMode="never"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#120d22" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  back: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: THEME.accent },
  title: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  viewer: { flex: 1, backgroundColor: "#120d22" },
});
