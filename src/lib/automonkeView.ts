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
