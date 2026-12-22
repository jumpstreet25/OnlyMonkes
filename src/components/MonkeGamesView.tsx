/**
 * MonkeGames (2026-12-13): one Banana Menu tab for the games. The "Games today" card on top,
 * then a card per game with its icon (assets/games: cartoon 3D scenes on OnlyMonkes blue since
 * 2026-12-17, rendered by scripts/web/gen-game-icons-3d.mjs). MonkeCaves + MonkeKart keep their config gates; Monke KO is open to all;
 * StuntMonke is listed on the website only.
 */
import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";
import { GameHubCard } from "@/components/GameHubCard";
import { QuestCard } from "@/components/QuestCard";

type Game = { key: string; route: string; name: string; sub: string; icon: ImageSourcePropType };

export function MonkeGamesView({ showCaves, showRacer, open }: { showCaves: boolean; showRacer: boolean; open: (route: string) => void }) {
  const { t } = useTranslation();
  const games: Game[] = [
    ...(showCaves ? [{ key: "caves", route: "/monkecaves", name: t("menuDrawer.monkeCaves"), sub: t("monkeGames.cavesSub"), icon: require("../../assets/games/monkecaves.png") }] : []),
    ...(showRacer ? [{ key: "kart", route: "/racer", name: t("menuDrawer.monkeRC"), sub: t("monkeGames.kartSub"), icon: require("../../assets/games/monkekart.png") }] : []),
    { key: "ko", route: "/box", name: t("monkeGames.ko"), sub: t("monkeGames.koSub"), icon: require("../../assets/games/monkeko.png") },
    // StuntMonke (2026-12-16, designed by Ashman): website only for now.
    ...(Platform.OS === "web" ? [{ key: "stunt", route: "/stuntmonke", name: t("monkeGames.stunt"), sub: t("monkeGames.stuntSub"), icon: require("../../assets/games/stuntmonke.png") }] : []),
  ];
  return (
    <View>
      <GameHubCard showCaves={showCaves} showRacer={showRacer} open={open} />
      <QuestCard />
      <View style={styles.list}>
        {games.map((g) => (
          <Pressable
            key={g.key}
            onPress={() => open(g.route)}
            style={({ pressed }) => [styles.card, pressed && { opacity: 0.75 }]}
            accessibilityRole="button"
            accessibilityLabel={g.name}
          >
            <Image source={g.icon} style={styles.icon} />
            <View style={styles.texts}>
              <Text style={styles.name}>{g.name}</Text>
              <Text style={styles.sub} numberOfLines={2}>{g.sub}</Text>
            </View>
            <Text style={styles.go}>›</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 10, marginTop: 4 },
  card: {
    flexDirection: "row", alignItems: "center", gap: 14,
    padding: 12, borderRadius: 14,
    backgroundColor: THEME.surface, borderWidth: 1, borderColor: THEME.border,
  },
  icon: { width: 64, height: 64, borderRadius: 12 },
  texts: { flex: 1, gap: 3 },
  name: { fontFamily: FONTS.display, fontSize: 17, color: THEME.text },
  sub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted },
  go: { fontFamily: FONTS.display, fontSize: 22, color: THEME.accent },
});
