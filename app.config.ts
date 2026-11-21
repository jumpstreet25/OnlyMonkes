import { ExpoConfig, ConfigContext } from 'expo/config';
import * as dotenv from 'dotenv';
import * as path from 'path';

// Ensure .env is loaded regardless of how the bundler is spawned
dotenv.config({ path: path.resolve(__dirname, '.env') });

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'OnlyMonkes',
  slug: 'monkesonly',
  owner: process.env.EXPO_OWNER ?? undefined,
  version: '3.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  android: {
    package: 'com.onlymonkes.app',
    // Verified App Links — keep in step with android/app/src/main/AndroidManifest.xml.
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: 'onlymonkes.app', pathPrefix: '/open/' },
          { scheme: 'https', host: 'onlymonkes.app', pathPrefix: '/r/' },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
    adaptiveIcon: {
      foregroundImage: './assets/icon.png',
      backgroundColor: '#0A0A0F',
    },
  },
  updates: {
    // Our own signed update server (worker-updates on master); built into the APK — never move it.
    url: 'https://updates.onlymonkes.app/api/manifest',
    enabled: true,
    fallbackToCacheTimeout: 5000,
    checkAutomatically: 'ON_LOAD',
    // Signed updates (2026-11-18): the app installs only updates signed with our private key
    // (kept off Expo and out of git: ~/.onlymonkes-keys/ota-signing, backup on the MyPassport).
    // A stolen Expo login can't push code to 3.1 phones. Lose the key = no more OTAs to this
    // binary until the next store APK. Bare project: the same values are in AndroidManifest.xml.
    codeSigningCertificate: './certs/certificate.pem',
    codeSigningMetadata: { keyid: 'main', alg: 'rsa-v1_5-sha256' },
  },
  // 2026-08-01: bumped from '3.3' — that tag is currently shared by BOTH the
  // old (Reanimated v3) production native binary and the new (Reanimated v4)
  // canary native binary. expo-updates uses this to gate OTA compatibility,
  // so that overlap is exactly what let a Reanimated v3/v4 JS bundle get
  // delivered to the old v3 binary and crash-loop production. A real
  // native rebuild is happening anyway for the 3.0.0 release — this is the
  // moment to give it its own distinct runtime tag so that class of mistake
  // becomes structurally impossible (expo-updates will simply refuse to
  // apply a mismatched update rather than silently crashing).
  // 3.1 native build (Expo 58 / RN 0.88 / XMTP 8): its own runtime so no 3.4 OTA can ever
  // reach it and nothing published from here can reach the live 3.0 (runtime 3.4) app.
  runtimeVersion: '3.5',
  plugins: [
    'expo-router',
    // SQLCipher: legacyDmRepair.ts opens the old encrypted XMTP database (also set in android/gradle.properties).
    ['expo-sqlite', { useSQLCipher: true }],
    // Expo 58 dropped the top-level `splash` field; same image and colour here.
    ['expo-splash-screen', { image: './assets/splash.png', resizeMode: 'contain', backgroundColor: '#0A0A0F' }],
    'expo-secure-store',
    [
      'expo-build-properties',
      {
        android: {
          minSdkVersion: 26,
          // SDK 54 target (bumped from 35 on the sdk54-upgrade branch).
          compileSdkVersion: 37,
          targetSdkVersion: 36,
          buildToolsVersion: '37.0.0',
          kotlinVersion: '2.2.10',
          // 2026-07-09: bumped from 26.1.10909125 — Nitro Modules (vision-camera
          // 5 / nitro-modules / nitro-image) requires NDK 27+. NOTE: this field
          // is a no-op for Android (expo-build-properties has no Android writer
          // for ndkVersion) — the real pin is `rootProject.ext.ndkVersion` in
          // android/build.gradle. Kept here only as a human-readable record of
          // intent; do not rely on it actually doing anything.
          ndkVersion: '27.1.12297006',
        },
      },
    ],
    [
      '@sentry/react-native/expo',
      {
        organization: process.env.SENTRY_ORG ?? 'onlymonkes',
        project: process.env.SENTRY_PROJECT ?? 'onlymonkes',
        // 2026-08-22: documents intent for any future prebuild — the actual native wiring
        // (RNSentrySDK.init(this) call + android/app/src/main/assets/sentry.options.json)
        // is committed by hand in this bare-workflow checkout since `expo prebuild` is not
        // run here. Without native init, a crash before the JS bundle loads (like the
        // v3.0.1/v3.0.2 splash crash) is invisible to Sentry.
        useNativeInit: true,
      },
    ],
    [
      'expo-notifications',
      {
        icon: './assets/ic_notifications.png',
        color: '#7C3AED',
        androidMode: 'default',
        androidCollapsedTitle: 'OnlyMonkes',
        sounds: [],
      },
    ],
    [
      'expo-image-picker',
      {
        cameraPermission: 'Allow OnlyMonkes to open the camera to share photos in chat.',
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: 'Allow OnlyMonkes to open the camera to record videos in chat.',
        microphonePermission: 'Allow OnlyMonkes to record audio for videos.',
        recordAudioAndroid: true,
      },
    ],
    'expo-video',
    [
      // expo-av replacement (SDK 55 removes expo-av entirely) — sounds.ts is
      // playback-only (no recording), so recordAudioAndroid: false avoids
      // requesting RECORD_AUDIO a second time (expo-camera above already
      // declares it for actual video recording).
      'expo-audio',
      { recordAudioAndroid: false },
    ],
  ],
  scheme: 'onlymonkes',
  extra: {
    // No RPC keys here: extra is public (APK + OTA manifest). RPC goes via the worker (H6).
    nftCollectionAddress:
      process.env.NFT_COLLECTION_ADDRESS ?? 'GokAiStXz2Kqbxwz2oqzfEXuUhE7aXySmBGEP7uejKXF',
    livekitUrl: process.env.LIVEKIT_URL ?? '',
    livekitTokenUrl: process.env.LIVEKIT_TOKEN_URL ?? '',
    skrMint: process.env.SKR_MINT ?? '',
    devWallet: process.env.DEV_WALLET ?? 'BzyaYyd7ew7SRqC1P9Q6z61ebfYmdXRFU6UfKjHzcQ2o',
    sentryDsn: process.env.SENTRY_DSN ?? '',
    eas: {
      projectId: 'e669ee53-de73-4dfb-9a36-5c22de29c67e',
    },
  },
});
