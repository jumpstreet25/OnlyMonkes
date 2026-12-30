/**
 * Game sections of the one-page Leaderboard (owner 2026-11-30: no tabs). MonkeKart (week cup,
 * 2026-12-05): this week's cup standings (your best on all six tracks added up; partials show 4/6),
 * then the six tracks Monday–Saturday with each one's leader, tap a track for its top 3.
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
import { cleanRows, cleanStreaks, cupWeek, dayName, fmtCave, fmtRace, monthDay, raceDay, weekDays, WEEK_TRACKS, type BoardRow, type StreakRow } from "@/lib/gameBoards";

// Web is served from onlymonkes.app (same origin); the phone calls it directly.
const BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";
const MEDALS = ["🥇", "🥈", "🥉"];

type Week = { week: string; days: string[]; closes: number | null; top: BoardRow[]; tracks: Record<string, BoardRow[]>; finishers: number } | null;
const weekFrom = (r: any, week: string): Week => {
  if (!r || !Array.isArray(r.top)) return null;
  const days = weekDays(week), tracks: Record<string, BoardRow[]> = {};
  for (const d of days) tracks[d] = cleanRows(r.tracks?.[d], 3);
  return { week, days, closes: Number.isFinite(r.closes) ? r.closes : null, top: cleanRows(r.top, 10), tracks, finishers: Number.isInteger(r.finishers) ? r.finishers : 0 };
};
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

const cupTime = (r: BoardRow) => `${(r.done ?? WEEK_TRACKS) < WEEK_TRACKS ? `${r.done}/${WEEK_TRACKS} · ` : ""}${fmtRace(r.t)}`;

function CupBoard({ w, cardStyle }: { w: NonNullable<Week>; cardStyle: object }) {
  const [open, setOpen] = useState(false);
  if (w.top.length === 0) return <Text style={styles.empty}>No cup times yet this week. Race all six.</Text>;
  return (
    <>
      {(open ? w.top : w.top.slice(0, 5)).map((r, i) => <Row key={`w${i}`} r={r} i={i} time={cupTime(r)} cardStyle={cardStyle} />)}
      <SeeAll open={open} total={w.top.length} shown={5} onPress={() => setOpen((v) => !v)} />
    </>
  );
}

// The week's six tracks: each one's leader; tap for its top 3. Tracks not out yet say when.
function WeekTracks({ w, today, cardStyle }: { w: NonNullable<Week>; today: string; cardStyle: object }) {
  const [openDay, setOpenDay] = useState<string | null>(null);
  return (
    <>
      {w.days.map((d) => {
        const rows = w.tracks[d] ?? [], open = openDay === d, label = dayName(d);
        if (d > today) return <View key={d} style={[styles.row, cardStyle]}><Text style={styles.caveTag}>{label}</Text><Text style={[styles.name, styles.dim]}>Opens {monthDay(d)}</Text></View>;
        if (rows.length === 0) return <View key={d} style={[styles.row, cardStyle]}><Text style={styles.caveTag}>{label}</Text><Text style={[styles.name, styles.dim]}>No times yet · {monthDay(d)}</Text></View>;
        return (
          <Pressable key={d} onPress={() => setOpenDay(open ? null : d)} accessibilityRole="button">
            {open ? (
              <>
                <Text style={styles.cave}>{label} {monthDay(d)} · TOP {rows.length} ▲</Text>
                {rows.map((r, i) => <Row key={`${d}-${i}`} r={r} i={i} time={fmtRace(r.t)} cardStyle={cardStyle} />)}
              </>
            ) : (
              <Row r={rows[0]} i={0} label={label} time={`${fmtRace(rows[0].t)}${rows.length > 1 ? " ▼" : ""}`} cardStyle={cardStyle} />
            )}
          </Pressable>
        );
      })}
    </>
  );
}

type Book = "holders" | "testers";

export function GamesSections({ refreshKey = 0 }: { refreshKey?: number }) {
  const cardStyle = useWorldGlassCardStyle();
  const [book, setBook] = useState<Book>("holders");
  const [week, setWeek] = useState<Week>(null);
  const [today, setToday] = useState(raceDay());
  const [caves, setCaves] = useState<Caves>(null);
  const [hardCaves, setHardCaves] = useState<Caves>(null);
  const [hard, setHard] = useState(false);
  const [streaks, setStreaks] = useState<StreakRow[]>([]);
  const [openCave, setOpenCave] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    // The player's own race day (local date, 3am→3am) picks the week, the same one the game shows them.
    const day = raceDay(), wk = cupWeek(day), t = book === "testers";
    setLoading(true); setOpenCave(null); setToday(day);
    const [r, c, h, st] = await Promise.all([
      getJson(`/api/racer/week?week=${wk}${t ? "&board=testers" : ""}`),
      getJson(`/api/caves/board${t ? "?board=testers" : ""}`),
      getJson(`/api/caves/board?mode=hard${t ? "&board=testers" : ""}`),
      getJson(`/api/play/streaks${t ? "?board=testers" : ""}`),
    ]);
    setStreaks(cleanStreaks(st?.top));
    setWeek(weekFrom(r, wk));
    const rowsOf = (b: any): Caves => (b?.caves && typeof b.caves === "object" ? Object.fromEntries(Object.entries(b.caves).map(([k, v]) => [k, cleanRows(v, 10)])) : null);
    setCaves(rowsOf(c));
    setHardCaves(h?.mode === "hard" ? rowsOf(h) : null); // a worker without HARD answers with the normal board
    setLoading(false);
  }, [book]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const isHard = hard && !!hardCaves, shownCaves = isHard ? hardCaves : caves;
  const caveKeys = shownCaves ? Object.keys(shownCaves).sort((a, b) => Number(a) - Number(b)) : [];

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
      <Text style={[styles.section, styles.spaced]}>🔥 DAILY STREAKS · ALL GAMES</Text>
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : streaks.length === 0 ? <Text style={styles.empty}>No streaks yet. Play any game two days in a row.</Text>
        : streaks.map((r, i) => <Row key={`s${i}`} r={{ name: r.name, n: r.n, t: r.streak }} i={i} time={`${r.streak} days`} cardStyle={cardStyle} />)}
      {streaks.length ? <Text style={styles.hint}>Days in a row with a run in MonkeCaves, MonkeKart, StuntMonke or Royale · resets if you miss a day (UTC)</Text> : null}
      <Text style={[styles.section, styles.spaced]}>🏆 MONKEKART · WEEK CUP{week ? ` · WEEK OF ${monthDay(week.days[0])}` : ""}</Text>
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : !week ? <Text style={styles.empty}>Board opens soon</Text>
        : <CupBoard w={week} cardStyle={cardStyle} />}
      {week ? <Text style={styles.hint}>Your best on all {WEEK_TRACKS} tracks added up{week.finishers ? ` · ${week.finishers} finished all ${WEEK_TRACKS}` : ""}{week.closes ? ` · closes ${new Date(week.closes).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}</Text> : null}
      {week ? (
        <>
          <Text style={[styles.section, styles.spaced]}>🏎️ THIS WEEK'S TRACKS</Text>
          <WeekTracks w={week} today={today} cardStyle={cardStyle} />
          <Text style={styles.hint}>A new track Monday–Saturday at 3am your time · all stay open until the cup closes · tap a track for its top 3</Text>
        </>
      ) : null}

      <Text style={[styles.section, styles.spaced]}>🎯 MONKECAVES · ALL-TIME</Text>
      {hardCaves ? (
        <View style={styles.tabs} accessibilityRole="tablist">
          {[false, true].map((h) => (
            <Pressable key={String(h)} onPress={() => { setHard(h); setOpenCave(null); }} style={[styles.tab, hard === h && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: hard === h }} hitSlop={4}>
              <Text style={[styles.tabText, hard === h && styles.tabTextOn]}>{h ? "👑 HARD" : "NORMAL"}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {loading ? <Text style={styles.empty}>Loading…</Text>
        : !shownCaves ? <Text style={styles.empty}>Board opens soon</Text>
        : book === "testers" && caveKeys.every((k) => shownCaves[k].length === 0) ? <Text style={styles.empty}>No tester clears yet</Text>
        : caveKeys.map((k) => {
          const rows = shownCaves[k];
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
      {caves ? <Text style={styles.hint}>{isHard ? "Fastest HARD clear per cave · beat a cave to unlock it on Hard" : "Fastest clear per cave · tap a cave for its top 10"}</Text> : null}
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
