/**
 * OtaUpdateIndicator — checks for and downloads OTA updates quietly (no UI while downloading).
 *
 * 2026-11-30 (owner: progress bar, then "Update now", then the app crashed): the in-place restart
 * (Updates.reloadAsync) re-creates the JS runtime, and Skia's re-install crashes the 3.0 binary
 * (Sentry ONLYMONKES-V, SIGSEGV in RNSkManager::installBindings, right after the reload). So the
 * app never restarts itself: expo-updates launches a downloaded update on the next cold open, and
 * one short toast says so. Before this, the 2026-09-02 version showed a download bar here and
 * UpdateAvailableModal offered "Update Now" (reloadAsync).
 */

import { useEffect, useRef } from 'react';
import * as Updates from 'expo-updates';
import { toast } from 'sonner-native';
import i18n from '@/lib/i18n';

export function OtaUpdateIndicator() {
  const { isDownloading, isUpdatePending, isUpdateAvailable, downloadedUpdate, checkError, downloadError } = Updates.useUpdates();
  const fetchTriggered = useRef(false);
  const toldAbout = useRef<string | undefined>(undefined);

  // Explicit check on mount — don't just trust the silent native ON_LOAD
  // check. Being explicit here is what makes isChecking/checkError/
  // downloadError actually observable (console + Sentry breadcrumb via
  // initSentry's global error capture) instead of a black box.
  useEffect(() => {
    if (__DEV__) return;
    Updates.checkForUpdateAsync().catch((err) => {
      console.log('[OTA] checkForUpdateAsync failed:', err);
    });
  }, []);

  // Once an update is confirmed available, download it.
  useEffect(() => {
    if (!isUpdateAvailable || fetchTriggered.current || isDownloading || isUpdatePending) return;
    fetchTriggered.current = true;
    Updates.fetchUpdateAsync().catch((err) => {
      console.log('[OTA] fetchUpdateAsync failed:', err);
      fetchTriggered.current = false;
    });
  }, [isUpdateAvailable, isDownloading, isUpdatePending]);

  // Downloaded: it switches on at the next cold open. Say so once per update; never reload here.
  useEffect(() => {
    const id = downloadedUpdate?.updateId;
    if (!isUpdatePending || !id || toldAbout.current === id) return;
    toldAbout.current = id;
    toast(i18n.t('update.readyNextOpen'));
  }, [isUpdatePending, downloadedUpdate?.updateId]);

  useEffect(() => {
    if (checkError) console.log('[OTA] checkError:', checkError.message);
    if (downloadError) console.log('[OTA] downloadError:', downloadError.message);
  }, [checkError, downloadError]);

  return null;
}
