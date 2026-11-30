/**
 * EAS Update (OTA) — one-time migration guard, run on app launch.
 *
 * 2026-07-22: the actual per-launch check/download/reload cycle moved to
 * <OtaUpdateIndicator /> (root-mounted component using expo-updates'
 * useUpdates() hook) — that component owns checking, downloading, and
 * auto-reloading once ready, with a branded non-blocking progress toast
 * instead of the old Alert.alert("Restart?") flow. This file now only
 * keeps the runtimeVersion-migration cache-clear guard, which is a
 * one-time thing unrelated to normal update checking and doesn't belong
 * inside a component that re-runs its effects on every mount.
 */

/** Call once on app launch, before anything else touches the OTA cache. */
export async function clearStaleOtaCacheIfNeeded() {
  // 2026-11-30: no longer reloads. Updates.reloadAsync() re-creates the JS runtime and Skia's
  // re-install crashes the app (Sentry ONLYMONKES-V); expo-updates already refuses an update built
  // for another runtimeVersion, so the one-time "reload from the embedded bundle" isn't needed.
  return;
}
