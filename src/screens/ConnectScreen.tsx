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

import { HEADER_IMAGE } from "../lib/headerImage";
import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  Platform,
  Pressable,
  ActivityIndicator,
  Image,
  Linking,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { useMobileWallet, signBytesWithMwa } from "@/hooks/useMobileWallet";
import { CODE_CHOICE_KEY, PAIR_CHOICE_KEY, useWalletChoices } from "@/hooks/useWalletChoices";
import { PairModal } from "@/components/PairModal";
import { CodeLoginModal } from "@/components/CodeLoginModal";
import { startSingleSessionLogin } from "@/lib/webLogin";
import { useAppStore, loadMwaAuthToken } from "@/store/appStore";
import {
  loadSession,
  saveSession,
  loadVerifiedNft,
  saveVerifiedNft,
  loadGenesisFlag,
} from "@/lib/session";
import { prefetchXmtpClient, bindXmtpToWallet, prepareWalletBoundXmtp } from "@/lib/xmtp";
import { loadCachedInboxLinks } from "@/lib/inboxLinking";
import { rehydrateForWallet } from "@/lib/walletIdentity";
import { useDeviceIntegrity } from "@/hooks/useDeviceIntegrity";
import { THEME, FONTS } from "@/lib/constants";
import { MonkeGlass } from "@/components/MonkeGlass";
import { OnboardingCarousel, ONBOARDING_KEY } from "@/components/OnboardingCarousel";
import { FounderPassModal } from "@/components/FounderPassModal";
import { loadPass, type FounderPass } from "@/lib/founderPass";
import { verifyNFTOwnership } from "@/lib/nftVerification";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { toast } from "sonner-native";
import { useTranslation } from "react-i18next";

// Web in a phone's browser: approve a desktop login by typing its code (/pair).
const IS_PHONE_BROWSER =
  Platform.OS === "web" && typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
// Android in-app browsers (Google Lens / camera scans) can't open a wallet;
// same test as src/web/walletStandard.ts isInAppBrowser.
const IS_IN_APP_BROWSER =
  IS_PHONE_BROWSER &&
  !/SolanaMobileWebShell/i.test(navigator.userAgent) &&
  /(WebView|Version\/.+(Chrome)\/(\d+)\.(\d+)\.(\d+)\.(\d+)|; wv\).+(Chrome)\/(\d+)\.(\d+)\.(\d+)\.(\d+))/i.test(navigator.userAgent);

function openInChrome() {
  const { host, pathname, search, hash } = window.location;
  window.location.href = `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;end`;
}

export default function ConnectScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width: SCREEN_W, height: SCREEN_H } = useWindowDimensions();
  const HEADER_HEIGHT = Math.round(SCREEN_H * 0.30);
  const { connect } = useMobileWallet();
  const { choices: walletChoices, choose: chooseWallet, skipped: skippedWallets } = useWalletChoices();
  const [pairOpen, setPairOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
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
  const [passOpen, setPassOpen] = useState(false);

  // Founder Pass (founderPass/index.ts): the pass key is the account; no wallet app, no expiry.
  const onPassReady = useCallback(async (p: FounderPass) => {
    setPassOpen(false);
    const account = { address: p.address, label: p.label, chains: ["solana:mainnet"], features: ["solana:signMessage"] };
    await saveSession(account);
    setWallet(account);
    // Same as the session-restore path: bind the chat identity now (the pass key signs, no prompt).
    await rehydrateForWallet(p.address);
    bindXmtpToWallet(p.address);
    await prepareWalletBoundXmtp(p.address, (bytes) => signBytesWithMwa(p.address, bytes)).catch((e) =>
      console.warn("[XMTP] Founder Pass identity skipped:", (e as Error)?.message),
    );
    router.replace("/verify");
  }, []);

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
        let nft = await loadVerifiedNft();
        // Founder Pass with a saved entry that has no picture (from before the owner gave the pass a Monke):
        // ask the worker once so the Monke it now returns replaces it.
        if (nft && !nft.image && (await loadPass())?.address === wallet.address) {
          const fresh = await verifyNFTOwnership(wallet.address).catch(() => null);
          if (fresh?.verified && fresh.nft?.image) { nft = fresh.nft; saveVerifiedNft(nft).catch(() => {}); }
        }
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
        source={HEADER_IMAGE}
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
                  <Text style={styles.primaryBtnText}>{t("connect.login")}</Text>
                )}
              </LinearGradient>
            </Pressable>
          )}
        </View>

        {/* MonkeGames landing (2026-12-17): the free demos for anyone visiting the website */}
        {Platform.OS === "web" && !checkingSession && (
          <Pressable
            onPress={() => { if (typeof window !== "undefined") window.location.assign("/games"); }}
            accessibilityRole="link"
            accessibilityLabel={t("connect.games")}
            style={({ pressed }) => [styles.gamesBtn, pressed && styles.btnPressed]}
          >
            <Text style={styles.gamesBtnText}>{t("connect.games")}</Text>
          </Pressable>
        )}
        {!checkingSession && (
          <Pressable onPress={() => setPassOpen(true)} accessibilityRole="button" accessibilityLabel="Sign in with a Founder Pass">
            <Text style={styles.passLink}>🐒 I have a Founder Pass</Text>
          </Pressable>
        )}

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
        {IS_IN_APP_BROWSER && (
          <Pressable onPress={openInChrome} accessibilityRole="button" style={styles.pairLink}>
            <Text style={styles.pairLinkText}>{t("connect.openInChrome")}</Text>
          </Pressable>
        )}
        {IS_PHONE_BROWSER && (
          <Pressable onPress={() => router.push("/pair")} accessibilityRole="link" style={styles.pairLink}>
            <Text style={styles.pairLinkText}>{t("connect.approveComputer")}</Text>
          </Pressable>
        )}
      </View>

      <PairModal
        visible={pairOpen}
        onClose={() => setPairOpen(false)}
        onPaired={async (account) => {
          setPairOpen(false);
          await saveSession(account);
          router.replace("/verify");
        }}
      />

      <CodeLoginModal
        visible={codeOpen}
        onClose={() => setCodeOpen(false)}
        onPaired={async (account) => {
          setCodeOpen(false);
          await saveSession(account);
          router.replace("/verify");
        }}
      />

      <FounderPassModal visible={passOpen} onClose={() => setPassOpen(false)} onReady={onPassReady} />

      {/* Wallet picker bottom sheet */}
      <MonkeGlass
        visible={walletSheetOpen}
        onClose={() => setWalletSheetOpen(false)}
        position="bottom"
        animationType="slide"
        cardStyle={styles.sheet}
      >
        <Text style={styles.sheetTitle}>{t("connect.chooseWallet")}</Text>
        {walletChoices.length === 0 && (
          <Text style={styles.sheetEmpty}>{t("connect.noWallets")}</Text>
        )}
        {Platform.OS === "web" && walletChoices.length > 0 && walletChoices.every((c) => c.key === PAIR_CHOICE_KEY || c.key === CODE_CHOICE_KEY) && (
          <Text style={styles.sheetEmpty}>{t("connect.extensionHint")}</Text>
        )}
        {Platform.OS === "web" && skippedWallets.map((w) => (
          <Text key={w.name} style={styles.sheetEmpty}>{t("connect.skippedWallet", { name: w.name, reason: w.reason })}</Text>
        ))}

        {walletChoices.map((choice) => ({
          ...choice,
          onPress: async () => {
            setWalletSheetOpen(false);
            if (choice.key === PAIR_CHOICE_KEY) { setPairOpen(true); return; }
            if (choice.key === CODE_CHOICE_KEY) { setCodeOpen(true); return; }
            chooseWallet(choice);
            const single = startSingleSessionLogin(choice.key);
            if (single) {
              setError(null);
              try {
                const account = await single;
                await saveSession(account);
                router.replace("/verify");
              } catch (e) {
                setError(e instanceof Error ? e.message : "Wallet login failed");
              }
              return;
            }
            await handleConnectWith(choice.scheme);
          },
        })).map(({ key, icon, iconUri, label, onPress }) => (
          <Pressable
            key={key}
            style={({ pressed }) => [styles.walletRow, pressed && styles.walletRowPressed]}
            onPress={onPress}
            accessibilityLabel={`Connect with ${label}`}
            accessibilityRole="button"
          >
            {iconUri ? (
              <Image source={{ uri: iconUri }} style={styles.walletIconImage} />
            ) : (
              <Text style={styles.walletIcon}>{icon}</Text>
            )}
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
  pairLink: { alignSelf: "center", marginTop: 14, padding: 6 },
  pairLinkText: { fontFamily: FONTS.bodyMed, fontSize: 14, color: THEME.accent, textDecorationLine: "underline" },
  sheetEmpty: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
    marginVertical: 16,
    paddingHorizontal: 12,
  },
  walletIconImage: {
    width: 28,
    height: 28,
    borderRadius: 6,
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
  gamesBtn: {
    alignSelf: "center",
    marginTop: 14,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#6CB4EE",
    backgroundColor: "rgba(108,180,238,0.12)",
  },
  gamesBtnText: { fontFamily: FONTS.bodyMed, fontSize: 15, color: "#6CB4EE" },
  passLink: {
    fontFamily: FONTS.bodyMed,
    fontSize: 13,
    color: THEME.textMuted,
    textDecorationLine: "underline",
    paddingVertical: 8,
  },
  hint: {
    fontFamily: FONTS.body,
    fontSize: 12,
    color: THEME.textFaint,
    textAlign: "center",
  },
});
