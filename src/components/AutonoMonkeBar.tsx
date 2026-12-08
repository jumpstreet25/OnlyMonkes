/**
 * AutonoMonke switch at the top of the bot DM (2026-12-08). Every "AutonoMonke" button in
 * MonkeTrades lands here (`/dm/<bot>?autonomonke=1` → `highlight`).
 *   off / setup half done → switch opens the walkthrough
 *   paused                → switch sends /autonomonke resume
 *   on                    → switch asks, then sends /autonomonke stop (open trades stay managed)
 * Long-press re-runs the walkthrough (change size / risk).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text, Pressable, StyleSheet, Switch, Animated, Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { toast } from 'sonner-native';
import { useTranslation } from 'react-i18next';
import { THEME, FONTS, MONKE_BLUE } from '@/lib/constants';
import { useAppStore } from '@/store/appStore';
import { sendBotCommand } from '@/lib/trading/botActions';
import AutonoMonkeSetupWizard from '@/components/AutonoMonkeSetupWizard';
import { automonkeView } from '@/lib/automonkeView';

export function AutonoMonkeBar({ highlight }: { highlight?: boolean }) {
  const { t } = useTranslation();
  const status = useAppStore(s => s.automonkeStatus);
  const [localEnrolled, setLocalEnrolled] = useState(false);
  const [wizard, setWizard] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem('automonke_enrolled').then(v => setLocalEnrolled(v === '1')).catch(() => {});
  }, [wizard]);
  const view = automonkeView(status, localEnrolled);

  // Gentle pulse until the user acts, when they arrived from a MonkeTrades button.
  const pulse = useRef(new Animated.Value(0)).current;
  const showHint = !!highlight && view !== 'on';
  useEffect(() => {
    if (!showHint) return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: false }),
      Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: false }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [showHint, pulse]);
  const borderColor = showHint
    ? pulse.interpolate({ inputRange: [0, 1], outputRange: [THEME.gold + '33', THEME.gold] })
    : view === 'on' ? MONKE_BLUE + '66' : THEME.border;

  const send = useCallback(async (cmd: string, next: { active: boolean }) => {
    setBusy(true);
    try {
      await sendBotCommand(cmd);
      const st = useAppStore.getState().automonkeStatus;
      if (st) useAppStore.getState().setAutomonkeStatus({ ...st, active: next.active });
    } catch (e) {
      toast.error((e as Error)?.message || t('autonoBar.failed'));
    } finally {
      setBusy(false);
    }
  }, [t]);

  const onToggle = useCallback((on: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (on) {
      if (view === 'paused') void send('/autonomonke resume', { active: true });
      else setWizard(true);
      return;
    }
    if (view !== 'on') return;
    Alert.alert(t('autonoBar.pauseTitle'), t('autonoBar.pauseBody'), [
      { text: t('autonoBar.keep'), style: 'cancel' },
      { text: t('autonoBar.pause'), style: 'destructive', onPress: () => void send('/autonomonke stop', { active: false }) },
    ]);
  }, [view, send, t]);

  const sub = {
    off: t('autonoBar.off'),
    pending: t('autonoBar.pending'),
    paused: t('autonoBar.paused'),
    on: t('autonoBar.on'),
  }[view];

  return (
    <>
      <Animated.View style={[styles.bar, { borderColor }]}>
        <Pressable
          style={styles.left}
          onPress={() => onToggle(view !== 'on')}
          onLongPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); setWizard(true); }}
          delayLongPress={400}
          accessibilityRole="button"
          accessibilityHint={t('autonoBar.longPress')}
        >
          <Text style={styles.title}>🤖 AutonoMonke</Text>
          <Text style={[styles.sub, view === 'on' && { color: MONKE_BLUE }, view === 'pending' && { color: THEME.warning }]} numberOfLines={1}>
            {showHint ? t('autonoBar.hint') : sub}
          </Text>
        </Pressable>
        <Switch
          value={view === 'on'}
          onValueChange={onToggle}
          disabled={busy}
          trackColor={{ false: THEME.border, true: MONKE_BLUE + '88' }}
          thumbColor={view === 'on' ? MONKE_BLUE : showHint ? THEME.gold : THEME.textFaint}
          accessibilityLabel="AutonoMonke"
        />
      </Animated.View>
      {wizard ? <AutonoMonkeSetupWizard visible inBotDm onClose={() => setWizard(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    marginHorizontal: 12, marginTop: 8, marginBottom: 4,
    paddingVertical: 10, paddingHorizontal: 14,
    borderRadius: 14, borderWidth: 1.5,
    backgroundColor: 'rgba(18,18,26,0.85)',
  },
  left: { flex: 1, gap: 2 },
  title: { fontFamily: FONTS.display, fontSize: 15, color: THEME.text },
  sub: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted },
});
