/**
 * Menu → Link a device (Founder Pass holders only). Scan the code a new device shows (phone), or
 * show a code for a new phone to scan. Either way the pass key travels in a sealed box the worker
 * can't open (src/lib/founderPass/index.ts).
 */
import React, { useEffect, useRef, useState } from "react";
import { View, Text, Pressable, ActivityIndicator, Platform } from "react-native";
import { GlassModal } from "@/components/GlassModal";
import { QrCodeView } from "@/components/QrCodeView";
import { QrScanner } from "@/components/QrScanner";
import { Btn, passStyles as styles } from "@/components/FounderPassModal";
import { THEME } from "@/lib/constants";
import { LINK_TTL_MS, linkCheckCode, parseLinkQr, sendToReceiver, startSend, type LinkQr } from "@/lib/founderPass";

type Mode = "home" | "scan" | "confirm" | "show" | "done";

export function FounderPassLinkModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<Mode>("home");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<LinkQr | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const expiry = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) { setMode("home"); setErr(null); setPending(null); setQr(null); }
    return () => { if (expiry.current) clearTimeout(expiry.current); };
  }, [visible]);

  const onScan = (text: string) => {
    const p = parseLinkQr(text);
    if (!p || p.mode !== "r") { setErr("That isn't a Founder Pass link code. On the new device choose Founder Pass → Link from my other device."); setScanKey((k) => k + 1); return; }
    setErr(null); setPending(p); setMode("confirm");
  };

  const send = async () => {
    if (!pending) return;
    setBusy(true); setErr(null);
    try { await sendToReceiver(pending); setMode("done"); } catch (e) { setErr(e instanceof Error ? e.message : "Linking failed"); } finally { setBusy(false); }
  };

  const show = async () => {
    setMode("show"); setBusy(true); setErr(null); setQr(null);
    try {
      const r = await startSend();
      setQr(r.qr);
      if (expiry.current) clearTimeout(expiry.current);
      expiry.current = setTimeout(() => { setQr(null); setErr("That code expired. Show a new one if you still need it."); }, LINK_TTL_MS);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't make a code");
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal visible={visible} onClose={() => !busy && onClose()} position="center" animationType="fade">
      <Text style={styles.title}>Link a device</Text>

      {mode === "home" && (
        <View style={styles.col}>
          <Text style={styles.note}>Add your Founder Pass to another phone or a browser. The new device stays signed in for good.</Text>
          {Platform.OS !== "web" && <Btn label="Scan the new device's code" onPress={() => setMode("scan")} primary />}
          <Btn label="Show a code for a new phone" onPress={show} primary={Platform.OS === "web"} />
        </View>
      )}

      {mode === "scan" && (
        <View style={styles.col}>
          <Text style={styles.note}>On the new device: Login → Founder Pass → Link from my other device.</Text>
          <QrScanner key={scanKey} onScan={onScan} />
        </View>
      )}

      {mode === "confirm" && pending && (
        <View style={[styles.col, { alignItems: "center" }]}>
          <Text style={styles.check}>{linkCheckCode(pending.id)}</Text>
          <Text style={styles.note}>Does the new device show this number? Only link a device you're holding — it gets full access to your pass.</Text>
          <View style={{ alignSelf: "stretch", gap: 10 }}>
            <Btn label="Yes, link it" onPress={send} primary busy={busy} disabled={busy} />
            <Btn label="No, cancel" onPress={onClose} />
          </View>
        </View>
      )}

      {mode === "show" && (
        <View style={[styles.col, { alignItems: "center" }]}>
          {qr ? <QrCodeView value={qr} size={220} /> : busy ? <ActivityIndicator color={THEME.accent} /> : null}
          {qr && <Text style={styles.note}>On the new phone: Login → Founder Pass → Scan a code from my other device. Only show this to your own device; it works once, for 5 minutes.</Text>}
          {!qr && !busy && <Btn label="Show a new code" onPress={show} />}
        </View>
      )}

      {mode === "done" && (
        <View style={styles.col}>
          <Text style={styles.note}>✅ Sent. The new device signs in by itself in a few seconds.</Text>
          <Btn label="Done" onPress={onClose} primary />
        </View>
      )}

      {err && <Text style={styles.err}>{err}</Text>}
      {(mode === "scan" || mode === "show") && !busy && (
        <Pressable onPress={() => { setErr(null); setMode("home"); }} style={styles.back}><Text style={styles.backText}>Back</Text></Pressable>
      )}
    </GlassModal>
  );
}
