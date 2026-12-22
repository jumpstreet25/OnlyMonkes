/**
 * This week's quests (2026-12-22): three cross-game quests and an all-three bonus, in bananas. Sits
 * under "Games today" on the Games tab. Progress counts runs the game servers accepted; claiming is
 * phone-only (bananas live on the phone), the website shows the same card read-only.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { toast } from "sonner-native";
import { FONTS, THEME } from "@/lib/constants";
import { claimable, claimQuests, fetchQuestCard, type QuestCardData } from "@/lib/weeklyQuests";

export function QuestCard() {
  const { t } = useTranslation();
  const [d, setD] = useState<QuestCardData | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { setD(await fetchQuestCard()); }, []);
  useEffect(() => { void load(); }, [load]);
  if (!d) return null;

  const owed = claimable(d);
  const doneAll = d.quests.every((q) => q.claimed) && (!d.bonus.done || d.bonus.claimed);
  const onClaim = async () => {
    if (busy) return;
    setBusy(true);
    const n = await claimQuests();
    if (n > 0) toast(t("quests.claimed", { n }));
    else toast.error(t("quests.claimFailed"));
    await load();
    setBusy(false);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.head}>{t("quests.title")}</Text>
      {d.quests.map((q) => (
        <View key={q.id} style={styles.line}>
          <Text style={styles.icon}>{q.claimed ? "✅" : q.done ? "🎁" : "▫️"}</Text>
          <View style={styles.texts}>
            <Text style={styles.title} numberOfLines={1}>{t(`quests.q.${q.id}`, { n: q.need })}</Text>
            <Text style={styles.sub}>{q.have}/{q.need} · {t("quests.reward", { n: q.bananas })}</Text>
          </View>
        </View>
      ))}
      <View style={styles.line}>
        <Text style={styles.icon}>{d.bonus.claimed ? "✅" : d.bonus.done ? "🎁" : "⭐"}</Text>
        <View style={styles.texts}>
          <Text style={styles.title} numberOfLines={1}>{t("quests.bonus")}</Text>
          <Text style={styles.sub}>{t("quests.reward", { n: d.bonus.bananas })}</Text>
        </View>
      </View>
      {owed > 0 ? (
        Platform.OS === "web"
          ? <Text style={styles.note}>{t("quests.claimOnPhone", { n: owed })}</Text>
          : <Pressable onPress={onClaim} disabled={busy} style={({ pressed }) => [styles.claim, pressed && { opacity: 0.8 }]} accessibilityRole="button">
              <Text style={styles.claimText}>{busy ? "…" : t("quests.claim", { n: owed })}</Text>
            </Pressable>
      ) : doneAll ? <Text style={styles.note}>{t("quests.allDone")}</Text>
        : d.closes ? <Text style={styles.note}>{t("quests.resets")}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: "rgba(120,200,255,0.35)", backgroundColor: "rgba(120,200,255,0.07)" },
  head: { fontFamily: FONTS.display, fontSize: 11, letterSpacing: 1.5, color: "#7CC8FF", marginBottom: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 5, paddingHorizontal: 4 },
  icon: { fontSize: 16, width: 24, textAlign: "center" },
  texts: { flex: 1, minWidth: 0 },
  title: { fontFamily: FONTS.display, fontSize: 13, color: THEME.text },
  sub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted },
  claim: { alignSelf: "stretch", marginTop: 6, paddingVertical: 10, borderRadius: 12, backgroundColor: "rgba(255,210,63,0.9)", alignItems: "center" },
  claimText: { fontFamily: FONTS.display, fontSize: 13, color: "#1a1200" },
  note: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, textAlign: "center", marginTop: 6 },
});
