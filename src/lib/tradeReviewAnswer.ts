/**
 * Yes / No on a Claude trade review (owner 2026-12-30). The bot's data-only `trade_review` push
 * (Monke_Eliza lib/automonke/tradeReview.ts) is shown by expo-notifications with two buttons that
 * don't open the app. A tap sends the bot DM "YES review <id>": the id ties it to that one review,
 * and the bot runs each review at most once. Monke Watch presses the same buttons from the wrist.
 */
export const REVIEW_CATEGORY = "trade_review";
export const REVIEW_YES = "review_yes";
export const REVIEW_NO = "review_no";

export type ReviewTap = { id: string; yes: boolean; notificationId?: string };

const parse = (s: string): unknown => { try { return JSON.parse(s); } catch { return null; } };

function reviewId(v: unknown, depth = 0): string | null {
  if (!v || typeof v !== "object" || depth > 6) return null;
  const o = v as Record<string, unknown>;
  if (o.type === "trade_review" && typeof o.reviewId === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(o.reviewId)) return o.reviewId;
  for (const x of Object.values(o)) {
    const hit = reviewId(typeof x === "string" && x.startsWith("{") ? parse(x) : x, depth + 1);
    if (hit) return hit;
  }
  return null;
}

/** A tap on Yes or No, from the background task or the response listener. Null for anything else. */
export function parseReviewTap(payload: unknown): ReviewTap | null {
  const p = payload as { actionIdentifier?: unknown; notification?: { request?: { identifier?: unknown } } } | null | undefined;
  const a = p?.actionIdentifier;
  if (a !== REVIEW_YES && a !== REVIEW_NO) return null;
  const id = reviewId(p?.notification);
  if (!id) return null;
  const n = p?.notification?.request?.identifier;
  return { id, yes: a === REVIEW_YES, ...(typeof n === "string" ? { notificationId: n } : {}) };
}

export const reviewAnswerText = (t: Pick<ReviewTap, "id" | "yes">) => `${t.yes ? "YES" : "NO"} review ${t.id}`;

export type ReviewDeps = { send: (text: string) => Promise<void>; dismiss: (notificationId: string) => Promise<unknown>; failed: () => Promise<unknown> };

// One tap can reach us through the background task and the listener: the first one wins.
const answered = new Set<string>();

/** Returns false when the payload isn't a review tap. Never throws. */
export async function handleReviewTap(payload: unknown, deps: ReviewDeps): Promise<boolean> {
  const tap = parseReviewTap(payload);
  if (!tap) return false;
  if (answered.has(tap.id)) return true;
  answered.add(tap.id);
  try {
    await deps.send(reviewAnswerText(tap));
    if (tap.notificationId) await deps.dismiss(tap.notificationId).catch(() => undefined);
  } catch {
    answered.delete(tap.id); // the buttons stay, so the owner can try again
    await deps.failed().catch(() => undefined);
  }
  return true;
}
