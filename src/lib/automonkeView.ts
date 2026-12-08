import type { ParsedAutomonkeStatus } from '@/lib/xmtp';

export type AutomonkeView = 'off' | 'pending' | 'paused' | 'on';

/** What every AutonoMonke button shows. The bot's status wins; the local flag only fills in before it arrives. */
export function automonkeView(st: ParsedAutomonkeStatus | null | undefined, localEnrolled: boolean): AutomonkeView {
  if (!st) return localEnrolled ? 'on' : 'off';
  if (st.setupPending) return 'pending';
  if (!st.enrolled) return 'off';
  return st.active ? 'on' : 'paused';
}

/** Where every MonkeTrades "AutonoMonke" button goes: the bot DM, switch highlighted. */
export const automonkeDmRoute = (botInboxId: string) => `/dm/${botInboxId}?autonomonke=1`;

/**
 * 3.1: the trading bot isn't on this build's chat network until switch day (the bot DM here is the
 * chat-only bridge bot), so every AutonoMonke / bot-trade entry point stays hidden. Flip to true on
 * switch day — MonkeTrades screen and the bot-DM switch both follow it.
 */
export const BOT_DM_OK = false;
