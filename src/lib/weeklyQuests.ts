/**
 * Weekly quest card client (worker-actions/src/quests.ts). Reads this week's progress from the play
 * log and claims finished quests; bananas are added by the existing caves collect, phone only.
 */
import { Platform } from "react-native";
import { holderGameProof } from "@/lib/royaleProof";
import { collectCavesBananas } from "@/lib/cavesBananas";

const WORKER_BASE = Platform.OS === "web" ? "" : "https://onlymonkes.app";

export interface QuestRow { id: "caves" | "kart" | "arena"; need: number; have: number; done: boolean; bananas: number; claimed: boolean }
export interface QuestCardData { quests: QuestRow[]; bonus: { bananas: number; done: boolean; claimed: boolean }; closes: number }

const IDS = new Set(["caves", "kart", "arena"]);
const int = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? (v as number) : null);

/** Bounds what the endpoint returns; anything odd drops the card instead of showing it wrong. */
export function cleanQuestCard(v: any): QuestCardData | null {
  if (!v || !Array.isArray(v.quests) || !v.bonus) return null;
  const quests: QuestRow[] = [];
  for (const q of v.quests.slice(0, 6)) {
    const need = int(q?.need, 99), have = int(q?.have, 99), bananas = int(q?.bananas, 1000);
    if (!IDS.has(q?.id) || need == null || have == null || bananas == null || need < 1) return null;
    quests.push({ id: q.id, need, have: Math.min(have, need), done: have >= need, bananas, claimed: q.claimed === true });
  }
  const bb = int(v.bonus.bananas, 1000);
  if (quests.length === 0 || bb == null) return null;
  return { quests, bonus: { bananas: bb, done: v.bonus.done === true, claimed: v.bonus.claimed === true }, closes: Number.isFinite(v.closes) ? v.closes : 0 };
}

/** Bananas finished but not yet claimed. */
export const claimable = (d: QuestCardData) =>
  d.quests.filter((q) => q.done && !q.claimed).reduce((t, q) => t + q.bananas, 0) + (d.bonus.done && !d.bonus.claimed ? d.bonus.bananas : 0);

async function call(path: "me" | "claim"): Promise<any | null> {
  try {
    const proof = await holderGameProof((nonce) => `OnlyMonkes Caves\naction:quest-${path}\nnonce:${nonce}`, false);
    const res = await fetch(`${WORKER_BASE}/api/quests/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proof }) });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function fetchQuestCard(): Promise<QuestCardData | null> {
  return cleanQuestCard(await call("me"));
}

/** Claims, then pulls the credited bananas into the balance. Returns how many were added (0 on any failure). */
export async function claimQuests(): Promise<number> {
  if (Platform.OS === "web") return 0;
  const out = await call("claim");
  if (!out || !(Number.isInteger(out.bananas) && out.bananas > 0)) return 0;
  await collectCavesBananas(true);
  return out.bananas;
}
