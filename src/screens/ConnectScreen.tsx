/**
 * ConnectScreen
 *
 * Entry point after splash.
 *  - Checks for a valid 7-day wallet session → skip straight to verify.
 *  - Otherwise shows wallet sign-in options.
 *
 * Layout:
 *   ┌─────────────────────────┐
 *   │      header.png         │  ← full-width, bleeds to status bar
 *   ├─────────────────────────┤
 *   │   OnlyMonkes            │
 *   │   Holder-only chat      │
 *   │                         │
 *   │  [ Login ]              │
 *   └─────────────────────────┘
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Image,
  Linking,
  useWindowDimensions,
  AppState,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useMobileWallet, signBytesWithMwa, seekerWalletAvailable, authorizeViaSeekerConnect } from "@/hooks/useMobileWallet";
import { SeekerConnectButton } from "@solana-mobile/seeker-connect-react-native";
import { useAppStore, loadMwaAuthToken } from "@/store/appStore";
import {
  loadSession,
  saveSession,
  loadVerifiedNft,
  loadGenesisFlag,
} from "@/lib/session";
import { prefetchXmtpClient, bindXmtpToWallet, prepareWalletBoundXmtp } from "@/lib/xmtp";
import { loadCachedInboxLinks } from "@/lib/inboxLinking";
import { rehydrateForWallet } from "@/lib/walletIdentity";
import { useDeviceIntegrity } from "@/hooks/useDeviceIntegrity";
import { THEME, FONTS } from "@/lib/constants";
import { MonkeGlass } from "@/components/MonkeGlass";
import { OnboardingCarousel, ONBOARDING_KEY } from "@/components/OnboardingCarousel";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { toast } from "sonner-native";
import { useTranslation } from "react-i18next";

export default function ConnectScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: SCREEN_W, height: SCREEN_H } = useWindowDimensions();
  const HEADER_HEIGHT = Math.round(SCREEN_H * 0.30);
  const { connect } = useMobileWallet();
  const { isLoading, error, setError, setWallet, setVerified, setAllNfts, setIsGenesisHolder } = useAppStore();
  const { checkDeviceIntegrity } = useDeviceIntegrity();
  const [checkingSession, setCheckingSession] = useState(true);
  const DEVICE_INTEGRITY_TTL_MS = 7 * 24 * 3600 * 1000; // matches the worker's 7-day verdict TTL

  // Fire-and-forget — the fast session-restore path never blocks navigation on this. A
  // confirmed hardware-chain failure here just leaves deviceIntegrityStatus stale/unverified
  // until the next full VerifyScreen run (which DOES hard-gate) catches it; this path only
  // exists to keep the cached verdict fresh for sensitive-action gating in between full runs.
  const refreshDeviceIntegrityInBackground = () => {
    const { deviceIntegrityVerifiedAt } = useAppStore.getState();
    const isStale = !deviceIntegrityVerifiedAt || Date.now() - deviceIntegrityVerifiedAt > DEVICE_INTEGRITY_TTL_MS;
    if (isStale) void checkDeviceIntegrity();
  };
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [showCarousel, setShowCarousel] = useState(false);

  // ─── Restore session on mount ──────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      await loadMwaAuthToken();
      const wallet = await loadSession();
      if (wallet) {
        setWallet(wallet);
        await rehydrateForWallet(wallet.address);
        bindXmtpToWallet(wallet.address);
        try {
          await prepareWalletBoundXmtp(wallet.address, (bytes) =>
            signBytesWithMwa(wallet.address, bytes),
          );
        } catch (e) {
          console.warn("[XMTP] wallet-bound identity sign skipped:", (e as Error)?.message);
          // Not fatal here — ChatScreen/GenesisChatScreen surface a "Sign &
          // Retry" prompt if the client actually needs the signature to boot.
          toast.error("Chat needs a signature to unlock — you'll be prompted again shortly.");
        }
        void loadCachedInboxLinks(wallet.address); // best-effort, no live signing on this path
        const nft = await loadVerifiedNft();
        const genesisKind = await loadGenesisFlag(wallet.address);
        if (genesisKind) setIsGenesisHolder(true, genesisKind);
        if (nft) {
          setVerified(true, nft);
          setAllNfts([nft]); // seed with verified NFT; Marketplace re-fetches full list
          // Re-apply shop theme now that verifiedNft is actually available —
          // _layout.tsx already ran applyThemeFromShop() at boot, but
          // verifiedNft was still null then (this session-restore hadn't
          // resolved yet), so a PFP Full Theme's NFT-color extraction
          // silently no-op'd. This is the fast path taken on nearly every
          // ordinary app relaunch, so without this the theme never lands.
          const { applyThemeFromShop } = await import("@/lib/shopTheme");
          applyThemeFromShop(useAppStore.getState().shopStyles);
          prefetchXmtpClient(); // start XMTP boot while navigating — saves 2-5s
          router.replace("/chat");
          refreshDeviceIntegrityInBackground();
        } else if (genesisKind) {
          // Genesis-only fast path — cached flag lets us skip straight to
          // Genesis Chat instead of re-running full verification every launch.
          // A live re-check still happens periodically (session guard).
          prefetchXmtpClient();
          router.replace("/genesis-chat");
          refreshDeviceIntegrityInBackground();
        } else {
          router.replace("/verify");
        }
        return;
      }
      // No session — check if first-ever launch (show carousel)
      const seen = await AsyncStorage.getItem(ONBOARDING_KEY).catch(() => null);
      if (!seen) setShowCarousel(true);
      setCheckingSession(false);
    })();
  }, []);

  // ─── Wallet connect ────────────────────────────────────────────────────────
  const handleConnect = useCallback(async () => {
    setError(null);
    const account = await connect();
    if (account) {
      await saveSession(account);
      router.replace("/verify");
    }
  }, [connect]);

  // 3.1: on a certified Seeker, Solana Mobile's own "Connect with Seeker" button leads.
  const [seekerReady, setSeekerReady] = useState(false);
  useEffect(() => {
    seekerWalletAvailable().then(setSeekerReady).catch(() => {});
  }, []);
  // Sentry ONLYMONKES-1E (2026-11-25, Saga): the button is a native Compose view; mounted in the
  // same frame the app came back from a wallet sheet, Android measures it before its window is
  // attached → "Cannot locate windowRecomposer" crash. Mount it only once the app has been active
  // for a moment, and take it down while the app is in the background.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const arm = () => { if (t) clearTimeout(t); t = setTimeout(() => setSettled(true), 400); };
    if (AppState.currentState === "active") arm();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") arm();
      else { if (t) clearTimeout(t); setSettled(false); }
    });
    return () => { sub.remove(); if (t) clearTimeout(t); };
  }, []);
  const handleConnectSeeker = useCallback(async () => {
    setError(null);
    const account = await connect(undefined, authorizeViaSeekerConnect);
    if (account) {
      await saveSession(account);
      router.replace("/verify");
    }
  }, [connect]);

  // Connect with a specific wallet app (by URI scheme) before calling transact
  const handleConnectWith = useCallback(async (walletScheme?: string) => {
    setError(null);
    const account = await connect(walletScheme);
    if (account) {
      await saveSession(account);
      router.replace("/verify");
    }
  }, [connect]);

  const busy = isLoading;

  return (
    <View style={styles.container}>
      {/* ── First-launch onboarding carousel ── */}
      {showCarousel && (
        <OnboardingCarousel
          onDone={() => setShowCarousel(false)}
          onLoginNow={() => { setShowCarousel(false); setWalletSheetOpen(true); }}
        />
      )}

      {/* ── Header image — bleeds behind status bar ── */}
      <Image
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        source={require("../../assets/header.png")}
        style={{ width: SCREEN_W, height: HEADER_HEIGHT }}
        resizeMode="cover"
      />

      {/* ── Content ── */}
      <View style={[styles.content, { paddingBottom: insets.bottom + 32 }]}>
        {/* Title */}
        <View style={styles.titleBlock}>
          <Text style={styles.title}>OnlyMonkes</Text>
          <Text style={styles.subtitle}>
            {t("connect.subtitle")}
          </Text>
          <Pressable
            onPress={() => Linking.openURL("https://www.tensor.trade/trade/sagamonkes")}
            accessibilityLabel="What are Saga Monkes? Opens Tensor"
            accessibilityRole="link"
          >
            <Text style={styles.sagaLink}>{t("connect.sagaLink")}</Text>
          </Pressable>
        </View>

        {/* Buttons */}
        <View style={styles.buttons}>
          {checkingSession ? (
            /* Auto-login in progress — show branded loader, not a tappable button */
            <View style={styles.autoLoginRow}>
              <ActivityIndicator size="small" color={THEME.accent} />
              <Text style={styles.autoLoginText}>{t("connect.signingIn")}</Text>
            </View>
          ) : (
            <>
            {seekerReady && settled && (
              <SeekerConnectButton
                onPress={() => { if (!busy) handleConnectSeeker(); }}
                enabled={!busy}
                theme="dark"
                style={styles.seekerBtn}
              />
            )}
            <Pressable
              style={({ pressed }) => [
                styles.primaryBtn,
                pressed && styles.btnPressed,
              ]}
              onPress={() => setWalletSheetOpen(true)}
              disabled={busy}
              accessibilityLabel="Login with wallet"
              accessibilityRole="button"
            >
              <LinearGradient
                colors={["#9c7cff", "#7c5cfc", "#5c3cec"]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.primaryGradient}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{seekerReady ? t("connect.otherWallets") : t("connect.login")}</Text>
                )}
              </LinearGradient>
            </Pressable>
            </>
          )}
        </View>

        {/* Error / hint — only shown when login form is interactive */}
        {!checkingSession && (
          error ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : (
            <Text style={styles.hint}>
              {t("connect.walletHint")}
            </Text>
          )
        )}
      </View>

      {/* Wallet picker bottom sheet */}
      <MonkeGlass
        visible={walletSheetOpen}
        onClose={() => setWalletSheetOpen(false)}
        position="bottom"
        animationType="slide"
        cardStyle={styles.sheet}
      >
        <Text style={styles.sheetTitle}>{t("connect.chooseWallet")}</Text>

        {[
          { icon: "🟣", label: "Phantom", onPress: async () => { setWalletSheetOpen(false); await handleConnectWith("phantom://"); } },
          { icon: "🔥", label: "Solflare", onPress: async () => { setWalletSheetOpen(false); await handleConnectWith("solflare://"); } },
          { icon: "📱", label: "Mobile Wallet Adapter", onPress: async () => { setWalletSheetOpen(false); await handleConnectWith(); } },
        ].map(({ icon, label, onPress }) => (
          <Pressable
            key={label}
            style={({ pressed }) => [styles.walletRow, pressed && styles.walletRowPressed]}
            onPress={onPress}
            accessibilityLabel={`Connect with ${label}`}
            accessibilityRole="button"
          >
            <Text style={styles.walletIcon}>{icon}</Text>
            <Text style={styles.walletLabel}>{label}</Text>
            <Text style={styles.walletChevron}>›</Text>
          </Pressable>
        ))}

        <Pressable style={styles.sheetCancelBtn} onPress={() => setWalletSheetOpen(false)} accessibilityLabel="Cancel" accessibilityRole="button">
          <Text style={styles.sheetCancelText}>{t("connect.cancel")}</Text>
        </Pressable>
      </MonkeGlass>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.bg,
  },

  // ── Content ───────────────────────────────────────────────────────────────
  content: {
    flex: 1,
    paddingHorizontal: 28,
    paddingTop: 36,
    alignItems: "center",
    justifyContent: "space-between",
  },
  titleBlock: {
    alignItems: "center",
    gap: 10,
  },
  title: {
    fontFamily: FONTS.display,
    fontSize: 34,
    color: THEME.text,
    letterSpacing: 0.5,
  },
  subtitle: {
    fontFamily: FONTS.body,
    fontSize: 15,
    color: THEME.textMuted,
    textAlign: "center",
    lineHeight: 22,
  },
  sagaLink: {
    fontFamily: FONTS.bodyMed,
    fontSize: 13,
    color: "#6CB4EE",
    textDecorationLine: "underline",
    marginTop: 4,
  },

  // ── Buttons ───────────────────────────────────────────────────────────────
  buttons: {
    alignSelf: "stretch",
    gap: 0,
  },
  autoLoginRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingVertical: 18,
  },
  autoLoginText: {
    fontFamily: FONTS.bodyMed,
    fontSize: 15,
    color: THEME.textMuted,
  },
  btnPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.98 }],
  },

  seekerBtn: {
    height: 56,
    alignSelf: "stretch",
    marginBottom: 12,
  },
  primaryBtn: {
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: THEME.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  primaryGradient: {
    paddingVertical: 17,
    alignItems: "center",
  },
  primaryBtnText: {
    fontFamily: FONTS.bodySemi,
    fontSize: 16,
    color: "#fff",
    letterSpacing: 0.3,
  },

  // ── Wallet Picker Sheet ───────────────────────────────────────────────────
  sheet: {
    gap: 4,
  },
  sheetTitle: {
    fontFamily: FONTS.display,
    fontSize: 18,
    color: THEME.text,
    textAlign: "center",
    marginBottom: 12,
  },
  walletRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: THEME.surface,
    borderWidth: 1,
    borderColor: THEME.border,
    marginBottom: 8,
  },
  walletRowPressed: {
    opacity: 0.75,
    backgroundColor: THEME.surfaceHigh,
  },
  walletIcon: {
    fontSize: 22,
    width: 28,
    textAlign: "center",
  },
  walletLabel: {
    flex: 1,
    fontFamily: FONTS.bodyMed,
    fontSize: 16,
    color: THEME.text,
  },
  walletChevron: {
    fontFamily: FONTS.display,
    fontSize: 20,
    color: THEME.textFaint,
  },
  sheetCancelBtn: {
    alignItems: "center",
    paddingVertical: 10,
    marginTop: 4,
  },
  sheetCancelText: {
    fontFamily: FONTS.body,
    fontSize: 14,
    color: THEME.textFaint,
  },

  // ── Error / Hint ──────────────────────────────────────────────────────────
  errorBox: {
    backgroundColor: "#ff444422",
    borderWidth: 1,
    borderColor: "#ff4444",
    borderRadius: 10,
    padding: 12,
    alignSelf: "stretch",
  },
  errorText: {
    fontFamily: FONTS.body,
    fontSize: 13,
    color: "#ff7777",
    textAlign: "center",
  },
  hint: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: THEME.textFaint,
    textAlign: "center",
  },
});
