/**
 * Game sections of the one-page Leaderboard (owner 2026-11-30: no tabs). MonkeKart: today's and
 * yesterday's track as separate boards (48 h), top 5 / top 3 with "See all" for each top 10.
 * MonkeCaves: the all-time #1 per cave, tap a cave for its top 10. Read from the public GETs in
 * worker-actions/src/racer.ts and caves.ts (404 "not released" until a board is "on"). Read-only.
 * HOLDERS | TESTERS switch (owner 2026-12-03): tester-key players (worker testers.ts) have their own
 * boards (?board=testers), never mixed with holders'.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { FONTS, THEME } from "@/lib/constants";
import { monkeImageForNumber } from "@/lib/monkeMeme/monkeNumbers";
import { useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { cleanRows, fmtCave, fmtRace, prevRaceDay, raceDay, type BoardRow } from "@/lib/gameBoards";

// Web is served from onlymonkes.app (same origin); the phone calls it directly.
const BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";
const MEDALS = ["🥇", "🥈", "🥉"];

type Racer = { day: string; top: BoardRow[] } | null;
const racerFrom = (r: any): Racer => (r && Array.isArray(r.top) ? { day: /^\d{4}-\d{2}-\d{2}$/.test(String(r.day)) ? String(r.day) : "", top: cleanRows(r.top, 10) } : null);
type Caves = Record<string, BoardRow[]> | null;

async function getJson(path: string): Promise<any | null> {
  try {
    const res = await fetch(`${BASE}${path}`);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

function Row({ r, i, time, cardStyle, label }: { r: BoardRow; i: number; time: string; cardStyle: object; label?: string }) {
  const img = r.n != null ? monkeImageForNumber(r.n) : null;
  return (
    <View style={[styles.row, cardStyle]}>
      <Text style={styles.rank}>{label ?? (i < 3 ? MEDALS[i] : `${i + 1}.`)}</Text>
      {img ? <Image source={{ uri: img }} style={styles.pfp} /> : <View style={[styles.pfp, styles.pfpFallback]}><Text>🐒</Text></View>}
      <Text style={styles.name} numberOfLines={1}>{r.name}</Text>
      <Text style={styles.time}>{time}</Text>
    </View>
  );
}

export function SeeAll({ open, total, shown, onPress }: { open: boolean; total: number; shown: number; onPress: () => void }) {
  if (total <= shown) return null;
  return (
    <Pressable onPress={onPress} hitSlop={6} style={styles.seeAll} accessibilityRole="button">
      <Text style={styles.seeAllText}>{open ? "Show less ▲" : `See all ${total} ▼`}</Text>
    </Pressable>
  );
}

function RaceBoard({ title, b, shown, cardStyle, keyPrefix }: { title: string; b: Racer; shown: number; cardStyle: object; keyPrefix: string }) {
  const [open, setOpen] = useState(false);
  if (!b || b.top.length === 0) return null;
  return (
    <>
      <Text style={[styles.section, styles.spaced]}>{title}{b.day ? ` · ${b.day}` : ""}</Text>
      {(open ? b.top : b.top.slice(0, shown)).map((r, i) => <Row key={`${keyPrefix}${i}`} r={r} i={i} time={fmtRace(r.t)} cardStyle={cardStyle} />)}
      <SeeAll open={open} total={b.top.length} shown={shown} onPress={() => setOpen((v) => !v)} />
    </>
  );
}

type Book = "holders" | "testers";

export function GamesSections({ refreshKey = 0 }: { refreshKey?: number }) {
  const cardStyle = useWorldGlassCardStyle();
  const [book, setBook] = useState<Book>("holders");
  const [racer, setRacer] = useState<Racer>(null);
  const [racerPrev, setRacerPrev] = useState<Racer>(null);
  const [caves, setCaves] = useState<Caves>(null);
  const [openCave, setOpenCave] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    // The player's own race day (local date, 3am→3am), the same track the game shows them, and the day before.
    const today = raceDay(), prev = prevRaceDay(today), t = book === "testers";
    setLoading(true); setOpenCave(null);
    const [r, rp, c] = await Promise.all([
      getJson(`/api/racer/board?day=${today}${t ? "&board=testers" : ""}`),
      prev ? getJson(`/api/racer/board?day=${prev}${t ? "&board=testers" : ""}`) : Promise.resolve(null),
      getJson(`/api/caves/board${t ? "?board=testers" : ""}`),
    ]);
    setRacer(racerFrom(r));
    setRacerPrev(racerFrom(rp));
    setCaves(c && c.caves && typeof c.caves === "object"
      ? Object.fromEntries(Object.entries(c.caves).map(([k, v]) => [k, cleanRows(v, 10)]))
      : null);
    setLoading(false);
  }, [book]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const caveKeys = caves ? Object.keys(caves).sort((a, b) => Number(a) - Number(b)) : [];

  return (
    <>
      <View style={styles.tabs} accessibilityRole="tablist">
        {(["holders", "testers"] as const).map((b) => (
          <Pressable key={b} onPress={() => setBook(b)} style={[styles.tab, book === b && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: book === b }} hitSlop={4}>
            <Text style={[styles.tabText, book === b && styles.tabTextOn]}>{b === "holders" ? "🎮 HOLDERS" : "🧪 TESTERS"}</Text>
          </Pressable>
        ))}
      </View>
      {book === "testers" ? <Text style={styles.hint}>Players with a tester key · their own boards, never mixed with holders</Text> : null}
      <Text style={[styles.section, styles.spaced]}>🏎️ MONKEKART · TODAY{racer?.day ? ` · ${racer.day}` : ""}</Text>
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : !racer ? <Text style={styles.empty}>Board opens soon</Text>
        : racer.top.length === 0 ? <Text style={styles.empty}>No times yet today. Be the first.</Text>
        : null}
      {racer && racer.top.length > 0 ? <TodayBoard b={racer} cardStyle={cardStyle} /> : null}
      <RaceBoard title="🏁 MONKEKART · YESTERDAY" b={racerPrev} shown={3} cardStyle={cardStyle} keyPrefix="p" />
      <Text style={styles.hint}>New track daily at 3am your time · each track is its own race</Text>

      <Text style={[styles.section, styles.spaced]}>🎯 MONKECAVES · ALL-TIME</Text>
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : !caves ? <Text style={styles.empty}>Board opens soon</Text>
        : book === "testers" && caveKeys.every((k) => caves[k].length === 0) ? <Text style={styles.empty}>No tester clears yet</Text>
        : caveKeys.map((k) => {
          const rows = caves[k];
          const open = openCave === k;
          if (rows.length === 0) {
            return <View key={`c${k}`} style={[styles.row, cardStyle]}><Text style={styles.caveTag}>C{k}</Text><Text style={[styles.name, styles.dim]}>No clears yet</Text></View>;
          }
          return (
            <Pressable key={`c${k}`} onPress={() => setOpenCave(open ? null : k)} accessibilityRole="button">
              {open ? (
                <>
                  <Text style={styles.cave}>CAVE {k} · TOP {rows.length} ▲</Text>
                  {rows.map((r, i) => <Row key={`c${k}-${i}`} r={r} i={i} time={fmtCave(r.t)} cardStyle={cardStyle} />)}
                </>
              ) : (
                <Row r={rows[0]} i={0} label={`C${k}`} time={`${fmtCave(rows[0].t)}${rows.length > 1 ? " ▼" : ""}`} cardStyle={cardStyle} />
              )}
            </Pressable>
          );
        })}
      {caves ? <Text style={styles.hint}>Fastest clear per cave · tap a cave for its top 10</Text> : null}
    </>
  );
}

function TodayBoard({ b, cardStyle }: { b: NonNullable<Racer>; cardStyle: object }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {(open ? b.top : b.top.slice(0, 5)).map((r, i) => <Row key={`r${i}`} r={r} i={i} time={fmtRace(r.t)} cardStyle={cardStyle} />)}
      <SeeAll open={open} total={b.top.length} shown={5} onPress={() => setOpen((v) => !v)} />
    </>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", gap: 8, marginTop: 20, alignSelf: "center" },
  tab: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.06)" },
  tabOn: { backgroundColor: "rgba(255,213,79,0.18)" },
  tabText: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, fontWeight: "700", letterSpacing: 1 },
  tabTextOn: { color: "#FFD54F" },
  section: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, letterSpacing: 1.5, fontWeight: "700", marginBottom: 8 },
  spaced: { marginTop: 16 },
  cave: { fontFamily: FONTS.mono, fontSize: 10, color: "#FFD54F", letterSpacing: 1.2, marginTop: 6, marginBottom: 6 },
  caveTag: { fontFamily: FONTS.mono, fontSize: 13, width: 28, color: "#FFD54F", textAlign: "center", fontWeight: "700" },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, marginBottom: 6, overflow: "hidden" },
  rank: { fontFamily: FONTS.display, fontSize: 16, width: 28, color: THEME.text, textAlign: "center" },
  pfp: { width: 34, height: 34, borderRadius: 17 },
  pfpFallback: { alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  name: { flex: 1, fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  dim: { color: THEME.textMuted, fontSize: 12 },
  time: { fontFamily: FONTS.mono, fontSize: 14, color: "#FFD54F", fontWeight: "700" },
  empty: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, textAlign: "center", paddingVertical: 10 },
  hint: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, textAlign: "center", marginTop: 2 },
  seeAll: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 14, borderRadius: 10, backgroundColor: "rgba(255,213,79,0.12)", marginBottom: 4 },
  seeAllText: { fontFamily: FONTS.mono, fontSize: 11, color: "#FFD54F", fontWeight: "700", letterSpacing: 1 },
});
