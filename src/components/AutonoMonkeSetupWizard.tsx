/**
 * AutonoMonke walkthrough (2026-12-08). Opened from the AutonoMonke switch in the bot DM
 * (every "AutonoMonke" button in MonkeTrades lands there) and from copy-trade.
 *
 *   1 warn    risk warning, two boxes to tick → Continue
 *   ·  wallet  `/autonomonke wallet {mainWallet}` — the bot makes the hot wallet now and
 *              sends it back in AUTOMONKE_STATUS.hotWallet (trading stays off, setupPending)
 *   2 fund    copy the hot wallet (must confirm), live balance, or send SOL from the
 *              user's own wallet (wallet app signs)
 *   3 size    SOL per trade
 *   4 brain   MonkeBrain recommended settings, or custom max hot-wallet balance
 *   5 review  → `/autonomonke setup <json>` turns trading on
 *   · done    what happens next
 *
 * Closing half-way leaves setupPending on the bot; the switch then reopens at Fund.
 * The bot re-clamps every value it receives.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator, Platform } from 'react-native';
import Animated, { FadeInRight, FadeOutLeft } from 'react-native-reanimated';
import Slider from '@react-native-community/slider';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { toast } from 'sonner-native';
import { useTranslation } from 'react-i18next';
import { GlassModal } from '@/components/GlassModal';
import { THEME, FONTS, MONKE_BLUE, BOT_INBOX_IDS } from '@/lib/constants';
import { useAppStore } from '@/store/appStore';
import { getXmtpClient } from '@/hooks/useXmtp';
import { sendDmMessage } from '@/lib/xmtp';
import { isInactiveMlsError, markBotDmBroken, postBotCommand, applyBotCommandResult } from '@/lib/botCommand';
import { fundHotWallet, getSkrBalance, getSolBalance } from '@/lib/solana';
import { recommendedMaxSol, setupPayload, MAX_OPEN_TRADES, DAILY_LOSS_CAP_SOL, PER_TRADE_PRESETS, type BaseCurrency } from '@/lib/automonkeSetup';

const BOT_INBOX_ID = BOT_INBOX_IDS[0];
const STORAGE_KEY = 'automonke_enrolled';
const WALLET_WAIT_MS = 35_000;
const BALANCE_POLL_MS = 6_000;
const FUND_CHIPS = [0.25, 0.5, 1];

type Step = 'warn' | 'wallet' | 'fund' | 'size' | 'brain' | 'review' | 'done';
const DOTS: Step[] = ['warn', 'fund', 'size', 'brain', 'review'];

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Opened from inside the bot DM: the done screen skips "Open bot DM". */
  inBotDm?: boolean;
}

async function sendToBot(command: string): Promise<void> {
  const client = getXmtpClient();
  if (!client) throw new Error('Chat isn’t connected yet. Try again in a moment.');
  const dm = await (client.conversations as any).findOrCreateDm(BOT_INBOX_ID);
  if (!dm) throw new Error('Could not open the bot DM.');
  await sendDmMessage(dm, command, useAppStore.getState().username);
}

export default function AutonoMonkeSetupWizard({ visible, onClose, inBotDm }: Props) {
  const { t } = useTranslation();
  const wallet = useAppStore(s => s.wallet);
  const status = useAppStore(s => s.automonkeStatus);
  const hotWallet = status?.hotWallet;

  const [step, setStep] = useState<Step>(() => {
    const st = useAppStore.getState().automonkeStatus;
    return st?.setupPending && st.hotWallet ? 'fund' : 'warn';
  });
  const [riskAck, setRiskAck] = useState(false);
  const [respAck, setRespAck] = useState(false);
  const [walletErr, setWalletErr] = useState<string | null>(null);
  const [copiedAck, setCopiedAck] = useState(false);
  const [base, setBase] = useState<BaseCurrency>('SOL');
  const [perTrade, setPerTrade] = useState(0.1);
  const [mode, setMode] = useState<'recommended' | 'custom'>('recommended');
  const [customMax, setCustomMax] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const maxSol = mode === 'recommended' ? recommendedMaxSol(perTrade) : Math.max(customMax, perTrade);

  // Each open starts fresh: back at Fund when the bot says setup is half done.
  useEffect(() => {
    if (!visible) return;
    const st = useAppStore.getState().automonkeStatus;
    setStep(st?.setupPending && st.hotWallet ? 'fund' : 'warn');
    setRiskAck(false); setRespAck(false); setCopiedAck(false); setWalletErr(null); setSubmitting(false);
  }, [visible]);

  // ── Hot wallet arrives from the bot ──
  useEffect(() => {
    if (step === 'wallet' && hotWallet) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStep('fund');
    }
  }, [step, hotWallet]);

  useEffect(() => {
    if (step !== 'wallet' || walletErr) return;
    const id = setTimeout(() => setWalletErr(t('autonoWalk.wallet.slow')), WALLET_WAIT_MS);
    return () => clearTimeout(id);
  }, [step, walletErr, t]);

  const createWallet = useCallback(async () => {
    if (hotWallet) { setStep('fund'); return; }
    if (!wallet?.address) { toast.error(t('autonoWalk.errors.noWallet')); return; }
    setWalletErr(null);
    setStep('wallet');
    try {
      await sendToBot(`/autonomonke wallet ${JSON.stringify({ mainWallet: wallet.address })}`);
    } catch (e) {
      setWalletErr((e as Error)?.message || t('autonoWalk.wallet.failed'));
    }
  }, [hotWallet, wallet, t]);

  // ── Live hot-wallet balance while it matters ──
  const [solBal, setSolBal] = useState<number | null>(null);
  const [skrBal, setSkrBal] = useState<number | null>(null);
  const pollOn = visible && !!hotWallet && (step === 'fund' || step === 'size' || step === 'review' || step === 'done');
  useEffect(() => {
    if (!pollOn || !hotWallet) return;
    let alive = true;
    const read = async () => {
      const [sol, skr] = await Promise.all([getSolBalance(hotWallet), base === 'SKR' ? getSkrBalance(hotWallet) : Promise.resolve(null)]);
      if (!alive) return;
      setSolBal((prev) => {
        if (sol !== null && prev !== null && sol > prev + 0.0005) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          toast.success(t('autonoWalk.fund.arrived', { amount: (sol - prev).toFixed(3) }));
        }
        return sol;
      });
      setSkrBal(skr);
    };
    read();
    const id = setInterval(read, BALANCE_POLL_MS);
    return () => { alive = false; clearInterval(id); };
  }, [pollOn, hotWallet, base, t]);
  const funded = (base === 'SOL' ? solBal ?? 0 : skrBal ?? 0) > 0;
  useEffect(() => { if (funded) setCopiedAck(true); }, [funded]);

  const copyAddress = useCallback(async () => {
    if (!hotWallet) return;
    await Clipboard.setStringAsync(hotWallet);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    toast.success(t('autonoWalk.fund.copied'));
    setCopiedAck(true);
  }, [hotWallet, t]);

  const [funding, setFunding] = useState<number | null>(null);
  const sendFromWallet = useCallback(async (sol: number) => {
    if (!hotWallet || funding !== null) return;
    setFunding(sol);
    try {
      await fundHotWallet(hotWallet, sol);
      toast.success(t('autonoWalk.fund.sent', { amount: sol }));
      setCopiedAck(true);
    } catch (e) {
      const msg = (e as Error)?.message ?? '';
      if (!/cancel|declin|reject/i.test(msg)) toast.error(msg || t('autonoWalk.fund.sendFailed'));
    } finally {
      setFunding(null);
    }
  }, [hotWallet, funding, t]);

  // ── Activate ──
  const activate = useCallback(async () => {
    if (!wallet?.address) { toast.error(t('autonoWalk.errors.noWallet')); return; }
    setSubmitting(true);
    const command = `/autonomonke setup ${JSON.stringify(setupPayload({ mainWallet: wallet.address, perTradeSOL: perTrade, maxSOL: maxSol, baseCurrency: base }))}`;
    try {
      try {
        const sentAt = Date.now();
        await sendToBot(command);
        // dm.send() into an MLS-inactive 1:1 can resolve without throwing (2026-09-13):
        // if the bot shows no sign of life, retry over signed HTTP.
        setTimeout(() => {
          void (async () => {
            const { getLastBotActivityTs } = await import('@/lib/botCommand');
            if (getLastBotActivityTs() >= sentAt) return;
            try { await markBotDmBroken(); applyBotCommandResult(await postBotCommand(command)); } catch (e) {
              if (__DEV__) console.warn('[AutonoMonke] setup fallback failed:', (e as Error).message);
            }
          })();
        }, 40_000);
      } catch (dmErr) {
        await markBotDmBroken();
        if (__DEV__ && !isInactiveMlsError(dmErr)) console.warn('[AutonoMonke] setup DM failed, trying HTTP:', (dmErr as Error).message);
        applyBotCommandResult(await postBotCommand(command));
      }
      await AsyncStorage.setItem(STORAGE_KEY, '1');
      const st = useAppStore.getState().automonkeStatus;
      useAppStore.getState().setAutomonkeStatus({
        enrolled: true, active: true, limitOrdersEnabled: st?.limitOrdersEnabled ?? false,
        ...(st?.hotWallet ? { hotWallet: st.hotWallet } : {}),
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setStep('done');
    } catch (err) {
      toast.error((err as Error)?.message ?? t('autonoWalk.errors.setup'));
    } finally {
      setSubmitting(false);
    }
  }, [wallet, perTrade, maxSol, base, t]);

  const close = useCallback(() => {
    onClose();
  }, [onClose]);

  const openDm = useCallback(() => {
    onClose();
    // Let the modal's own dismissal finish before navigating (Android Dialog teardown race, 2026-07-20).
    setTimeout(() => router.push(`/dm/${BOT_INBOX_ID}` as any), 350);
  }, [onClose]);

  const dotIdx = DOTS.indexOf(step === 'wallet' ? 'fund' : step === 'done' ? 'review' : step);
  const minToTrade = perTrade + 0.01;

  return (
    <GlassModal visible={visible} onClose={close} cardStyle={s.card} persistent={step === 'wallet' || submitting}>
      {step !== 'done' ? (
        <View style={s.progressWrap}>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${((dotIdx + 1) / DOTS.length) * 100}%` }]} />
          </View>
          <Text style={s.progressText}>{t('autonoWalk.stepOf', { n: dotIdx + 1, total: DOTS.length })}</Text>
        </View>
      ) : null}

      <ScrollView style={s.body} contentContainerStyle={s.bodyContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Animated.View key={step} entering={FadeInRight.duration(220)} exiting={FadeOutLeft.duration(120)} style={s.step}>
          {step === 'warn' && (
            <>
              <Text style={s.kicker}>🤖 AutonoMonke</Text>
              <Text style={s.title}>{t('autonoWalk.warn.title')}</Text>
              <View style={s.riskBadge}><Text style={s.riskText}>{t('autonoWalk.warn.badge')}</Text></View>
              <Text style={s.text}>{t('autonoWalk.warn.body')}</Text>
              <Bullet icon="🔥" text={t('autonoWalk.warn.b1')} />
              <Bullet icon="🧠" text={t('autonoWalk.warn.b2')} />
              <Bullet icon="💸" text={t('autonoWalk.warn.b3')} />
              <Bullet icon="⏸" text={t('autonoWalk.warn.b4')} />
              <Check checked={riskAck} onToggle={() => setRiskAck(v => !v)} label={t('autonoWalk.warn.ack1')} />
              <Check checked={respAck} onToggle={() => setRespAck(v => !v)} label={t('autonoWalk.warn.ack2')} />
            </>
          )}

          {step === 'wallet' && (
            <View style={s.center}>
              {walletErr ? (
                <>
                  <Text style={s.bigEmoji}>🙈</Text>
                  <Text style={s.title}>{t('autonoWalk.wallet.errTitle')}</Text>
                  <Text style={[s.text, s.textCenter]}>{walletErr}</Text>
                </>
              ) : (
                <>
                  <ActivityIndicator size="large" color={MONKE_BLUE} />
                  <Text style={s.title}>{t('autonoWalk.wallet.title')}</Text>
                  <Text style={[s.text, s.textCenter]}>{t('autonoWalk.wallet.body')}</Text>
                </>
              )}
            </View>
          )}

          {step === 'fund' && hotWallet && (
            <>
              <Text style={s.title}>{t('autonoWalk.fund.title')}</Text>
              <Text style={s.hint}>{t('autonoWalk.fund.hint')}</Text>
              <Seg
                value={base}
                onChange={setBase}
                items={[
                  { key: 'SOL', label: 'SOL' },
                  { key: 'SKR', label: t('autonoWalk.fund.skrSave') },
                ]}
              />
              <Pressable onPress={copyAddress} style={({ pressed }) => [s.addrBox, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={t('autonoWalk.fund.copy')}>
                <Text style={s.addrLabel}>{t('autonoWalk.fund.addrLabel')}</Text>
                <Text style={s.addr} selectable>{hotWallet}</Text>
                <View style={[s.copyBtn, copiedAck && s.copyBtnDone]}>
                  <Text style={[s.copyText, copiedAck && { color: THEME.bg }]}>{copiedAck ? t('autonoWalk.fund.copiedShort') : t('autonoWalk.fund.copy')}</Text>
                </View>
              </Pressable>
              <BalanceLine sol={solBal} skr={skrBal} base={base} />
              <Text style={s.tip}>
                {base === 'SOL' ? t('autonoWalk.fund.recSol') : t('autonoWalk.fund.recSkr')}
              </Text>
              {Platform.OS === 'android' ? (
                <View style={s.chipRow}>
                  <Text style={s.chipLabel}>{t('autonoWalk.fund.sendFrom')}</Text>
                  {FUND_CHIPS.map(v => (
                    <Pressable key={v} onPress={() => sendFromWallet(v)} disabled={funding !== null} style={[s.chip, funding === v && s.chipOn]}>
                      {funding === v ? <ActivityIndicator size="small" color={THEME.bg} /> : <Text style={s.chipText}>{v} SOL</Text>}
                    </Pressable>
                  ))}
                </View>
              ) : null}
              <Check checked={copiedAck} onToggle={() => setCopiedAck(v => !v)} label={t('autonoWalk.fund.ack')} />
              <Text style={s.fine}>{t('autonoWalk.fund.tracked')}</Text>
            </>
          )}

          {step === 'size' && (
            <>
              <Text style={s.title}>{t('autonoWalk.size.title')}</Text>
              <Text style={s.hint}>{t('autonoWalk.size.hint', { base })}</Text>
              <View style={s.hero}>
                <Text style={s.heroValue}>{perTrade.toFixed(2)}</Text>
                <Text style={s.heroUnit}>{t('autonoWalk.size.unit', { base })}</Text>
              </View>
              <View style={s.chipRow}>
                {PER_TRADE_PRESETS.map(v => (
                  <Pressable key={v} onPress={() => { setPerTrade(v); Haptics.selectionAsync().catch(() => {}); }} style={[s.chip, perTrade === v && s.chipOn]}>
                    <Text style={[s.chipText, perTrade === v && { color: THEME.bg }]}>{v}{v === 0.1 ? ' ★' : ''}</Text>
                  </Pressable>
                ))}
              </View>
              <Slider
                style={s.slider}
                minimumValue={0.05}
                maximumValue={1}
                step={0.05}
                value={perTrade}
                onValueChange={(v) => setPerTrade(Math.round(v * 100) / 100)}
                minimumTrackTintColor={THEME.gold}
                maximumTrackTintColor={THEME.border}
                thumbTintColor={THEME.gold}
              />
              <InfoRow label={t('autonoWalk.size.inPlay', { n: MAX_OPEN_TRADES })} value={`${(perTrade * MAX_OPEN_TRADES).toFixed(2)} ${base}`} />
              <InfoRow label={t('autonoWalk.size.lossCap')} value={`${DAILY_LOSS_CAP_SOL} SOL`} />
              {solBal !== null && base === 'SOL' && solBal < minToTrade ? (
                <Text style={s.warn}>{t('autonoWalk.size.lowBal', { need: minToTrade.toFixed(2), have: solBal.toFixed(3) })}</Text>
              ) : null}
              <Text style={s.fine}>{t('autonoWalk.size.star')}</Text>
            </>
          )}

          {step === 'brain' && (
            <>
              <Text style={s.title}>{t('autonoWalk.brain.title')}</Text>
              <Text style={s.hint}>{t('autonoWalk.brain.hint')}</Text>
              <Pressable onPress={() => setMode('recommended')} style={[s.option, mode === 'recommended' && s.optionOn]}>
                <View style={s.optionHead}>
                  <Text style={[s.optionTitle, mode === 'recommended' && { color: THEME.gold }]}>🧠 {t('autonoWalk.brain.recTitle')}</Text>
                  <View style={s.recBadge}><Text style={s.recBadgeText}>{t('autonoWalk.brain.recBadge')}</Text></View>
                  <Radio on={mode === 'recommended'} />
                </View>
                <Bullet icon="🎯" text={t('autonoWalk.brain.r1')} />
                <Bullet icon="🛑" text={t('autonoWalk.brain.r2')} />
                <Bullet icon="3️⃣" text={t('autonoWalk.brain.r3', { n: MAX_OPEN_TRADES })} />
                <Bullet icon="🏦" text={t('autonoWalk.brain.r4', { max: recommendedMaxSol(perTrade) })} />
                <Bullet icon="🧯" text={t('autonoWalk.brain.r5', { cap: DAILY_LOSS_CAP_SOL })} />
                <Bullet icon="🚫" text={t('autonoWalk.brain.r6')} />
              </Pressable>
              <Pressable onPress={() => setMode('custom')} style={[s.option, mode === 'custom' && s.optionOn]}>
                <View style={s.optionHead}>
                  <Text style={[s.optionTitle, mode === 'custom' && { color: THEME.gold }]}>⚙︎ {t('autonoWalk.brain.customTitle')}</Text>
                  <Radio on={mode === 'custom'} />
                </View>
                {mode === 'custom' ? (
                  <>
                    <InfoRow label={t('autonoWalk.brain.maxLabel')} value={`${Math.max(customMax, perTrade).toFixed(1)} ${base}`} />
                    <Slider
                      style={s.slider}
                      minimumValue={0.5}
                      maximumValue={10}
                      step={0.5}
                      value={customMax}
                      onValueChange={(v) => setCustomMax(Math.round(v * 2) / 2)}
                      minimumTrackTintColor={THEME.gold}
                      maximumTrackTintColor={THEME.border}
                      thumbTintColor={THEME.gold}
                    />
                    <Text style={s.fine}>{t('autonoWalk.brain.maxHelp')}</Text>
                  </>
                ) : (
                  <Text style={s.fine}>{t('autonoWalk.brain.customSub')}</Text>
                )}
              </Pressable>
            </>
          )}

          {step === 'review' && (
            <>
              <Text style={s.title}>{t('autonoWalk.review.title')}</Text>
              <ReviewRow label={t('autonoWalk.review.hot')} value={hotWallet ? `${hotWallet.slice(0, 6)}…${hotWallet.slice(-4)}` : '—'} action={hotWallet ? t('autonoWalk.fund.copy') : undefined} onAction={copyAddress} />
              <ReviewRow label={t('autonoWalk.review.base')} value={base === 'SKR' ? `SKR · ${t('autonoWalk.review.skrFee')}` : 'SOL'} action={t('autonoWalk.edit')} onAction={() => setStep('fund')} />
              <ReviewRow label={t('autonoWalk.review.perTrade')} value={`${perTrade.toFixed(2)} ${base}`} action={t('autonoWalk.edit')} onAction={() => setStep('size')} />
              <ReviewRow label={t('autonoWalk.review.mode')} value={mode === 'recommended' ? t('autonoWalk.brain.recTitle') : t('autonoWalk.brain.customTitle')} action={t('autonoWalk.edit')} onAction={() => setStep('brain')} />
              <ReviewRow label={t('autonoWalk.review.max')} value={`${maxSol.toFixed(1)} ${base}`} />
              <ReviewRow label={t('autonoWalk.review.balance')} value={solBal === null ? '…' : `${solBal.toFixed(3)} SOL${base === 'SKR' && skrBal !== null ? ` · ${skrBal.toFixed(1)} SKR` : ''}`} />
              <View style={s.notice}>
                <Text style={s.noticeText}>{t('autonoWalk.review.notice', { min: minToTrade.toFixed(2), base })}</Text>
              </View>
            </>
          )}

          {step === 'done' && (
            <View style={s.center}>
              <Text style={s.bigEmoji}>🍌</Text>
              <Text style={s.title}>{t('autonoWalk.done.title')}</Text>
              <Text style={[s.text, s.textCenter]}>
                {(base === 'SOL' ? solBal ?? 0 : skrBal ?? 0) >= minToTrade ? t('autonoWalk.done.ready') : t('autonoWalk.done.waiting', { min: minToTrade.toFixed(2), base })}
              </Text>
              <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 6 }}>
                <Bullet icon="📩" text={t('autonoWalk.done.n1')} />
                <Bullet icon="👜" text={t('autonoWalk.done.n2')} />
                <Bullet icon="⏸" text={t('autonoWalk.done.n3')} />
                <Bullet icon="💸" text={t('autonoWalk.done.n4')} />
              </View>
            </View>
          )}
        </Animated.View>
      </ScrollView>

      <View style={s.actions}>
        {step === 'warn' && (
          <>
            <Btn kind="ghost" label={t('autonoWalk.cancel')} onPress={close} />
            <Btn kind="primary" label={t('autonoWalk.continue')} disabled={!riskAck || !respAck} onPress={createWallet} />
          </>
        )}
        {step === 'wallet' && (
          walletErr ? (
            <>
              <Btn kind="ghost" label={t('autonoWalk.openDm')} onPress={openDm} />
              <Btn kind="primary" label={t('autonoWalk.retry')} onPress={createWallet} />
            </>
          ) : (
            <Btn kind="ghost" label={t('autonoWalk.cancel')} onPress={close} />
          )
        )}
        {step === 'fund' && (
          <>
            <Btn kind="ghost" label={t('autonoWalk.later')} onPress={close} />
            <Btn kind="primary" label={t('autonoWalk.next')} disabled={!copiedAck} onPress={() => setStep('size')} />
          </>
        )}
        {step === 'size' && (
          <>
            <Btn kind="ghost" label={t('autonoWalk.back')} onPress={() => setStep('fund')} />
            <Btn kind="primary" label={t('autonoWalk.next')} onPress={() => setStep('brain')} />
          </>
        )}
        {step === 'brain' && (
          <>
            <Btn kind="ghost" label={t('autonoWalk.back')} onPress={() => setStep('size')} />
            <Btn kind="primary" label={t('autonoWalk.next')} onPress={() => setStep('review')} />
          </>
        )}
        {step === 'review' && (
          <>
            <Btn kind="ghost" label={t('autonoWalk.back')} disabled={submitting} onPress={() => setStep('brain')} />
            <Btn kind="primary" label={submitting ? t('autonoWalk.activating') : t('autonoWalk.activate')} disabled={submitting} onPress={activate} />
          </>
        )}
        {step === 'done' && (
          <>
            {!inBotDm ? <Btn kind="ghost" label={t('autonoWalk.openDm')} onPress={openDm} /> : null}
            <Btn kind="primary" label={t('autonoWalk.doneBtn')} onPress={close} />
          </>
        )}
      </View>
    </GlassModal>
  );
}

// ── Small parts ─────────────────────────────────────────────────────────────

function Btn({ kind, label, onPress, disabled }: { kind: 'primary' | 'ghost'; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [s.btn, kind === 'primary' ? s.btnPrimary : s.btnGhost, disabled && s.btnDisabled, pressed && !disabled && { transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
    >
      <Text style={kind === 'primary' ? s.btnPrimaryText : s.btnGhostText}>{label}</Text>
    </Pressable>
  );
}

function Check({ checked, onToggle, label }: { checked: boolean; onToggle: () => void; label: string }) {
  return (
    <Pressable style={s.checkRow} onPress={() => { Haptics.selectionAsync().catch(() => {}); onToggle(); }} accessibilityRole="checkbox" accessibilityState={{ checked }}>
      <View style={[s.checkBox, checked && s.checkBoxOn]}>{checked ? <Text style={s.checkMark}>✓</Text> : null}</View>
      <Text style={s.checkLabel}>{label}</Text>
    </Pressable>
  );
}

function Bullet({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={s.bullet}>
      <Text style={s.bulletIcon}>{icon}</Text>
      <Text style={s.bulletText}>{text}</Text>
    </View>
  );
}

function Radio({ on }: { on: boolean }) {
  return <View style={[s.radio, on && s.radioOn]}>{on ? <View style={s.radioDot} /> : null}</View>;
}

function Seg<K extends string>({ value, onChange, items }: { value: K; onChange: (k: K) => void; items: { key: K; label: string }[] }) {
  return (
    <View style={s.seg}>
      {items.map(it => (
        <Pressable key={it.key} onPress={() => onChange(it.key)} style={[s.segItem, value === it.key && s.segItemOn]}>
          <Text style={[s.segText, value === it.key && s.segTextOn]}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.infoRow}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value}</Text>
    </View>
  );
}

function ReviewRow({ label, value, action, onAction }: { label: string; value: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.reviewRow}>
      <Text style={s.reviewLabel}>{label}</Text>
      <View style={s.reviewRight}>
        <Text style={s.reviewValue} numberOfLines={1}>{value}</Text>
        {action && onAction ? (
          <Pressable onPress={onAction} hitSlop={10}><Text style={s.reviewAction}>{action}</Text></Pressable>
        ) : null}
      </View>
    </View>
  );
}

function BalanceLine({ sol, skr, base }: { sol: number | null; skr: number | null; base: BaseCurrency }) {
  const { t } = useTranslation();
  const amt = base === 'SOL' ? sol : skr;
  const ok = (amt ?? 0) > 0;
  return (
    <View style={[s.balance, ok && s.balanceOk]}>
      <View style={[s.balDot, { backgroundColor: ok ? THEME.success : THEME.warning }]} />
      <Text style={[s.balText, ok && { color: THEME.success }]}>
        {amt === null
          ? t('autonoWalk.fund.checking')
          : ok
            ? t('autonoWalk.fund.balance', { amount: base === 'SOL' ? amt.toFixed(3) : amt.toFixed(1), base })
            : t('autonoWalk.fund.waiting')}
        {base === 'SKR' && sol !== null ? `  ·  ${sol.toFixed(3)} SOL` : ''}
      </Text>
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  card: { paddingTop: 16, paddingBottom: 14, gap: 10 },

  progressWrap: { paddingHorizontal: 22, gap: 6 },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: THEME.border, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: THEME.gold },
  progressText: { fontFamily: FONTS.mono, fontSize: 10, color: THEME.textMuted, letterSpacing: 1 },

  body: { maxHeight: 500 },
  bodyContent: { paddingHorizontal: 22, paddingVertical: 8 },
  step: { gap: 12 },
  center: { alignItems: 'center', gap: 12, paddingVertical: 18 },

  kicker: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.gold, letterSpacing: 1.4, textTransform: 'uppercase' },
  title: { fontFamily: FONTS.display, fontSize: 22, color: THEME.text, letterSpacing: 0.3 },
  hint: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted, lineHeight: 19 },
  text: { fontFamily: FONTS.body, fontSize: 13, color: THEME.text, lineHeight: 20 },
  textCenter: { textAlign: 'center' },
  tip: { fontFamily: FONTS.body, fontSize: 12, color: THEME.text, lineHeight: 18 },
  fine: { fontFamily: FONTS.body, fontSize: 11, color: THEME.textMuted, lineHeight: 16 },
  warn: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.warning, lineHeight: 17 },
  bigEmoji: { fontSize: 52 },

  riskBadge: { alignSelf: 'flex-start', paddingVertical: 4, paddingHorizontal: 10, backgroundColor: THEME.error + '22', borderWidth: 1, borderColor: THEME.error + '66', borderRadius: 999 },
  riskText: { fontFamily: FONTS.display, fontSize: 10, color: THEME.error, letterSpacing: 1.4 },

  bullet: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  bulletIcon: { fontSize: 14, width: 22, textAlign: 'center', lineHeight: 19 },
  bulletText: { flex: 1, fontFamily: FONTS.body, fontSize: 13, color: THEME.text, lineHeight: 19 },

  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 },
  checkBox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: THEME.textFaint, alignItems: 'center', justifyContent: 'center' },
  checkBoxOn: { backgroundColor: THEME.gold, borderColor: THEME.gold },
  checkMark: { fontFamily: FONTS.display, fontSize: 14, color: THEME.bg, lineHeight: 20 },
  checkLabel: { flex: 1, fontFamily: FONTS.body, fontSize: 13, color: THEME.text, lineHeight: 19 },

  seg: { flexDirection: 'row', backgroundColor: THEME.surface, borderRadius: 12, padding: 3, borderWidth: 1, borderColor: THEME.border },
  segItem: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: 'center' },
  segItemOn: { backgroundColor: THEME.gold },
  segText: { fontFamily: FONTS.bodyMed, fontSize: 13, color: THEME.textMuted },
  segTextOn: { color: THEME.bg, fontFamily: FONTS.display },

  addrBox: { backgroundColor: THEME.surface, borderRadius: 14, borderWidth: 1.5, borderColor: MONKE_BLUE + '66', padding: 14, gap: 8 },
  addrLabel: { fontFamily: FONTS.mono, fontSize: 9, color: MONKE_BLUE, letterSpacing: 1.4 },
  addr: { fontFamily: FONTS.mono, fontSize: 14, color: THEME.text, lineHeight: 21 },
  copyBtn: { alignSelf: 'flex-start', paddingVertical: 7, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: MONKE_BLUE },
  copyBtnDone: { backgroundColor: THEME.success, borderColor: THEME.success },
  copyText: { fontFamily: FONTS.display, fontSize: 12, color: MONKE_BLUE, letterSpacing: 0.4 },

  balance: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 10, backgroundColor: THEME.warning + '14', borderWidth: 1, borderColor: THEME.warning + '44' },
  balanceOk: { backgroundColor: THEME.success + '14', borderColor: THEME.success + '55' },
  balDot: { width: 8, height: 8, borderRadius: 4 },
  balText: { flex: 1, fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.warning },

  chipRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  chipLabel: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.textMuted },
  chip: { minWidth: 64, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: THEME.gold + '88', alignItems: 'center' },
  chipOn: { backgroundColor: THEME.gold, borderColor: THEME.gold },
  chipText: { fontFamily: FONTS.display, fontSize: 12, color: THEME.gold },

  hero: { alignItems: 'center', paddingVertical: 4 },
  heroValue: { fontFamily: FONTS.display, fontSize: 48, color: THEME.gold, letterSpacing: -1, lineHeight: 52 },
  heroUnit: { fontFamily: FONTS.mono, fontSize: 11, color: THEME.textMuted, letterSpacing: 1.4, marginTop: 4 },
  slider: { width: '100%', height: 40 },

  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  infoLabel: { flex: 1, fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted },
  infoValue: { fontFamily: FONTS.display, fontSize: 13, color: THEME.text },

  option: { backgroundColor: THEME.surface, borderRadius: 14, borderWidth: 1.5, borderColor: THEME.border, padding: 14, gap: 9 },
  optionOn: { borderColor: THEME.gold, backgroundColor: THEME.gold + '0F' },
  optionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  optionTitle: { flex: 1, fontFamily: FONTS.display, fontSize: 15, color: THEME.text },
  recBadge: { paddingVertical: 3, paddingHorizontal: 8, backgroundColor: THEME.gold, borderRadius: 999 },
  recBadgeText: { fontFamily: FONTS.display, fontSize: 9, color: THEME.bg, letterSpacing: 1.2 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: THEME.textFaint, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: THEME.gold },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: THEME.gold },

  reviewRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: THEME.border, gap: 10 },
  reviewLabel: { fontFamily: FONTS.body, fontSize: 13, color: THEME.textMuted },
  reviewRight: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  reviewValue: { fontFamily: FONTS.display, fontSize: 14, color: THEME.text, flexShrink: 1 },
  reviewAction: { fontFamily: FONTS.bodyMed, fontSize: 12, color: THEME.gold },

  notice: { backgroundColor: THEME.surface, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: THEME.border },
  noticeText: { fontFamily: FONTS.body, fontSize: 12, color: THEME.textMuted, lineHeight: 17 },

  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 22, paddingTop: 4 },
  btn: { flex: 1, paddingVertical: 13, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnGhost: { borderWidth: 1, borderColor: THEME.border },
  btnGhostText: { fontFamily: FONTS.bodyMed, fontSize: 13, color: THEME.textMuted },
  btnPrimary: { backgroundColor: THEME.gold },
  btnPrimaryText: { fontFamily: FONTS.display, fontSize: 14, color: THEME.bg },
  btnDisabled: { opacity: 0.4 },
});
