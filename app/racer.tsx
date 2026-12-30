/**
 * MonkeKart — the 3D RC racer page (public/viewer/racer.html on the web-app branch)
 * inside the app, driven by the holder's own monke. Web: same-site iframe. Phone: the
 * WebView already in the binary, loading the page from onlymonkes.app (OTA-safe).
 * Hidden unless config/racer.json lets this user in. A finished daily race
 * ({ type: "racer", event: "clear" }) goes to the daily board + bananas
 * (src/lib/racer/run.ts); the reply comes back to the page as { type: "racerRun", ... }.
 * A finished weekly cup ({ event: "cup" }) → { type: "racerCup" }; the garage asks
 * ({ event: "garage" | "buy" | "buySet" }) → { type: "racerGarage", owned, balance, prices, usd }. A buy opens the
 * shop's currency picker here (bananas + $2 in SOL / USDC / SKR); closing it tells the page "cancelled".
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { WebView } from "react-native-webview";
import { GAME_PAGE_JS, useGameFullscreen } from "@/lib/gameFullscreen";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { getRacerConfig, racerVisible } from "@/lib/racer/config";
import { buyKartItem, buyKartSet, kartItemBuyable, kartSetBuyable, racerGarage, submitRacerCup, submitRacerRun } from "@/lib/racer/run";
import { answerPassRequest, testParams } from "@/lib/gamesPass";
import { KART_USD } from "@/lib/racer/kartItems";
import { CurrencyPickerSheet } from "@/components/CurrencyPickerSheet";
import { shareKartFinish } from "@/lib/shareToX";
import type { ShopCurrency } from "@/lib/solana";

const GAME_URL = Platform.OS === "web" ? "/viewer/racer" : "https://onlymonkes.app/viewer/racer";

export default function RacerRoute() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const allNfts = useAppStore((s) => s.allNfts);
  const isAdmin = useAppStore((s) => s.isGroupAdmin);
  const wallet = useAppStore((s) => s.wallet?.address ?? null);
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    getRacerConfig().then((cfg) => setAllowed(racerVisible(cfg, isAdmin, wallet))).catch(() => setAllowed(false));
  }, [isAdmin, wallet]);
  useEffect(() => {
    if (allowed === false) router.back();
  }, [allowed]);
  const monkeN = useMemo(() => parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null, [verifiedNft, allNfts]);
  const test = testParams(useLocalSearchParams<{ era?: string; k?: string }>());   // the private Solana Cup test link
  const uri = monkeN ? `${GAME_URL}?n=${monkeN}${test}` : test ? `${GAME_URL}?${test.slice(1)}` : GAME_URL;
  const web = useRef<WebView<{}>>(null);
  const onFullscreen = useGameFullscreen(web);
  const [buying, setBuying] = useState<{ id: string; name: string; usd: number; set?: boolean } | null>(null);
  const reply = useCallback((m: unknown) => web.current?.postMessage(JSON.stringify(m)), []);
  const onMessage = useCallback((e: { nativeEvent: { data: string } }) => {
    let d: any;
    try { d = JSON.parse(e.nativeEvent.data); } catch { return; }
    if (d?.type !== "racer") return;
    if (onFullscreen(d) || answerPassRequest(d, (m) => web.current?.postMessage(m))) return;
    // Share a finish: our own monke number, never the page's (2026-11-26).
    if (d.event === "share") { if (monkeN != null) shareKartFinish(monkeN, String(d.day), Number(d.ms), String(d.medal), Number(d.rank) || 0); return; }
    if (d.event === "clear") void submitRacerRun(d).then((r) => { if (r) reply({ type: "racerRun", ...r }); });
    else if (d.event === "cup") void submitRacerCup(d).then((r) => { if (r) reply({ type: "racerCup", ...r }); });
    else if (d.event === "garage") void racerGarage().then(reply).catch(() => {});
    else if (d.event === "buy") {
      const id = d.item, name = typeof d.name === "string" ? d.name.slice(0, 40) : "Kart look";
      void kartItemBuyable(id).then((problem) => {
        if (problem) void racerGarage(problem === "already yours" ? { bought: id } : { error: problem }).then(reply);
        else setBuying({ id, name, usd: KART_USD });
      }).catch(() => {});
    }
    else if (d.event === "buySet") {
      void kartSetBuyable(d.set).then((r) => {
        if ("problem" in r) void racerGarage({ error: r.problem }).then(reply);
        else setBuying({ id: r.quote.id, name: `${r.quote.name} (${r.quote.missing.length} pieces)`, usd: r.quote.usd, set: true });
      }).catch(() => {});
    }
  }, [reply, monkeN, onFullscreen]);
  return (
    <View style={[styles.page, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={8} style={styles.back} accessibilityRole="button">
          <Text style={styles.backText}>← {t("menuDrawer.monkeCavesBack")}</Text>
        </Pressable>
        <Text style={styles.title}>{t("menuDrawer.monkeRC")}</Text>
      </View>
      {allowed && (
        <WebView
          key={uri}
          ref={web}
          source={{ uri }}
          onMessage={onMessage}
          // marks our own WebView: the page treats anything else (wallet browsers too) as the demo
          injectedJavaScriptBeforeContentLoaded={GAME_PAGE_JS}
          // Lets the page go fullscreen, which is also what lets the phone turn to landscape.
          allowsFullscreenVideo
          style={styles.viewer}
          bounces={false}
          overScrollMode="never"
          allowsInlineMediaPlayback
          mediaPlaybackRequiresUserAction={false}
        />
      )}
      <CurrencyPickerSheet
        visible={!!buying}
        usdCost={buying?.usd ?? KART_USD}
        itemName={buying ? `MonkeKart · ${buying.name}` : ""}
        onClose={() => { setBuying(null); void racerGarage({ error: "cancelled" }).then(reply).catch(() => {}); }}
        onChoose={(currency: ShopCurrency) => {
          const b = buying;
          setBuying(null);
          if (b) void (b.set ? buyKartSet(b.id, currency) : buyKartItem(b.id, currency)).then(reply).catch(() => {});
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#0b1a12" },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 8 },
  back: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: THEME.accent },
  title: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text },
  viewer: { flex: 1, backgroundColor: "#0b1a12" },
});
