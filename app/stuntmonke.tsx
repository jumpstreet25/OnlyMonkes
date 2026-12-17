/**
 * StuntMonke (2026-12-16, designed by Ashman) — the wheelie and stunt game page
 * (public/viewer/stunt.html) inside the web app, with the holder's own monke on the Banana Bike.
 * Web: same-site page; phone: the WebView already in the binary, loading the page from onlymonkes.app
 * (OTA-safe; listed in MonkeGames on both since 2026-12-17). Progress lives in the page
 * (localStorage). onlymonkes.app/stunt opens the game page directly. A finished run
 * ({ type: "stunt", event: "run" }) goes to the world bests (src/lib/stunt/run.ts); the reply comes
 * back to the page as { type: "stuntRun", ... }.
 */
import React, { useCallback, useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { submitStuntRun } from "@/lib/stunt/run";

const GAME_URL = Platform.OS === "web" ? "/viewer/stunt" : "https://onlymonkes.app/viewer/stunt";

export default function StuntMonkeRoute() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const allNfts = useAppStore((s) => s.allNfts);
  const monkeN = useMemo(() => parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null, [verifiedNft, allNfts]);
  const uri = monkeN ? `${GAME_URL}?n=${monkeN}` : GAME_URL;
  const web = useRef<WebView>(null);
  const onMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    let d: any;
    try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (d?.type !== "stunt" || d.event !== "run") return;
    void submitStuntRun(d).then((r) => { if (r) web.current?.postMessage(JSON.stringify({ type: "stuntRun", ...r })); });
  }, []);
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
        onMessage={onMessage}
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
