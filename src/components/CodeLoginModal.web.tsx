/**
 * Desktop: "Code from the OnlyMonkes app". Open Menu → Log in on a computer in the app, type the code it
 * shows, check the match number on both screens, approve in the app. No camera. See src/web/pairing.ts.
 */
import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { MonkeGlass } from "@/components/MonkeGlass";
import { THEME, FONTS } from "@/lib/constants";
import { startClaimPairing, type ClaimedPairing } from "@/web/pairing";
import { loginWithBundle } from "@/web/bundleLogin";
import type { WalletAccount } from "@/types";

export function CodeLoginModal({ visible, onClose, onPaired }: {
  visible: boolean;
  onClose: () => void;
  onPaired: (account: WalletAccount) => void;
}) {
  const [input, setInput] = useState("");
  const [match, setMatch] = useState("");
  const [status, setStatus] = useState<"idle" | "checking" | "waiting" | "finishing">("idle");
  const [error, setError] = useState<string | null>(null);
  const pairing = useRef<ClaimedPairing | null>(null);

  useEffect(() => {
    if (visible) return;
    pairing.current?.cancel();
    pairing.current = null;
    setInput(""); setMatch(""); setStatus("idle"); setError(null);
  }, [visible]);

  async function go() {
    if (status !== "idle") return;
    setError(null); setStatus("checking");
    try {
      const p = await startClaimPairing(input);
      pairing.current = p;
      setMatch(p.code); setStatus("waiting");
      const bundle = await p.result;
      setStatus("finishing");
      onPaired(await loginWithBundle(bundle, "Phone (app code)"));
    } catch (e) {
      setError((e as Error)?.message ?? "Couldn't log in with that code");
      setStatus("idle"); setMatch("");
    }
  }

  return (
    <MonkeGlass visible={visible} onClose={onClose} cardStyle={styles.card}>
      <Text style={styles.title}>Log in with a code from the app</Text>
      <Text style={styles.step}>1. In the OnlyMonkes app on your phone: Menu → Log in on a computer. It shows an 8-character code.</Text>
      <Text style={styles.step}>2. Type it here, then check the 4-digit match number is the same on your phone and approve there.</Text>
      <TextInput
        value={input}
        onChangeText={setInput}
        editable={status === "idle"}
        placeholder="Code from the app"
        placeholderTextColor={THEME.textDim}
        autoCapitalize="characters"
        autoCorrect={false}
        autoFocus
        maxLength={12}
        onSubmitEditing={go}
        accessibilityLabel="Code from the app"
        style={styles.input}
      />
      {match ? <Text style={styles.match}>Match number: {match}</Text> : null}
      {status === "waiting" && <Text style={styles.muted}>Approve on your phone… (expires in 5 minutes)</Text>}
      {status === "finishing" && <Text style={styles.muted}>Approved. Opening chat…</Text>}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {status === "idle" ? (
        <Pressable style={styles.button} onPress={go} accessibilityRole="button"><Text style={styles.buttonText}>Continue</Text></Pressable>
      ) : <View style={styles.spin}><ActivityIndicator color={THEME.accent} /></View>}
      <Text style={styles.note}>Your wallet's keys stay on the phone. This browser gets chat access only; payments still need your phone.</Text>
      <Pressable onPress={onClose} accessibilityRole="button" style={styles.cancel}><Text style={styles.cancelText}>Cancel</Text></Pressable>
    </MonkeGlass>
  );
}

const styles = StyleSheet.create({
  card: { maxWidth: 440, width: "100%", alignSelf: "center", padding: 22 },
  title: { fontFamily: FONTS.display, fontSize: 18, color: THEME.text, textAlign: "center", marginBottom: 12 },
  step: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted, lineHeight: 20, marginBottom: 4 },
  input: { marginTop: 14, borderRadius: 12, borderWidth: 1, borderColor: THEME.border, backgroundColor: "#0e0e14", color: THEME.gold, fontFamily: FONTS.display, fontSize: 26, letterSpacing: 4, textAlign: "center", paddingVertical: 12 },
  match: { fontFamily: FONTS.body, fontSize: 16, letterSpacing: 2, color: THEME.text, textAlign: "center", marginTop: 14 },
  muted: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, textAlign: "center", marginTop: 8 },
  error: { fontFamily: FONTS.body, fontSize: 14, color: THEME.error, textAlign: "center", marginTop: 10 },
  button: { alignSelf: "center", marginTop: 14, paddingVertical: 11, paddingHorizontal: 26, borderRadius: 12, backgroundColor: THEME.accent },
  buttonText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#fff" },
  spin: { marginTop: 14 },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, textAlign: "center", marginTop: 14, lineHeight: 17 },
  cancel: { alignSelf: "center", marginTop: 12, padding: 8 },
  cancelText: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted },
});
