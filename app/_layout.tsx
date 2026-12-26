import '../global';
import 'react-native-get-random-values';
import '../src/lib/backgroundSync'; // registers the TaskManager task definition at module level
import '../src/lib/headlessReaction'; // registers the Headless JS reaction task at module level — must run on every JS context creation, including headless ones with no UI
import '../src/lib/sentimentUploadTask'; // registers the Data Oracle Phase 1 Headless JS upload task — same reasoning as headlessReaction above
import { useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Stack, usePathname, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { IS_IMMERSIVE_SHELL } from '../src/lib/immersiveStatusBar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner-native';
import { BananaBetPopup } from '../src/components/BananaBetPopup';
import { TradeCloseSharePrompt } from '../src/components/TradeCloseSharePrompt';
import { BananaBetResultPopup } from '../src/components/BananaBetResultPopup';
import { PollPopup } from '../src/components/PollPopup';
import { PollResultPopup } from '../src/components/PollResultPopup';
import { THEME } from '../src/lib/constants';
import { useThemeColor } from '../src/lib/shopTheme';
import { registerForPushNotifications } from '../src/lib/notifications';
import { triggerProfileRebroadcast } from '../src/hooks/useXmtp';
import { useAppStore, loadPersistedPrefs } from '../src/store/appStore';
import { LanguageFirstRun } from '../src/components/LanguageFirstRun';
import { useEntitlementSync } from '../src/hooks/useEntitlementSync';
import { useUpdatePrompt } from '../src/hooks/useUpdatePrompt';
import { UpdateAvailableModal } from '../src/components/UpdateAvailableModal';
import { getEquippedStyles, type ShopState } from '../src/lib/bananaShop';
import { applyThemeFromShop } from '../src/lib/shopTheme';
import { clearLegacyKeys, startNftOwnershipGuard } from '../src/lib/session';
import { captureError, initSentry } from '../src/lib/sentry';
import { isStaleBuildError, reloadPage, useStaleBuild, watchStaleBuild } from '../src/lib/staleBuild';
import i18n from '../src/lib/i18n';
import { clearStaleOtaCacheIfNeeded } from '../src/lib/otaUpdates';
import { OtaUpdateIndicator } from '../src/components/OtaUpdateIndicator';
import { GlassAlertRoot } from '../src/lib/glassAlert';
import { logAppOpen, logDailySession } from '../src/lib/analytics';
import { loadBadgeData, setOnBadgeEarned, getBadgeBananaReward, type BadgeDef } from '../src/lib/badges';
import { addBananas } from '../src/lib/bananaRewards';
import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { holdWebInvite, takeHeldLink } from '../src/lib/deepLinks';
import { collectReferralBananas } from '../src/lib/referrals';
import { useFreeRasp } from 'freerasp-react-native';
import { useFonts } from 'expo-font';
import { useSkiaReady } from '../src/hooks/useSkiaReady';
import '../src/lib/webChrome';
import { WideShell } from '../src/components/WideShell';
import { RASP_CONFIG, THREAT_ACTIONS } from '../src/lib/security';
import { startPerfMeterIfAsked } from '../src/lib/perfMeter';

// Web: ?perf=1 shows the speed meter (no-op on the phone).
startPerfMeterIfAsked();
// Web: onlymonkes.app/?ref=<code> opens the invite after sign-in (no-op on the phone).
holdWebInvite();

// Initialize Sentry crash reporting (no-op if SENTRY_DSN not set)
initSentry();
if (Platform.OS === 'web') watchStaleBuild();

SplashScreen.preventAutoHideAsync();

// Web: every screen opened from a chat is a layer over it instead of hiding it
// (display: none). Re-showing a hidden Main Chat made the browser lay out and
// paint the whole chat again, so DMs / OnlyTreasury / … → Main Chat was slow.
// The layer gets a solid background so the chat underneath never shows through.
const WEB_BASE_SCREENS = new Set(['index', 'verify', 'pair', 'chat', 'genesis-chat']);
const webLayered = (name: string) => Platform.OS === 'web' && !WEB_BASE_SCREENS.has(name);
const WEB_LAYER = { presentation: 'transparentModal' as const, contentStyle: { backgroundColor: THEME.bg } };

// Web: tab switches and window focus re-ran every query (staleTime 0,
// refetchOnWindowFocus true). On the web, data stays fresh for 45s and focus
// alone doesn't refetch. Native keeps React Query's defaults.
const queryClient = new QueryClient(
  Platform.OS === 'web'
    ? { defaultOptions: { queries: { staleTime: 45_000, refetchOnWindowFocus: false } } }
    : undefined,
);

// Any render crash shows this instead of a blank (black) page — on the web three wide-layout
// crashes in one day (2026-10-29) left holders on a black screen with no clue. Shows the
// error text so it can be reported; "Reset layout" clears the web column choice too.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const stale = useStaleBuild() || (Platform.OS === 'web' && isStaleBuildError(String(error?.message ?? error)));
  useEffect(() => { captureError(error, { area: 'root-boundary', staleBuild: stale }); }, [error]);
  const resetAndReload = () => {
    try { globalThis.localStorage?.removeItem('om_web_columns_v1'); } catch { /* private window */ }
    if (Platform.OS === 'web') (globalThis as any).location?.reload();
    else retry();
  };
  if (stale) {
    return (
      <View style={{ flex: 1, backgroundColor: THEME.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <Text style={{ color: THEME.text, fontSize: 20, fontWeight: '600' }}>{i18n.t('staleBuild.title')}</Text>
        <Text style={{ color: THEME.textMuted, fontSize: 13, textAlign: 'center', maxWidth: 560 }}>{i18n.t('staleBuild.body')}</Text>
        <Pressable onPress={reloadPage} style={{ backgroundColor: THEME.accent, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>{i18n.t('staleBuild.reload')}</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: THEME.bg, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
      <Text style={{ color: THEME.text, fontSize: 20, fontWeight: '600' }}>Something went wrong</Text>
      <Text selectable style={{ color: THEME.textMuted, fontSize: 13, textAlign: 'center', maxWidth: 560 }}>{String(error?.message ?? error)}</Text>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
        <Pressable onPress={retry} style={{ backgroundColor: THEME.accent, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12 }}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Try again</Text>
        </Pressable>
        <Pressable onPress={resetAndReload} style={{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12 }}>
          <Text style={{ color: THEME.text, fontWeight: '600' }}>Reset layout</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function RootLayout() {
  const staleBuild = useStaleBuild();
  useFreeRasp(RASP_CONFIG, THREAT_ACTIONS);
  const skiaReady = useSkiaReady();
  // In-app "Update ready" prompt — lets a downloaded OTA be applied with a
  // tap instead of requiring a force-close + reopen. See useUpdatePrompt.ts.
  const { visible: updatePromptVisible, applyUpdate, dismiss: dismissUpdatePrompt } = useUpdatePrompt();
  // Data Oracle Phase 1 — re-verifies SagaMonkes ownership periodically (app-foreground,
  // TTL'd) instead of only once at login. No-ops until a wallet is connected.
  useEntitlementSync();

  // Genesis Chat access guard — single chokepoint stopping a Genesis-only
  // holder (no Saga Monke) from reaching Main Chat, DMs, bot channels, or
  // any other gated route, including via deep link (the deep-link handler
  // below funnels into router.push, so it's caught here too). Dual holders
  // (also verified as a Saga Monke) and Monke-only holders are unrestricted.
  const _isGenesisHolder = useAppStore(s => s.isGenesisHolder);
  const _isFullMonkeHolder = useAppStore(s => s.verified);
  const _pathname = usePathname();
  useEffect(() => {
    if (!_isGenesisHolder || _isFullMonkeHolder) return;
    const allowed = _pathname === '/genesis-chat' || _pathname === '/verify' || _pathname === '/';
    if (!allowed) router.replace('/genesis-chat');
  }, [_pathname, _isGenesisHolder, _isFullMonkeHolder]);

  // (v35 2026-05-09) Load Fredoka-Bold for Banana Grove carved text via
  // expo-font. RN <Text> automatically falls back to system emoji font
  // for glyphs missing from Fredoka, so emojis render correctly without
  // needing the Skia text rendering path.
  useFonts({
    'Fredoka-Bold': require('../assets/fonts/Fredoka-Bold.ttf'),
  });

  useEffect(() => {
    // Load shop styles BEFORE hiding splash — prevents flash from standard to premium bubbles
    const shopReady = getEquippedStyles().then(s => {
      useAppStore.getState().setShopStyles(s);
      applyThemeFromShop(s);
    }).catch(() => {});

    // Hide splash once shop styles are loaded (or 500ms timeout, whichever is first)
    Promise.race([shopReady, new Promise(r => setTimeout(r, 500))]).then(() => {
      SplashScreen.hideAsync();
    });

    logAppOpen().catch(() => {});
    const streak = useAppStore.getState().loginStreak;
    logDailySession(streak).catch(() => {});
    clearStaleOtaCacheIfNeeded();
    clearLegacyKeys();
    loadPersistedPrefs();

    // Proactive AsyncStorage rescue: if the profile cache is over 4MB on
    // boot, trim it before any write blows up with SQLITE_FULL. Cheap no-op
    // when the cache is small. Native APK can raise the 6MB SQLite cap via
    // gradle.properties (queued separately).
    import('../src/lib/storageRescue').then(m =>
      m.maybeProactiveShrink().catch(() => {}),
    ).catch(() => {});

    import('../src/store/tradesStore').then(m => m.useTradesStore.getState().hydrate());
    import('../src/lib/positions').then(m => m.loadOpenPositions());

    // One-time wallet-keyed grants (Rugdoctor, future OG drops). Runs in
    // parallel with the dev-restore subscription below; grants.ts gates per-
    // device with an AsyncStorage flag so it only fires once. Listed wallets
    // live in src/lib/grants.ts.
    const unsubGrants = useAppStore.subscribe((state) => {
      const addr = state.wallet?.address;
      if (!addr) return;
      unsubGrants();
      import('../src/lib/grants')
        .then((m) => m.applyGrantIfEligible(addr))
        .then((res) => {
          if (res.applied && res.label) {
            Alert.alert('Account Granted', res.label);
          }
        })
        .catch(() => { /* silent — grant failures don't block boot */ });
    });

    // One-time dev account restore (after keystore loss 2026-04-19)
    // Runs when wallet becomes available (not at init — wallet is null at startup)
    const unsubRestore = useAppStore.subscribe((state) => {
      const addr = state.wallet?.address;
      if (!addr) return; // wallet not set yet
      unsubRestore(); // only run once
      if (addr !== '7tLrnPvgcR5mLtyUcVwvmhAD1wXbAKgWcLBPWxpwyZ1J') return;
      (async () => {
        try {
          const restored = await AsyncStorage.getItem('dev_restore_v1');
          if (restored) return;
          const { loadBananaState, saveBananaState } = await import('../src/lib/bananaRewards');
          const { loadShopState, saveShopState } = await import('../src/lib/bananaShop');
          const { applyThemeFromShop: applyTheme } = await import('../src/lib/shopTheme');
          const bs = await loadBananaState();
          bs.balance = 600;
          bs.totalEarned = Math.max(bs.totalEarned, 600);
          await saveBananaState(bs);
          useAppStore.getState().setBananaBalance(600);
          const ss: ShopState = await loadShopState();
          ss.owned = ['theme_pfp_full', 'theme_matrix', 'bubble_neon_green'];
          ss.equipped = { bubble: 'bubble_neon_green', text: null, pfp: null, theme: 'theme_matrix', world: null };
          await saveShopState(ss);
          const styles = await getEquippedStyles();
          useAppStore.getState().setShopStyles(styles);
          applyTheme(styles);
          await AsyncStorage.setItem('dev_restore_v1', '1');
          Alert.alert('Account Restored', '600 bananas + PFP Full Theme + Matrix Green + Neon Green Glow');
        } catch (e: any) {
          Alert.alert('Restore Failed', e?.message ?? 'Unknown error');
        }
      })();
    });

    // Load badge progress from storage + register badge-earned callback
    loadBadgeData().catch(() => {});
    setOnBadgeEarned(async (badge: BadgeDef) => {
      const reward = getBadgeBananaReward(badge.id);
      await addBananas(reward).catch(() => {});
      useAppStore.getState().setBananaBalance(
        (useAppStore.getState().bananaBalance ?? 0) + reward,
      );
      Alert.alert(
        `${badge.emoji} Badge Earned!`,
        `${badge.name} — ${badge.description}\n+${reward} bananas!`,
      );
    });

    // Re-check NFT ownership every 24h; force logout if user no longer holds one
    startNftOwnershipGuard(() => {
      useAppStore.getState().reset();
    });

    // Defer push notification registration — runs after 2s to avoid blocking startup.
    // XMTP init doesn't need the token; profile rebroadcast sends it when ready.
    setTimeout(() => {
      registerForPushNotifications().then(async token => {
        if (token) useAppStore.getState().setExpoPushToken(token);
        // 2026-08-05: was gated behind `if (token)` — anyone who denies
        // notification permissions (registerForPushNotifications resolves
        // falsy) never re-broadcast their profile on launch at all, even
        // though they're actively using the app. That's the mechanism that
        // keeps every OTHER member's local profile cache fresh (see
        // backfillProfileHistory's doc comment) — traced after a live
        // full-history scan on a real device found the current group's
        // history contains zero PROFILE_UPDATE broadcasts for 36 of 39
        // roster members, MonkeGlobe showing 3 markers instead of the
        // expected ~18. Always rebroadcast on launch now; pushToken is "" if
        // registration failed/was denied, same as every other call site.
        await triggerProfileRebroadcast(token ?? '');
      }).catch(err => console.warn('[Layout] Push token error:', err));
    }, 2000);

    // Deep links are routed by app/+native-intent.tsx (src/lib/deepLinks.ts).
  }, []);

  // Referral bananas owed to this wallet (as inviter, or for joining with an
  // invite) are paid once the user is in; src/lib/referrals.ts throttles it.
  const _verified = useAppStore(s => s.verified);
  useEffect(() => {
    if (!_verified || Platform.OS === 'web') return;
    if (_pathname !== '/chat' && _pathname !== '/genesis-chat') return;
    collectReferralBananas().then((got) => {
      if (got.referrals > 0) toast(i18n.t('invite.toastReferrer', { bananas: got.referrals * 250, count: got.referrals }));
      if (got.welcome) toast(i18n.t('invite.toastWelcome', { bananas: 100 }));
    }).catch(() => {});
  }, [_verified, _pathname]);

  // A deep link that arrived before login waits until the wallet + inbox are
  // ready and the post-login screen (Main or Genesis Chat) has opened.
  const _wallet = useAppStore(s => s.wallet);
  const _myInboxId = useAppStore(s => s.myInboxId);
  useEffect(() => {
    if (!_wallet || !_myInboxId) return;
    if (_pathname !== '/chat' && _pathname !== '/genesis-chat') return;
    const route = takeHeldLink();
    if (route && route !== _pathname) router.push(route as any);
  }, [_wallet, _myInboxId, _pathname]);

  const rootBg = useThemeColor('bg');
  if (!skiaReady) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: rootBg }}>
          {/* 2026-08-03: edge-to-edge alone (MainActivity.kt) only makes the
              status bar transparent — content draws behind it, but the
              clock/battery/wifi icons still render on top. Matching the
              published Seeker build's fully-immersive look (no status bar
              visible at all) needs an explicit hide. Android still allows a
              swipe-down from the top edge to reveal it transiently (RN's
              enableEdgeToEdge() sets BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE),
              so system notifications/quick-settings stay reachable.
              IS_IMMERSIVE_SHELL gates this per-shell (see immersiveStatusBar.ts)
              since this JS ships over-the-air to both the edge-to-edge-native
              shell and any future non-edge-to-edge shell without a native
              rebuild in between. */}
          <StatusBar style="light" hidden={IS_IMMERSIVE_SHELL} />
          <WideShell>
          <Stack
            screenOptions={({ route }) => ({
              headerShown: false,
              contentStyle: { backgroundColor: 'transparent' },
              // Web: screens switch instantly; the slide is JS-driven in a browser
              // and made going back to Main Chat feel slow (owner 2026-10-26).
              animation: Platform.OS === 'web' ? 'none' : 'slide_from_right',
              ...(webLayered(route.name) ? WEB_LAYER : null),
            })}
          />
          </WideShell>
          {staleBuild ? (
            <Pressable onPress={reloadPage} style={{ position: 'absolute', bottom: 16, alignSelf: 'center', zIndex: 1000, backgroundColor: THEME.accent, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 999 }}>
              <Text style={{ color: '#fff', fontWeight: '600' }}>{i18n.t('staleBuild.title')} · {i18n.t('staleBuild.reload')}</Text>
            </Pressable>
          ) : null}
          <Toaster
            position="top-center"
            toastOptions={{
              style: { backgroundColor: '#1A1A2E', borderColor: '#2A2A4A', borderWidth: 1 },
              titleStyle: { color: '#FFFFFF', fontFamily: 'System' },
              descriptionStyle: { color: '#8888AA' },
            }}
          />
          <BananaBetPopup />
          <BananaBetResultPopup />
          <PollPopup />
          <PollResultPopup />
          <TradeCloseSharePrompt />
          <OtaUpdateIndicator />
          <GlassAlertRoot />
          <UpdateAvailableModal visible={updatePromptVisible} onUpdate={applyUpdate} onDismiss={dismissUpdatePrompt} />
          <LanguageFirstRun />
        </GestureHandlerRootView>
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
