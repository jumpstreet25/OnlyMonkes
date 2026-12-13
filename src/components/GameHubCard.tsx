/**
 * Games today (2026-12-05, games plan phase 2): one card at the top of the Banana Menu with
 * today's MonkeKart track, the week cup, the Daily Cave and your MonkeCaves progress. "You" is
 * matched by your monke number on the public boards (no extra sign-in); progress uses the same
 * no-prompt holder proof the game uses. Reads are cached for 5 minutes so opening the menu again
 * costs nothing.
 */
import React, { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FONTS, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { cleanRows, cupWeek, fmtCave, fmtRace, raceDay, WEEK_TRACKS, type BoardRow } from "@/lib/gameBoards";
import { fetchCavesProgress } from "@/lib/cavesRun";

const BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";
const CACHE_MS = 5 * 60_000;
const CAVES = 10;
/** Daily Cave number: #1 = 2026-12-05 (public/viewer/caves-daily.js dailyNumber). */
export const dailyNumber = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2026, 11, 5)) / 86_400_000) + 1;
};

type Hub = { day: string; track: BoardRow[]; cup: BoardRow[]; daily: BoardRow[]; max: number | null };
let cache: { at: number; hub: Hub } | null = null;

async function getJson(path: string): Promise<any | null> {
  try { const r = await fetch(`${BASE}${path}`); return r.ok ? await r.json() : null; } catch { return null; }
}
async function loadHub(): Promise<Hub> {
  if (cache && Date.now() - cache.at < CACHE_MS && cache.hub.day === raceDay()) return cache.hub;
  const day = raceDay();
  const [w, d, p] = await Promise.all([getJson(`/api/racer/week?week=${cupWeek(day)}`), getJson(`/api/caves/daily?day=${day}`), fetchCavesProgress()]);
  const hub: Hub = { day, track: cleanRows(w?.tracks?.[day], 3), cup: cleanRows(w?.top, 10), daily: cleanRows(d?.top, 10), max: p ? p.max : cache?.hub.max ?? null };
  cache = { at: Date.now(), hub };
  return hub;
}

function Line({ icon, title, sub, onPress }: { icon: string; title: string; sub: string; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [styles.line, pressed && styles.pressed]} accessibilityRole="button">
      <Text style={styles.icon}>{icon}</Text>
      <View style={styles.texts}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={styles.sub} numberOfLines={1}>{sub}</Text>
      </View>
      {onPress ? <Text style={styles.go}>›</Text> : null}
    </Pressable>
  );
}

export function GameHubCard({ showCaves, showRacer, open }: { showCaves: boolean; showRacer: boolean; open: (route: string) => void }) {
  const { t } = useTranslation();
  const { verifiedNft, allNfts } = useAppStore();
  const me = parseMonkeNumber(verifiedNft?.name) ?? allNfts.map((x) => parseMonkeNumber(x.name)).find((x) => x != null) ?? null;
  const [hub, setHub] = useState<Hub | null>(cache?.hub ?? null);
  useEffect(() => { let live = true; void loadHub().then((h) => { if (live) setHub(h); }); return () => { live = false; }; }, []);
  if (!showCaves && !showRacer) return null;

  const mine = (rows: BoardRow[]) => { const i = me == null ? -1 : rows.findIndex((r) => r.n === me); return i < 0 ? null : { rank: i + 1, r: rows[i] }; };
  const lead = (rows: BoardRow[], fmt: (ms: number) => string) => (rows[0] ? t("gameHub.leader", { name: rows[0].name, time: fmt(rows[0].t) }) : t("gameHub.noTimes"));
  const track = hub ? mine(hub.track) : null, cup = hub ? mine(hub.cup) : null, daily = hub ? mine(hub.daily) : null;

  return (
    <View style={styles.card}>
      <Text style={styles.head}>{t("gameHub.title")}</Text>
      {showRacer && (
        <>
          <Line icon="🏎️" title={t("gameHub.track")} onPress={() => open("/racer")}
            sub={!hub ? "…" : track ? t("gameHub.you", { rank: track.rank, time: fmtRace(track.r.t) }) : lead(hub.track, fmtRace)} />
          <Line icon="🏆" title={t("gameHub.cup")} onPress={() => open("/racer")}
            sub={!hub ? "…" : cup ? t("gameHub.youCup", { rank: cup.rank, done: cup.r.done ?? WEEK_TRACKS, all: WEEK_TRACKS }) : t("gameHub.cupJoin")} />
        </>
      )}
      {showCaves && (
        <>
          <Line icon="🕳️" title={t("gameHub.daily", { n: dailyNumber(hub?.day ?? raceDay()) })} onPress={() => open("/monkecaves")}
            sub={!hub ? "…" : daily ? t("gameHub.you", { rank: daily.rank, time: fmtCave(daily.r.t) }) : lead(hub.daily, fmtCave)} />
          {hub?.max != null && (
            <Line icon="🗺️" title={t("gameHub.caves")} onPress={() => open("/monkecaves")}
              sub={hub.max >= CAVES ? t("gameHub.allCaves") : t("gameHub.cavesDone", { done: hub.max, all: CAVES })} />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: 12, marginBottom: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,210,63,0.35)", backgroundColor: "rgba(255,210,63,0.07)", gap: 2 },
  head: { fontFamily: FONTS.display, fontSize: 11, letterSpacing: 1.5, color: "#FFD23F", marginBottom: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, paddingHorizontal: 4, borderRadius: 10 },
  pressed: { backgroundColor: "rgba(255,255,255,0.06)" },
  icon: { fontSize: 18, width: 24, textAlign: "center" },
  texts: { flex: 1, minWidth: 0 },
  title: { fontFamily: FONTS.display, fontSize: 13, color: THEME.text },
  sub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted },
  go: { fontSize: 20, color: THEME.textMuted },
});
