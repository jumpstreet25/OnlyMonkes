/** The Daily Monke as a newspaper card in Main Chat (2026-12-11). Tap → the 12-page reader. */
import React, { useEffect, useState } from "react";
import { View, Text, Image, Pressable, StyleSheet, Linking, Platform } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { fetchCover, paperReaderUrl, type PaperCover, type PaperPost } from "@/lib/dailyMonkePost";

const PAPER = "#f3ecdb";
const INK = "#24211c";
const MUTED = "#6b6355";

export function DailyMonkeCard({ post, onLongPress }: { post: PaperPost; onLongPress?: () => void }) {
  const router = useRouter();
  const { t } = useTranslation();
  const [cover, setCover] = useState<PaperCover | null>(null);

  useEffect(() => {
    let live = true;
    fetchCover(post.date).then((c) => { if (live) setCover(c); }, () => {});
    return () => { live = false; };
  }, [post.date]);

  const open = () => {
    if (Platform.OS === "web") { Linking.openURL(paperReaderUrl(post.date)).catch(() => {}); return; }
    router.push({ pathname: "/daily/[date]", params: { date: post.date } });
  };
  const headline = cover?.headline ?? null;
  const teaser = post.lines.slice(headline ? 0 : 1, headline ? 2 : 3);

  return (
    <Pressable onPress={open} onLongPress={onLongPress} delayLongPress={350} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}
      accessibilityRole="button" accessibilityLabel={`${t("dailyMonke.reader.title")}, ${post.dateLine}. ${t("dailyMonke.readPaper", { count: post.pages })}`}>
      <Text style={styles.mast} numberOfLines={1} adjustsFontSizeToFit>THE DAILY MONKE</Text>
      <View style={styles.rule} />
      <Text style={styles.dateLine} numberOfLines={1}>{post.dateLine || t("dailyMonke.edition")}</Text>
      {cover?.image ? <Image source={{ uri: cover.image }} style={styles.cover} resizeMode="cover" /> : null}
      <Text style={styles.headline} numberOfLines={3}>{headline ?? post.lines[0] ?? ""}</Text>
      {teaser.map((l, i) => (
        <Text key={i} style={styles.line} numberOfLines={2}>{l}</Text>
      ))}
      <View style={styles.button}>
        <Text style={styles.buttonText}>📖 {t("dailyMonke.readPaper", { count: post.pages })}</Text>
      </View>
    </Pressable>
  );
}

const serif = Platform.select({ android: "serif", ios: "Georgia", default: "Georgia, serif" });

const styles = StyleSheet.create({
  card: { backgroundColor: PAPER, borderRadius: 6, padding: 12, width: 290, maxWidth: "100%", borderWidth: 1, borderColor: "#d8cfba" },
  mast: { fontFamily: serif, fontWeight: "700", fontSize: 24, color: INK, textAlign: "center", letterSpacing: 0.5 },
  rule: { borderTopWidth: 3, borderColor: INK, borderStyle: "solid", marginTop: 4, marginBottom: 4, opacity: 0.85 },
  dateLine: { fontFamily: serif, fontSize: 11, color: MUTED, textAlign: "center", letterSpacing: 1, textTransform: "uppercase", marginBottom: 8 },
  cover: { width: "100%", aspectRatio: 4 / 3, borderWidth: 1, borderColor: INK, marginBottom: 8, backgroundColor: "#e8dfc8" },
  headline: { fontFamily: serif, fontWeight: "700", fontSize: 17, lineHeight: 21, color: INK, marginBottom: 4 },
  line: { fontFamily: serif, fontSize: 13, lineHeight: 18, color: INK, marginTop: 2 },
  button: { marginTop: 10, backgroundColor: INK, borderRadius: 4, paddingVertical: 9, alignItems: "center" },
  buttonText: { color: PAPER, fontWeight: "700", fontSize: 14 },
});
