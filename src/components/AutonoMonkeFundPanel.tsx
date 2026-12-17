/**
 * Fund the AutonoMonke hot wallet (2026-12-17, after WickedMonke finished setup with an
 * empty wallet and Jupiter called it "not found"). One big "Send 0.5 SOL from my wallet"
 * button (the wallet app shows and signs it), 0.25 / 1 / any amount beside it, the plain
 * note about brand-new wallets, then copy-the-address as the second way.
 * Used by the walkthrough's Fund step and by AutonoMonkeFundModal.
 */
import React, { useCallback, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator, Platform, TextInput } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { toast } from 'sonner-native';
import { useTranslation } from 'react-i18next';
import { THEME, FONTS, MONKE_BLUE } from '@/lib/constants';
import { fundHotWallet } from '@/lib/solana';
import { refreshHotWalletSol } from '@/hooks/useHotWalletBalance';
import { parseFundAmount, MAX_FUND_SOL } from '@/lib/autonoFund';

const MAIN_AMOUNT = 0.5;
const SIDE_AMOUNTS = [0.25, 1];
export function AutonoMonkeFundPanel({ hotWallet, sol, onSent, onCopied }: {
  hotWallet: string;
  sol: number | null;
  onSent?: (amount: number) => void;
  onCopied?: () => void;
}) {
  const { t } = useTranslation();
  const [funding, setFunding] = useState<number | 'other' | null>(null);
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState('');
  const [copied, setCopied] = useState(false);
  const canSend = Platform.OS === 'android';

  const send = useCallback(async (amount: number, key: number | 'other') => {
    if (funding !== null) return;
    setFunding(key);
    try {
      await fundHotWallet(hotWallet, amount);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      toast.success(t('autonoWalk.fund.sent', { amount }));
      onSent?.(amount);
      [3000, 8000, 15000].forEach((ms) => setTimeout(() => void refreshHotWalletSol(hotWallet), ms));
    } catch (e) {
      const msg = (e as Error)?.message ?? '';
      if (!/cancel|declin|reject/i.test(msg)) toast.error(msg || t('autonoWalk.fund.sendFailed'));
    } finally {
      setFunding(null);
    }
  }, [hotWallet, funding, onSent, t]);

  const sendOther = useCallback(() => {
    const amount = parseFundAmount(otherText);
    if (amount === null) { toast.error(t('autonoWalk.fund.badAmount', { max: MAX_FUND_SOL })); return; }
    void send(amount, 'other');
  }, [otherText, send, t]);

  const copy = useCallback(async () => {
    await Clipboard.setStringAsync(hotWallet);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    toast.success(t('autonoWalk.fund.copied'));
    setCopied(true);
    onCopied?.();
  }, [hotWallet, onCopied, t]);

  const funded = (sol ?? 0) > 0;
  return (
    <View style={s.wrap}>
      <View style={[s.balance, funded && s.balanceOk]}>
        <View style={[s.balDot, { backgroundColor: funded ? THEME.success : THEME.warning }]} />
        <Text style={[s.balText, funded && { color: THEME.success }]}>
          {sol === null ? t('autonoWalk.fund.checking') : funded ? t('autonoWalk.fund.balance', { amount: sol.toFixed(3), base: 'SOL' }) : t('autonoWalk.fund.waiting')}
        </Text>
      </View>

      {canSend ? (
        <>
          <Pressable
            onPress={() => send(MAIN_AMOUNT, MAIN_AMOUNT)}
            disabled={funding !== null}
            style={({ pressed }) => [s.bigBtn, funding !== null && funding !== MAIN_AMOUNT && s.dim, pressed && { transform: [{ scale: 0.98 }] }]}
            accessibilityRole="button"
          >
            {funding === MAIN_AMOUNT
              ? <ActivityIndicator color={THEME.bg} />
              : <Text style={s.bigBtnText}>{t('autonoWalk.fund.sendMain', { amount: MAIN_AMOUNT })}</Text>}
          </Pressable>
          <View style={s.chipRow}>
            {SIDE_AMOUNTS.map((v) => (
              <Pressable key={v} onPress={() => send(v, v)} disabled={funding !== null} style={[s.chip, funding === v && s.chipOn]} accessibilityRole="button">
                {funding === v ? <ActivityIndicator size="small" color={THEME.bg} /> : <Text style={s.chipText}>{v} SOL</Text>}
              </Pressable>
            ))}
            <Pressable onPress={() => setOtherOpen((o) => !o)} disabled={funding !== null} style={[s.chip, otherOpen && s.chipSel]} accessibilityRole="button">
              <Text style={s.chipText}>{t('autonoWalk.fund.other')}</Text>
            </Pressable>
          </View>
          {otherOpen ? (
            <View style={s.otherRow}>
              <TextInput
                value={otherText}
                onChangeText={(v) => setOtherText(v.replace(/[^0-9.,]/g, '').slice(0, 8))}
                placeholder="0.75"
                placeholderTextColor={THEME.textFaint}
                keyboardType="decimal-pad"
                style={s.otherInput}
                autoFocus
                onSubmitEditing={sendOther}
              />
              <Text style={s.otherUnit}>SOL</Text>
              <Pressable onPress={sendOther} disabled={funding !== null} style={s.otherBtn} accessibilityRole="button">
                {funding === 'other' ? <ActivityIndicator size="small" color={THEME.bg} /> : <Text style={s.otherBtnText}>{t('autonoWalk.fund.sendOther')}</Text>}
              </Pressable>
            </View>
          ) : null}
          <Text style={s.fine}>{t('autonoWalk.fund.walletApp')}</Text>
        </>
      ) : null}

      <View style={s.note}>
        <Text style={s.noteText}>ℹ️ {t('autonoWalk.fund.newWalletNote')}</Text>
      </View>

      <Text style={s.orLabel}>{canSend ? t('autonoWalk.fund.orCopy') : t('autonoWalk.fund.hint')}</Text>
      <Pressable onPress={copy} style={({ pressed }) => [s.addrBox, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={t('autonoWalk.fund.copy')}>
        <Text style={s.addr} selectable numberOfLines={2}>{hotWallet}</Text>
        <View style={[s.copyBtn, copied && s.copyBtnDone]}>
          <Text style={[s.copyText, copied && { color: THEME.bg }]}>{copied ? t('autonoWalk.fund.copiedShort') : t('autonoWalk.fund.copy')}</Text>
        </View>
      </Pressable>
      <Text style={s.fine}>{t('autonoWalk.fund.recSol')}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 10 },
  balance: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: THEME.warning + '14', borderWidth: 1, borderColor: THEME.warning + '44' },
  balanceOk: { backgroundColor: THEME.success + '14', borderColor: THEME.success + '55' },
  balDot: { width: 8, height: 8, borderRadius: 4 },
  balText: { flex: 1, fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.warning },
  bigBtn: { backgroundColor: THEME.gold, borderRadius: 14, paddingVertical: 16, alignItems: 'center', justifyContent: 'center', minHeight: 54 },
  bigBtnText: { fontFamily: FONTS.display, fontSize: 16, color: THEME.bg, letterSpacing: 0.3 },
  dim: { opacity: 0.5 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, paddingVertical: 10, borderRadius: 999, borderWidth: 1, borderColor: THEME.gold + '88', alignItems: 'center', justifyContent: 'center', minHeight: 40 },
  chipOn: { backgroundColor: THEME.gold, borderColor: THEME.gold },
  chipSel: { backgroundColor: THEME.gold + '22', borderColor: THEME.gold },
  chipText: { fontFamily: FONTS.display, fontSize: 13, color: THEME.gold },
  otherRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  otherInput: { flex: 1, borderWidth: 1, borderColor: THEME.gold + '88', borderRadius: 10, paddingVertical: 9, paddingHorizontal: 12, color: THEME.text, fontFamily: FONTS.display, fontSize: 16 },
  otherUnit: { fontFamily: FONTS.mono, fontSize: 12, color: THEME.textMuted },
  otherBtn: { backgroundColor: THEME.gold, borderRadius: 10, paddingVertical: 11, paddingHorizontal: 16, minWidth: 70, alignItems: 'center' },
  otherBtnText: { fontFamily: FONTS.display, fontSize: 13, color: THEME.bg },
  note: { backgroundColor: MONKE_BLUE + '14', borderRadius: 10, padding: 11, borderWidth: 1, borderColor: MONKE_BLUE + '44' },
  noteText: { fontFamily: FONTS.body, fontSize: 12, color: THEME.text, lineHeight: 17 },
  orLabel: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.textMuted, marginTop: 2 },
  addrBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: THEME.surface, borderRadius: 12, borderWidth: 1, borderColor: THEME.border, padding: 10 },
  addr: { flex: 1, fontFamily: FONTS.mono, fontSize: 12, color: THEME.text, lineHeight: 17 },
  copyBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: MONKE_BLUE },
  copyBtnDone: { backgroundColor: THEME.success, borderColor: THEME.success },
  copyText: { fontFamily: FONTS.display, fontSize: 12, color: MONKE_BLUE },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, lineHeight: 16 },
});
