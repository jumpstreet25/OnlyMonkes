/**
 * Founder Pass sign-in (connect screen). First device: the code from the owner. Any other device:
 * link from a device that already has the pass — show a QR for it to scan, or (on a phone) scan the
 * QR it shows. See src/lib/founderPass/index.ts.
 */
import React, { useEffect, useRef, useState } from "react";
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform } from "react-native";
import { GlassModal } from "@/components/GlassModal";
import { QrCodeView } from "@/components/QrCodeView";
import { QrScanner } from "@/components/QrScanner";
import { THEME, FONTS } from "@/lib/constants";
import {
  LINK_POLL_MS,
  LINK_TTL_MS,
  loadPass,
  parseLinkQr,
  pollReceive,
  receiveFromSender,
  redeemPassCode,
  startReceive,
  type FounderPass,
} from "@/lib/founderPass";

type Mode = "home" | "code" | "show" | "scan";

export function FounderPassModal({ visible, onClose, onReady }: { visible: boolean; onClose: () => void; onReady: (p: FounderPass) => void }) {
  const [mode, setMode] = useState<Mode>("home");
  const [existing, setExisting] = useState<FounderPass | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [link, setLink] = useState<{ qr: string; check: string } | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const linkRun = useRef(0);

  useEffect(() => {
    if (!visible) { linkRun.current++; return; }
    setMode("home"); setErr(null); setCode(""); setLink(null);
    loadPass().then(setExisting).catch(() => setExisting(null));
  }, [visible]);

  // Receiver shows a QR and waits for the other device to send the pass.
  useEffect(() => {
    if (mode !== "show" || !visible) return;
    const run = ++linkRun.current;
    (async () => {
      try {
        setErr(null); setLink(null);
        const r = await startReceive();
        if (run !== linkRun.current) return;
        setLink({ qr: r.qr, check: r.check });
        const until = Date.now() + LINK_TTL_MS;
        while (run === linkRun.current && Date.now() < until) {
          await new Promise((res) => setTimeout(res, LINK_POLL_MS));
          if (run !== linkRun.current) return;
          const pass = await pollReceive(r.id, r.priv).catch((e) => { if ((e as any)?.status === 410) throw e; return null; });
          if (pass) { onReady(pass); return; }
        }
        if (run === linkRun.current) setErr("The code expired. Tap Show a new code.");
      } catch (e) {
        if (run === linkRun.current) setErr(e instanceof Error ? e.message : "Linking failed");
      }
    })();
    return () => { linkRun.current++; };
  }, [mode, visible]);

  const redeem = async () => {
    setBusy(true); setErr(null);
    try { onReady(await redeemPassCode(code)); } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't redeem the code"); } finally { setBusy(false); }
  };

  const onScan = async (text: string) => {
    const qr = parseLinkQr(text);
    if (!qr || qr.mode !== "s") { setErr("That isn't a Founder Pass code. On the other device open Menu → Link a device → Show a code."); setScanKey((k) => k + 1); return; }
    setBusy(true); setErr(null);
    try { onReady(await receiveFromSender(qr)); } catch (e) { setErr(e instanceof Error ? e.message : "Linking failed"); setScanKey((k) => k + 1); } finally { setBusy(false); }
  };

  return (
    <GlassModal visible={visible} onClose={() => !busy && onClose()} position="center" animationType="fade">
      <Text style={styles.title}>🐒 Founder Pass</Text>

      {mode === "home" && (
        <View style={styles.col}>
          {existing ? (
            <Btn label={`Continue as ${existing.label}`} onPress={() => onReady(existing)} primary />
          ) : (
            <>
              <Text style={styles.note}>No wallet needed. Use the code you were given once; after that this device stays signed in.</Text>
              <Btn label="I have a pass code" onPress={() => setMode("code")} primary />
              <Btn label="Link from my other device" onPress={() => setMode("show")} />
              {Platform.OS !== "web" && <Btn label="Scan a code from my other device" onPress={() => setMode("scan")} />}
            </>
          )}
        </View>
      )}

      {mode === "code" && (
        <View style={styles.col}>
          <TextInput
            value={code}
            onChangeText={setCode}
            placeholder="MONKE-XXXX-XXXX-XXXX-XXXX"
            placeholderTextColor={THEME.textFaint}
            autoCapitalize="characters"
            autoCorrect={false}
            style={styles.input}
            editable={!busy}
          />
          <Btn label={busy ? "" : "Redeem"} onPress={redeem} primary disabled={busy || code.trim().length < 16} busy={busy} />
          <Text style={styles.small}>A pass code works once. Your other devices link from this one.</Text>
        </View>
      )}

      {mode === "show" && (
        <View style={[styles.col, { alignItems: "center" }]}>
          {link ? (
            <>
              <QrCodeView value={link.qr} size={220} />
              <Text style={styles.check}>{link.check}</Text>
              <Text style={styles.note}>On the device that has your pass: Menu → Link a device → Scan. Check it shows {link.check}.</Text>
              <ActivityIndicator color={THEME.accent} />
            </>
          ) : !err ? <ActivityIndicator color={THEME.accent} /> : null}
          {err && <Btn label="Show a new code" onPress={() => { setMode("home"); setTimeout(() => setMode("show"), 0); }} />}
        </View>
      )}

      {mode === "scan" && (
        <View style={styles.col}>
          <Text style={styles.note}>On the device that has your pass: Menu → Link a device → Show a code. Then point this camera at it.</Text>
          <QrScanner key={scanKey} onScan={onScan} />
          {busy && <ActivityIndicator color={THEME.accent} />}
        </View>
      )}

      {err && <Text style={styles.err}>{err}</Text>}
      {mode !== "home" && !busy && <Pressable onPress={() => { setErr(null); setMode("home"); }} style={styles.back}><Text style={styles.backText}>Back</Text></Pressable>}
    </GlassModal>
  );
}

export function Btn({ label, onPress, primary, disabled, busy }: { label: string; onPress: () => void; primary?: boolean; disabled?: boolean; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.btn, primary ? styles.btnPrimary : styles.btnPlain, (pressed || disabled) && { opacity: 0.6 }]}
      accessibilityRole="button"
    >
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, !primary && { color: THEME.text }]}>{label}</Text>}
    </Pressable>
  );
}

export const passStyles = StyleSheet.create({
  title: { fontFamily: FONTS.display, fontSize: 20, color: THEME.text, textAlign: "center", marginBottom: 12 },
  col: { alignSelf: "stretch", gap: 10 },
  note: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, textAlign: "center", lineHeight: 19 },
  small: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textFaint, textAlign: "center" },
  check: { fontFamily: FONTS.display, fontSize: 28, letterSpacing: 6, color: THEME.text },
  input: { fontFamily: FONTS.bodyMed, fontSize: 16, color: THEME.text, borderWidth: 1, borderColor: THEME.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: THEME.surface, textAlign: "center", letterSpacing: 1 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: "center" },
  btnPrimary: { backgroundColor: THEME.accent },
  btnPlain: { backgroundColor: THEME.surface, borderWidth: 1, borderColor: THEME.border },
  btnText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#fff" },
  err: { fontFamily: FONTS.body, fontSize: 13, color: "#ff7777", textAlign: "center", marginTop: 10 },
  back: { alignItems: "center", paddingTop: 12 },
  backText: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textFaint },
});
const styles = passStyles;
