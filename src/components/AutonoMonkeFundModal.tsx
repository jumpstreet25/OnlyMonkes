/** "Fund wallet" from the bot-DM switch and MonkeTrades when the hot wallet is empty (2026-12-17). */
import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { GlassModal } from '@/components/GlassModal';
import { THEME, FONTS } from '@/lib/constants';
import { useAppStore } from '@/store/appStore';
import { useHotWalletBalance } from '@/hooks/useHotWalletBalance';
import { AutonoMonkeFundPanel } from '@/components/AutonoMonkeFundPanel';

export function AutonoMonkeFundModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const hotWallet = useAppStore((s) => s.automonkeStatus?.hotWallet);
  const sol = useHotWalletBalance(hotWallet, visible, 6_000);
  if (!hotWallet) return null;
  return (
    <GlassModal visible={visible} onClose={onClose} cardStyle={s.card}>
      <ScrollView style={s.body} contentContainerStyle={s.bodyContent} keyboardShouldPersistTaps="handled">
        <Text style={s.title}>{t('autonoWalk.fund.title')}</Text>
        <AutonoMonkeFundPanel hotWallet={hotWallet} sol={sol} />
      </ScrollView>
      <View style={s.actions}>
        <Pressable onPress={onClose} style={s.btn} accessibilityRole="button">
          <Text style={s.btnText}>{t('autonoWalk.fund.done')}</Text>
        </Pressable>
      </View>
    </GlassModal>
  );
}

const s = StyleSheet.create({
  card: { paddingTop: 16, paddingBottom: 14, gap: 10 },
  body: { maxHeight: 520 },
  bodyContent: { paddingHorizontal: 22, paddingVertical: 8, gap: 12 },
  title: { fontFamily: FONTS.display, fontSize: 22, color: THEME.text },
  actions: { paddingHorizontal: 22, paddingTop: 4 },
  btn: { paddingVertical: 13, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: THEME.border },
  btnText: { fontFamily: FONTS.bodyMed, fontSize: 13, color: THEME.textMuted },
});
