/**
 * computer-login.tsx — Menu → "Log in on a computer". Shows an 8-character code; type it on onlymonkes.app
 * (Login → "Code from the OnlyMonkes app"), check the match number is the same on both screens, approve here.
 * No camera. Protocol: src/lib/pairOffer.ts.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Pressable } from "react-native";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { THEME, FONTS } from "@/lib/constants";
import { WorldScreenShell, useWorldGlassCardStyle } from "@/components/worlds/WorldScreenShell";
import { approve, collectBundle, formatCode, makeOffer, matchNumber, waitForClaim, type PairOffer } from "@/lib/pairOffer";

type Phase = "starting" | "code" | "confirm" | "sending" | "done" | "error";

export default function ComputerLoginScreen() {
  const { t } = useTranslation();
  const cardStyle = useWorldGlassCardStyle();
  const [phase, setPhase] = useState<Phase>("starting");
  const [offer, setOffer] = useState<PairOffer | null>(null);
  const [desktopKey, setDesktopKey] = useState("");
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const dead = useRef(false);

  useEffect(() => {
    dead.current = false;
    setPhase("starting"); setError(""); setDesktopKey("");
    (async () => {
      try {
        const o = await makeOffer();
        if (dead.current) return;
        setOffer(o); setPhase("code");
        const key = await waitForClaim(o, () => dead.current);
        if (dead.current) return;
        if (!key) { setError(t("computerLogin.expired")); setPhase("error"); return; }
        setDesktopKey(key); setPhase("confirm");
      } catch (e) {
        if (!dead.current) { setError((e as Error)?.message ?? t("computerLogin.failed")); setPhase("error"); }
      }
    })();
    return () => { dead.current = true; };
  }, [round, t]);

  const onApprove = useCallback(async () => {
    if (!offer || !desktopKey) return;
    setPhase("sending");
    try {
      await approve(offer, desktopKey, await collectBundle());
      setPhase("done");
    } catch (e) {
      setError((e as Error)?.message ?? t("computerLogin.failed")); setPhase("error");
    }
  }, [offer, desktopKey, t]);

  return (
    <WorldScreenShell title={t("computerLogin.title")} onBack={() => router.back()}>
      <ScrollView contentContainerStyle={styles.body}>
        <View style={[styles.card, cardStyle]}>
          {phase === "starting" && <ActivityIndicator color={THEME.accent} />}
          {phase === "code" && offer && (
            <>
              <Text style={styles.step}>{t("computerLogin.step1")}</Text>
              <Text style={styles.code} selectable>{formatCode(offer.shortCode)}</Text>
              <Text style={styles.muted}>{t("computerLogin.waiting")}</Text>
            </>
          )}
          {phase === "confirm" && (
            <>
              <Text style={styles.step}>{t("computerLogin.matchBody")}</Text>
              <Text style={styles.code}>{matchNumber(desktopKey)}</Text>
              <Pressable onPress={onApprove} accessibilityRole="button" style={styles.button}>
                <Text style={styles.buttonText}>{t("computerLogin.approve")}</Text>
              </Pressable>
              <Pressable onPress={() => setRound((n) => n + 1)} accessibilityRole="button" style={styles.cancel}>
                <Text style={styles.cancelText}>{t("computerLogin.notMine")}</Text>
              </Pressable>
            </>
          )}
          {phase === "sending" && (<><ActivityIndicator color={THEME.accent} /><Text style={styles.muted}>{t("computerLogin.sending")}</Text></>)}
          {phase === "done" && <Text style={styles.step}>{t("computerLogin.done")}</Text>}
          {phase === "error" && (
            <>
              <Text style={styles.error}>{error}</Text>
              <Pressable onPress={() => setRound((n) => n + 1)} accessibilityRole="button" style={styles.button}>
                <Text style={styles.buttonText}>{t("computerLogin.newCode")}</Text>
              </Pressable>
            </>
          )}
        </View>
        <Text style={styles.note}>{t("computerLogin.note")}</Text>
      </ScrollView>
    </WorldScreenShell>
  );
}

const styles = StyleSheet.create({
  body: { padding: 16 },
  card: { padding: 20, alignItems: "center", gap: 12 },
  step: { fontFamily: FONTS.body, fontSize: 15, color: THEME.text, textAlign: "center", lineHeight: 22 },
  code: { fontFamily: FONTS.display, fontSize: 38, letterSpacing: 5, color: THEME.gold, textAlign: "center" },
  muted: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, textAlign: "center" },
  error: { fontFamily: FONTS.body, fontSize: 14, color: THEME.error, textAlign: "center" },
  button: { paddingVertical: 12, paddingHorizontal: 28, borderRadius: 12, backgroundColor: THEME.accent },
  buttonText: { fontFamily: FONTS.bodySemi, fontSize: 15, color: "#fff" },
  cancel: { padding: 8 },
  cancelText: { fontFamily: FONTS.body, fontSize: 14, color: THEME.textMuted },
  note: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textDim, textAlign: "center", marginTop: 14, lineHeight: 17 },
});
