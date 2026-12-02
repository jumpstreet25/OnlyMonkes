/**
 * Dashboard buttons → the same DM commands a user would type to the bot. Anything that trades
 * still needs the user's YES in the bot DM (the bot's live-quote confirm), so the screen opens
 * that DM right after sending.
 */
import { BOT_INBOX_IDS } from "@/lib/constants";

/** Pure: the exact command text each button sends. Mints, not tickers: no ticker squatting. */
export const botCommand = {
  buy: (mint: string, sol: number) => `/buy ${mint} ${+sol.toFixed(3)}`,
  sell: (mint: string, pct: 25 | 50 | 100) => `/sell ${mint} ${pct}`,
  targets: (mint: string) => `/targets ${mint}`,
  portfolio: () => "/portfolio",
};

export const botDmRoute = () => `/dm/${BOT_INBOX_IDS[0]}`;

/** Send one command to the bot DM. Throws a readable error when chat isn't connected. */
export async function sendBotCommand(text: string): Promise<void> {
  const { getXmtpClient } = await import("@/hooks/useXmtp");
  const { openOrCreateDm } = await import("@/lib/xmtp");
  const client = getXmtpClient();
  if (!client) throw new Error("Chat isn't connected yet. Try again in a moment.");
  const dm = await openOrCreateDm(client, BOT_INBOX_IDS[0]);
  await dm.send(text);
}
