/**
 * Bring the user's phone profile to the web app: the latest public profile
 * their own wallet-bound inbox broadcast in the OnlyMonkes app (actions worker
 * /api/profile/me → bot /web-profile). The web client has the same inbox ID as
 * the phone, so only that wallet's own broadcasts can come back.
 *
 * Saved exactly like a typed profile (userProfile.ts) and restored like
 * /reclaim (bananas, shop items, PFP bindings).
 */
import { useAppStore } from "@/store/appStore";
import { saveUserProfile, saveSelectedNftMint } from "@/lib/userProfile";
import { saveVerifiedNft } from "@/lib/session";
import { applyProgress, parseProgress } from "@/lib/progressSnapshot";
import { restoreEarnedBadges } from "@/lib/badges";
import { applyProfileSnapshot } from "@/lib/reclaim";
import { getXmtpClient } from "@/hooks/useXmtp";
import { getXmtpCredential } from "./webAuth";
import { markOnboardingStepsDone } from "@/components/OnboardingChecklist";
import { setMirroredBananaBalance } from "@/lib/bananaRewards";

const WORKER = "https://onlymonkes.app";
const INBOX_WAIT_MS = 60_000;

export type ImportedProfile = {
  username: string;
  bio: string;
  xAccount: string;
  tipWallet: string;
  location: string;
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function waitForInbox(): Promise<string | null> {
  const now = useAppStore.getState().myInboxId;
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { unsub(); resolve(null); }, INBOX_WAIT_MS);
    const unsub = useAppStore.subscribe((s) => {
      if (s.myInboxId) { clearTimeout(timer); unsub(); resolve(s.myInboxId); }
    });
  });
}

/** The latest profile the phone broadcast, via the bot (null if none yet). */
async function fetchPhoneProfile(inboxId: string): Promise<Record<string, unknown> | null> {
  const { value } = await getXmtpCredential();
  const res = await fetch(`${WORKER}/api/profile/me`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: value },
    // Same derived identity key the phone app uses; the bot finds the phone
    // inbox it belongs to, even when that inbox ID differs from this one.
    body: JSON.stringify({ inboxId, identifier: (getXmtpClient() as any)?.publicIdentity?.identifier?.toLowerCase?.() }),
  });
  if (!res.ok) return null;
  return ((await res.json()) as { profile?: Record<string, unknown> | null }).profile ?? null;
}

/**
 * Every web chat load: show the phone's banana balance as the phone last
 * broadcast it (spends included). The web app never earns or merges its own.
 */
export async function refreshPhoneBananas(): Promise<void> {
  try {
    const inboxId = await waitForInbox();
    if (!inboxId) return;
    const p = await fetchPhoneProfile(inboxId);
    if (typeof p?.bb !== "number" || p.bb < 0) return;
    useAppStore.getState().setBananaBalance(await setMirroredBananaBalance(Math.floor(p.bb)));
  } catch { /* keep what's shown */ }
}

/**
 * Use the PFP the phone picked. The mint must be one of this wallet's own verified monkes; its picture
 * comes from the verified record, or from the phone's broadcast when the web's lookup had none
 * (https only — it is this wallet's own broadcast, shown on its own profile).
 */
async function applyPhonePfp(p: Record<string, unknown>): Promise<void> {
  const st = useAppStore.getState();
  const mint = str(p.nm, 64);
  const img = str(p.ni, 500);
  const phoneImg = /^https:\/\//.test(img) ? img : null;
  const owned = mint ? st.allNfts.find((n) => n.mint === mint) : undefined;
  const base = owned ?? st.verifiedNft;
  if (!base) return;
  const next = { ...base, image: base.image || (owned || !mint || base.mint === mint ? phoneImg : null) };
  if (next.mint === st.verifiedNft?.mint && next.image === st.verifiedNft?.image) return;
  st.setVerified(true, next);
  await saveVerifiedNft(next);
  if (owned) await saveSelectedNftMint(owned.mint);
}

let _once: Promise<ImportedProfile | null> | null = null;

export function importPhoneProfile(): Promise<ImportedProfile | null> {
  if (_once) return _once;
  _once = (async () => {
    const inboxId = await waitForInbox();
    const wallet = useAppStore.getState().wallet?.address;
    if (!inboxId || !wallet) return null;
    const p = await fetchPhoneProfile(inboxId);
    const username = str(p?.u, 20);
    if (!p || !username) return null;
    const imported: ImportedProfile = {
      username,
      bio: str(p.b, 100),
      xAccount: str(p.x, 30),
      tipWallet: str(p.tw, 44),
      location: str(p.loc, 80),
    };
    await saveUserProfile(imported.username, imported.bio, imported.xAccount, imported.tipWallet, imported.location);
    await applyProfileSnapshot({
      wallet,
      username,
      bananaBalance: typeof p.bb === "number" && p.bb >= 0 ? p.bb : undefined,
      shopOwned: Array.isArray(p.so) ? p.so.filter((x): x is string => typeof x === "string") : undefined,
      pfpBindings: p.pb && typeof p.pb === "object" ? (p.pb as Record<string, string[]>) : undefined,
      legendary: p.lg === 1,
    }).catch(() => {});
    await applyPhonePfp(p).catch(() => {});
    // Streak, banana cycles and badges as the phone last broadcast them (keeps the higher of each).
    const pg = parseProgress(p.pg);
    if (pg) await applyProgress(pg).catch(() => {});
    restoreEarnedBadges(p.bd);
    await markOnboardingStepsDone().catch(() => {});
    return imported;
  })().catch(() => null);
  // Don't remember a miss: the next chat screen mount tries again.
  void _once.then((r) => { if (!r) _once = null; });
  return _once;
}
