/**
 * poll.ts — client helpers for the community poll pop-up flow.
 *
 * Mirrors bananaBet.ts's shape. Voting reuses the bot's `/vote <pollId>
 * <optionId>` DM path — a tap here just sends the equivalent command
 * automatically. No banana balance involved (preference vote, not a wager),
 * and votes are one-shot/locked bot-side (see communityPoll.ts castVote) —
 * this client doesn't attempt to re-send after a successful vote.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

export interface PollOption {
  id: string;
  label: string;
}

export interface PollOpenData {
  id: string;
  question: string;
  options: PollOption[];
  resolvesAt: number;
}

export interface PollResultOption extends PollOption {
  votes: number;
}

export interface PollResultData {
  pollId: string;
  question: string;
  winningOption: PollResultOption;
  tally: PollResultOption[];
}

export function parsePollOpen(content: string): PollOpenData | null {
  if (!content.startsWith("POLL_OPEN:")) return null;
  try {
    const data = JSON.parse(content.slice("POLL_OPEN:".length));
    if (!data.id || !data.question || !Array.isArray(data.options) || !data.resolvesAt) return null;
    return data as PollOpenData;
  } catch {
    return null;
  }
}

export function parsePollResult(content: string): PollResultData | null {
  if (!content.startsWith("POLL_RESULT:")) return null;
  try {
    const data = JSON.parse(content.slice("POLL_RESULT:".length));
    if (!data.pollId || !data.question || !data.winningOption || !Array.isArray(data.tally)) return null;
    return data as PollResultData;
  } catch {
    return null;
  }
}

// 2026-11-21: castVote used to open the bot DM and send inside the tap, so a slow
// XMTP send (the same morning Main Chat sends hung) left the pop-up spinning for
// minutes and the voter tapped again. Now a tap only saves the vote on the phone;
// it goes out in the background and is resent after a reconnect or a restart
// until XMTP confirms it. A repeat is harmless: the bot rejects a second vote.
const VOTE_CONNECT_WAIT_MS = 15_000;
const PENDING_VOTES_KEY = "poll_pending_votes_v1";
const PENDING_MAX_AGE_MS = 48 * 3600_000;
const VOTE_SEND_TIMEOUT_MS = 30_000;
const VOTE_RETRY_MS = [15_000, 60_000, 180_000];

type PendingVote = { pollId: string; optionId: string; at: number; tries: number };

/** What sending needs; loaded lazily (import cycles), passed in by tests. */
export type VoteDeps = {
  getClient: () => unknown;
  openDm: (client: any, peerInboxId: string) => Promise<{ send: (text: string) => Promise<unknown> }>;
  botInboxId: string;
  forgetOpenPoll: (pollId: string) => void;
  report: (message: string, level: "info" | "warning", extra: Record<string, unknown>) => void;
};

async function loadDeps(): Promise<VoteDeps> {
  const [{ getXmtpClient }, { openOrCreateDm }, { BOT_INBOX_IDS }, { useAppStore }, Sentry] = await Promise.all([
    import("@/hooks/useXmtp"), import("@/lib/xmtp"), import("@/lib/constants"), import("@/store/appStore"), import("@sentry/react-native"),
  ]);
  return {
    getClient: getXmtpClient,
    openDm: openOrCreateDm,
    botInboxId: BOT_INBOX_IDS[0],
    forgetOpenPoll: (id) => useAppStore.getState().forgetOpenPoll(id),
    report: (message, level, extra) => { Sentry.captureMessage(message, { level, extra }); },
  };
}

async function loadPending(): Promise<PendingVote[]> {
  try {
    const raw = await AsyncStorage.getItem(PENDING_VOTES_KEY);
    const list = raw ? (JSON.parse(raw) as PendingVote[]) : [];
    return Array.isArray(list) ? list.filter((v) => v && Date.now() - v.at < PENDING_MAX_AGE_MS) : [];
  } catch { return []; }
}

async function savePending(list: PendingVote[]): Promise<void> {
  try { await AsyncStorage.setItem(PENDING_VOTES_KEY, JSON.stringify(list.slice(-10))); } catch { /* best effort */ }
}

/** Saves the vote and returns at once; sending runs in the background (sendPendingVotes). */
export async function castVote(pollId: string, optionId: string, deps?: VoteDeps): Promise<void> {
  const pending = (await loadPending()).filter((v) => v.pollId !== pollId);
  pending.push({ pollId, optionId, at: Date.now(), tries: 0 });
  await savePending(pending);
  await recordMyVote(pollId, optionId);
  const d = deps ?? await loadDeps();
  d.forgetOpenPoll(pollId);
  sendPendingVotes(d).catch(() => {});
}

let _sending: Promise<void> | null = null;
let _retryTimer: ReturnType<typeof setTimeout> | null = null;

/** Send every saved vote XMTP hasn't confirmed yet. Safe to call any time (one run at a time). */
export function sendPendingVotes(deps?: VoteDeps): Promise<void> {
  _sending ??= runPendingVotes(deps).finally(() => { _sending = null; });
  return _sending;
}

async function runPendingVotes(deps?: VoteDeps): Promise<void> {
  const pending = await loadPending();
  if (pending.length === 0) return;
  const d = deps ?? await loadDeps();

  const started = Date.now();
  // A vote tapped from a push or right after opening the app can land before the chat
  // client is up (Sentry "Not connected", 2026-11-13): wait for it.
  let client = d.getClient();
  for (let waited = 0; !client && waited < VOTE_CONNECT_WAIT_MS; waited += 300) {
    await new Promise((r) => setTimeout(r, 300));
    client = d.getClient();
  }
  const waitMs = Date.now() - started;
  const sent = new Set<string>();
  let failed = false;
  for (const vote of pending) {
    if (!client) { failed = true; break; }
    vote.tries++;
    const t0 = Date.now();
    let dmMs = 0;
    try {
      await Promise.race([
        (async () => {
          const dm = await d.openDm(client, d.botInboxId);
          dmMs = Date.now() - t0;
          await dm.send(`/vote ${vote.pollId} ${vote.optionId}`);
        })(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("vote send timeout")), VOTE_SEND_TIMEOUT_MS)),
      ]);
      sent.add(vote.pollId);
      const totalMs = Date.now() - started;
      if (totalMs > 10_000 || vote.tries > 1) {
        d.report("Poll vote slow", "info", { waitMs, dmMs, sendMs: Date.now() - t0 - dmMs, totalMs, tries: vote.tries });
      }
    } catch (err) {
      failed = true;
      d.report("Poll vote send failed", "warning", { error: String((err as Error)?.message ?? err).slice(0, 800), waitMs, dmMs, afterMs: Date.now() - t0, tries: vote.tries });
      // A send that timed out may still land; the bot rejects the resend, so retrying is safe.
    }
  }
  const latest = await loadPending();
  const byId = new Map(pending.map((v) => [v.pollId, v]));
  const left = latest.filter((v) => !sent.has(v.pollId)).map((v) => byId.get(v.pollId) ?? v);
  await savePending(left);
  if (failed && left.length > 0) {
    const delay = VOTE_RETRY_MS[Math.min(left[0].tries - 1, VOTE_RETRY_MS.length - 1)] ?? VOTE_RETRY_MS[0];
    if (_retryTimer) clearTimeout(_retryTimer);
    _retryTimer = setTimeout(() => { _retryTimer = null; sendPendingVotes(d).catch(() => {}); }, Math.max(delay, 5_000));
    (_retryTimer as { unref?: () => void }).unref?.();
  }
}

// ─── My-vote tracking — same reasoning as bananaBet.ts's my-bet tracking:
// the group POLL_RESULT: broadcast is aggregate/anonymous, so "did I vote,
// and for what" has to be derived client-side from a local record. ────────
const MY_VOTES_KEY = "poll_my_votes_v1";
const MAX_MY_VOTES = 50;
let _myVotesCache: Record<string, string> | null = null;

async function loadMyVotes(): Promise<Record<string, string>> {
  if (_myVotesCache) return _myVotesCache;
  try {
    const raw = await AsyncStorage.getItem(MY_VOTES_KEY);
    _myVotesCache = raw ? JSON.parse(raw) : {};
  } catch {
    _myVotesCache = {};
  }
  return _myVotesCache!;
}

async function recordMyVote(pollId: string, optionId: string): Promise<void> {
  const votes = await loadMyVotes();
  votes[pollId] = optionId;
  const entries = Object.entries(votes);
  const trimmed = entries.length > MAX_MY_VOTES ? Object.fromEntries(entries.slice(-MAX_MY_VOTES)) : votes;
  _myVotesCache = trimmed;
  try {
    await AsyncStorage.setItem(MY_VOTES_KEY, JSON.stringify(trimmed));
  } catch { /* non-critical */ }
}

/** Returns this device's own vote (optionId) on pollId, if any — null if never voted. */
export async function getMyVote(pollId: string): Promise<string | null> {
  const votes = await loadMyVotes();
  return votes[pollId] ?? null;
}

// ─── Seen-poll tracking — pop-up shows once per poll, ever — same pattern
// as bananaBet.ts's markBetSeenIfFirstTime (guards against XMTP stream-
// reconnect replaying a recent POLL_OPEN:/POLL_RESULT:). ──────────────────
const SEEN_KEY = "poll_seen_ids_v1";
const MAX_SEEN = 100;
let _seenCache: Set<string> | null = null;

async function loadSeen(): Promise<Set<string>> {
  if (_seenCache) return _seenCache;
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY);
    _seenCache = new Set(raw ? JSON.parse(raw) : []);
  } catch {
    _seenCache = new Set();
  }
  return _seenCache;
}

async function saveSeen(seen: Set<string>): Promise<void> {
  try {
    const trimmed = Array.from(seen).slice(-MAX_SEEN);
    await AsyncStorage.setItem(SEEN_KEY, JSON.stringify(trimmed));
  } catch { /* non-critical */ }
}

/** Returns true and marks the id as seen if this is the FIRST time — false if already seen. Use a distinct key per open/result event (e.g. `${pollId}-open` / `${pollId}-result`) so both can fire independently. */
export async function markPollSeenIfFirstTime(key: string): Promise<boolean> {
  const seen = await loadSeen();
  if (seen.has(key)) return false;
  seen.add(key);
  await saveSeen(seen);
  return true;
}
