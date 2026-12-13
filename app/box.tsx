/**
 * Monke KO — the boxing game page (public/viewer/box.html on the web-app branch) inside the app,
 * with the holder's own monke as the fighter. Web: same-site iframe. Phone: the WebView already in
 * the binary, loading the page from onlymonkes.app (OTA-safe). Open to every holder; the circuit
 * progress lives in the page (localStorage), so nothing is sent back yet.
 */
import React, { useCallback, useMemo, useRef } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { GAME_PAGE_JS, useGameFullscreen } from "@/lib/gameFullscreen";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";

const GAME_URL = Platform.OS === "web" ? "/viewer/box" : "https://onlymonkes.app/viewer/box";

export default function BoxRoute() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const allNfts = useAppStore((s) => s.allNfts);
  const monkeN = useMemo(() => parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null, [verifiedNft, allNfts]);
  const uri = monkeN ? `${GAME_URL}?n=${monkeN}` : GAME_URL;
  const web = useRef<WebView<{}>>(null);
  const onFullscreen = useGameFullscreen(web);
  const onMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    let d: any;
    try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (d?.type === "box") onFullscreen(d);
  }, [onFullscreen]);
  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>← {t("menuDrawer.monkeCavesBack")}</Text>
        </Pressable>
        <Text style={styles.title}>{t("monkeGames.ko")}</Text>
      </View>
      <WebView
        key={uri}
        ref={web}
        source={{ uri }}
        onMessage={onMessage}
        injectedJavaScriptBeforeContentLoaded={GAME_PAGE_JS}
        allowsFullscreenVideo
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
