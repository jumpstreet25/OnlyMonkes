/**
 * The games pass: tells the fair-play referee (our own server) that this player is a Saga Monke holder. Fetched once a
 * day (worker-actions/src/fairPass.ts), kept in SecureStore, and handed to a game page that asks for it. It opens
 * nothing but the referee. Never a wallet prompt: a holder whose phone isn't verified yet simply plays as a guest.
 * Same file on web-app and native-3.1.
 */
import * as SecureStore from "expo-secure-store";
import { holderGameProof } from "@/lib/royaleProof";
import { signedInWallet } from "@/lib/session";

const URL_PASS = "https://onlymonkes.app/api/play/pass";
const KEY = "om_games_pass_v1";
type Pass = { pass: string; expiresAt: number; wallet: string };

/** Long enough for a full run: a new pass is fetched when the kept one ends within two hours. */
const good = (p: Pass | null, wallet: string) => !!p && p.wallet === wallet && typeof p.pass === "string" && p.expiresAt * 1000 > Date.now() + 2 * 3600_000;

let asking: Promise<string | null> | null = null;
let refused = { wallet: "", until: 0 };
/** Why the last answer was "no pass", for the game page to show. */
let why: "signed out" | "sign-in not accepted" | null = null;

async function fetchPass(wallet: string): Promise<string | null> {
  try {
    const kept = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "null") as Pass | null;
    if (good(kept, wallet)) return kept!.pass;
  } catch { /* nothing usable kept */ }
  if (refused.wallet === wallet && Date.now() < refused.until) return null;
  try {
    const proof = await holderGameProof((nonce) => `OnlyMonkes Games\naction:pass\nnonce:${nonce}`, false);
    const res = await fetch(URL_PASS, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proof }) });
    const out = (await res.json().catch(() => null)) as { pass?: string; expiresAt?: number } | null;
    if (!res.ok || !out?.pass || !out.expiresAt) throw new Error("refused");
    await SecureStore.setItemAsync(KEY, JSON.stringify({ pass: out.pass, expiresAt: out.expiresAt, wallet })).catch(() => {});
    return out.pass;
  } catch {
    refused = { wallet, until: Date.now() + 10 * 60_000 }; // don't spend a request on every game opened
    return null;
  }
}

/** This player's pass, or null (not signed in, not a holder, no connection). */
export async function gamesPass(): Promise<string | null> {
  asking ??= (async () => {
    const wallet = await signedInWallet().catch(() => null);
    const pass = wallet ? await fetchPass(wallet) : null;
    why = pass ? null : wallet ? "sign-in not accepted" : "signed out";
    return pass;
  })().finally(() => { asking = null; });
  return asking;
}

/**
 * For every game's screen: answers the page's { event: "pass" } with { type: "gamesPass", pass, why }.
 * Returns true when the message was that question.
 */
export function answerPassRequest(msg: { event?: unknown } | null | undefined, post: (json: string) => void): boolean {
  if (msg?.event !== "pass") return false;
  void gamesPass().then((pass) => post(JSON.stringify({ type: "gamesPass", pass, why })));
  return true;
}

/** The private test link's switches, passed on to the game page; anything else is ignored. */
export function testParams(p: { monke?: unknown; era?: unknown; k?: unknown }): string {
  if (typeof p.k !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(p.k)) return "";
  if (typeof p.monke === "string" && /^[12]$/.test(p.monke)) return `&monke=${p.monke}&k=${p.k}`;
  return typeof p.era === "string" && /^20\d\d$/.test(p.era) ? `&era=${p.era}&k=${p.k}` : "";
}
