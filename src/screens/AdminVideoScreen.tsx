/**
 * Admin Video studio (owner only, 2026-12-04). Fill in an announcement (or pick the MonkeTrades
 * promo), tap Make video; the owner's PC renders it with Remotion and the finished MP4 shows up
 * here to watch, save to the gallery or share. See src/lib/adminVideo.ts.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator, Platform, Modal } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { WebView } from "react-native-webview";
import { toast } from "sonner-native";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { FONTS, MONKE_BLUE, THEME } from "@/lib/constants";
import { useAppStore } from "@/store/appStore";
import { parseMonkeNumber } from "@/lib/monkeMeme/monkeNumbers";
import { showGlassAlert } from "@/lib/glassAlert";
import {
  ACCENTS, ACCENT_COLOR, LIMITS, RENDER_ESTIMATE_S, buildAnnounceProps, createVideoJob, deleteVideoJob, listVideoJobs,
  type VideoAccent, type VideoJob, type VideoTemplate,
} from "@/lib/adminVideo";

const POLL_MS = 15_000;
const emptyPoints = () => Array.from({ length: LIMITS.points }, () => ({ head: "", sub: "" }));
const ago = (ts: number) => {
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
};

function Field({ label, value, onChange, max, placeholder, keyboard }: { label?: string; value: string; onChange: (s: string) => void; max: number; placeholder?: string; keyboard?: "number-pad" }) {
  return (
    <View style={{ gap: 4 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={(s) => onChange(s.slice(0, max))}
        placeholder={placeholder}
        placeholderTextColor={THEME.textFaint}
        style={styles.input}
        maxLength={max}
        keyboardType={keyboard}
        autoCapitalize={keyboard ? "none" : "sentences"}
      />
    </View>
  );
}

// 3.0 (runtime 3.4): expo-video crashes in this binary (Sentry ONLYMONKES-W, AbstractMethodError in
// VideoPlayerLoadControl — its native side doesn't match the bundled media3). The WebView's own video
// player opens the MP4 instead. 3.1 keeps expo-video.
function Player({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} transparent>
      <View style={styles.playerBg}>
        <WebView
          source={{ uri: url }}
          style={[styles.video, { backgroundColor: "#000" }]}
          allowsFullscreenVideo
          mediaPlaybackRequiresUserAction={false}
          originWhitelist={["https://*"]}
          setSupportMultipleWindows={false}
        />
        <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={10}><Text style={styles.closeText}>✕</Text></Pressable>
      </View>
    </Modal>
  );
}

async function downloadVideo(job: VideoJob): Promise<string> {
  const FS = await import("expo-file-system/legacy");
  const path = `${FS.cacheDirectory}om-video-${job.id}.mp4`;
  const info = await FS.getInfoAsync(path);
  if (!info.exists) await FS.downloadAsync(job.url!, path);
  return path;
}

export default function AdminVideoScreen() {
  const card = useWorldGlassCardStyle();
  const verifiedNft = useAppStore((s) => s.verifiedNft);
  const [template, setTemplate] = useState<VideoTemplate>("announce");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [points, setPoints] = useState(emptyPoints);
  const [cta, setCta] = useState("UPDATE NOW");
  const [monke, setMonke] = useState(() => String(parseMonkeNumber(verifiedNft?.name) ?? ""));
  const [accent, setAccent] = useState<VideoAccent>("gold");
  const [jobs, setJobs] = useState<VideoJob[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    const r = await listVideoJobs();
    if ("error" in r) setLoadError(r.error);
    else { setLoadError(null); setJobs(r.jobs); }
    return "error" in r ? [] : r.jobs;
  }, []);

  // Poll while the screen is open and something is still waiting.
  useFocusEffect(useCallback(() => {
    let live = true;
    const tick = async () => {
      const list = await refresh();
      if (!live) return;
      const waiting = list.some((j) => j.status === "queued" || j.status === "rendering");
      timer.current = setTimeout(tick, waiting ? POLL_MS : POLL_MS * 4);
    };
    void tick();
    return () => { live = false; if (timer.current) clearTimeout(timer.current); };
  }, [refresh]));

  const make = async () => {
    if (sending) return;
    let props: Parameters<typeof createVideoJob>[1] = {};
    if (template === "announce") {
      const p = buildAnnounceProps({ title, subtitle, points, cta, monke, accent });
      if ("error" in p) { toast.error(p.error); return; }
      props = p;
    }
    setSending(true);
    const r = await createVideoJob(template, props);
    setSending(false);
    if ("error" in r) { toast.error(r.error); return; }
    toast.success("Queued. Your PC renders it in about a minute and a half.");
    setJobs((j) => [r.job, ...(j ?? [])]);
  };

  const save = async (job: VideoJob) => {
    setBusy(job.id);
    try {
      const path = await downloadVideo(job);
      const MediaLibrary = await import("expo-media-library");
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== "granted") throw new Error("no permission");
      await MediaLibrary.saveToLibraryAsync(path);
      toast.success("Saved to your gallery.");
    } catch {
      toast.error("Couldn't save the video.");
    } finally {
      setBusy(null);
    }
  };

  const share = async (job: VideoJob) => {
    setBusy(job.id);
    try {
      const path = await downloadVideo(job);
      const Share = (await import("react-native-share")).default;
      await Share.open({ url: path, type: "video/mp4", failOnCancel: false });
    } catch {
      toast.error("Couldn't share the video.");
    } finally {
      setBusy(null);
    }
  };

  const remove = (job: VideoJob) =>
    showGlassAlert("Delete this video?", "The file is removed from onlymonkes.app too.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => {
        const r = await deleteVideoJob(job.id);
        if ("error" in r) toast.error(r.error);
        else setJobs((j) => (j ?? []).filter((x) => x.id !== job.id));
      } },
    ]);

  const setPoint = (i: number, k: "head" | "sub", v: string) => setPoints((ps) => ps.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  return (
    <WorldScreenShell title="Video Studio" onBack={() => router.back()}>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.tabs}>
          {(["announce", "trades"] as const).map((t) => (
            <Pressable key={t} onPress={() => setTemplate(t)} style={[styles.tab, template === t && styles.tabOn]}>
              <Text style={[styles.tabText, template === t && styles.tabTextOn]}>{t === "announce" ? "Announcement" : "MonkeTrades promo"}</Text>
            </Pressable>
          ))}
        </View>

        <View style={[styles.card, card]}>
          {template === "announce" ? (
            <>
              <Field label="Title" value={title} onChange={setTitle} max={LIMITS.title} placeholder="MonkeKart night race" />
              <Field label="Subtitle" value={subtitle} onChange={setSubtitle} max={LIMITS.subtitle} placeholder="One line under the title" />
              <Text style={styles.label}>Points (one scene each, up to 4)</Text>
              {points.map((p, i) => (
                <View key={i} style={styles.pointRow}>
                  <Text style={styles.pointNum}>{i + 1}</Text>
                  <View style={{ flex: 1, gap: 6 }}>
                    <Field value={p.head} onChange={(v) => setPoint(i, "head", v)} max={LIMITS.head} placeholder="Big word" />
                    <Field value={p.sub} onChange={(v) => setPoint(i, "sub", v)} max={LIMITS.sub} placeholder="Line under it" />
                  </View>
                </View>
              ))}
              <Field label="Last line" value={cta} onChange={setCta} max={LIMITS.cta} placeholder="UPDATE NOW" />
              <View style={styles.row}>
                <View style={{ width: 120 }}>
                  <Field label="Monke #" value={monke} onChange={(s) => setMonke(s.replace(/\D/g, ""))} max={5} keyboard="number-pad" placeholder="8982" />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.label}>Colour</Text>
                  <View style={styles.accents}>
                    {ACCENTS.map((a) => (
                      <Pressable key={a} onPress={() => setAccent(a)} style={[styles.swatch, { backgroundColor: ACCENT_COLOR[a] }, accent === a && styles.swatchOn]} accessibilityLabel={a} />
                    ))}
                  </View>
                </View>
              </View>
            </>
          ) : (
            <Text style={styles.note}>The 21-second MonkeTrades v2 video: My Bags, live cards, the chasing check and sharing wins. Nothing to fill in.</Text>
          )}
          <Pressable onPress={make} disabled={sending} style={({ pressed }) => [styles.make, (pressed || sending) && { opacity: 0.7 }]}>
            {sending ? <ActivityIndicator color="#06121F" /> : <Text style={styles.makeText}>🎬 Make video</Text>}
          </Pressable>
          <Text style={styles.hint}>Rendered on your PC (it has to be on). 1080×1920, with music.</Text>
        </View>

        <Text style={styles.section}>Your videos</Text>
        {loadError ? <Text style={styles.error}>{loadError}</Text> : null}
        {jobs === null && !loadError ? <ActivityIndicator color={MONKE_BLUE} style={{ marginTop: 12 }} /> : null}
        {jobs?.length === 0 ? <Text style={styles.note}>Nothing yet.</Text> : null}
        {jobs?.map((j) => (
          <View key={j.id} style={[styles.card, card, styles.job]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.jobTitle} numberOfLines={1}>{j.template === "trades" ? "MonkeTrades promo" : j.props.title ?? "Announcement"}</Text>
              <Text style={[styles.jobMeta, j.status === "failed" && { color: THEME.error }]} numberOfLines={2}>
                {j.status === "queued" ? `Waiting for your PC · ${ago(j.createdAt)}`
                  : j.status === "rendering" ? `Rendering… (~${RENDER_ESTIMATE_S}s) · started ${ago(j.startedAt ?? j.createdAt)}`
                  : j.status === "failed" ? `Failed: ${j.error ?? "unknown"}`
                  : `Ready · ${((j.bytes ?? 0) / 1e6).toFixed(1)} MB · ${ago(j.doneAt ?? j.createdAt)}`}
              </Text>
            </View>
            {j.status === "done" && j.url ? (
              <View style={styles.jobBtns}>
                <Pressable onPress={() => setPlaying(j.url!)} hitSlop={6}><Text style={styles.link}>▶ Play</Text></Pressable>
                {Platform.OS !== "web" ? (
                  busy === j.id ? <ActivityIndicator color={MONKE_BLUE} /> : (
                    <>
                      <Pressable onPress={() => save(j)} hitSlop={6}><Text style={styles.link}>Save</Text></Pressable>
                      <Pressable onPress={() => share(j)} hitSlop={6}><Text style={styles.link}>Share</Text></Pressable>
                    </>
                  )
                ) : null}
              </View>
            ) : j.status === "queued" || j.status === "rendering" ? <ActivityIndicator color={MONKE_BLUE} /> : null}
            {j.status === "done" || j.status === "failed" ? (
              <Pressable onPress={() => remove(j)} hitSlop={8} style={{ marginLeft: 10 }}><Text style={styles.del}>🗑</Text></Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>
      {playing && /^https:\/\/media\.onlymonkes\.app\/video\/[\w-]+\.mp4$/.test(playing) ? <Player url={playing} onClose={() => setPlaying(null)} /> : null}
    </WorldScreenShell>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16, gap: 12, paddingBottom: 48 },
  tabs: { flexDirection: "row", gap: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.08)" },
  tabOn: { backgroundColor: "rgba(108,180,238,0.18)", borderColor: MONKE_BLUE },
  tabText: { fontFamily: FONTS.bodySemi, fontSize: 13, color: THEME.textMuted },
  tabTextOn: { color: THEME.text },
  card: { borderRadius: 16, borderWidth: 0.75, padding: 14, gap: 10 },
  label: { fontFamily: FONTS.bodySemi, fontSize: 12, color: THEME.textMuted },
  input: { fontFamily: FONTS.body, fontSize: 15, color: THEME.text, backgroundColor: "rgba(0,0,0,0.25)", borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", paddingHorizontal: 12, paddingVertical: 9 },
  pointRow: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  pointNum: { fontFamily: FONTS.display, fontSize: 18, color: MONKE_BLUE, width: 16, marginTop: 10 },
  row: { flexDirection: "row", gap: 14, alignItems: "flex-end" },
  accents: { flexDirection: "row", gap: 10, paddingVertical: 6 },
  swatch: { width: 30, height: 30, borderRadius: 15, opacity: 0.55 },
  swatchOn: { opacity: 1, borderWidth: 3, borderColor: "#fff" },
  make: { height: 48, borderRadius: 14, backgroundColor: MONKE_BLUE, alignItems: "center", justifyContent: "center", marginTop: 4 },
  makeText: { fontFamily: FONTS.bodySemi, fontSize: 16, color: "#06121F" },
  hint: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textDim, textAlign: "center" },
  note: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, lineHeight: 19 },
  section: { fontFamily: FONTS.display, fontSize: 17, color: THEME.text, marginTop: 8 },
  error: { fontFamily: FONTS.body, fontSize: 13, color: THEME.error },
  job: { flexDirection: "row", alignItems: "center", gap: 10 },
  jobTitle: { fontFamily: FONTS.bodySemi, fontSize: 14, color: THEME.text },
  jobMeta: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, marginTop: 3 },
  jobBtns: { flexDirection: "row", gap: 14, alignItems: "center" },
  link: { fontFamily: FONTS.bodySemi, fontSize: 13, color: MONKE_BLUE },
  del: { fontSize: 16 },
  playerBg: { flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "center" },
  video: { width: "100%", aspectRatio: 9 / 16, maxHeight: "92%", alignSelf: "center" },
  closeBtn: { position: "absolute", top: 48, right: 20, width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" },
  closeText: { color: "#fff", fontSize: 18 },
});
