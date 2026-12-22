/**
 * The Daily Monke reader (2026-12-11): the 12-page paper from onlymonkes.app/daily/<date>?app=1, full screen,
 * one page at a time (the page itself turns pages: swipe, arrows, its bottom bar). Only the paper's own pages
 * open in here; source links go to the browser. No wallet bridge, no messages to or from the page.
 */
import React, { useState } from "react";
import { View, Text, Pressable, ActivityIndicator, StyleSheet, Linking } from "react-native";
import { WebView } from "react-native-webview";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { ErrorBoundary } from "../../src/components/ErrorBoundary";
import { isPaperDate, isPaperPageUrl, paperReaderUrl } from "../../src/lib/dailyMonkePost";

const TABLE = "#2a2620";
const PAPER = "#f3ecdb";

function Reader() {
  const { date } = useLocalSearchParams<{ date: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const ok = typeof date === "string" && isPaperDate(date);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/chat"));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.bar}>
        <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("dailyMonke.reader.close")}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
        <Text style={styles.title}>{t("dailyMonke.reader.title")}</Text>
        <View style={{ width: 24 }} />
      </View>
      {!ok || failed ? (
        <View style={styles.center}>
          <Text style={styles.msg}>{t("dailyMonke.reader.failed")}</Text>
          {ok ? (
            <Pressable style={styles.retry} onPress={() => { setFailed(false); setLoading(true); setAttempt((a) => a + 1); }}>
              <Text style={styles.retryText}>{t("dailyMonke.reader.retry")}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          <WebView
            key={attempt}
            source={{ uri: paperReaderUrl(date) }}
            style={{ flex: 1, backgroundColor: TABLE }}
            originWhitelist={["https://*"]}
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={(req) => {
              if (isPaperPageUrl(req.url) || req.url === "about:blank") return true;
              if (/^https:\/\//i.test(req.url)) Linking.openURL(req.url).catch(() => {});
              return false;
            }}
            onLoadEnd={() => setLoading(false)}
            onError={() => setFailed(true)}
            onHttpError={(e) => { if (e.nativeEvent.statusCode >= 500) setFailed(true); }}
            javaScriptEnabled
            domStorageEnabled={false}
            allowFileAccess={false}
            mediaPlaybackRequiresUserAction
            overScrollMode="never"
          />
          {loading ? (
            <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
              <ActivityIndicator size="large" color={PAPER} />
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

export default function DailyMonkeRoute() {
  return (
    <ErrorBoundary fallbackMessage="The paper hit an error. Go back and try again.">
      <Reader />
    </ErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: TABLE },
  bar: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16 },
  close: { color: PAPER, fontSize: 20, width: 24 },
  title: { color: PAPER, fontSize: 17, fontWeight: "700", fontFamily: "serif" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  msg: { color: PAPER, fontSize: 15, textAlign: "center", lineHeight: 22 },
  retry: { marginTop: 16, backgroundColor: PAPER, borderRadius: 4, paddingVertical: 10, paddingHorizontal: 18 },
  retryText: { color: TABLE, fontWeight: "700" },
});
