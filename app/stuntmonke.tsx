/**
 * StuntMonke (2026-12-16, designed by Ashman) — the wheelie and stunt game page
 * (public/viewer/stunt.html) inside the web app, with the holder's own monke on the Banana Bike.
 * Web: same-site page; phone: the WebView already in the binary, loading the page from onlymonkes.app
 * (OTA-safe; listed in MonkeGames on both since 2026-12-17). Progress lives in the page
 * (localStorage). onlymonkes.app/stunt opens the game page directly. A finished run
 * ({ type: "stunt", event: "run" }) goes to the world bests (src/lib/stunt/run.ts); the reply comes
 * back to the page as { type: "stuntRun", ... }.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { submitStuntRun } from "@/lib/stunt/run";
import { answerPassRequest, testParams } from "@/lib/gamesPass";

const GAME_URL = Platform.OS === "web" ? "/viewer/stunt" : "https://onlymonkes.app/viewer/stunt";

export default function StuntMonkeRoute() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const allNfts = useAppStore((s) => s.allNfts);
  const monkeN = useMemo(() => parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null, [verifiedNft, allNfts]);
  const test = testParams(useLocalSearchParams<{ monke?: string; k?: string }>());   // the private #4151 test link
  const uri = monkeN ? `${GAME_URL}?n=${monkeN}&h=1${test}` : test ? `${GAME_URL}?${test.slice(1)}` : GAME_URL;   // h=1: a holder, so the page skips the tester name and the app posts the run
  const web = useRef<WebView<{}>>(null);
  // Landscape mode (Ashman, 2026-12-17): the app is locked to portrait (native setting, OTA can't change it), so this turns the
  // game view a quarter turn and hides the header: hold the phone sideways. Phones only; browsers rotate by themselves.
  const [landscape, setLandscape] = useState(false);
  const { width: winW, height: winH } = useWindowDimensions();
  useEffect(() => { AsyncStorage.getItem("om_stunt_landscape").then((v) => { if (v === "1") setLandscape(true); }).catch(() => {}); }, []);
  const toggleLandscape = useCallback(() => setLandscape((v) => { const next = !v; AsyncStorage.setItem("om_stunt_landscape", next ? "1" : "0").catch(() => {}); return next; }), []);
  const rotated = landscape && Platform.OS !== "web";
  const onMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    let d: any;
    try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (d?.type !== "stunt") return;
    if (answerPassRequest(d, (m) => web.current?.postMessage(m)) || d.event !== "run") return;
    void submitStuntRun(d).then((r) => { if (r) web.current?.postMessage(JSON.stringify({ type: "stuntRun", ...r })); });
  }, []);
  return (
    <View style={[styles.page, { paddingTop: rotated ? 0 : insets.top }]}>
      {!rotated && <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>← {t("menuDrawer.monkeCavesBack")}</Text>
        </Pressable>
        <Text style={styles.title}>{t("monkeGames.stunt")}</Text>
        {Platform.OS !== "web" && (
          <Pressable onPress={toggleLandscape} hitSlop={8} style={styles.rot} accessibilityRole="button" accessibilityLabel="Landscape mode">
            <Text style={styles.rotText}>↻ Landscape</Text>
          </Pressable>
        )}
      </View>}
      <View style={rotated ? { position: "absolute", left: (winW - winH) / 2, top: (winH - winW) / 2, width: winH, height: winW, transform: [{ rotate: "90deg" }] } : styles.fill}>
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
      {rotated && (
        <Pressable onPress={toggleLandscape} hitSlop={10} style={[styles.exit, { top: 6, left: winW / 2 - 15 }]} accessibilityRole="button" accessibilityLabel="Back to portrait">
          <Text style={styles.rotText}>✕</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#120d22" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  back: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: THEME.accent },
  title: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  fill: { flex: 1 },
  rot: { marginLeft: "auto", paddingVertical: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.12)" },
  rotText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.accent },
  exit: { position: "absolute", width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.5)" },
  viewer: { flex: 1, backgroundColor: "#120d22" },
});
